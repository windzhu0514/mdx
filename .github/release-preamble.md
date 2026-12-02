## Mora 0.2.1

### 改进与修复

- 更新弹窗支持安全渲染 Markdown 格式的版本说明（标题、列表、代码块、行内代码、加粗、斜体、引用与分隔线），原始 HTML 仍按纯文本转义显示。
- 精简更新弹窗顶部品牌标题为「墨笺」（英文界面为 Mora）并放大字号，提升层次清晰度。

### 使用与范围说明

- 支持标准 Markdown（`.md` / `.markdown`）与单文件 Mora MDX（`.mdx`）；这里的 MDX 是 Mora MDXNote 格式，与 Markdown + JSX 无关。
- Markdown 资源存于外部目录，分享时需要一起携带；内置历史及包内附件管理适用于 MDX，Markdown 外置文件在文件夹中管理。
- 源码采用 MIT；第三方依赖与内嵌字体的独立许可证随安装包提供。
- Windows 未配置 Authenticode，可能显示未知发布者；macOS 使用 ad-hoc 签名，未配置 Developer ID 与公证。本地验收以 Windows x64 为主。

## 下载与安装

- Windows x64：下载 `x64-setup.exe`（推荐）或 `x64_zh-CN.msi`。
- macOS Apple Silicon：下载 `aarch64.dmg`；Intel：下载 `x64.dmg`。
- Linux x64：下载 `.AppImage` 或 `.deb`。

### macOS 首次启动

将 `Mora.app` 拖入“应用程序”后，如被阻止，前往“系统设置 → 隐私与安全性 → 仍要打开”。仍提示损坏时，可在终端执行：

```bash
xattr -dr com.apple.quarantine "/Applications/Mora.app"
```
