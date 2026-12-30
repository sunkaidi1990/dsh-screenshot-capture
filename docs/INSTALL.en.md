# Installation (screenshot-capture bundle)

## Requirements

- DeepSeek Harness **desktop app** (Electron), a 0.4.x-era release
- **Windows**: the region selector and annotation overlay use built-in PowerShell + .NET Framework
- **macOS**: uses the built-in interactive `screencapture` region picker, then opens the in-app **mark-up layer**. Grant DeepSeek Harness the Screen Recording permission (System Settings → Privacy & Security → Screen Recording) on first use, then fully quit and reopen the app
- Browser/web clients also work: they use the built-in screen picker (getDisplayMedia) and the same in-app mark-up layer

## Install

1. Unzip this archive anywhere (avoid special characters in the path)
2. Install the local bundle in DeepSeek Harness, either:
   - ask the assistant: "install this plugin: <full path to the unzipped folder>"
   - or use the local-bundle install entry under Settings → Plugins and pick the folder
3. Confirm `screenshot-capture` is enabled (disable then re-enable it, or restart the app, if the camera button does not appear)

> Upgrading: if you already installed the older build (1.0.0), uninstall `screenshot-capture` under
> Settings → Plugins first, then install this package; otherwise the installer reports the bundle
> as already installed or still in use.

## Use

- Click the **camera button** in the composer toolbar
  - **Windows**: the screen dims → drag a rectangle → release to enter annotation mode (rectangle, arrow, ellipse, pen, text; undo supported) → click Confirm or press Enter
  - **macOS**: the system's native crosshair region picker → drag a rectangle → press Return to capture → the **Mark up screenshot** window opens; annotate, then click Add to draft
- Mark-up layer (macOS and browser): rectangle, arrow, ellipse, pen and text tools, plus undo and clear. The text tool needs its text typed into the field first, then a click on the image places it
- The image lands in the **composer attachment area**; add text and send it yourself (it is never sent automatically)
- Esc or right-click cancels (on macOS, Esc in the system picker); run `/screenshot full` for the whole screen
- Mark-up shortcuts: Esc cancels, Ctrl/⌘+Z undoes; the Windows fullscreen overlay adds R rectangle, A arrow, E ellipse, P pen, T text

## Notes

- Captured images are written temporarily into the session workspace (`dsh-screenshot-*.png`) and deleted after 60 seconds; the file is only a hand-off for the client to read the bytes
- On desktop, capture runs locally through the operating system's own tools; screenshots never leave your machine through third-party servers
- On macOS, DeepSeek Harness needs the Screen Recording permission; without it `screencapture` fails with `could not create image from display`
