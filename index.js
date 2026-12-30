/**
 * Host half of the screenshot-capture bundle.
 *
 * Browser clients capture through `getDisplayMedia` and attach the frame to the
 * draft. The embedded desktop shell denies that API from its main process, so
 * the desktop client calls the `screenshot` command below instead.
 *
 * On Windows, `/screenshot` opens a full-screen selector over a frozen desktop
 * frame; after dragging a rectangle the user can draw rectangles, arrows,
 * ellipses, freehand strokes and text, then press Enter (or click 确认) to
 * accept it. On macOS the built-in `screencapture -i` picker provides the
 * region selection instead (no annotation overlay); `/screenshot full` captures
 * the whole screen on both platforms.
 *
 * The Host stores the PNG inside the Session's workspace and answers with its
 * path; the browser reads those bytes back and attaches them to the draft, so
 * nothing reaches the model until the user sends it.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
/** PowerShell capture of the whole virtual screen as base64 PNG on stdout. */
const CAPTURE_SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName System.Drawing',
  '$bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen',
  '$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height',
  '$g = [System.Drawing.Graphics]::FromImage($bmp)',
  '$g.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bounds.Size)',
  '$ms = New-Object System.IO.MemoryStream',
  '$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)',
  '[Convert]::ToBase64String($ms.ToArray())',
  '$g.Dispose(); $bmp.Dispose(); $ms.Dispose()',
].join('\n');

/** Full-screen region selector with post-selection annotation tools. */
const REGION_SCRIPT = String.raw`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$cs = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Windows.Forms;
using System.Runtime.InteropServices;

public static class DshRegionSnipper {
  [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] private static extern int SetCursor(IntPtr handle);

  private enum Tool { Rect, Arrow, Ellipse, Pen, Text }

  private sealed class Shape {
    public Tool Kind;
    public List<Point> Points = new List<Point>();
    public string Text = "";
  }

  private sealed class Selector : Form {
    private readonly Bitmap screen;
    private Phase phase = Phase.Selecting;
    private Tool tool = Tool.Rect;
    private bool drawing;
    private Point start;
    private Rectangle selection;
    private Shape current;
    private readonly List<Shape> shapes = new List<Shape>();
    private readonly string[] labels = { "矩形", "箭头", "椭圆", "画笔", "文字", "撤销", "确认", "取消" };
    private List<Rectangle> buttonRects = new List<Rectangle>();
    public bool Accepted;
    public Rectangle Selection { get { return selection; } }
    public List<Shape> Shapes { get { return shapes; } }

    private enum Phase { Selecting, Annotating }

    public Selector(Bitmap shot, Rectangle bounds) {
      screen = shot;
      FormBorderStyle = FormBorderStyle.None;
      StartPosition = FormStartPosition.Manual;
      Bounds = bounds;
      TopMost = true;
      ShowInTaskbar = false;
      KeyPreview = true;
      Cursor = Cursors.Cross;
      DoubleBuffered = true;
      BackColor = Color.Black;
    }

    /** Hide the system pointer; the red crosshair is the only pointer. */
    private void HidePointer() {
      try { SetCursor(IntPtr.Zero); } catch { /* keep the system pointer */ }
    }

    /** Pointer position the red crosshair follows. */
    private Point pointer = new Point(-100, -100);

    protected override void OnShown(EventArgs e) {
      base.OnShown(e);
      Activate();
      Focus();
    }

    /** Toolbar metrics: bigger font and buttons so they are easy to hit. */
    private const int ToolbarFontPx = 20;
    private const int ToolbarHeight = 48;

    private void LayoutToolbar(Graphics g) {
      buttonRects = new List<Rectangle>();
      using (var font = new Font("Microsoft YaHei UI", ToolbarFontPx, FontStyle.Regular, GraphicsUnit.Pixel)) {
        int[] widths = new int[labels.Length];
        int total = 0;
        for (int i = 0; i < labels.Length; i++) {
          widths[i] = TextRenderer.MeasureText(g, labels[i], font).Width + 26;
          total += widths[i] + 8;
        }
        total -= 8;
        int x = selection.Right - total;
        if (x + total > ClientSize.Width - 8) x = ClientSize.Width - total - 8;
        if (x < 8) x = 8;
        int y = selection.Bottom + 10;
        if (y + ToolbarHeight + 6 > ClientSize.Height) y = selection.Top - ToolbarHeight - 16;
        if (y < 8) y = 8;
        int cx = x;
        for (int i = 0; i < labels.Length; i++) {
          buttonRects.Add(new Rectangle(cx, y, widths[i], ToolbarHeight));
          cx += widths[i] + 8;
        }
      }
    }

    private void DrawToolbar(Graphics g) {
      LayoutToolbar(g);
      using (var font = new Font("Microsoft YaHei UI", ToolbarFontPx, FontStyle.Regular, GraphicsUnit.Pixel)) {
        for (int i = 0; i < labels.Length; i++) {
          var r = buttonRects[i];
          bool active = i < 5 && (int)tool == i;
          using (var bg = new SolidBrush(active ? Color.FromArgb(255, 36, 123, 191) : Color.FromArgb(235, 30, 32, 38))) {
            g.FillRectangle(bg, r);
          }
          using (var edge = new Pen(Color.FromArgb(90, 255, 255, 255), 1)) {
            g.DrawRectangle(edge, r);
          }
          TextRenderer.DrawText(g, labels[i], font, r, Color.White,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
        }
      }
    }

    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics;
      g.DrawImage(screen, 0, 0, screen.Width, screen.Height);
      using (var dim = new SolidBrush(Color.FromArgb(120, 0, 0, 0))) {
        g.FillRectangle(dim, ClientRectangle);
      }
      if (selection.Width > 0 && selection.Height > 0) {
        g.DrawImage(screen, selection, selection, GraphicsUnit.Pixel);
        using (var pen = new Pen(Color.FromArgb(255, 36, 123, 191), 2)) {
          g.DrawRectangle(pen, selection);
        }
        if (phase == Phase.Annotating) {
          foreach (Shape s in shapes) DrawShape(g, s);
          if (drawing && current != null) DrawShape(g, current);
          DrawToolbar(g);
        }
      }
      if (phase == Phase.Selecting) {
        using (var font = new Font("Microsoft YaHei UI", 14, FontStyle.Regular, GraphicsUnit.Pixel)) {
          string hint = "按住左键拖动选择区域；Esc 或右键取消";
          var size = TextRenderer.MeasureText(g, hint, font);
          var box = new Rectangle((ClientSize.Width - size.Width) / 2 - 10, 16, size.Width + 20, size.Height + 8);
          using (var bg = new SolidBrush(Color.FromArgb(210, 30, 32, 38))) g.FillRectangle(bg, box);
          TextRenderer.DrawText(g, hint, font, box, Color.White,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
        }
      }
      if (pointer.X >= 0 && pointer.Y >= 0) {
        using (var pen = new Pen(Color.Red, 2)) {
          g.DrawLine(pen, pointer.X - 12, pointer.Y, pointer.X + 12, pointer.Y);
          g.DrawLine(pen, pointer.X, pointer.Y - 12, pointer.X, pointer.Y + 12);
        }
      }
    }

    private Point Clamp(Point p) {
      int r = selection.Right - 1;
      int b = selection.Bottom - 1;
      return new Point(Math.Max(selection.Left, Math.Min(r, p.X)), Math.Max(selection.Top, Math.Min(b, p.Y)));
    }

    protected override void OnMouseDown(MouseEventArgs e) {
      HidePointer();
      if (e.Button == MouseButtons.Right) { Cancel(); return; }
      if (phase == Phase.Selecting) {
        if (e.Button != MouseButtons.Left) return;
        start = e.Location;
        selection = new Rectangle(start, Size.Empty);
        drawing = true;
        Invalidate();
        return;
      }
      if (e.Button != MouseButtons.Left) return;
      using (var g = CreateGraphics()) LayoutToolbar(g);
      for (int i = 0; i < buttonRects.Count; i++) {
        if (!buttonRects[i].Contains(e.Location)) continue;
        if (i == 0) tool = Tool.Rect;
        else if (i == 1) tool = Tool.Arrow;
        else if (i == 2) tool = Tool.Ellipse;
        else if (i == 3) tool = Tool.Pen;
        else if (i == 4) tool = Tool.Text;
        else if (i == 5) { if (shapes.Count > 0) shapes.RemoveAt(shapes.Count - 1); }
        else if (i == 6) { Accepted = true; Close(); return; }
        else if (i == 7) { Cancel(); return; }
        Invalidate();
        return;
      }
      if (!selection.Contains(e.Location)) return;
      Point p = Clamp(e.Location);
      if (tool == Tool.Text) {
        string text = PromptText(p);
        if (!string.IsNullOrWhiteSpace(text)) {
          var shape = new Shape();
          shape.Kind = Tool.Text;
          shape.Points.Add(p);
          shape.Text = text;
          shapes.Add(shape);
          Invalidate();
        }
        return;
      }
      current = new Shape();
      current.Kind = tool;
      current.Points.Add(p);
      drawing = true;
      Invalidate();
    }

    protected override void OnMouseMove(MouseEventArgs e) {
      HidePointer();
      pointer = e.Location;
      if (!drawing) { Invalidate(); return; }
      if (phase == Phase.Selecting) {
        int x = e.X < start.X ? e.X : start.X;
        int y = e.Y < start.Y ? e.Y : start.Y;
        int w = Math.Abs(e.X - start.X);
        int h = Math.Abs(e.Y - start.Y);
        selection = new Rectangle(x, y, w, h);
        Invalidate();
        return;
      }
      if (current == null) return;
      Point p = Clamp(e.Location);
      if (current.Kind == Tool.Pen) current.Points.Add(p);
      else {
        if (current.Points.Count < 2) current.Points.Add(p);
        else current.Points[1] = p;
      }
      Invalidate();
    }

    protected override void OnMouseUp(MouseEventArgs e) {
      if (!drawing || e.Button != MouseButtons.Left) return;
      drawing = false;
      if (phase == Phase.Selecting) {
        if (selection.Width >= 4 && selection.Height >= 4) {
          phase = Phase.Annotating;
          tool = Tool.Rect;
          Invalidate();
        } else {
          selection = Rectangle.Empty;
          Invalidate();
        }
        return;
      }
      if (current == null) return;
      bool keep;
      if (current.Kind == Tool.Pen) keep = current.Points.Count >= 2;
      else {
        Point end = Clamp(e.Location);
        if (current.Points.Count < 2) current.Points.Add(end);
        else current.Points[1] = end;
        int dx = current.Points[1].X - current.Points[0].X;
        int dy = current.Points[1].Y - current.Points[0].Y;
        keep = Math.Abs(dx) + Math.Abs(dy) >= 3;
      }
      if (keep) shapes.Add(current);
      current = null;
      Invalidate();
    }

    protected override void OnKeyDown(KeyEventArgs e) {
      if (e.KeyCode == Keys.Escape) { Cancel(); return; }
      if (phase != Phase.Annotating) return;
      if (e.KeyCode == Keys.Enter) { Accepted = true; Close(); return; }
      if (e.KeyCode == Keys.Back || (e.KeyCode == Keys.Z && e.Control && !e.Alt)) {
        if (shapes.Count > 0) shapes.RemoveAt(shapes.Count - 1);
        Invalidate();
        return;
      }
      if (e.KeyCode == Keys.R) tool = Tool.Rect;
      else if (e.KeyCode == Keys.A) tool = Tool.Arrow;
      else if (e.KeyCode == Keys.E) tool = Tool.Ellipse;
      else if (e.KeyCode == Keys.P) tool = Tool.Pen;
      else if (e.KeyCode == Keys.T) tool = Tool.Text;
      else return;
      Invalidate();
    }

    private string PromptText(Point at) {
      using (var dlg = new Form()) {
        dlg.Text = "添加文字";
        dlg.FormBorderStyle = FormBorderStyle.FixedDialog;
        dlg.StartPosition = FormStartPosition.Manual;
        dlg.TopMost = true;
        dlg.ShowInTaskbar = false;
        dlg.MinimizeBox = false;
        dlg.MaximizeBox = false;
        var box = new TextBox();
        box.Width = 260;
        box.Location = new Point(12, 12);
        var ok = new Button();
        ok.Text = "确定";
        ok.Location = new Point(12, 44);
        ok.Width = 74;
        ok.DialogResult = DialogResult.OK;
        var cancel = new Button();
        cancel.Text = "取消";
        cancel.Location = new Point(94, 44);
        cancel.Width = 74;
        cancel.DialogResult = DialogResult.Cancel;
        dlg.Controls.Add(box);
        dlg.Controls.Add(ok);
        dlg.Controls.Add(cancel);
        dlg.AcceptButton = ok;
        dlg.CancelButton = cancel;
        dlg.ClientSize = new Size(284, 82);
        Point screenPt = this.PointToScreen(at);
        var vs = SystemInformation.VirtualScreen;
        int left = Math.Min(Math.Max(vs.Left + 10, screenPt.X - 20), vs.Right - 300);
        int top = Math.Min(Math.Max(vs.Top + 10, screenPt.Y - 20), vs.Bottom - 130);
        dlg.Location = new Point(left, top);
        dlg.ShowDialog(this);
        if (dlg.DialogResult == DialogResult.OK) return box.Text;
        return null;
      }
    }

    private void Cancel() {
      Accepted = false;
      Close();
    }

    private static void DrawArrow(Graphics g, Pen pen, Point a, Point b) {
      g.DrawLine(pen, a, b);
      double angle = Math.Atan2(b.Y - a.Y, b.X - a.X);
      int len = 12;
      for (int k = -1; k <= 1; k += 2) {
        double theta = angle + Math.PI + k * 0.5;
        Point head = new Point((int)Math.Round(b.X + len * Math.Cos(theta)), (int)Math.Round(b.Y + len * Math.Sin(theta)));
        g.DrawLine(pen, b, head);
      }
    }

    public static void DrawShape(Graphics g, Shape s) {
      var color = Color.FromArgb(255, 255, 40, 40);
      using (var pen = new Pen(color, 2.5f)) {
        pen.StartCap = LineCap.Round;
        pen.EndCap = LineCap.Round;
        pen.LineJoin = LineJoin.Round;
        if (s.Kind == Tool.Pen) {
          if (s.Points.Count >= 2) g.DrawLines(pen, s.Points.ToArray());
          return;
        }
        if (s.Kind == Tool.Text) {
          using (var font = new Font("Microsoft YaHei UI", 18, FontStyle.Bold, GraphicsUnit.Pixel)) {
            using (var brush = new SolidBrush(color)) {
              g.DrawString(s.Text, font, brush, s.Points[0].X + 4, s.Points[0].Y + 2);
            }
          }
          return;
        }
        if (s.Points.Count < 2) return;
        Point p0 = s.Points[0];
        Point p1 = s.Points[1];
        if (s.Kind == Tool.Rect) {
          int x = Math.Min(p0.X, p1.X);
          int y = Math.Min(p0.Y, p1.Y);
          int w = Math.Abs(p1.X - p0.X);
          int h = Math.Abs(p1.Y - p0.Y);
          g.DrawRectangle(pen, x, y, w, h);
        } else if (s.Kind == Tool.Ellipse) {
          int x = Math.Min(p0.X, p1.X);
          int y = Math.Min(p0.Y, p1.Y);
          int w = Math.Abs(p1.X - p0.X);
          int h = Math.Abs(p1.Y - p0.Y);
          g.DrawEllipse(pen, x, y, w, h);
        } else if (s.Kind == Tool.Arrow) {
          DrawArrow(g, pen, p0, p1);
        }
      }
    }
  }

  public static string Capture() {
    try { SetProcessDPIAware(); } catch { }
    var bounds = SystemInformation.VirtualScreen;
    using (var shot = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(shot)) {
        g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, CopyPixelOperation.SourceCopy);
      }
      using (var selector = new Selector(shot, bounds)) {
        selector.ShowDialog();
        if (!selector.Accepted) return "";
        Rectangle rect = selector.Selection;
        if (rect.Width < 1 || rect.Height < 1) return "";
        using (var crop = shot.Clone(rect, PixelFormat.Format32bppArgb)) {
          using (var g = Graphics.FromImage(crop)) {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TranslateTransform(-rect.X, -rect.Y);
            foreach (Shape s in selector.Shapes) Selector.DrawShape(g, s);
          }
          using (var ms = new MemoryStream()) {
            crop.Save(ms, ImageFormat.Png);
            return Convert.ToBase64String(ms.ToArray());
          }
        }
      }
    }
  }
}
'@
Add-Type -TypeDefinition $cs -ReferencedAssemblies System.Windows.Forms, System.Drawing
[DshRegionSnipper]::Capture()
`;

/** Run one PowerShell script and resolve its stdout. */
function powershell(script, args) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', ...args], {
      windowsHide: true, timeout: 180000, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8',
    }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(error.message + (stderr ? ': ' + String(stderr).slice(0, 300) : '')));
        return;
      }
      resolve(String(stdout));
    });
  });
}

/**
 * Capture the current desktop into PNG bytes.
 * @returns the PNG bytes and whether they already carry annotations.
 */
async function captureScreen() {
  if (process.platform === 'darwin') return { data: await macScreencapture(false), annotated: false };
  const stdout = await powershell(CAPTURE_SCRIPT, ['-Command', CAPTURE_SCRIPT]);
  const base64 = stdout.replace(/\s+/g, '');
  if (base64 === '') throw new Error('the capture produced no image');
  return { data: Buffer.from(base64, 'base64'), annotated: false };
}

/**
 * Show the region selector and return the annotated rectangle as PNG bytes.
 * @returns the cropped PNG bytes and whether the overlay already annotated
 * them, or null when the user cancels.
 */
async function captureRegion() {
  // The macOS system picker cannot draw on the shot, so the client opens its
  // own mark-up layer; the Windows overlay annotates before it returns.
  if (process.platform === 'darwin') return { data: await macScreencapture(true), annotated: false };
  const scriptPath = join(tmpdir(), 'dsh-region-snipper-' + process.pid + '-' + randomUUID() + '.ps1');
  writeFileSync(scriptPath, '\uFEFF' + REGION_SCRIPT, 'utf8');
  try {
    const stdout = await powershell(scriptPath, ['-ExecutionPolicy', 'Bypass', '-File', scriptPath]);
    const base64 = stdout.replace(/\s+/g, '');
    if (base64 === '') return null;
    return { data: Buffer.from(base64, 'base64'), annotated: true };
  } finally {
    try { unlinkSync(scriptPath); } catch { /* the temporary script is already gone */ }
  }
}

/**
 * macOS capture through the built-in `screencapture` tool. Region mode hands
 * the pick to the system's interactive crosshair; there is no annotation layer
 * on this platform.
 * @param interactive - whether the user selects the region with the system UI.
 * @returns the PNG bytes, or null when the user cancels.
 */
function macScreencapture(interactive) {
  return new Promise((resolve, reject) => {
    const target = join(tmpdir(), 'dsh-screencapture-' + process.pid + '-' + randomUUID() + '.png');
    const args = ['-x'];
    if (interactive) args.push('-i');
    args.push(target);
    execFile('screencapture', args, { timeout: 180000 }, (error, _stdout, stderr) => {
      let data = null;
      try { data = readFileSync(target); } catch { /* no file written: cancelled or denied */ }
      try { unlinkSync(target); } catch { /* nothing to clean up */ }
      if (data !== null) { resolve(data); return; }
      const text = String(stderr || '');
      if (error !== null) {
        const denied = /permission|screen recording|not allowed/i.test(text) ||
          /cannot|could not create image/i.test(String(error.message || '')) ||
          /could not create image from display/i.test(text);
        if (denied) {
          reject(new Error('macOS Screen Recording permission is required: grant it to DeepSeek Harness in System Settings → Privacy & Security → Screen Recording, then restart the app'));
          return;
        }
        // Escape during the interactive picker leaves no file but is not an error.
      }
      resolve(null);
    });
  });
}

/** Register the `/screenshot` human command for the lifetime of this plugin. */
export function apply(ctx) {
  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.commands.register({
      name: 'screenshot',
      description: 'Capture a screen region into the workspace for the browser to attach; Windows adds an annotation overlay, macOS uses the system region picker',
      input: { hint: '[full]' },
      handler: async ({ agent, rawInput }) => {
        try {
          const full = rawInput.trim().toLowerCase() === 'full';
          const capture = full ? await captureScreen() : await captureRegion();
          if (capture === null) return { kind: 'error', text: 'Screenshot cancelled' };
          const { data, annotated } = capture;
          const name = 'dsh-screenshot-' + Date.now() + '-' + randomUUID().slice(0, 8) + '.png';
          const path = join(workspaceRootOf(ctx, agent), name);
          writeFileSync(path, data);
          // The browser reads these bytes back immediately; the file is only a
          // hand-off, so it is removed once the client had its chance.
          const cleanup = setTimeout(() => {
            try { unlinkSync(path); } catch { /* the file is already gone */ }
          }, 60000);
          if (typeof cleanup.unref === 'function') cleanup.unref();
          // The marker tells the client whether the shot already carries the
          // overlay's annotations, so it only opens its own mark-up layer for
          // platforms whose picker cannot draw.
          return { kind: 'success', text: 'SCREENSHOT_READY ' + (annotated ? 'annotated ' : '') + path };
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          return { kind: 'error', text: 'Screenshot failed: ' + message };
        }
      },
    });
  });
}

/**
 * Resolve the workspace root the Session may write into and the browser may
 * read from.
 * @param ctx - Host context.
 * @param agent - the receiving agent.
 * @returns the absolute workspace directory.
 */
function workspaceRootOf(ctx, agent) {
  const session = ctx.get('sessions')?.get(agent.session.id);
  const policy = ctx.get('sandboxPolicy');
  if (session !== undefined && policy !== undefined) return policy.resolve({ session }).workspaceRoot;
  const working = ctx.get('workingDirectory');
  if (working !== undefined) return working.defaultDirectory;
  return process.cwd();
}
