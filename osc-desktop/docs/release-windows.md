# Windows 发布检查清单（必须执行）

每次发布 Windows 安装包（0.1.x）都必须同步更新 Windows 更新清单，否则旧客户端会一直显示“已是最新”。

## 1. 构建与记录

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
tools\InnoSetup\app\ISCC.exe installer\OpenStarCloud.iss
```

记录：

- `OpenStarCloud-Setup-<ver>.exe` 的字节数（size）和小写 SHA256（sha256）
- `OpenStarCloud.exe` 的 SHA256
- 版本号 / versionCode（如 0.1.5 = 105）

## 2. 上传安装包

复制到：

```
[release-root]\投稿到星辰网盘4.0\OpenStarCloud测试\desktop\OpenStarCloud-Setup-<ver>.exe
```

## 3. 取 Star 直链 sign

OpenList 的 `/api/fs/get` 返回文件 `sign`（路径签名；同名文件覆盖后 sign 不变）：

```http
POST https://star.jitaimei.top/api/fs/get
Content-Type: application/json; charset=utf-8

{"path":"/投稿到星辰网盘4.0/OpenStarCloud测试/desktop/OpenStarCloud-Setup-<ver>.exe","password":""}
```

`data.sign` 拼成：

```
https://star.jitaimei.top/p/<urlencoded path>/OpenStarCloud-Setup-<ver>.exe?sign=<sign>&v=<ver>-<sha8>
```

`&v=` 必须带，否则 CDN 可能命中旧占位/旧文件的 0 字节缓存。

## 4. 写 latest-win.json

路径：

```
[release-root]\投稿到星辰网盘4.0\OpenStarCloud测试\desktop\latest\latest-win.json
```

结构：

```json
{
  "version": "0.1.5",
  "versionCode": 105,
  "size": 131508487,
  "sha256": "da38e14f9cf4b76c10683436cc701b161843d5227bdde7ecf5c70bfc7b3c7f62",
  "downloadUrl": "https://star.jitaimei.top/p/.../OpenStarCloud-Setup-0.1.5.exe?sign=...&v=0.1.5-da38e1",
  "notes": ["...实际更新内容..."]
}
```

要求：

- JSON 的 `&` 用原始字符，不要 `\u0026`。
- `downloadUrl` 必须是 Star 签名直链，并带 `&v=<ver>-<sha8>`。
- `notes` 用该版本实际内容，不能复制上一版。
- 同步本地镜像：`[workspace]\osc_update\latest-win.json`。

## 5. 验证（缺一不可）

1. 清单公网 URL（带 `&v=0.1.4` 和 `&v=0.1.5` 各测一次）返回 200 且 `versionCode` 为新版本：

```text
https://star.jitaimei.top/p/.../desktop/latest/latest-win.json?sign=B5s...&v=0.1.4
```

> 旧客户端 0.1.4 的代码里写死了 `&v=0.1.4`；必须确认这个旧 URL 也返回新清单，否则 0.1.4 用户永远看不到更新。

2. 安装包直链 HEAD 返回 200，`Content-Length` = size。
3. 用**真实旧版本 exe**（如 0.1.4）跑一次：
   - 检查更新显示新版本；
   - 打开发布窗口能看到 notes / 大小 / 下载按钮；
   - 下载完成 SHA256 校验通过（或至少公网完整下载 SHA 匹配）。
4. 公网清单/安装包 URL 写进交付报告。

## 6. 本次 0.1.5 记录

- 清单：`latest-win.json` version 0.1.5 / versionCode 105 / size 131,508,487 / sha256 `da38e14f...`
- 安装包公网：
  `https://star.jitaimei.top/p/%E6.../desktop/OpenStarCloud-Setup-0.1.5.exe?sign=REDACTED&v=0.1.5-da38e1`
- 清单公网：
  `https://star.jitaimei.top/p/%E6.../desktop/latest/latest-win.json?sign=REDACTED&v=0.1.5`
- 旧客户端 URL `&v=0.1.4` 实测返回 0.1.5/105。
- 真实 0.1.4 exe 检查 → 0.1.5；公网下载 131,508,487 B，SHA256 校验通过。

## 7. 发布后检查

- G 盘 `latest/latest-win.json` 与 `osc_update/latest-win.json` 内容一致。
- `SHA256SUMS.txt` 包含 `latest-win.json`、新 setup、文档、截图。
- 不要把 0.1.5 安装包和 0.1.4 清单一起发布。
