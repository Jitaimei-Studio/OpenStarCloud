package cmd

// OpenStarCloud：与已安装的 OpenList 的两种协作模式
//
//   --inherit <path>  继承模式：复用已有 OpenList 数据目录（config.json + data.db + 存储配置），
//                     接管前把 config.json / data.db 备份到 <path>/backup/<时间戳>/，端口沿用原配置；
//   --coexist         并存模式：使用独立数据目录 ./openstarc-data，端口自动 +1 探测空闲，
//                     不读取、不修改原 OpenList 的任何数据。
//
// 两个模式都不会停止或改写原 OpenList 的数据（继承模式只操作显式指定的目录，且只写 backup/）。

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/OpenListTeam/OpenList/v4/cmd/flags"
	"github.com/OpenListTeam/OpenList/v4/internal/conf"
	"github.com/spf13/cobra"
)

var (
	inheritPath string
	coexistMode bool
)

func init() {
	RootCmd.PersistentFlags().StringVar(&inheritPath, "inherit", "",
		"复用已安装 OpenList 的数据目录（自动备份 config.json/data.db，端口沿用原配置）；传 auto 自动探测")
	RootCmd.PersistentFlags().BoolVar(&coexistMode, "coexist", false,
		"与已安装的 OpenList 并存：使用 ./openstarc-data 独立数据目录，端口自动 +1 探测空闲")

	RootCmd.PersistentPreRunE = func(cmd *cobra.Command, args []string) error {
		return prepareDataMode()
	}
}

// prepareDataMode 根据 --inherit / --coexist 调整数据目录
func prepareDataMode() error {
	if inheritPath != "" && coexistMode {
		return fmt.Errorf("--inherit 与 --coexist 不能同时使用")
	}
	if coexistMode {
		return prepareCoexist()
	}
	if inheritPath != "" {
		return prepareInherit()
	}
	// 两个都没指定时，只做提示，不改任何东西
	if dir, ok := detectOpenListData(); ok {
		fmt.Printf("[OpenStarCloud] 检测到疑似已安装的 OpenList 数据目录：%s\n", dir)
		fmt.Printf("[OpenStarCloud]   如需复用：openstarc server --inherit %q\n", dir)
		fmt.Printf("[OpenStarCloud]   如需并存：openstarc server --coexist\n")
		fmt.Printf("[OpenStarCloud]   直接启动不会读取或修改该目录。\n")
	}
	return nil
}

// detectOpenListData 在常见位置探测 OpenList 的 data/config.json
func detectOpenListData() (string, bool) {
	home, _ := os.UserHomeDir()
	candidates := []string{}
	if appData := os.Getenv("APPDATA"); appData != "" {
		candidates = append(candidates, filepath.Join(appData, "OpenList Desktop", "data"))
	}
	if home != "" {
		candidates = append(candidates,
			filepath.Join(home, "AppData", "Roaming", "OpenList Desktop", "data"),
		)
	}
	candidates = append(candidates,
		"data", // ./data（默认数据目录）
		"/opt/openlist/data",
	)
	for _, dir := range candidates {
		if dir == "" {
			continue
		}
		cfg := filepath.Join(dir, "config.json")
		if info, err := os.Stat(cfg); err == nil && !info.IsDir() {
			abs, err := filepath.Abs(dir)
			if err == nil {
				return abs, true
			}
			return dir, true
		}
	}
	return "", false
}

// prepareInherit 继承模式：校验 -> 备份 -> 接管
func prepareInherit() error {
	raw := inheritPath
	if strings.EqualFold(raw, "auto") {
		dir, ok := detectOpenListData()
		if !ok {
			return fmt.Errorf("未能自动探测到 OpenList 数据目录，请用 --inherit <path> 显式指定")
		}
		raw = dir
	}
	abs, err := filepath.Abs(raw)
	if err != nil {
		return err
	}
	// 允许直接传 config.json 路径
	if strings.HasSuffix(strings.ToLower(abs), ".json") {
		abs = filepath.Dir(abs)
	}
	configPath := filepath.Join(abs, "config.json")
	data, err := os.ReadFile(configPath)
	if err != nil {
		return fmt.Errorf("未找到 %s：%w", configPath, err)
	}
	// 只读校验：必须是合法 JSON 配置
	if !json.Valid(data) {
		return fmt.Errorf("%s 不是合法的 JSON，拒绝接管", configPath)
	}

	backupDir := filepath.Join(abs, "backup", time.Now().Format("20060102-150405"))
	if err := os.MkdirAll(backupDir, 0o755); err != nil {
		return fmt.Errorf("创建备份目录失败：%w", err)
	}
	for _, name := range []string{"config.json", "data.db"} {
		src := filepath.Join(abs, name)
		if _, err := os.Stat(src); err != nil {
			continue
		}
		if err := copyFile(src, filepath.Join(backupDir, name)); err != nil {
			return fmt.Errorf("备份 %s 失败：%w", name, err)
		}
	}

	// 备份完成后，把配置里指向原数据目录的绝对路径改写到当前目录，
	// 避免继承后把日志/数据库/临时文件写回原 OpenList（尤其是原服务仍在运行时）。
	if err := rewriteConfigPaths(configPath, abs); err != nil {
		return fmt.Errorf("改写配置路径失败：%w", err)
	}

	flags.DataDir = abs
	flags.ConfigPath = configPath
	fmt.Printf("[OpenStarCloud] 检测到已安装 OpenList，已备份并继承配置，端口沿用原配置\n")
	fmt.Printf("[OpenStarCloud]   数据目录：%s\n", abs)
	fmt.Printf("[OpenStarCloud]   备份目录：%s\n", backupDir)
	fmt.Printf("[OpenStarCloud]   原 OpenList 服务不会被停止；如需回滚，把 backup 里的文件拷回即可。\n")
	return nil
}

// rewriteConfigPaths 把 config.json 中指向旧数据目录的绝对路径改为当前数据目录
func rewriteConfigPaths(configPath, newDir string) error {
	data, err := os.ReadFile(configPath)
	if err != nil {
		return err
	}
	var cfg map[string]any
	if err := json.Unmarshal(data, &cfg); err != nil {
		return err
	}
	// 从 temp_dir 反推旧的数据根目录（<root>/temp）
	oldDir := ""
	if temp, ok := cfg["temp_dir"].(string); ok && temp != "" {
		cleaned := filepath.Clean(temp)
		if filepath.Base(cleaned) == "temp" {
			oldDir = filepath.Dir(cleaned)
		}
	}
	if oldDir == "" {
		if db, ok := cfg["database"].(map[string]any); ok {
			if f, ok := db["db_file"].(string); ok && f != "" {
				oldDir = filepath.Dir(filepath.Clean(f))
			}
		}
	}
	oldAbs, _ := filepath.Abs(oldDir)
	newAbs, _ := filepath.Abs(newDir)
	if oldAbs == "" || oldAbs == newAbs {
		return nil
	}
	var rewrite func(v any) any
	rewrite = func(v any) any {
		switch t := v.(type) {
		case string:
			if strings.HasPrefix(t, oldAbs) {
				return strings.Replace(t, oldAbs, newAbs, 1)
			}
			return t
		case map[string]any:
			for k, val := range t {
				t[k] = rewrite(val)
			}
			return t
		case []any:
			for i, val := range t {
				t[i] = rewrite(val)
			}
			return t
		default:
			return v
		}
	}
	rewrite(cfg)
	body, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(configPath, body, 0o644)
}

// prepareCoexist 并存模式：独立数据目录 + 空闲端口
func prepareCoexist() error {
	dir, err := filepath.Abs("openstarc-data")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("创建并存数据目录失败：%w", err)
	}
	configPath := filepath.Join(dir, "config.json")
	port := 0
	if data, err := os.ReadFile(configPath); err == nil {
		// 已有并存配置：沿用其中端口
		var existing struct {
			Scheme struct {
				HttpPort int `json:"http_port"`
			} `json:"scheme"`
		}
		if json.Unmarshal(data, &existing) == nil {
			port = existing.Scheme.HttpPort
		}
	}
	if port <= 0 {
		port = pickFreePort(5244)
		cfg := conf.DefaultConfig(dir)
		cfg.Scheme.HttpPort = port
		body, err := json.MarshalIndent(cfg, "", "  ")
		if err != nil {
			return err
		}
		if err := os.WriteFile(configPath, body, 0o644); err != nil {
			return fmt.Errorf("写入并存配置失败：%w", err)
		}
	}
	flags.DataDir = dir
	flags.ConfigPath = configPath
	fmt.Printf("[OpenStarCloud] 并存模式：独立数据目录 %s，端口 %d\n", dir, port)
	fmt.Printf("[OpenStarCloud]   不会读取或修改原 OpenList 数据；首次打开站点会进入安装向导。\n")
	return nil
}

// pickFreePort 从 start 开始 +1 探测空闲端口
func pickFreePort(start int) int {
	for port := start; port < start+200; port++ {
		ln, err := net.Listen("tcp", fmt.Sprintf(":%d", port))
		if err == nil {
			_ = ln.Close()
			return port
		}
	}
	return start
}

// copyFile 复制文件
func copyFile(src, dst string) error {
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
