# DSH Screenshot Capture

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that adds a **camera button** to the message composer: capture a screen region, mark it up (rectangle, arrow, ellipse, pen, text), and drop it into the composer as a draft attachment — never sent automatically.

![Camera button, draft attachment and mark-up window](docs/preview.svg)

English | [简体中文](README.zh.md)

## Features

- **Region capture** with a full-screen selection overlay on Windows (frozen desktop frame, drag to select)
- **In-app mark-up layer** shared by every client: rectangle, arrow, ellipse, freehand pen, text; undo, clear, Esc to cancel, Ctrl/⌘+Z to undo
- **Attachment-first flow**: the marked-up image lands in the composer's attachment rail; you add your own text and send when ready
- **Whole-screen capture** on demand: `/screenshot full`
- **Privacy**: captures run entirely on your machine (PowerShell on Windows, `screencapture` on macOS); images never pass through third-party servers

## Platform support

| Client | Region capture | Mark-up layer |
|---|---|---|
| Windows desktop app | Full-screen overlay (PowerShell + .NET) | Windows overlay **and** in-app layer |
| macOS desktop app | System picker (`screencapture -i`) | In-app layer |
| Browser / web UI | System screen picker (getDisplayMedia) | In-app layer |

> macOS first run: grant DeepSeek Harness the **Screen Recording** permission (System Settings → Privacy & Security → Screen Recording), then fully quit and reopen the app.

## Install

1. Download or clone this repository (or the latest release archive)
2. Install it as a **local bundle** in DeepSeek Harness:
   - ask the assistant: *"install this plugin: `<path to this folder>`"*
   - or use **Settings → Plugins → install local bundle** and pick this folder
3. Confirm `screenshot-capture` is enabled. If the camera button does not appear, disable then re-enable the plugin (or restart the app).

**Upgrading from 1.0.0:** uninstall the old `screenshot-capture` under Settings → Plugins first, then install this version; otherwise the installer reports the bundle as already installed.

Detailed instructions (Chinese): [docs/INSTALL.zh.md](docs/INSTALL.zh.md) · (English): [docs/INSTALL.en.md](docs/INSTALL.en.md)

## Use

1. Click the **camera button** in the composer toolbar
2. Select the region (on Windows: drag a rectangle on the dimmed overlay; the overlay also has its own annotation tools)
3. Mark the shot up in the **mark-up window** if you want, then click **Add to draft**
4. The image appears in the composer's attachment rail — add text and press send yourself

Shortcuts (Windows overlay): `R` rectangle · `A` arrow · `E` ellipse · `P` pen · `T` text · `Esc`/right-click cancel · `Enter` accept.
Shortcuts (in-app layer): `Esc` cancel · `Ctrl/⌘+Z` undo.

## How it works

- **Host half** (`index.js`): registers the `/screenshot` command. Windows captures the virtual screen and shows a WinForms selector with an annotation overlay; macOS shells out to `screencapture`. The PNG is written into the session workspace and its path is returned.
- **Client half** (`client.js`): the camera button runs the command on desktop, or uses `getDisplayMedia` in a browser, then reads the bytes back (`workspaceFiles.readBytes`), opens the mark-up dialog, and attaches the result to the composer draft via `conversation.createDrafts` + `inputActions.addAttachments`.
- The temporary workspace file (`dsh-screenshot-*.png`) is deleted 60 seconds after capture.

## Repository layout

```
.
├── index.js              # Host half: the /screenshot command and the per-platform capture
├── client.js             # Client half: camera button, in-app mark-up layer, attachment wiring
├── package.json          # Bundle manifest and client dependency injection
├── cordis.patch.yml      # Cordis patch configuration for the bundle
├── icon.svg              # Plugin icon
├── locale/               # Plugin detail-page copy (zh/en)
└── docs/                 # Install guides, plugin detail, preview art
```

## License

[MIT](LICENSE)