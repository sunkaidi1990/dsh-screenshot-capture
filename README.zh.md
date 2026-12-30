# DSH 截图捕获与标注

一个 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件：在消息输入框里加一个**相机按钮**——框选屏幕区域、标注（矩形 / 箭头 / 椭圆 / 画笔 / 文字），然后作为附件放进输入框——**永远不自动发送**。

![相机按钮、草稿附件栏和带标注工具的标记窗口](docs/preview.svg)

[English](README.md) | 简体中文

## 功能

- **框选区域**：Windows 上是全屏选区层（冻结桌面画面，拖动选择）
- **应用内标注层**：所有端通用，矩形 / 箭头 / 椭圆 / 自由画笔 / 文字；支持撤销、清空，Esc 取消，Ctrl/⌘+Z 撤销
- **先附件、后发送**：标注好的图片进入输入框附件栏，由你补完文字后自己决定何时发送
- **整屏截图**：随时输入 `/screenshot full`
- **隐私**：截图完全在本机完成（Windows 用 PowerShell，macOS 用 `screencapture`），图片不经过任何第三方服务器

## 平台支持

| 客户端 | 区域截取 | 标注层 |
|---|---|---|
| Windows 桌面版 | 全屏选区层（PowerShell + .NET） | Windows 选区层**和应用内**标注层 |
| macOS 桌面版 | 系统选区界面（`screencapture -i`） | 应用内标注层 |
| 浏览器 / Web 端 | 系统屏幕选择器（getDisplayMedia） | 应用内标注层 |

> **macOS 首次使用**：在 系统设置 → 隐私与安全性 → 屏幕录制 中授权 DeepSeek Harness，然后**完全退出并重新打开**应用。

## 安装

1. 下载或克隆本仓库（或最新的发布压缩包）
2. 在 DeepSeek Harness 中以**本地 bundle** 方式安装：
   - 对助手说：「帮我安装这个插件：`<本文件夹的完整路径>`」
   - 或用 **设置 → 插件 → 安装本地 bundle**，选中本文件夹
3. 确认 `screenshot-capture` 处于启用状态。若相机按钮没出现，把插件禁用再启用一次（或重启应用）。

> **从 1.0.0 升级**：先在 设置 → 插件 里卸载旧的 `screenshot-capture`，再安装本版本；否则会提示 bundle 已存在或被占用。

更详细的说明：[docs/INSTALL.zh.md](docs/INSTALL.zh.md) · [docs/INSTALL.en.md](docs/INSTALL.en.md)

## 使用

1. 点击输入框工具行的**相机按钮**
2. 选择区域（Windows：在变暗的遮罩上拖动框选；选区层自带标注工具）
3. 需要的话在**标记截图窗口**里标注，然后点「加入输入框」
4. 图片出现在输入框附件栏——补上文字，由你自己点发送

**Windows 选区层快捷键**：`R` 矩形 · `A` 箭头 · `E` 椭圆 · `P` 画笔 · `T` 文字 · `Esc`/右键取消 · `Enter` 确认
**应用内标注层快捷键**：`Esc` 取消 · `Ctrl/⌘+Z` 撤销

## 实现原理

- **Host 半边**（`index.js`）：注册 `/screenshot` 命令。Windows 截取虚拟屏幕并弹出带标注的 WinForms 选区层；macOS 调用系统 `screencapture`。生成的 PNG 写入会话工作区，并把路径返回给前端。
- **Client 半边**（`client.js`）：桌面端由相机按钮触发该命令，浏览器端则使用 `getDisplayMedia`；随后通过 `workspaceFiles.readBytes` 把字节读回，打开标注弹窗，最终经 `conversation.createDrafts` + `inputActions.addAttachments` 挂到输入框草稿上。
- 中转用的临时文件（`dsh-screenshot-*.png`）会在截图 60 秒后自动删除。

## 仓库结构

```
.
├── index.js              # Host 半边：/screenshot 命令、各平台截屏实现
├── client.js             # Client 半边：相机按钮、应用内标注层、附件挂载
├── package.json          # bundle 清单与客户端依赖注入声明
├── cordis.patch.yml      # bundle 的 Cordis 补丁配置
├── icon.svg              # 插件图标
├── locale/               # 插件详情页文案（中英）
└── docs/                 # 安装说明、插件详情、预览图
```

## 许可证

[MIT](LICENSE)
