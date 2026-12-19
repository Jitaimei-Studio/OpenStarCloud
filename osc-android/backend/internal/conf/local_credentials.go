package conf

import (
	"os"
	"path/filepath"
)

// AdminPasswordFileEnv 是 App 私有目录里“管理员明文密码镜像文件”的路径。
//
// 背景：OpenList 只保存密码哈希，App 主界面需要展示当前管理员密码（默认 admin/123，
// 用户可在管理后台修改）。App 启动后端时通过该环境变量指定一个位于 App 私有目录的文件，
// 后端在“创建管理员 / 修改管理员密码”时把明文写进去，App 读取后展示。
//
// 该文件只用于展示，认证仍然走数据库里的哈希；文件权限 0600，不会写日志。
const AdminPasswordFileEnv = "OPENLIST_ADMIN_PASSWORD_FILE"

// WriteAdminPasswordMirror 把管理员当前明文密码写入 App 指定文件；未配置路径时静默跳过。
func WriteAdminPasswordMirror(password string) {
	path := os.Getenv(AdminPasswordFileEnv)
	if path == "" || password == "" {
		return
	}
	if dir := filepath.Dir(path); dir != "" && dir != "." {
		_ = os.MkdirAll(dir, 0o700)
	}
	_ = os.WriteFile(path, []byte(password), 0o600)
}
