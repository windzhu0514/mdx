## Mora 0.2.0

### 新增与改进

- 中英文双语界面（墨笺 / Mora），首次跟随系统语言并支持在偏好设置中切换。
- 文件类型打开方式注册、单实例接收与系统多文件打开；工作区侧栏支持新建文件/文件夹、重命名、移动（同步处理 Markdown 外置资源）与移入系统回收站。
- 内置会议记录、技术笔记、日报、项目计划模板，支持新建 MDX 或 Markdown 笔记。
- 全文中文排版、清理行尾空白与合并多余空白行，保护 frontmatter、代码、公式与链接。
- 历史版本只读预览与差异对比、工作区查找上下文高亮与三视图点击定位、可选停笔 5 秒自动保存原文件。
- 本地 Agent / MCP 增强（工作区列表、大纲/章节/选区读取及章节修改建议审阅），控制台命令行程序更名为 `mora-cli`（Windows 为 `mora-cli.exe`）。
- 顶部菜单支持鼠标悬停展开与切换，「关于 → 检查更新」右侧显示当前版本号。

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
