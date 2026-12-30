/**
 * Browser half: a camera button in the composer tool row that captures one
 * frame of a screen or window the user picks and attaches it to the draft.
 */
window.__ModuleLoader__.load({
  id: '@local/screenshot-capture',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useState } = React;
    const NS = 'screenshotCapture';
    const DICTIONARIES = {
      en: {
        capture: 'Screenshot region',
        added: 'Screenshot added to the draft',
        cancelled: 'Capture cancelled',
        unsupported: 'This build cannot capture the screen',
        embedded: 'The desktop app blocks screen capture; use the browser Web UI, or take a system screenshot and drop it into the composer',
        sent: 'Screenshot sent to the conversation',
        refused: 'The composer refused the screenshot',
        failed: 'Capture failed',
        annotate: 'Mark up screenshot',
        toolRect: 'Rectangle',
        toolArrow: 'Arrow',
        toolEllipse: 'Ellipse',
        toolPen: 'Pen',
        toolText: 'Text',
        undo: 'Undo',
        clear: 'Clear',
        cancel: 'Cancel',
        confirm: 'Add to draft',
        textPlaceholder: 'Type text, then click the image',
        drawHint: 'Drag on the image to draw · Esc cancels · Ctrl/⌘+Z undoes',
        annotateFailed: 'Could not prepare the marked-up image',
      },
      zh: {
        capture: '截屏（框选区域）',
        added: '截图已加入输入框',
        cancelled: '已取消截图',
        unsupported: '当前版本不支持屏幕捕获',
        embedded: '桌面版拦截了屏幕捕获；请在浏览器版 Web 界面使用，或用系统截图后拖入输入框',
        sent: '截图已发送到对话',
        refused: '输入框拒绝了该截图',
        failed: '截图失败',
        annotate: '标记截图',
        toolRect: '矩形',
        toolArrow: '箭头',
        toolEllipse: '椭圆',
        toolPen: '画笔',
        toolText: '文字',
        undo: '撤销',
        clear: '清空',
        cancel: '取消',
        confirm: '加入输入框',
        textPlaceholder: '先输入文字，再点图片放置',
        drawHint: '在图片上拖动绘制 · Esc 取消 · Ctrl/⌘+Z 撤销',
        annotateFailed: '生成标记后的图片失败',
      },
    };
    /**
     * Whether this client runs inside the embedded desktop shell, whose main
     * process denies every display-media request.
     *
     * The desktop application serves its page from the `dsh-app:` scheme; the
     * browser Web UI is served over `http(s):`. The shell publishes no
     * `window.dshDesktop`-style marker, so the scheme is the signal.
     * @returns true in the desktop application.
     */
    function embeddedDesktop() {
      if (typeof window === 'undefined') return false;
      if (window.dshDesktop || window.dshPlatform || window.dsh) return true;
      try {
        return window.location.protocol === 'dsh-app:';
      } catch {
        return false;
      }
    }
    /** Error carrying the dictionary key that describes it. */
    function failure(code) {
      const error = new Error(code);
      error.code = code;
      return error;
    }
    /** Session selector used when the slot offers no Session hook. */
    const noSession = () => null;
    /**
     * Capture one frame of the screen or window the user picks.
     * @returns the captured frame as a PNG file.
     */
    async function captureFrame() {
      if (embeddedDesktop()) throw failure('embedded');
      const media = navigator.mediaDevices;
      if (!media || typeof media.getDisplayMedia !== 'function') throw failure('unsupported');
      let timer = null;
      let settled = false;
      const request = media.getDisplayMedia({ video: { displaySurface: 'window' }, audio: false });
      // A request that resolves after the timeout still owns live tracks.
      request.then((late) => {
        if (!settled) return;
        for (const lateTrack of late.getTracks()) {
          try { lateTrack.stop(); } catch { /* the track is already gone */ }
        }
      }).catch(() => { /* the raced rejection carries the failure */ });
      const stream = await Promise.race([
        request,
        new Promise((_, reject) => { timer = setTimeout(() => reject(failure('failed')), 20000); }),
      ]).finally(() => {
        settled = true;
        if (timer !== null) clearTimeout(timer);
      });
      try {
        const track = stream.getVideoTracks()[0];
        if (!track) throw failure('failed');
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(failure('failed')), 15000);
          const settle = () => { clearTimeout(timer); resolve(); };
          if (video.readyState >= 2) settle();
          else video.onloadeddata = settle;
          video.play().catch((error) => { clearTimeout(timer); reject(error); });
        });
        if (typeof video.requestVideoFrameCallback === 'function') {
          await new Promise((resolve) => { video.requestVideoFrameCallback(() => resolve()); });
        }
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) throw failure('failed');
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw failure('failed');
        context.drawImage(video, 0, 0, width, height);
        const blob = await new Promise((resolve, reject) => {
          canvas.toBlob((result) => {
            if (result) resolve(result);
            else reject(failure('failed'));
          }, 'image/png');
        });
        return new File([blob], 'screenshot-' + Date.now() + '.png', { type: 'image/png' });
      } finally {
        for (const streamTrack of stream.getTracks()) {
          try { streamTrack.stop(); } catch { /* the track is already gone */ }
        }
      }
    }
    /** Camera glyph drawn at the button's own size. */
    function CameraIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': true,
        style: { pointerEvents: 'none', display: 'block' },
      }, h('path', {
        d: 'M4 8h3l1.4-2h7.2L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round',
      }), h('circle', {
        cx: 12, cy: 13, r: 3.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
      }));
    }
    /**
     * Draw one annotation shape onto a 2D canvas context.
     * @param g - canvas 2D context.
     * @param shape - the shape record ({ kind, from, to, points?, text? }).
     * @param width - the picture's natural width, used for a proportional stroke.
     * @param height - the picture's natural height.
     */
    function drawAnnotationShape(g, shape, width, height) {
      const weight = Math.max(2, Math.round(Math.min(width, height) / 320));
      g.save();
      g.strokeStyle = '#ff3b30';
      g.fillStyle = '#ff3b30';
      g.lineWidth = weight;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      if (shape.kind === 'rect') {
        g.strokeRect(
          Math.min(shape.from.x, shape.to.x), Math.min(shape.from.y, shape.to.y),
          Math.abs(shape.to.x - shape.from.x), Math.abs(shape.to.y - shape.from.y),
        );
      } else if (shape.kind === 'ellipse') {
        const rx = Math.abs(shape.to.x - shape.from.x) / 2;
        const ry = Math.abs(shape.to.y - shape.from.y) / 2;
        g.beginPath();
        g.ellipse((shape.from.x + shape.to.x) / 2, (shape.from.y + shape.to.y) / 2, rx, ry, 0, 0, Math.PI * 2);
        g.stroke();
      } else if (shape.kind === 'arrow') {
        g.beginPath();
        g.moveTo(shape.from.x, shape.from.y);
        g.lineTo(shape.to.x, shape.to.y);
        g.stroke();
        const angle = Math.atan2(shape.to.y - shape.from.y, shape.to.x - shape.from.x);
        const len = Math.max(12, weight * 4);
        for (const k of [-1, 1]) {
          g.beginPath();
          g.moveTo(shape.to.x, shape.to.y);
          g.lineTo(
            shape.to.x + len * Math.cos(angle + Math.PI + k * 0.45),
            shape.to.y + len * Math.sin(angle + Math.PI + k * 0.45),
          );
          g.stroke();
        }
      } else if (shape.kind === 'pen') {
        const pts = shape.points || [];
        if (pts.length >= 2) {
          g.beginPath();
          g.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
          g.stroke();
        }
      } else if (shape.kind === 'text') {
        const fontSize = Math.max(16, Math.round(Math.min(width, height) / 36));
        g.font = '600 ' + fontSize + 'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        g.textBaseline = 'top';
        g.fillText(shape.text, shape.from.x + 4, shape.from.y + 2);
      }
      g.restore();
    }
    /**
     * Full-screen modal that lets the user mark up a captured screenshot.
     * @param props - shot ({ file, url }), translate, onConfirm(file), onCancel().
     */
    function AnnotationDialog(props) {
      const { shot, translate, onConfirm, onCancel } = props;
      const [size, setSize] = useState(null);
      const [shapes, setShapes] = useState([]);
      const [draft, setDraft] = useState(null);
      const [tool, setTool] = useState('rect');
      const [text, setText] = useState('');
      const [error, setError] = useState(null);
      const canvasRef = React.useRef(null);
      const imageRef = React.useRef(null);
      const dragRef = React.useRef(null);
      const drawingRef = React.useRef(false);

      React.useEffect(() => {
        const img = new Image();
        img.onload = () => {
          imageRef.current = img;
          setSize({ width: img.naturalWidth, height: img.naturalHeight });
        };
        img.onerror = () => setError(translate('failed'));
        img.src = shot.url;
        return () => { img.onload = null; img.onerror = null; };
      }, [shot.url]);

      React.useEffect(() => {
        const canvas = canvasRef.current;
        const img = imageRef.current;
        if (!canvas || !img || !size) return;
        const g = canvas.getContext('2d');
        if (!g) return;
        g.clearRect(0, 0, size.width, size.height);
        g.drawImage(img, 0, 0, size.width, size.height);
        for (const shape of shapes) drawAnnotationShape(g, shape, size.width, size.height);
        if (draft) drawAnnotationShape(g, draft, size.width, size.height);
      }, [shapes, draft, size]);

      const pointOf = (event) => {
        const rect = canvasRef.current.getBoundingClientRect();
        return {
          x: (event.clientX - rect.left) * (size.width / Math.max(1, rect.width)),
          y: (event.clientY - rect.top) * (size.height / Math.max(1, rect.height)),
        };
      };

      const handleDown = (event) => {
        if (!size) return;
        if (event.button !== undefined && event.button !== 0) return;
        event.preventDefault();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
        const point = pointOf(event);
        if (tool === 'text') {
          const value = text.trim();
          if (!value) { setError(translate('textPlaceholder')); return; }
          setError(null);
          setShapes((prev) => [...prev, { kind: 'text', from: point, to: point, text: value }]);
          return;
        }
        const shape = tool === 'pen'
          ? { kind: 'pen', from: point, to: point, points: [point] }
          : { kind: tool, from: point, to: point };
        drawingRef.current = true;
        dragRef.current = shape;
        setDraft(shape);
      };

      const handleMove = (event) => {
        if (!drawingRef.current || !dragRef.current) return;
        const point = pointOf(event);
        const shape = dragRef.current;
        if (shape.kind === 'pen') shape.points.push(point);
        shape.to = point;
        setDraft({ ...shape });
      };

      const handleUp = () => {
        if (!drawingRef.current || !dragRef.current) return;
        drawingRef.current = false;
        const shape = dragRef.current;
        dragRef.current = null;
        const moved = Math.abs(shape.to.x - shape.from.x) + Math.abs(shape.to.y - shape.from.y) >= 3;
        if (shape.kind === 'pen' ? shape.points.length > 1 : moved) {
          setShapes((prev) => [...prev, shape]);
        }
        setDraft(null);
      };

      const confirm = () => {
        const canvas = canvasRef.current;
        if (!canvas || !size) return;
        canvas.toBlob((blob) => {
          if (!blob) { setError(translate('annotateFailed')); return; }
          const name = (shot.file && shot.file.name) || 'screenshot.png';
          onConfirm(new File([blob], name, { type: 'image/png' }));
        }, 'image/png');
      };

      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            event.stopPropagation();
            setShapes((prev) => prev.slice(0, -1));
          }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
      }, [onCancel]);

      const toolButton = (id, label) => h('button', {
        type: 'button', key: id,
        onClick: () => { setTool(id); setError(null); },
        'aria-pressed': tool === id,
        style: {
          padding: '4px 10px', borderRadius: 7, fontSize: 13, cursor: 'pointer',
          border: '1px solid ' + (tool === id ? '#5aa2ff' : 'rgba(255,255,255,0.22)'),
          background: tool === id ? '#2b4b7c' : 'rgba(255,255,255,0.08)',
          color: '#f2f3f5',
        },
      }, label);
      const actionButton = (id, label, action) => h('button', {
        type: 'button', key: id, onClick: action,
        style: {
          padding: '4px 10px', borderRadius: 7, fontSize: 13, cursor: 'pointer',
          border: '1px solid rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.08)',
          color: '#f2f3f5',
        },
      }, label);

      return h('div', {
        role: 'dialog', 'aria-modal': true, 'aria-label': translate('annotate'),
        style: {
          position: 'fixed', inset: 0, zIndex: 2147483000, background: 'rgba(0,0,0,0.62)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
        },
        onMouseDown: (event) => { if (event.target === event.currentTarget) onCancel(); },
      }, h('div', {
        style: {
          background: '#1f2026', color: '#f2f3f5', borderRadius: 12, padding: 14,
          maxWidth: '94vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 10,
          boxShadow: '0 24px 80px rgba(0,0,0,0.5)',
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          h('strong', { style: { marginRight: 6, fontSize: 14 } }, translate('annotate')),
          toolButton('rect', translate('toolRect')),
          toolButton('arrow', translate('toolArrow')),
          toolButton('ellipse', translate('toolEllipse')),
          toolButton('pen', translate('toolPen')),
          toolButton('text', translate('toolText')),
          h('input', {
            type: 'text', value: text, placeholder: translate('textPlaceholder'), 'aria-label': translate('toolText'),
            onChange: (event) => setText(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') event.preventDefault(); },
            style: {
              width: 170, padding: '4px 8px', borderRadius: 7, fontSize: 13,
              border: '1px solid rgba(255,255,255,0.22)', background: 'rgba(0,0,0,0.25)', color: '#f2f3f5',
            },
          }),
          actionButton('undo', translate('undo'), () => setShapes((prev) => prev.slice(0, -1))),
          actionButton('clear', translate('clear'), () => setShapes([])),
        ),
        h('div', { style: { overflow: 'auto', flex: '1 1 auto', minHeight: 0, textAlign: 'center' } },
          size
            ? h('canvas', {
              ref: canvasRef,
              width: size.width, height: size.height,
              onPointerDown: handleDown,
              onPointerMove: handleMove,
              onPointerUp: handleUp,
              onPointerCancel: handleUp,
              style: {
                maxWidth: '100%', maxHeight: '68vh', display: 'block', margin: '0 auto',
                cursor: 'crosshair', touchAction: 'none', background: '#000',
              },
            })
            : h('div', { style: { padding: 40, opacity: 0.7 } }, '…'),
        ),
        error ? h('div', { style: { color: '#ffb4b4', fontSize: 12 } }, error) : null,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('span', { style: { fontSize: 12, opacity: 0.7, flex: '1 1 auto' } }, translate('drawHint')),
          actionButton('cancel', translate('cancel'), onCancel),
          h('button', {
            type: 'button', onClick: confirm,
            style: {
              padding: '5px 14px', borderRadius: 7, fontSize: 13, cursor: 'pointer',
              border: '1px solid #5aa2ff', background: '#2b6cd4', color: '#fff',
            },
          }, translate('confirm')),
        ),
      ));
    }
    /**
     * The composer's capture button.
     * @param props - slot props plus the plugin context.
     */
    function CaptureButton(props) {
      const { sessionId, inputActions, pluginCtx } = props;
      const sessionHook = props.useSession || noSession;
      const translate = props.t || (props.bind ? props.bind() : (key) => key);
      const Portal = props.useDocumentPortal ? props.useDocumentPortal() : null;
      const subagent = sessionHook((state) => state.subagent) ?? null;
      const ordinary = subagent === null;
      const [busy, setBusy] = useState(false);
      const [note, setNote] = useState(null);
      const [shot, setShot] = useState(null);
      const noteTimer = React.useRef(null);
      React.useEffect(() => () => {
        if (noteTimer.current !== null) clearTimeout(noteTimer.current);
      }, []);
      React.useEffect(() => () => {
        if (shot && shot.url) URL.revokeObjectURL(shot.url);
      }, [shot]);
      /** Show a short-lived status note above the button. */
      const announce = useCallback((text) => {
        setNote(text);
        if (noteTimer.current !== null) clearTimeout(noteTimer.current);
        noteTimer.current = setTimeout(() => { noteTimer.current = null; setNote(null); }, 4000);
      }, []);
      /** Attach the (possibly marked-up) frame to the composer's draft. */
      const attach = useCallback((file) => {
        const conversation = pluginCtx.get('conversation');
        const drafts = conversation.createDrafts(sessionId, [file], ordinary);
        const ids = drafts.map((draft) => draft.id);
        if (!inputActions || !inputActions.addAttachments(ids)) {
          conversation.releaseDraftAttachments(drafts);
          throw failure('refused');
        }
        announce(translate('added'));
      }, [ordinary, sessionId, inputActions, translate, announce]);
      const onClick = useCallback(async () => {
        if (busy) return;
        setBusy(true);
        setNote(null);
        try {
          const conversation = pluginCtx.get('conversation');
          if (!conversation || typeof conversation.createDrafts !== 'function') throw failure('failed');
          let file = null;
          if (embeddedDesktop()) {
            // The desktop shell denies display-media requests, so the Host
            // captures and annotates the screen, writes the PNG into the
            // workspace, and the browser reads those bytes back here.
            const remote = pluginCtx.remote || pluginCtx.get('remote');
            const commands = remote && remote.commands;
            if (!commands || typeof commands.execute !== 'function') throw failure('failed');
            const outcome = await commands.execute(sessionId, '/screenshot region', []);
            if (!outcome) throw failure('failed');
            if (!outcome.ok) {
              const reason = (outcome.error && outcome.error.message) || '';
              announce(/cancel/i.test(reason) ? translate('cancelled') : (reason || translate('failed')));
              return;
            }
            if (!outcome.value) throw failure('failed');
            const result = outcome.value.result || {};
            if (result.kind === 'error') {
              const text = result.text || '';
              announce(/cancel/i.test(text) ? translate('cancelled') : (text || translate('failed')));
              return;
            }
            const marker = /^SCREENSHOT_READY (.+)$/.exec(result.text || '');
            if (!marker) {
              announce(result.text || translate('failed'));
              return;
            }
            // `SCREENSHOT_READY annotated <path>` means the Windows overlay
            // already drew on the shot; a plain path still needs this client's
            // own mark-up layer.
            const annotated = /^annotated\s/.test(marker[1]);
            const filePath = marker[1].replace(/^annotated\s+/, '').trim();
            const files = remote.workspaceFiles;
            if (!files || typeof files.readBytes !== 'function') throw failure('failed');
            // WorkspaceLocation is an object ({ path }); the file must sit inside
            // the session's authorized workspace root, which the Host wrote to.
            const read = await files.readBytes(sessionId, { path: filePath }, {}, new AbortController().signal);
            if (!read || !read.ok) {
              const err = read && read.error;
              throw failure('read failed: ' + ((err && (err.message || err.code)) || 'unknown error'));
            }
            const bytes = new Uint8Array(read.value.data);
            file = new File([bytes], 'screenshot.png', { type: 'image/png' });
            // An already-annotated shot goes straight to the composer; only a
            // raw frame opens the mark-up dialog.
            if (annotated) { attach(file); return; }
          } else {
            file = await captureFrame();
          }
          // Hand the frame to the mark-up layer before it reaches the draft.
          setShot({ file, url: URL.createObjectURL(file) });
        } catch (error) {
          const code = error && error.code;
          if (code === 'unsupported') announce(translate('unsupported'));
          else if (code === 'embedded') announce(translate('embedded'));
          else if (code === 'refused') announce(translate('refused'));
          else if (error && error.name === 'NotAllowedError') {
            announce(translate(embeddedDesktop() ? 'embedded' : 'cancelled'));
          } else {
            const detail = (error && (error.message || error.code)) || String(error);
            announce(translate('failed') + (detail ? ' · ' + String(detail).slice(0, 300) : ''));
          }
        } finally {
          setBusy(false);
        }
      }, [busy, ordinary, sessionId, inputActions, translate, announce, attach]);
      /** Close the mark-up layer without attaching anything. */
      const dismiss = useCallback(() => {
        setShot((current) => {
          if (current && current.url) URL.revokeObjectURL(current.url);
          return null;
        });
      }, []);
      const confirmShot = useCallback((file) => {
        try {
          attach(file);
        } catch (error) {
          const code = error && error.code;
          if (code === 'refused') announce(translate('refused'));
          else announce(translate('failed'));
        }
        dismiss();
      }, [attach, dismiss, announce, translate]);
      const button = h('span', { style: { position: 'relative', display: 'inline-flex' } },
        h('button', {
          type: 'button',
          disabled: busy,
          onClick,
          title: note || translate('capture'),
          'aria-label': translate('capture'),
          style: {
            width: 32, height: 32, padding: 0, display: 'inline-flex',
            alignItems: 'center', justifyContent: 'center', borderRadius: '50%',
            border: '1px solid rgba(127,140,160,0.35)', background: 'transparent',
            color: 'inherit', cursor: busy ? 'progress' : 'pointer',
            opacity: busy ? 0.55 : 1,
          },
        }, h(CameraIcon)),
        note ? h('span', {
          role: 'status',
          style: {
            position: 'absolute', bottom: '100%', left: 0, marginBottom: 6, zIndex: 20,
            padding: '4px 9px', borderRadius: 8, background: 'rgba(24,26,32,0.92)',
            color: '#fff', fontSize: 12, lineHeight: 1.4, whiteSpace: 'nowrap',
            pointerEvents: 'none',
          },
        }, note) : null);
      if (!shot) return button;
      const dialog = h(AnnotationDialog, {
        shot, translate, onConfirm: confirmShot, onCancel: dismiss,
      });
      // The docked composer clips its own content, so the layer goes to the document body.
      return Portal
        ? h(Portal, null, button, dialog)
        : h('span', null, button, dialog);
    }
    return {
      // Cordis guards `remote.commands` / `remote.workspaceFiles` behind their
      // own injected services (the gateway registers them as `remote.<name>`).
      inject: ['slots', 'locale', 'remote', 'remote.commands', 'remote.workspaceFiles'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'screenshot-capture: dictionaries');
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'screenshot-capture', order: 20, locale: NS,
          inject: () => ({ bind: () => ctx.locale.bind(NS) }),
        }, (props) => h(CaptureButton, { ...props, pluginCtx: ctx })));
      },
    };
  },
});
