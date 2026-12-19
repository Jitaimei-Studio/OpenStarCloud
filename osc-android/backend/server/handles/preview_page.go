package handles

// OpenStarCloud：预览出图（图片模式）
//
// GET /api/preview/page?path=<文件路径>&page=1&w=900
//
//   - PDF 直接栅格化；Office 先转 PDF 再栅格化；
//   - 用外部 mutool（MuPDF CLI）出图，不编进二进制；
//   - mutool 查找顺序：OPENSTARC_MUTOOL -> <exeDir>/tools/mutool[.exe] -> <exeDir>/mutool[.exe] -> PATH；
//   - 缓存 <temp>/preview-pages/<hash>.jpg，TTL 24h，容量上限 500MB（超出按 mtime 淘汰）；
//   - 并发上限 2，单页超时 30s；没有 mutool 返回 501（前端自动降级为下载）。

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image/jpeg"
	"image/png"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/OpenListTeam/OpenList/v4/internal/conf"
	"github.com/OpenListTeam/OpenList/v4/internal/driver"
	"github.com/OpenListTeam/OpenList/v4/internal/model"
	"github.com/OpenListTeam/OpenList/v4/internal/op"
	"github.com/OpenListTeam/OpenList/v4/internal/sign"
	"github.com/OpenListTeam/OpenList/v4/pkg/utils"
	"github.com/gin-gonic/gin"
)

const (
	previewPageTTL        = 24 * time.Hour
	previewPageMaxBytes   = int64(500 << 20) // 500MB
	previewPageTimeout    = 30 * time.Second
	previewPageMaxWidth   = 1200
	previewPageDefaultW   = 900
	previewPageMaxPage    = 5000
)

var previewPageSem = make(chan struct{}, 2)

var (
	previewMutoolOnce sync.Once
	previewMutoolBin  string
	previewMutoolDir  string
)

// previewPageDir 返回出图缓存目录
func previewPageDir() string {
	temp := conf.Conf.TempDir
	if strings.TrimSpace(temp) == "" {
		temp = "temp"
	}
	return filepath.Join(temp, "cache", "pages")
}

// previewFindMutool 按约定顺序查找 mutool
func previewFindMutool() (string, error) {
	previewMutoolOnce.Do(func() {
		exe, _ := os.Executable()
		exeDir := filepath.Dir(exe)
		name := "mutool"
		if runtime.GOOS == "windows" {
			name = "mutool.exe"
		}
		candidates := []string{}
		if p := strings.TrimSpace(os.Getenv("OPENSTARC_MUTOOL")); p != "" {
			candidates = append(candidates, p)
		}
		candidates = append(candidates,
			filepath.Join(exeDir, "tools", name),
			filepath.Join(exeDir, name),
		)
		for _, p := range candidates {
			if p == "" {
				continue
			}
			if info, err := os.Stat(p); err == nil && !info.IsDir() {
				previewMutoolBin = p
				// Windows 版 mutool 需要同目录的 DLL，设置工作目录便于加载
				previewMutoolDir = filepath.Dir(p)
				return
			}
		}
		if p, err := exec.LookPath(name); err == nil {
			previewMutoolBin = p
			previewMutoolDir = filepath.Dir(p)
			return
		}
	})
	if previewMutoolBin == "" {
		return "", fmt.Errorf("mutool not found")
	}
	return previewMutoolBin, nil
}

// previewPageKey 生成页面缓存键
func previewPageKey(path string, mod time.Time, size int64, page, width int) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s|%d|%d|%d|%d", path, mod.UnixNano(), size, page, width)))
	return hex.EncodeToString(sum[:16])
}

// previewPageCleanup 清理过期页面，并在超过 500MB 时按 mtime 淘汰最旧的
func previewPageCleanup(dir string) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	type item struct {
		name string
		size int64
		mod  time.Time
	}
	items := make([]item, 0, len(entries))
	now := time.Now()
	var total int64
	for _, e := range entries {
		info, err := e.Info()
		if err != nil || info.IsDir() {
			continue
		}
		if now.Sub(info.ModTime()) > previewPageTTL {
			_ = os.Remove(filepath.Join(dir, e.Name()))
			continue
		}
		items = append(items, item{name: e.Name(), size: info.Size(), mod: info.ModTime()})
		total += info.Size()
	}
	if total <= previewPageMaxBytes {
		return
	}
	sort.Slice(items, func(i, j int) bool { return items[i].mod.Before(items[j].mod) })
	for _, it := range items {
		if total <= previewPageMaxBytes {
			break
		}
		if err := os.Remove(filepath.Join(dir, it.name)); err == nil {
			total -= it.size
		}
	}
}

// PreviewPage GET /api/preview/page
func PreviewPage(c *gin.Context) {
	rawPath := strings.TrimSpace(c.Query("path"))
	signValue := strings.TrimSpace(c.Query("sign"))
	if rawPath == "" || !strings.HasPrefix(rawPath, "/") {
		previewFail(c, "参数 path 无效", http.StatusBadRequest)
		return
	}
	isPDF := strings.EqualFold(filepath.Ext(rawPath), ".pdf")
	if !isPDF {
		previewFail(c, "only pdf", http.StatusNotImplemented)
		return
	}

	// 鉴权：与 /api/preview/convert 一致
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

	page := 1
	if v, err := strconv.Atoi(c.Query("page")); err == nil && v > 0 {
		page = v
	}
	if page > previewPageMaxPage {
		previewFail(c, "页码超出范围", http.StatusBadRequest)
		return
	}
	width := previewPageDefaultW
	if v, err := strconv.Atoi(c.Query("w")); err == nil && v > 0 {
		width = v
	}
	if width > previewPageMaxWidth {
		width = previewPageMaxWidth
	}
	if width < 200 {
		width = 200
	}
	// A4 宽度 8.27 英寸，按目标像素宽度换算 DPI
	dpi := int(float64(width)/8.27 + 0.5)
	if dpi < 40 {
		dpi = 40
	}
	if dpi > 150 {
		dpi = 150
	}

	mutool, err := previewFindMutool()
	if err != nil {
		previewFail(c, "未安装 mutool（MuPDF），已回退到下载", http.StatusNotImplemented)
		return
	}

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

	dir := previewPageDir()
	pageKey := previewPageKey(rawPath, obj.ModTime(), obj.GetSize(), page, width)
	outPath := filepath.Join(dir, pageKey+".jpg")
	if info, err := os.Stat(outPath); err == nil && time.Since(info.ModTime()) < previewPageTTL {
		previewServeImage(c, outPath)
		return
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), previewPageTimeout)
	defer cancel()
	select {
	case previewPageSem <- struct{}{}:
		defer func() { <-previewPageSem }()
	case <-ctx.Done():
		previewFail(c, "出图排队超时，请稍后重试", http.StatusGatewayTimeout)
		return
	}

	if info, err := os.Stat(outPath); err == nil && time.Since(info.ModTime()) < previewPageTTL {
		previewServeImage(c, outPath)
		return
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		previewFail(c, "创建缓存目录失败", http.StatusInternalServerError)
		return
	}

	// 用数据目录下的临时目录（与 Office 转 PDF 的缓存同区），避免受系统 TEMP 权限/沙箱限制
	if err := os.MkdirAll(previewCacheDir(), 0o755); err != nil {
		previewFail(c, "创建缓存目录失败", http.StatusInternalServerError)
		return
	}
	workDir, err := os.MkdirTemp(previewCacheDir(), "page-")
	if err != nil {
		previewFail(c, "创建临时目录失败", http.StatusInternalServerError)
		return
	}
	defer os.RemoveAll(workDir)

	var pdfPath string
	pdfPath = filepath.Join(workDir, "source.pdf")
	if err := previewFetchSource(ctx, storage, actualPath, pdfPath); err != nil {
		utils.Log.Errorf("[preview-page] 下载 PDF 失败 path=%s err=%v", rawPath, err)
		previewFail(c, "读取文件内容失败", http.StatusInternalServerError)
		return
	}

	// 当前 conda 版 mutool 未编译 JPEG 输出，先出 PNG 再用标准库转 JPEG
	rawPNG := filepath.Join(workDir, "page.png")
	if err := previewRunMutool(ctx, mutool, previewMutoolDir, pdfPath, rawPNG, page, dpi); err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			previewFail(c, "出图超时（30 秒）", http.StatusGatewayTimeout)
			return
		}
		utils.Log.Errorf("[preview-page] mutool 失败 path=%s err=%v", rawPath, err)
		previewFail(c, "出图失败，请下载后查看", http.StatusInternalServerError)
		return
	}
	if err := previewPNGToJPEG(rawPNG, outPath); err != nil {
		previewFail(c, "出图失败：图片编码失败", http.StatusInternalServerError)
		return
	}
	if info, err := os.Stat(outPath); err != nil || info.Size() == 0 {
		previewFail(c, "出图失败：未生成图片", http.StatusInternalServerError)
		return
	}
	previewPageCleanup(dir)
	previewServeImage(c, outPath)
}

// previewConvertToPDF 把 Office 文件转成 PDF（临时目录内），失败返回错误
func previewConvertToPDF(ctx context.Context, storage driver.Driver, actualPath, rawPath, ext string, obj model.Obj, workDir string) (string, error) {
	soffice, err := previewFindSoffice()
	if err != nil {
		return "", err
	}
	src := filepath.Join(workDir, "src-"+previewRandomName()+"."+ext)
	if err := previewFetchSource(ctx, storage, actualPath, src); err != nil {
		return "", err
	}
	profileDir := filepath.Join(workDir, "lo-profile")
	if err := os.MkdirAll(profileDir, 0o755); err != nil {
		return "", err
	}
	return previewRunSoffice(ctx, soffice, workDir, src)
}

// previewRunMutool 调用 mutool draw 输出 JPEG
func previewRunMutool(ctx context.Context, mutool, workDir, pdfPath, outPath string, page, dpi int) error {
	args := []string{
		"draw",
		"-r", strconv.Itoa(dpi),
		"-o", outPath,
		"-p", strconv.Itoa(page),
		pdfPath,
	}
	cmd := exec.CommandContext(ctx, mutool, args...)
	if workDir != "" {
		cmd.Dir = workDir
	}
	out, err := cmd.CombinedOutput()
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return fmt.Errorf("mutool: %v: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

// previewPNGToJPEG 把 mutool 输出的 PNG 转成 JPEG（质量 85）
func previewPNGToJPEG(pngPath, jpgPath string) error {
	in, err := os.Open(pngPath)
	if err != nil {
		return err
	}
	defer in.Close()
	img, err := png.Decode(in)
	if err != nil {
		return err
	}
	out, err := os.Create(jpgPath)
	if err != nil {
		return err
	}
	defer out.Close()
	return jpeg.Encode(out, img, &jpeg.Options{Quality: 85})
}

// previewServeImage 返回 JPEG
func previewServeImage(c *gin.Context, imagePath string) {
	c.Header("Content-Type", "image/jpeg")
	c.Header("Cache-Control", "private, max-age=3600")
	c.File(imagePath)
}
