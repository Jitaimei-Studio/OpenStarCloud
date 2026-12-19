package handles

// OpenStarCloud Office 文档服务端转 PDF 预览
//
// GET /api/preview/convert?path=<文件路径>&sign=<可选>
//
// 行为：
//   - 仅接受白名单扩展名（doc/docx/xls/xlsx/ppt/pptx/odt）；
//   - 用本机 LibreOffice（soffice）转换为 PDF 后返回 application/pdf；
//   - 转换结果按 "路径 + 修改时间 + 大小" 缓存到 <data>/preview-cache，TTL 24 小时，
//     进程内首次使用时清理过期文件；
//   - 同时最多 2 个转换进程，超出排队；单个任务 60 秒超时，超时杀进程并返回 504；
//   - soffice 查找顺序：OPENSTARC_SOFFICE -> PATH -> 常见安装路径；找不到返回 501；
//   - 路径必须是已挂载存储内的文件；不拼接 shell，全部通过 exec.Command 参数数组传参；
//     源文件以随机名复制到临时目录，转换结束立即删除。
//
// 鉴权：带 sign 时按下载签名校验；否则要求已登录用户（guest 不允许）。

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/OpenListTeam/OpenList/v4/internal/conf"
	"github.com/OpenListTeam/OpenList/v4/internal/driver"
	"github.com/OpenListTeam/OpenList/v4/internal/model"
	"github.com/OpenListTeam/OpenList/v4/internal/op"
	"github.com/OpenListTeam/OpenList/v4/internal/sign"
	"github.com/OpenListTeam/OpenList/v4/pkg/http_range"
	"github.com/OpenListTeam/OpenList/v4/pkg/utils"
	"github.com/gin-gonic/gin"
)

const (
	previewCacheTTL     = 24 * time.Hour       // 缓存有效期
	previewMaxConcurrent = 2                   // 同时最多 2 个转换进程
	previewTimeout      = 60 * time.Second     // 单个转换超时
	previewMaxSourceBytes = 300 << 20          // 源文件上限 300MB
)

// 支持转 PDF 的扩展名白名单
var previewOfficeExts = map[string]bool{
	"doc": true, "docx": true,
	"xls": true, "xlsx": true,
	"ppt": true, "pptx": true,
	"odt": true,
}

var previewSem = make(chan struct{}, previewMaxConcurrent)

var (
	previewCleanupOnce sync.Once
	previewSofficeOnce sync.Once
	previewSofficeBin  string
	previewSofficeErr  error
)

// previewCacheDir 返回缓存目录（默认 <data>/preview-cache）
func previewCacheDir() string {
	return filepath.Join(conf.DataDir, "preview-cache")
}

// previewCacheKey 以 路径 + 修改时间 + 大小 生成缓存键
func previewCacheKey(path string, mod time.Time, size int64) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s|%d|%d", path, mod.UnixNano(), size)))
	return hex.EncodeToString(sum[:16])
}

// previewCleanupCache 清理过期缓存（进程内只执行一次）
func previewCleanupCache() {
	previewCleanupOnce.Do(func() {
		dir := previewCacheDir()
		entries, err := os.ReadDir(dir)
		if err != nil {
			return
		}
		now := time.Now()
		removed := 0
		for _, e := range entries {
			info, err := e.Info()
			if err != nil || info.IsDir() {
				continue
			}
			if now.Sub(info.ModTime()) > previewCacheTTL {
				if os.Remove(filepath.Join(dir, e.Name())) == nil {
					removed++
				}
			}
		}
		if removed > 0 {
			utils.Log.Infof("[preview] 已清理 %d 个过期缓存文件", removed)
		}
	})
}

// previewFindSoffice 按约定顺序查找 LibreOffice 可执行文件
func previewFindSoffice() (string, error) {
	previewSofficeOnce.Do(func() {
		candidates := []string{}
		if p := strings.TrimSpace(os.Getenv("OPENSTARC_SOFFICE")); p != "" {
			// 显式关闭：便于容器里做轻量镜像，或用于测试"未安装 LibreOffice"的回退分支
			switch strings.ToLower(p) {
			case "off", "none", "0", "false", "disabled":
				previewSofficeErr = fmt.Errorf("soffice disabled by OPENSTARC_SOFFICE=%s", p)
				return
			}
			candidates = append(candidates, p)
		}
		if p, err := exec.LookPath("soffice"); err == nil {
			candidates = append(candidates, p)
		}
		switch runtime.GOOS {
		case "windows":
			candidates = append(candidates,
				`C:\Program Files\LibreOffice\program\soffice.exe`,
				`C:\Program Files (x86)\LibreOffice\program\soffice.exe`,
			)
		case "darwin":
			candidates = append(candidates, "/Applications/LibreOffice.app/Contents/MacOS/soffice")
		default:
			candidates = append(candidates,
				"/usr/bin/soffice",
				"/usr/local/bin/soffice",
				"/usr/lib/libreoffice/program/soffice",
				"/snap/bin/libreoffice",
			)
		}
		for _, p := range candidates {
			if p == "" {
				continue
			}
			if info, err := os.Stat(p); err == nil && !info.IsDir() {
				previewSofficeBin = p
				return
			}
		}
		previewSofficeErr = fmt.Errorf("soffice not found")
	})
	return previewSofficeBin, previewSofficeErr
}

// PreviewConvert GET /api/preview/convert
func PreviewConvert(c *gin.Context) {
	rawPath := strings.TrimSpace(c.Query("path"))
	signValue := strings.TrimSpace(c.Query("sign"))

	// 1) 参数与扩展名校验
	if rawPath == "" || !strings.HasPrefix(rawPath, "/") {
		previewFail(c, "参数 path 无效", http.StatusBadRequest)
		return
	}
	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(rawPath), "."))
	if !previewOfficeExts[ext] {
		previewFail(c, "该文件类型不支持服务端预览", http.StatusBadRequest)
		return
	}

	// 2) 鉴权：签名优先，否则要求登录用户
	if signValue != "" {
		if err := sign.Verify(rawPath, signValue); err != nil {
			previewFail(c, "签名无效或已过期", http.StatusForbidden)
			return
		}
	} else {
		user, _ := c.Request.Context().Value(conf.UserKey).(*model.User)
		if user == nil || user.IsGuest() {
			previewFail(c, "请先登录后再预览", http.StatusUnauthorized)
			return
		}
	}

	// 3) LibreOffice 是否可用
	soffice, err := previewFindSoffice()
	if err != nil {
		previewFail(c, "未安装 LibreOffice，已回退到下载", http.StatusNotImplemented)
		return
	}

	// 4) 定位存储与文件（保证路径落在已挂载存储内）
	storage, actualPath, err := op.GetStorageAndActualPath(rawPath)
	if err != nil {
		previewFail(c, "文件不存在或不在已挂载存储中", http.StatusNotFound)
		return
	}
	obj, err := op.Get(c.Request.Context(), storage, actualPath)
	if err != nil {
		previewFail(c, "读取文件信息失败", http.StatusNotFound)
		return
	}
	if obj.IsDir() {
		previewFail(c, "文件夹不支持预览", http.StatusBadRequest)
		return
	}
	if obj.GetSize() > previewMaxSourceBytes {
		previewFail(c, "文件过大，无法在线预览", http.StatusRequestEntityTooLarge)
		return
	}

	// 5) 缓存命中
	dir := previewCacheDir()
	previewCleanupCache()
	cachePath := filepath.Join(dir, previewCacheKey(rawPath, obj.ModTime(), obj.GetSize())+".pdf")
	if info, err := os.Stat(cachePath); err == nil && time.Since(info.ModTime()) < previewCacheTTL {
		previewServe(c, cachePath, obj.GetName())
		return
	}

	// 6) 并发闸门（最多 2 个转换，其余排队） + 单任务超时
	ctx, cancel := context.WithTimeout(c.Request.Context(), previewTimeout)
	defer cancel()
	select {
	case previewSem <- struct{}{}:
		defer func() { <-previewSem }()
	case <-ctx.Done():
		previewFail(c, "转换排队超时，请稍后重试", http.StatusGatewayTimeout)
		return
	}

	// 拿到闸门后再查一次缓存，避免并发重复转换
	if info, err := os.Stat(cachePath); err == nil && time.Since(info.ModTime()) < previewCacheTTL {
		previewServe(c, cachePath, obj.GetName())
		return
	}

	if err := os.MkdirAll(dir, 0o755); err != nil {
		previewFail(c, "创建缓存目录失败", http.StatusInternalServerError)
		return
	}

	// 7) 下载源文件到随机临时目录
	workDir, err := os.MkdirTemp(dir, "job-")
	if err != nil {
		previewFail(c, "创建临时目录失败", http.StatusInternalServerError)
		return
	}
	defer os.RemoveAll(workDir) // 转换结束（含失败）立即清理源副本与中间文件

	srcPath := filepath.Join(workDir, "src-"+previewRandomName()+"."+ext)
	if err := previewFetchSource(ctx, storage, actualPath, srcPath); err != nil {
		utils.Log.Errorf("[preview] 下载源文件失败 path=%s err=%v", rawPath, err)
		previewFail(c, "读取文件内容失败", http.StatusInternalServerError)
		return
	}

	// 8) 调 soffice 转 PDF
	pdfPath, err := previewRunSoffice(ctx, soffice, workDir, srcPath)
	if err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			previewFail(c, "转换超时（60 秒），请下载后查看", http.StatusGatewayTimeout)
			return
		}
		utils.Log.Errorf("[preview] 转换失败 path=%s err=%v", rawPath, err)
		previewFail(c, "转换失败，请下载后查看", http.StatusInternalServerError)
		return
	}

	// 9) 写入缓存（先写临时名再改名，避免读到半个文件）
	tmpTarget := cachePath + ".tmp"
	if err := os.Rename(pdfPath, tmpTarget); err != nil {
		// 跨设备等场景退化为复制
		if err := previewCopyFile(pdfPath, tmpTarget); err != nil {
			previewFail(c, "写入缓存失败", http.StatusInternalServerError)
			return
		}
	}
	if err := os.Rename(tmpTarget, cachePath); err != nil {
		previewFail(c, "写入缓存失败", http.StatusInternalServerError)
		return
	}
	previewServe(c, cachePath, obj.GetName())
}

// previewRunSoffice 执行转换，返回生成的 PDF 路径
func previewRunSoffice(ctx context.Context, soffice, workDir, srcPath string) (string, error) {
	profileDir := filepath.Join(workDir, "lo-profile")
	_ = os.MkdirAll(profileDir, 0o755)

	args := []string{
		"--headless",
		"--norestore",
		"--invisible",
		"--nologo",
		"--nolockcheck",
		// 必须是规范的 file URL（Windows 下为 file:///C:/...，三个斜杠），
		// 免安装版 LibreOffice 对 file://C:/... 这种两斜杠写法会忽略配置目录甚至卡住
		"-env:UserInstallation=" + previewFileURL(profileDir),
		"--convert-to", "pdf",
		"--outdir", workDir,
		srcPath,
	}
	cmd := exec.CommandContext(ctx, soffice, args...)
	// LibreOffice 依赖 Mesa/OpenGL 生成着色器缓存，会往系统 TEMP 写文件；
	// 受限环境（容器/沙箱）里 TEMP 不可写会导致 PDF 导出失败，这里统一指到工作目录。
	cmd.Env = append(os.Environ(),
		"HOME="+workDir,
		"TMP="+workDir,
		"TEMP="+workDir,
		"SAL_USE_VCLPLUGIN=svp",
		"SAL_DISABLE_OPENCL=1",
	)
	out, err := cmd.CombinedOutput()
	if err != nil {
		if ctx.Err() != nil {
			// 超时/取消：CommandContext 已经杀掉进程（及其直接子进程）
			return "", ctx.Err()
		}
		return "", fmt.Errorf("soffice: %v: %s", err, strings.TrimSpace(string(out)))
	}
	pdfPath := strings.TrimSuffix(srcPath, filepath.Ext(srcPath)) + ".pdf"
	if _, statErr := os.Stat(pdfPath); statErr != nil {
		return "", fmt.Errorf("soffice 未生成 PDF: %s", strings.TrimSpace(string(out)))
	}
	return pdfPath, nil
}

// previewFetchSource 把存储中的文件读入本地临时文件
func previewFetchSource(ctx context.Context, storage driver.Driver, actualPath, dst string) error {
	// 通过 op.Link 获取统一链接（本地存储是文件路径，远端存储通常是 HTTP URL）
	link, _, err := op.Link(ctx, storage, actualPath, model.LinkArgs{})
	if err != nil {
		return err
	}
	var src io.ReadCloser
	if link.RangeReader != nil {
		// 本地存储等拿不到 URL 的驱动走 RangeReader（推荐方式）
		src, err = link.RangeReader.RangeRead(ctx, http_range.Range{Length: -1})
		if err != nil {
			return err
		}
	} else if strings.HasPrefix(link.URL, "http://") || strings.HasPrefix(link.URL, "https://") {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, link.URL, nil)
		if err != nil {
			return err
		}
		for k, vs := range link.Header {
			for _, v := range vs {
				req.Header.Add(k, v)
			}
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return err
		}
		if resp.StatusCode >= 300 {
			resp.Body.Close()
			return fmt.Errorf("下载源文件失败：HTTP %d", resp.StatusCode)
		}
		src = resp.Body
	} else {
		f, err := os.Open(link.URL)
		if err != nil {
			return err
		}
		src = f
	}
	defer src.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, io.LimitReader(src, previewMaxSourceBytes))
	return err
}

// previewServe 返回 PDF
func previewServe(c *gin.Context, pdfPath, name string) {
	c.Header("Content-Type", "application/pdf")
	// 文件名：ASCII 回退 + RFC 5987 编码
	ascii := strings.Map(func(r rune) rune {
		if r < 32 || r > 126 || r == '"' || r == '\\' {
			return '_'
		}
		return r
	}, name)
	c.Header("Content-Disposition", fmt.Sprintf("inline; filename=\"%s\"; filename*=UTF-8''%s", ascii, url.PathEscape(name)))
	c.Header("Cache-Control", "private, max-age=3600")
	c.File(pdfPath)
}

// previewFail 复用 setup_wizard.go 的统一错误响应（真实 HTTP 状态码 + 中文提示）
func previewFail(c *gin.Context, msg string, code int) {
	setupFail(c, msg, code)
}

// previewRandomName 生成随机文件名（不依赖时间戳，避免并发冲突）
func previewRandomName() string {
	buf := make([]byte, 8)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(buf)
}

// previewFileURL 把本地绝对路径转成规范的 file:// URL
// Windows: C:\a\b -> file:///C:/a/b；Unix: /a/b -> file:///a/b
func previewFileURL(p string) string {
	slash := filepath.ToSlash(p)
	if runtime.GOOS == "windows" {
		return "file:///" + slash
	}
	if !strings.HasPrefix(slash, "/") {
		slash = "/" + slash
	}
	return "file://" + slash
}

// previewCopyFile 复制文件（用于跨设备 rename 失败的兜底）
func previewCopyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, in)
	return err
}
