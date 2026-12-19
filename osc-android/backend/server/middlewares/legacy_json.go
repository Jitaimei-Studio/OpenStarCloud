package middlewares

// OpenStarCloud：老 IE 的 JSON 请求兼容中间件
//
// 背景：IE5 / IE5.5 / IE6 的 MSXML2.XMLHTTP 没有 setRequestHeader()，
// 前端只能发 text/plain 或干脆没有 Content-Type，但 body 其实是 JSON 字符串。
// 上游 gin 的 ShouldBindJSON 依赖 Content-Type: application/json，会直接 400。
//
// 处理范围（尽量小）：
//   - 仅 POST / PUT；
//   - 仅 <basePath>/api/ 前缀；
//   - Content-Type 为空或 text/plain；
//   - 请求体 <= 1MB，且首个非空白字符是 '{' 或 '['；
//   - 满足以上条件才改写为 application/json 并重建 Body（io.NopCloser 放回）。
//
// 开关：环境变量 OPENSTARC_LEGACY_JSON=off（或 0/false/disabled）可完全禁用。
// 正常请求（Content-Type 正确、非 JSON 体、超限、其它路径）一律原样透传。

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"

	"github.com/OpenListTeam/OpenList/v4/internal/conf"
	"github.com/gin-gonic/gin"
)

const legacyJSONMaxBody = 1 << 20 // 1MB

var (
	legacyJSONDisabledOnce sync.Once
	legacyJSONDisabled     bool
)

// legacyJSONIsDisabled 读取开关（进程内只读一次，避免每请求解析环境变量）
func legacyJSONIsDisabled() bool {
	legacyJSONDisabledOnce.Do(func() {
		switch strings.ToLower(strings.TrimSpace(os.Getenv("OPENSTARC_LEGACY_JSON"))) {
		case "off", "0", "false", "no", "disabled":
			legacyJSONDisabled = true
		}
	})
	return legacyJSONDisabled
}

// legacyJSONAPIPrefix 返回带 basePath 的 API 前缀，例如 "/api/" 或 "/openlist/api/"
func legacyJSONAPIPrefix() string {
	base := strings.TrimSuffix(conf.URL.Path, "/")
	if base == "" {
		base = ""
	}
	return base + "/api/"
}

// LegacyJSON 兼容老 IE 的 JSON 请求（无 Content-Type 或 text/plain）
func LegacyJSON() gin.HandlerFunc {
	return func(c *gin.Context) {
		if legacyJSONIsDisabled() {
			c.Next()
			return
		}
		if c.Request == nil {
			c.Next()
			return
		}
		method := c.Request.Method
		if method != http.MethodPost && method != http.MethodPut {
			c.Next()
			return
		}
		if !strings.HasPrefix(c.Request.URL.Path, legacyJSONAPIPrefix()) {
			c.Next()
			return
		}
		contentType := strings.ToLower(strings.TrimSpace(c.GetHeader("Content-Type")))
		if contentType != "" && !strings.HasPrefix(contentType, "text/plain") {
			// 已有正确的 Content-Type（application/json 等），直接透传
			c.Next()
			return
		}
		// 明确声明的超大请求体：不读，避免占内存
		if c.Request.ContentLength > legacyJSONMaxBody {
			c.Next()
			return
		}
		if c.Request.Body == nil {
			c.Next()
			return
		}

		original := c.Request.Body
		data, err := io.ReadAll(io.LimitReader(original, legacyJSONMaxBody+1))
		if err != nil {
			// 读失败：尽量把已读内容放回，交给后续 handler 按原样处理
			c.Request.Body = io.NopCloser(io.MultiReader(bytes.NewReader(data), original))
			c.Next()
			return
		}
		if len(data) > legacyJSONMaxBody {
			// 超过上限：恢复原始 body（已读部分 + 剩余部分）并跳过改写
			c.Request.Body = io.NopCloser(io.MultiReader(bytes.NewReader(data), original))
			c.Next()
			return
		}

		if !looksLikeJSON(data) {
			c.Request.Body = io.NopCloser(bytes.NewReader(data))
			c.Next()
			return
		}

		c.Request.Header.Set("Content-Type", "application/json")
		c.Request.Body = io.NopCloser(bytes.NewReader(data))
		c.Request.ContentLength = int64(len(data))
		c.Next()
	}
}

// looksLikeJSON 判断首个非空白字符是否为 '{' 或 '['
func looksLikeJSON(data []byte) bool {
	for _, b := range data {
		switch b {
		case ' ', '\t', '\r', '\n':
			continue
		case '{', '[':
			return true
		default:
			return false
		}
	}
	return false
}
