# 时间计算器 3.1.16

[打开网页版](https://bijiuliu.github.io/time-calculator/)

支持时间差、时间推算、日期差和日期推算。点击结果切换显示方式，长按保存切换自动保存。记录和偏好保存在当前设备。

开启实时保存后，停止输入 2 秒才写入有效结果。切换计算模式、查看记录或进入后台时会尝试立即保存。手动保存和复制不受延迟影响。

## 网页发布

网页版和 Android 共用 `web/` 下的界面和计算代码。可以直接打开 `web/index.html` 预览，PWA 离线功能需要 HTTPS 或 localhost。

将网页改动推送到 `main` 后，GitHub Actions 运行核心测试，通过后仅将 `web/` 部署至 GitHub Pages。Android 在本地构建和签名。

## 日常维护

- 调整界面用 web/css/style.css，计算和交互用 web/js。
- 安卓原生功能在 android/app/src/main/java。打包时 Gradle 自动从 web 收集页面、样式和脚本，移除标有 web-only 的行，并插入 android/app/offline-policy.html。不要编辑 build 下的生成文件。
- 发布新版本时改 web/sw.js 顶部的 APP_VERSION，再递增 android/app/build.gradle 的 versionCode。包名和签名保持不变。
- 网页和安卓各自存储数据。换本地文件路径预览时，浏览器可能显示独立记录。

## 本机验证

确保 Node.js 可加载 Playwright 且本机已安装 Edge。在本目录打开 PowerShell 7，依次运行以下命令。正式构建只生成本地 APK，不安装、不上传。

```powershell
$env:BROWSER_CHANNEL="msedge"
./scripts/test.ps1
./scripts/build_release.ps1
./scripts/test.ps1 -Apk
```

第一步测网页，第二步生成并验签 apk 目录中的安装包，第三步解包核对共享源码并测试实际打包资源。日志在 reports 下。浏览器测试用 Node.js、Playwright 和 Edge，原生接口使用模拟测试。

## 本机构建目录

在统一工程旁保留同级目录 `time-calculator-local`。两个目录可以一起移动。工程默认按相对路径查找工具，不需要任何历史版本目录。

| 目录 | 用途 |
| --- | --- |
| tools | JDK 17、Gradle 8.7、Android SDK 35 和 ADB |
| private | 正式签名文件与凭据，仅本地使用 |
| gradle-home | Gradle 用户目录，离线依赖位于 caches/modules-2 |
| project-cache、android-home | 本机项目缓存和 Android 工具状态 |

使用 PowerShell 7、Node.js 和 Python 3。执行 `./scripts/build_release.ps1 -Rebuild` 可强制离线重跑构建任务并跳过构建结果缓存。保留 gradle-home 中的依赖包。构建会核对证书指纹，通过后才将安装包复制到 apk 目录。

如需单独移动构建目录，可在本机 local.paths.json 中设置 home 字段为新路径。相对路径以统一工程为基准。未配置时默认使用 ../time-calculator-local。

只将 time-calculator-unified 的源码纳入版本管理。不要上传 time-calculator-local。请单独安全备份 private 中的签名文件和凭据，并保持访问权限受限。
