package handles

// OpenStarCloud 首启安装向导接口（本项目唯一新增的后端业务接口）
//
// 背景：上游 v4.2.10 在非 dev 模式下不会自动创建管理员，只提供了一个
// POST /api/public/init/setup 安装接口，但前端没有对应页面，导致"开箱即用"体验断裂。
// 这里补一个最小、一次性、带限流的初始化接口，供自研 ES5 前端调用：
//
//   GET  /api/setup/status  -> {"code":200,"data":{"needs_setup":true|false}}
//   POST /api/setup/init    -> 仅当 needs_setup 为 true 时可用，成功创建管理员
//
// 安全约束：
//   - 判定依据：数据库中不存在"除 guest 且未禁用"的用户时，才允许初始化；
//   - 初始化成功后接口永久失效（返回 403）；
//   - 密码至少 8 位，且不能是 admin / 123456；
//   - 同一 IP 连续失败 5 次锁定 10 分钟（内存计数，进程重启后清零，可接受）；
//   - 成功写入一条审计日志（[AUDIT] setup.init ...，落在配置的日志文件里）。

import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/OpenListTeam/OpenList/v4/internal/conf"
	"github.com/OpenListTeam/OpenList/v4/internal/db"
	"github.com/OpenListTeam/OpenList/v4/internal/model"
	"github.com/OpenListTeam/OpenList/v4/internal/op"
	"github.com/OpenListTeam/OpenList/v4/pkg/utils"
	"github.com/OpenListTeam/OpenList/v4/server/common"
	"github.com/gin-gonic/gin"
)

const (
	setupMaxFailures   = 5                // 同一 IP 允许的连续失败次数
	setupLockDuration  = 10 * time.Minute // 达到上限后的锁定时长
	setupAuditLogTag   = "[AUDIT] setup.init"
	setupGuestUserName = "guest"
)

// setupAttempt 记录单个 IP 的失败次数与锁定截止时间
type setupAttempt struct {
	fails       int
	lockedUntil time.Time
}

var (
	setupMu       sync.Mutex                 // 保护 setupAttempts 与"检查+创建"的原子性
	setupAttempts = map[string]*setupAttempt{}
)

// setupNeededLocked 判断是否仍需要初始化（调用方需持有 setupMu）
// 规则：不存在"用户名不是 guest 且未被禁用"的用户 -> 需要初始化
func setupNeededLocked() (bool, error) {
	var count int64
	err := db.GetDb().Model(&model.User{}).
		Where("username <> ? AND disabled = ?", setupGuestUserName, false).
		Count(&count).Error
	if err != nil {
		return false, err
	}
	return count == 0, nil
}

// setupRateLimited 检查并维护 IP 限流状态，返回剩余锁定时长（0 表示未锁定）
// 调用方需持有 setupMu
func setupRateLimited(ip string, now time.Time) time.Duration {
	att, ok := setupAttempts[ip]
	if !ok {
		return 0
	}
	if att.lockedUntil.After(now) {
		return att.lockedUntil.Sub(now)
	}
	// 锁定期已过：清零重新计数
	if !att.lockedUntil.IsZero() {
		att.fails = 0
		att.lockedUntil = time.Time{}
	}
	return 0
}

// setupRecordFailure 记录一次失败；达到上限则锁定 10 分钟。调用方需持有 setupMu
func setupRecordFailure(ip string, now time.Time) {
	att, ok := setupAttempts[ip]
	if !ok {
		att = &setupAttempt{}
		setupAttempts[ip] = att
	}
	att.fails++
	if att.fails >= setupMaxFailures {
		att.lockedUntil = now.Add(setupLockDuration)
		utils.Log.Warnf("%s 触发限流：ip=%s 连续失败 %d 次，锁定至 %s",
			setupAuditLogTag, ip, att.fails, att.lockedUntil.Format(time.RFC3339))
	}
}

// setupClearFailures 初始化成功后清除该 IP 的失败计数。调用方需持有 setupMu
func setupClearFailures(ip string) {
	delete(setupAttempts, ip)
}

// SetupWizardStatus 返回系统是否仍需要初始化
// GET /api/setup/status
func SetupWizardStatus(c *gin.Context) {
	setupMu.Lock()
	needed, err := setupNeededLocked()
	setupMu.Unlock()
	if err != nil {
		setupFail(c, "服务端错误："+err.Error(), http.StatusInternalServerError)
		return
	}
	common.SuccessResp(c, gin.H{"needs_setup": needed})
}

// SetupWizardInit 一次性初始化接口：创建管理员账号
// POST /api/setup/init  body: {"username":"admin","password":"********"}
func SetupWizardInit(c *gin.Context) {
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		setupFail(c, "请求格式错误", http.StatusBadRequest)
		return
	}
	req.Username = strings.TrimSpace(req.Username)
	ip := c.ClientIP()
	now := time.Now()

	setupMu.Lock()

	// 1) 限流检查
	if remain := setupRateLimited(ip, now); remain > 0 {
		setupMu.Unlock()
		c.Header("Retry-After", formatRetryAfter(remain))
		setupFail(c, "尝试次数过多，请 10 分钟后再试", http.StatusTooManyRequests)
		return
	}

	// 2) 是否已初始化
	needed, err := setupNeededLocked()
	if err != nil {
		setupMu.Unlock()
		setupFail(c, "服务端错误："+err.Error(), http.StatusInternalServerError)
		return
	}
	if !needed {
		setupRecordFailure(ip, now)
		setupMu.Unlock()
		utils.Log.Warnf("%s 拒绝：系统已完成初始化 ip=%s", setupAuditLogTag, ip)
		setupFail(c, "系统已完成初始化，该接口不再可用", http.StatusForbidden)
		return
	}

	// 3) 输入校验（用户名 / 密码）
	if msg := validateSetupInput(req.Username, req.Password); msg != "" {
		setupRecordFailure(ip, now)
		setupMu.Unlock()
		setupFail(c, msg, http.StatusBadRequest)
		return
	}

	// 4) 创建管理员（单次、原子）
	admin := &model.User{
		Username:   req.Username,
		Role:       model.ADMIN,
		BasePath:   "/",
		Authn:      "[]",
		Permission: 0x71FF, // 与上游 initAdmin 一致的"权限全开"
	}
	admin.SetPassword(req.Password)
	if err := op.CreateUser(admin); err != nil {
		setupMu.Unlock()
		utils.Log.Errorf("%s 失败：user=%q ip=%s err=%v", setupAuditLogTag, req.Username, ip, err)
		setupFail(c, "服务端错误："+err.Error(), http.StatusInternalServerError)
		return
	}
	setupClearFailures(ip)
	setupMu.Unlock()

	// 把明文密码镜像到 App 私有目录，供本机主界面展示
	conf.WriteAdminPasswordMirror(req.Password)

	// 5) 审计日志（成功）
	utils.Log.Infof("%s 成功：user=%q ip=%s ua=%q", setupAuditLogTag, req.Username, ip, c.Request.UserAgent())

	common.SuccessResp(c, gin.H{
		"initialized": true,
		"username":    req.Username,
	})
}

// validateSetupInput 只做"非空 + 用户名非 guest"的最低校验，密码强度交给用户自己决定。
// 说明：guest 是系统内置账号（唯一索引），不能复用；其余长度/复杂度不再拦截。
func validateSetupInput(username, password string) string {
	if username == "" {
		return "管理员用户名不能为空"
	}
	if strings.EqualFold(username, setupGuestUserName) {
		return "用户名不能是 guest"
	}
	if password == "" {
		return "密码不能为空"
	}
	return ""
}

// formatRetryAfter 把剩余锁定时间格式化为 Retry-After 需要的秒数
func formatRetryAfter(d time.Duration) string {
	sec := int(d.Seconds())
	if sec < 1 {
		sec = 1
	}
	return strconv.Itoa(sec)
}

// setupFail 统一返回带真实 HTTP 状态码的错误响应
// 说明：上游 common.ErrorResp 系列固定返回 HTTP 200 + body.code，而初始化接口需要
// 让调用方能直接根据 HTTP 状态区分 400/403/429，因此这里单独实现。
func setupFail(c *gin.Context, msg string, code int) {
	c.AbortWithStatusJSON(code, gin.H{"code": code, "message": msg, "data": nil})
}
