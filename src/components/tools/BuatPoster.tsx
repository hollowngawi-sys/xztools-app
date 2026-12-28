import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal,
  Grid,
  ImagePlus,
  Layers,
  Minus,
  Plus,
  QrCode,
  Redo2,
  RotateCcw,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import QRCode from 'qrcode';

type PosterRatioId = 'feed' | 'story' | 'square' | 'landscape';
type LayerKind = 'text' | 'image' | 'shape' | 'qr';
type ShapeType = 'rect' | 'circle' | 'pill' | 'line';
type FontName = 'Plus Jakarta Sans' | 'DM Sans' | 'JetBrains Mono' | 'Georgia' | 'Impact';

interface RatioSpec {
  id: PosterRatioId;
  label: string;
  width: number;
  height: number;
}

interface PosterLayer {
  id: string;
  kind: LayerKind;
  name: string;
  x: number; // center X in canvas px
  y: number; // center Y in canvas px
  w: number; // width in canvas px
  h: number; // height in canvas px (for text, auto-estimated or max wrap box)
  rotation: number; // degrees
  opacity: number; // 0..1
  visible: boolean;
  // Text props
  text?: string;
  fontSize?: number;
  fontFamily?: FontName;
  fontWeight?: '500' | '700' | '800';
  color?: string;
  align?: 'left' | 'center' | 'right';
  bgPill?: string; // '' = transparent
  shadow?: boolean;
  // Image / QR props
  src?: string;
  qrValue?: string;
  borderRadius?: number;
  borderWidth?: number;
  borderColor?: string;
  flipX?: boolean;
  // Shape props
  shapeType?: ShapeType;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

interface PosterState {
  ratioId: PosterRatioId;
  bgType: 'gradient' | 'solid' | 'image';
  bgColor1: string;
  bgColor2: string;
  bgAngle: number;
  bgImageSrc: string | null;
  bgOverlay: number;
  bgBlur: number;
  showGridOverlay: boolean;
  showBorderFrame: boolean;
  borderFrameColor: string;
  layers: PosterLayer[];
}

const RATIOS: RatioSpec[] = [
  { id: 'feed', label: 'Feed 4:5', width: 1080, height: 1350 },
  { id: 'story', label: 'Story 9:16', width: 1080, height: 1920 },
  { id: 'square', label: 'Kotak 1:1', width: 1080, height: 1080 },
  { id: 'landscape', label: 'Banner 16:9', width: 1280, height: 720 },
];

const BG_PRESETS = [
  { label: 'Obsidian', c1: '#0e131c', c2: '#1d2d4a' },
  { label: 'Emerald', c1: '#091916', c2: '#124237' },
  { label: 'Sunset', c1: '#231018', c2: '#5c2432' },
  { label: 'Indigo', c1: '#101228', c2: '#2c3473' },
  { label: 'Terang', c1: '#f4f6fa', c2: '#dce4f2' },
  { label: 'Emas', c1: '#19140c', c2: '#423217' },
];

let nextLayerUid = 1;
const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${nextLayerUid++}`;

function createDefaultState(): PosterState {
  return {
    ratioId: 'feed',
    bgType: 'gradient',
    bgColor1: '#0e131c',
    bgColor2: '#1d2d4a',
    bgAngle: 135,
    bgImageSrc: null,
    bgOverlay: 0.45,
    bgBlur: 0,
    showGridOverlay: true,
    showBorderFrame: true,
    borderFrameColor: 'rgba(255,255,255,0.16)',
    layers: [
      {
        id: 'layer_badge',
        kind: 'text',
        name: 'Badge Atas',
        x: 300,
        y: 175,
        w: 440,
        h: 72,
        rotation: 0,
        opacity: 1,
        visible: true,
        text: 'ACARA SPESIAL • 2026',
        fontSize: 28,
        fontFamily: 'JetBrains Mono',
        fontWeight: '700',
        color: '#7fb0ee',
        align: 'center',
        bgPill: 'rgba(127,176,238,0.16)',
        shadow: false,
      },
      {
        id: 'layer_headline',
        kind: 'text',
        name: 'Judul Utama',
        x: 540,
        y: 420,
        w: 900,
        h: 260,
        rotation: 0,
        opacity: 1,
        visible: true,
        text: 'Bebas Berkarya\nDesain Poster HD',
        fontSize: 94,
        fontFamily: 'Plus Jakarta Sans',
        fontWeight: '800',
        color: '#f4f7fc',
        align: 'left',
        bgPill: '',
        shadow: true,
      },
      {
        id: 'layer_sub',
        kind: 'text',
        name: 'Subjudul',
        x: 540,
        y: 660,
        w: 900,
        h: 150,
        rotation: 0,
        opacity: 0.88,
        visible: true,
        text: 'Tambahkan foto, stiker, logo, teks, bentuk, atau kode QR sendiri. Geser langsung di kanvas!',
        fontSize: 36,
        fontFamily: 'DM Sans',
        fontWeight: '500',
        color: '#d4dfef',
        align: 'left',
        bgPill: '',
        shadow: false,
      },
      {
        id: 'layer_bar',
        kind: 'shape',
        name: 'Garis Aksen',
        x: 185,
        y: 260,
        w: 190,
        h: 12,
        rotation: 0,
        opacity: 1,
        visible: true,
        shapeType: 'pill',
        fill: '#7fb0ee',
        stroke: '',
        strokeWidth: 0,
      },
      {
        id: 'layer_cta',
        kind: 'text',
        name: 'Tombol CTA',
        x: 265,
        y: 840,
        w: 350,
        h: 92,
        rotation: 0,
        opacity: 1,
        visible: true,
        text: 'Daftar Sekarang',
        fontSize: 34,
        fontFamily: 'Plus Jakarta Sans',
        fontWeight: '700',
        color: '#0b0f17',
        align: 'center',
        bgPill: '#7fb0ee',
        shadow: true,
      },
      {
        id: 'layer_footer',
        kind: 'text',
        name: 'Footer',
        x: 540,
        y: 1230,
        w: 920,
        h: 56,
        rotation: 0,
        opacity: 0.82,
        visible: true,
        text: 'Sabtu, 20 Des • 19.00 WIB  |  @xztools',
        fontSize: 27,
        fontFamily: 'JetBrains Mono',
        fontWeight: '700',
        color: '#cbd7ea',
        align: 'center',
        bgPill: '',
        shadow: false,
      },
    ],
  };
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapMultilineText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const out: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${line} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

export function BuatPoster() {
  const [state, setState] = useState<PosterState>(() => createDefaultState());
  const [history, setHistory] = useState<PosterState[]>([]);
  const [future, setFuture] = useState<PosterState[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>('layer_headline');
  const [panelTab, setPanelTab] = useState<'add' | 'edit' | 'layers' | 'bg'>('add');
  const [snapToCenter, setSnapToCenter] = useState(true);
  const [newQrText, setNewQrText] = useState('https://xztools.app');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    snapshot: PosterState;
  } | null>(null);
  const layerImgInputRef = useRef<HTMLInputElement | null>(null);
  const bgImgInputRef = useRef<HTMLInputElement | null>(null);

  const ratio = useMemo(
    () => RATIOS.find((r) => r.id === state.ratioId) || RATIOS[0],
    [state.ratioId]
  );

  const selectedLayer = useMemo(
    () => state.layers.find((l) => l.id === selectedId) || null,
    [state.layers, selectedId]
  );

  const commitChange = useCallback((updater: (prev: PosterState) => PosterState) => {
    setState((prev) => {
      setHistory((h) => [...h.slice(-24), prev]);
      setFuture([]);
      return updater(prev);
    });
  }, []);

  const updateLayer = useCallback(
    (id: string, patch: Partial<PosterLayer>, recordHistory = true) => {
      const fn = (prev: PosterState) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      });
      if (recordHistory) {
        commitChange(fn);
      } else {
        setState(fn);
      }
    },
    [commitChange]
  );

  const handleUndo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [state, ...f.slice(0, 24)]);
      setState(previous);
      return h.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-24), state]);
      setState(next);
      return f.slice(1);
    });
  };

  const ensureImageLoaded = useCallback((src: string, onReady: () => void) => {
    const cached = imgCacheRef.current.get(src);
    if (cached) {
      if (cached.complete && cached.naturalWidth > 0) return;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => onReady();
    img.src = src;
    imgCacheRef.current.set(src, img);
  }, []);

  const drawCanvas = useCallback(
    (includeSelection = true) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = ratio.width;
      canvas.height = ratio.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = ratio.width;
      const H = ratio.height;

      // 1. Background
      if (state.bgType === 'solid') {
        ctx.fillStyle = state.bgColor1;
        ctx.fillRect(0, 0, W, H);
      } else {
        const rad = (state.bgAngle * Math.PI) / 180;
        const cx = W / 2;
        const cy = H / 2;
        const len = Math.max(W, H) * 0.72;
        const grad = ctx.createLinearGradient(
          cx - Math.cos(rad) * len,
          cy - Math.sin(rad) * len,
          cx + Math.cos(rad) * len,
          cy + Math.sin(rad) * len
        );
        grad.addColorStop(0, state.bgColor1);
        grad.addColorStop(1, state.bgColor2);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      if (state.bgType === 'image' && state.bgImageSrc) {
        const bgImg = imgCacheRef.current.get(state.bgImageSrc);
        if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
          ctx.save();
          if (state.bgBlur > 0) ctx.filter = `blur(${state.bgBlur}px)`;
          const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight) * (state.bgBlur > 0 ? 1.06 : 1);
          const dw = bgImg.naturalWidth * scale;
          const dh = bgImg.naturalHeight * scale;
          ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
          ctx.restore();
          ctx.fillStyle = `rgba(8,12,20,${state.bgOverlay})`;
          ctx.fillRect(0, 0, W, H);
        }
      }

      // Subtle architectural grid
      if (state.showGridOverlay) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 2;
        const step = Math.round(W / 12);
        for (let x = 0; x <= W; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let y = 0; y <= H; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Outer frame
      if (state.showBorderFrame) {
        ctx.save();
        const inset = Math.round(Math.min(W, H) * 0.036);
        ctx.strokeStyle = state.borderFrameColor;
        ctx.lineWidth = 2.5;
        drawRoundRect(ctx, inset, inset, W - inset * 2, H - inset * 2, 26);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Layers
      for (const layer of state.layers) {
        if (!layer.visible) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        ctx.translate(layer.x, layer.y);
        if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);

        if (layer.kind === 'shape') {
          const hw = layer.w / 2;
          const hh = layer.h / 2;
          if (layer.shapeType === 'circle') {
            ctx.beginPath();
            ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
            if (layer.fill) {
              ctx.fillStyle = layer.fill;
              ctx.fill();
            }
            if (layer.stroke && (layer.strokeWidth || 0) > 0) {
              ctx.strokeStyle = layer.stroke;
              ctx.lineWidth = layer.strokeWidth || 2;
              ctx.stroke();
            }
          } else if (layer.shapeType === 'line') {
            ctx.strokeStyle = layer.fill || '#7fb0ee';
            ctx.lineWidth = Math.max(2, layer.h);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-hw, 0);
            ctx.lineTo(hw, 0);
            ctx.stroke();
          } else {
            const rad = layer.shapeType === 'pill' ? Math.min(layer.w, layer.h) / 2 : layer.borderRadius || 20;
            drawRoundRect(ctx, -hw, -hh, layer.w, layer.h, rad);
            if (layer.fill) {
              ctx.fillStyle = layer.fill;
              ctx.fill();
            }
            if (layer.stroke && (layer.strokeWidth || 0) > 0) {
              ctx.strokeStyle = layer.stroke;
              ctx.lineWidth = layer.strokeWidth || 2;
              ctx.stroke();
            }
          }
        } else if ((layer.kind === 'image' || layer.kind === 'qr') && layer.src) {
          const img = imgCacheRef.current.get(layer.src);
          if (img && img.complete && img.naturalWidth > 0) {
            const hw = layer.w / 2;
            const hh = layer.h / 2;
            if (layer.shadow) {
              ctx.shadowColor = 'rgba(0,0,0,0.42)';
              ctx.shadowBlur = 28;
              ctx.shadowOffsetY = 12;
            }
            if (layer.kind === 'qr') {
              ctx.fillStyle = '#ffffff';
              drawRoundRect(ctx, -hw - 12, -hh - 12, layer.w + 24, layer.h + 24, layer.borderRadius ?? 20);
              ctx.fill();
              ctx.shadowColor = 'transparent';
              ctx.drawImage(img, -hw, -hh, layer.w, layer.h);
            } else {
              ctx.save();
              if (layer.flipX) ctx.scale(-1, 1);
              drawRoundRect(ctx, -hw, -hh, layer.w, layer.h, layer.borderRadius || 0);
              ctx.clip();
              ctx.drawImage(img, -hw, -hh, layer.w, layer.h);
              ctx.restore();
              if (layer.borderWidth && layer.borderWidth > 0) {
                ctx.shadowColor = 'transparent';
                drawRoundRect(ctx, -hw, -hh, layer.w, layer.h, layer.borderRadius || 0);
                ctx.strokeStyle = layer.borderColor || '#ffffff';
                ctx.lineWidth = layer.borderWidth;
                ctx.stroke();
              }
            }
          }
        } else if (layer.kind === 'text' && layer.text) {
          const fontSize = layer.fontSize || 48;
          const weight = layer.fontWeight || '700';
          const family = layer.fontFamily || 'Plus Jakarta Sans';
          const align = layer.align || 'left';
          ctx.font = `${weight} ${fontSize}px "${family}", system-ui, sans-serif`;
          const lines = wrapMultilineText(ctx, layer.text, Math.max(80, layer.w - (layer.bgPill ? 48 : 0)));
          const lineHeight = fontSize * 1.18;
          const textBlockH = lines.length * lineHeight;

          if (layer.bgPill) {
            const boxH = Math.max(layer.h, textBlockH + fontSize * 0.9);
            const hw = layer.w / 2;
            const hh = boxH / 2;
            if (layer.shadow) {
              ctx.shadowColor = 'rgba(0,0,0,0.38)';
              ctx.shadowBlur = 22;
              ctx.shadowOffsetY = 8;
            }
            ctx.fillStyle = layer.bgPill;
            drawRoundRect(ctx, -hw, -hh, layer.w, boxH, Math.min(boxH / 2, 24));
            ctx.fill();
            ctx.shadowColor = 'transparent';
          } else if (layer.shadow) {
            ctx.shadowColor = 'rgba(0,0,0,0.48)';
            ctx.shadowBlur = 16;
            ctx.shadowOffsetY = 6;
          }

          ctx.fillStyle = layer.color || '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.textAlign = align;
          const startY = -textBlockH / 2 + lineHeight / 2;
          const anchorX =
            align === 'center' ? 0 : align === 'right' ? layer.w / 2 - (layer.bgPill ? 24 : 0) : -layer.w / 2 + (layer.bgPill ? 24 : 0);
          for (let i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i], anchorX, startY + i * lineHeight);
          }
        }

        // Selection frame on canvas preview (never exported!)
        if (includeSelection && layer.id === selectedId) {
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = '#7fb0ee';
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 7]);
          ctx.strokeRect(-layer.w / 2 - 8, -layer.h / 2 - 8, layer.w + 16, layer.h + 16);
          ctx.setLineDash([]);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#0e131c';
          ctx.lineWidth = 2;
          const corners = [
            [-layer.w / 2 - 8, -layer.h / 2 - 8],
            [layer.w / 2 + 8, -layer.h / 2 - 8],
            [-layer.w / 2 - 8, layer.h / 2 + 8],
            [layer.w / 2 + 8, layer.h / 2 + 8],
          ];
          for (const [cx, cy] of corners) {
            ctx.beginPath();
            ctx.arc(cx, cy, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        ctx.restore();
      }
    },
    [ratio, selectedId, state]
  );

  // Preload all images & render
  useEffect(() => {
    const triggerDraw = () => drawCanvas(true);
    if (state.bgImageSrc) ensureImageLoaded(state.bgImageSrc, triggerDraw);
    for (const layer of state.layers) {
      if ((layer.kind === 'image' || layer.kind === 'qr') && layer.src) {
        ensureImageLoaded(layer.src, triggerDraw);
      }
    }
    drawCanvas(true);
  }, [drawCanvas, ensureImageLoaded, state]);

  // Convert pointer coordinates to canvas px
  const toCanvasCoords = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * ratio.width,
      y: ((e.clientY - rect.top) / rect.height) * ratio.height,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e);
    // Hit test from top layer down
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const l = state.layers[i];
      if (!l.visible) continue;
      if (Math.abs(pt.x - l.x) <= l.w / 2 + 24 && Math.abs(pt.y - l.y) <= l.h / 2 + 24) {
        setSelectedId(l.id);
        setPanelTab('edit');
        dragRef.current = {
          id: l.id,
          startX: pt.x,
          startY: pt.y,
          origX: l.x,
          origY: l.y,
          snapshot: state,
        };
        (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
        return;
      }
    }
    setSelectedId(null);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = toCanvasCoords(e);
    let nx = drag.origX + (pt.x - drag.startX);
    let ny = drag.origY + (pt.y - drag.startY);
    if (snapToCenter) {
      if (Math.abs(nx - ratio.width / 2) < 18) nx = ratio.width / 2;
      if (Math.abs(ny - ratio.height / 2) < 18) ny = ratio.height / 2;
    }
    updateLayer(drag.id, { x: Math.round(nx), y: Math.round(ny) }, false);
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setHistory((h) => [...h.slice(-24), drag.snapshot]);
    setFuture([]);
  };

  // Add Layer helpers
  const addTextLayer = () => {
    const id = uid('txt');
    const extra = state.layers.filter((l) => l.id.startsWith('txt_')).length;
    const spawnY = Math.min(ratio.height - 190, Math.round(ratio.height * 0.76) + (extra % 4) * 52);
    const layer: PosterLayer = {
      id,
      kind: 'text',
      name: `Teks ${state.layers.filter((l) => l.kind === 'text').length + 1}`,
      x: ratio.width / 2,
      y: spawnY,
      w: Math.round(ratio.width * 0.72),
      h: 110,
      rotation: 0,
      opacity: 1,
      visible: true,
      text: 'Teks Baru Anda',
      fontSize: 58,
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '700',
      color: '#ffffff',
      align: 'center',
      bgPill: '',
      shadow: true,
    };
    commitChange((p) => ({ ...p, layers: [...p.layers, layer] }));
    setSelectedId(id);
    setPanelTab('edit');
  };

  const addShapeLayer = (shapeType: ShapeType) => {
    const id = uid('shp');
    const extra = state.layers.filter((l) => l.id.startsWith('shp_')).length;
    const spawnY = Math.min(ratio.height - 200, Math.round(ratio.height * 0.62) + (extra % 4) * 48);
    const layer: PosterLayer = {
      id,
      kind: 'shape',
      name: shapeType === 'circle' ? 'Lingkaran' : shapeType === 'line' ? 'Garis' : shapeType === 'pill' ? 'Kapsul' : 'Kotak',
      x: ratio.width / 2,
      y: spawnY,
      w: shapeType === 'line' ? 420 : shapeType === 'pill' ? 320 : 280,
      h: shapeType === 'line' ? 8 : shapeType === 'pill' ? 96 : 280,
      rotation: 0,
      opacity: shapeType === 'circle' ? 0.35 : 0.9,
      visible: true,
      shapeType,
      fill: '#7fb0ee',
      stroke: '',
      strokeWidth: 0,
      borderRadius: 24,
    };
    commitChange((p) => ({ ...p, layers: [...p.layers, layer] }));
    setSelectedId(id);
    setPanelTab('edit');
  };

  const handleAddImageLayer = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const probe = new Image();
      probe.onload = () => {
        const maxSide = Math.round(Math.min(ratio.width, ratio.height) * 0.48);
        const scale = Math.min(maxSide / probe.naturalWidth, maxSide / probe.naturalHeight, 1);
        const w = Math.max(80, Math.round(probe.naturalWidth * scale));
        const h = Math.max(80, Math.round(probe.naturalHeight * scale));
        imgCacheRef.current.set(dataUrl, probe);
        const id = uid('img');
        const layer: PosterLayer = {
          id,
          kind: 'image',
          name: file.name.slice(0, 18) || 'Gambar',
          x: ratio.width / 2,
          y: ratio.height / 2,
          w,
          h,
          rotation: 0,
          opacity: 1,
          visible: true,
          src: dataUrl,
          borderRadius: 20,
          borderWidth: 0,
          borderColor: '#ffffff',
          shadow: true,
          flipX: false,
        };
        commitChange((p) => ({ ...p, layers: [...p.layers, layer] }));
        setSelectedId(id);
        setPanelTab('edit');
      };
      probe.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddQrLayer = async () => {
    const val = newQrText.trim();
    if (!val) return;
    try {
      const dataUrl = await QRCode.toDataURL(val, { width: 420, margin: 1, errorCorrectionLevel: 'M' });
      const id = uid('qr');
      const size = Math.round(Math.min(ratio.width, ratio.height) * 0.2);
      const layer: PosterLayer = {
        id,
        kind: 'qr',
        name: 'Kode QR',
        x: ratio.width - size / 2 - 90,
        y: ratio.height - size / 2 - 140,
        w: size,
        h: size,
        rotation: 0,
        opacity: 1,
        visible: true,
        src: dataUrl,
        qrValue: val,
        borderRadius: 18,
        shadow: true,
      };
      commitChange((p) => ({ ...p, layers: [...p.layers, layer] }));
      setSelectedId(id);
      setPanelTab('edit');
    } catch {
      // Ignore QR error
    }
  };

  const handleUploadBgImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      commitChange((p) => ({ ...p, bgType: 'image', bgImageSrc: dataUrl }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const moveLayerOrder = (id: string, dir: 'up' | 'down') => {
    commitChange((p) => {
      const idx = p.layers.findIndex((l) => l.id === id);
      if (idx === -1) return p;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= p.layers.length) return p;
      const copy = [...p.layers];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...p, layers: copy };
    });
  };

  const duplicateLayer = (id: string) => {
    commitChange((p) => {
      const orig = p.layers.find((l) => l.id === id);
      if (!orig) return p;
      const copyId = uid(orig.kind);
      setSelectedId(copyId);
      return {
        ...p,
        layers: [
          ...p.layers,
          { ...orig, id: copyId, name: `${orig.name} (Salinan)`, x: orig.x + 36, y: orig.y + 36 },
        ],
      };
    });
  };

  const deleteLayer = (id: string) => {
    commitChange((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const handleExport = (format: 'png' | 'jpeg') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawCanvas(false);
    const link = document.createElement('a');
    link.download = `xztools-poster-${ratio.id}-${Date.now()}.${format}`;
    link.href = canvas.toDataURL(format === 'png' ? 'image/png' : 'image/jpeg', 0.96);
    link.click();
    drawCanvas(true);
  };

  const handleReset = () => {
    commitChange(() => createDefaultState());
    setSelectedId('layer_headline');
  };

  return (
    <div className="space-y-4" data-testid="poster-view">
      {/* Hidden File Inputs */}
      <input
        ref={layerImgInputRef}
        type="file"
        accept="image/*"
        onChange={handleAddImageLayer}
        className="hidden"
      />
      <input
        ref={bgImgInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadBgImage}
        className="hidden"
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-5 items-start">
        {/* Live Interactive Canvas */}
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3.5 lg:sticky lg:top-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9aa7bc]">
            <span className="font-mono">
              {ratio.width} × {ratio.height} · Geser objek langsung di kanvas
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!history.length}
                aria-label="Undo"
                className="min-w-[32px] min-h-[32px] rounded-lg glass-btn-secondary flex items-center justify-center disabled:opacity-35"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!future.length}
                aria-label="Redo"
                className="min-w-[32px] min-h-[32px] rounded-lg glass-btn-secondary flex items-center justify-center disabled:opacity-35"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSnapToCenter((v) => !v)}
                aria-label="Snap tengah"
                title="Magnet tengah"
                className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center ${
                  snapToCenter ? 'glass-btn-primary' : 'glass-btn-secondary'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset poster"
                className="min-h-[32px] px-2.5 rounded-lg glass-btn-secondary inline-flex items-center gap-1 text-[11px]"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>

          <div className="neu-well rounded-2xl p-2.5 flex items-center justify-center max-h-[540px] overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-auto h-auto max-w-full max-h-[500px] rounded-xl shadow-2xl touch-none cursor-grab active:cursor-grabbing"
              data-testid="poster-canvas"
            />
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              onClick={() => handleExport('png')}
              data-testid="poster-download-btn"
              className="min-h-[46px] rounded-2xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Unduh PNG HD</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('jpeg')}
              className="min-h-[46px] px-4 rounded-2xl glass-btn-secondary text-xs font-semibold"
            >
              JPG
            </button>
          </div>
        </div>

        {/* Studio Right Panel */}
        <div className="space-y-3.5">
          {/* Panel Tabs */}
          <div className="glass-panel rounded-2xl p-1.5 grid grid-cols-4 gap-1">
            {[
              { id: 'add', label: 'Tambah' },
              { id: 'edit', label: 'Edit' },
              { id: 'layers', label: `Layer (${state.layers.length})` },
              { id: 'bg', label: 'Latar' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPanelTab(tab.id as typeof panelTab)}
                className={`min-h-[38px] rounded-xl text-xs font-semibold transition-all ${
                  panelTab === tab.id ? 'glass-btn-primary' : 'text-[#9aa7bc] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB: TAMBAH ELEMEN */}
          {panelTab === 'add' && (
            <div className="glass-panel rounded-2xl p-4 space-y-4">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                  Ukuran Kanvas
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {RATIOS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => commitChange((p) => ({ ...p, ratioId: r.id }))}
                      className={`min-h-[36px] rounded-xl text-xs font-medium ${
                        state.ratioId === r.id ? 'glass-btn-primary' : 'glass-btn-secondary'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                  Tambah Objek Bebas
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => layerImgInputRef.current?.click()}
                    data-testid="poster-add-image-btn"
                    className="min-h-[48px] px-3 rounded-xl glass-btn-primary text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>Gambar / Stiker</span>
                  </button>
                  <button
                    type="button"
                    onClick={addTextLayer}
                    data-testid="poster-add-text-btn"
                    className="min-h-[48px] px-3 rounded-xl glass-btn-secondary text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Type className="w-4 h-4 text-[#7fb0ee]" />
                    <span>Tambah Teks</span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => addShapeLayer('rect')}
                    className="min-h-[42px] rounded-xl glass-btn-secondary text-[11px] font-medium flex flex-col items-center justify-center gap-0.5"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Kotak
                  </button>
                  <button
                    type="button"
                    onClick={() => addShapeLayer('circle')}
                    className="min-h-[42px] rounded-xl glass-btn-secondary text-[11px] font-medium flex flex-col items-center justify-center gap-0.5"
                  >
                    <Circle className="w-3.5 h-3.5" />
                    Bulat
                  </button>
                  <button
                    type="button"
                    onClick={() => addShapeLayer('pill')}
                    className="min-h-[42px] rounded-xl glass-btn-secondary text-[11px] font-medium flex flex-col items-center justify-center gap-0.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Kapsul
                  </button>
                  <button
                    type="button"
                    onClick={() => addShapeLayer('line')}
                    className="min-h-[42px] rounded-xl glass-btn-secondary text-[11px] font-medium flex flex-col items-center justify-center gap-0.5"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    Garis
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1 border-t border-white/[0.08]">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-[#7fb0ee]" />
                  Stempel Kode QR
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newQrText}
                    onChange={(e) => setNewQrText(e.target.value)}
                    placeholder="https://contoh.com"
                    className="flex-1 glass-input rounded-xl px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddQrLayer()}
                    className="px-3.5 rounded-xl glass-btn-secondary text-xs font-semibold shrink-0"
                  >
                    + QR
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: EDIT LAYER TERPILIH */}
          {panelTab === 'edit' && (
            <div className="glass-panel rounded-2xl p-4 space-y-3.5">
              {!selectedLayer ? (
                <div className="py-6 text-center text-xs text-[#9aa7bc]">
                  Ketuk objek langsung pada kanvas atau pilih dari tab Layer untuk mengedit.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                    <span className="font-display font-semibold text-sm text-white truncate">
                      {selectedLayer.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => duplicateLayer(selectedLayer.id)}
                        title="Duplikat"
                        className="min-w-[30px] min-h-[30px] rounded-lg glass-btn-secondary flex items-center justify-center"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteLayer(selectedLayer.id)}
                        title="Hapus"
                        className="min-w-[30px] min-h-[30px] rounded-lg glass-btn-secondary text-[#ee7784] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Text Controls */}
                  {selectedLayer.kind === 'text' && (
                    <div className="space-y-3">
                      <textarea
                        rows={3}
                        value={selectedLayer.text || ''}
                        onChange={(e) => updateLayer(selectedLayer.id, { text: e.target.value }, false)}
                        data-testid="poster-headline-input"
                        className="w-full glass-input rounded-xl px-3 py-2 text-sm resize-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={selectedLayer.fontFamily || 'Plus Jakarta Sans'}
                          onChange={(e) => updateLayer(selectedLayer.id, { fontFamily: e.target.value as FontName })}
                          className="min-w-0 glass-input rounded-xl px-2.5 pr-6 py-2 text-xs bg-[#0b0f17] text-white"
                        >
                          <option value="Plus Jakarta Sans">Jakarta Sans</option>
                          <option value="DM Sans">DM Sans</option>
                          <option value="JetBrains Mono">JetBrains Mono</option>
                          <option value="Georgia">Georgia Serif</option>
                          <option value="Impact">Impact Display</option>
                        </select>
                        <select
                          value={selectedLayer.fontWeight || '700'}
                          onChange={(e) => updateLayer(selectedLayer.id, { fontWeight: e.target.value as '500' | '700' | '800' })}
                          className="min-w-0 glass-input rounded-xl px-2.5 pr-6 py-2 text-xs bg-[#0b0f17] text-white"
                        >
                          <option value="500">Regular</option>
                          <option value="700">Bold</option>
                          <option value="800">Extra Bold</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {(['left', 'center', 'right'] as const).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => updateLayer(selectedLayer.id, { align: a })}
                            className={`min-h-[34px] rounded-lg text-xs font-medium capitalize ${
                              selectedLayer.align === a ? 'glass-btn-primary' : 'glass-btn-secondary'
                            }`}
                          >
                            {a === 'left' ? 'Kiri' : a === 'center' ? 'Tengah' : 'Kanan'}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="text-[11px] text-[#9aa7bc] space-y-1">
                          <span>Warna Teks</span>
                          <input
                            type="color"
                            value={selectedLayer.color || '#ffffff'}
                            onChange={(e) => updateLayer(selectedLayer.id, { color: e.target.value }, false)}
                            className="w-full h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                          />
                        </label>
                        <label className="text-[11px] text-[#9aa7bc] space-y-1">
                          <span>Warna Kotak ({selectedLayer.bgPill ? 'Aktif' : 'Off'})</span>
                          <div className="flex gap-1.5">
                            <input
                              type="color"
                              value={selectedLayer.bgPill && selectedLayer.bgPill.startsWith('#') ? selectedLayer.bgPill : '#7fb0ee'}
                              onChange={(e) => updateLayer(selectedLayer.id, { bgPill: e.target.value }, false)}
                              className={`flex-1 h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer transition-opacity ${
                                selectedLayer.bgPill ? 'opacity-100' : 'opacity-35'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => updateLayer(selectedLayer.id, { bgPill: '' })}
                              className={`px-2 rounded-lg text-[10px] ${
                                !selectedLayer.bgPill ? 'glass-btn-primary' : 'glass-btn-secondary'
                              }`}
                            >
                              Off
                            </button>
                          </div>
                        </label>
                      </div>

                      <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                        <div className="flex justify-between">
                          <span>Ukuran Font</span>
                          <span className="font-mono">{selectedLayer.fontSize || 48}px</span>
                        </div>
                        <input
                          type="range"
                          min={16}
                          max={170}
                          value={selectedLayer.fontSize || 48}
                          onChange={(e) => updateLayer(selectedLayer.id, { fontSize: Number(e.target.value) }, false)}
                          className="w-full accent-[#7fb0ee]"
                        />
                      </label>
                    </div>
                  )}

                  {/* Image Controls */}
                  {selectedLayer.kind === 'image' && (
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => updateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX })}
                          className={`flex-1 min-h-[36px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                            selectedLayer.flipX ? 'glass-btn-primary' : 'glass-btn-secondary'
                          }`}
                        >
                          <FlipHorizontal className="w-3.5 h-3.5" />
                          Balik Horizontal
                        </button>
                        <button
                          type="button"
                          onClick={() => updateLayer(selectedLayer.id, { shadow: !selectedLayer.shadow })}
                          className={`flex-1 min-h-[36px] rounded-xl text-xs font-medium ${
                            selectedLayer.shadow ? 'glass-btn-primary' : 'glass-btn-secondary'
                          }`}
                        >
                          Bayangan
                        </button>
                      </div>
                      <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                        <div className="flex justify-between">
                          <span>Sudut Lengkung</span>
                          <span className="font-mono">{selectedLayer.borderRadius || 0}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.round(Math.min(selectedLayer.w, selectedLayer.h) / 2)}
                          value={selectedLayer.borderRadius || 0}
                          onChange={(e) => updateLayer(selectedLayer.id, { borderRadius: Number(e.target.value) }, false)}
                          className="w-full accent-[#7fb0ee]"
                        />
                      </label>
                      <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                        <div className="flex justify-between">
                          <span>Bingkai Foto</span>
                          <span className="font-mono">{selectedLayer.borderWidth || 0}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          value={selectedLayer.borderWidth || 0}
                          onChange={(e) => updateLayer(selectedLayer.id, { borderWidth: Number(e.target.value) }, false)}
                          className="w-full accent-[#7fb0ee]"
                        />
                      </label>
                    </div>
                  )}

                  {/* Shape Controls */}
                  {selectedLayer.kind === 'shape' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="text-[11px] text-[#9aa7bc] space-y-1">
                        <span>Warna Isi</span>
                        <input
                          type="color"
                          value={selectedLayer.fill?.startsWith('#') ? selectedLayer.fill : '#7fb0ee'}
                          onChange={(e) => updateLayer(selectedLayer.id, { fill: e.target.value }, false)}
                          className="w-full h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                        />
                      </label>
                      <label className="text-[11px] text-[#9aa7bc] space-y-1">
                        <span>Tinggi / Tebal</span>
                        <input
                          type="range"
                          min={4}
                          max={900}
                          value={selectedLayer.h}
                          onChange={(e) => updateLayer(selectedLayer.id, { h: Number(e.target.value) }, false)}
                          className="w-full accent-[#7fb0ee] mt-2"
                        />
                      </label>
                    </div>
                  )}

                  {/* Universal Geometry Controls */}
                  <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                    <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                      <div className="flex justify-between">
                        <span>Lebar / Skala</span>
                        <span className="font-mono">{Math.round(selectedLayer.w)}px</span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={ratio.width * 1.15}
                        value={selectedLayer.w}
                        onChange={(e) => {
                          const nw = Number(e.target.value);
                          if (selectedLayer.kind === 'image' || selectedLayer.kind === 'qr') {
                            const aspect = selectedLayer.h / Math.max(1, selectedLayer.w);
                            updateLayer(selectedLayer.id, { w: nw, h: Math.round(nw * aspect) }, false);
                          } else {
                            updateLayer(selectedLayer.id, { w: nw }, false);
                          }
                        }}
                        className="w-full accent-[#7fb0ee]"
                      />
                    </label>
                    <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                      <div className="flex justify-between">
                        <span>Rotasi</span>
                        <span className="font-mono">{Math.round(selectedLayer.rotation)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={selectedLayer.rotation}
                        onChange={(e) => updateLayer(selectedLayer.id, { rotation: Number(e.target.value) }, false)}
                        className="w-full accent-[#7fb0ee]"
                      />
                    </label>
                    <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                      <div className="flex justify-between">
                        <span>Transparansi</span>
                        <span className="font-mono">{Math.round(selectedLayer.opacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={selectedLayer.opacity}
                        onChange={(e) => updateLayer(selectedLayer.id, { opacity: Number(e.target.value) }, false)}
                        className="w-full accent-[#7fb0ee]"
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: LAYERS */}
          {panelTab === 'layers' && (
            <div className="glass-panel rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] pb-1">
                <Layers className="w-3.5 h-3.5 text-[#7fb0ee]" />
                Urutan Layer (Atas ke Bawah)
              </div>
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                {[...state.layers].reverse().map((layer) => {
                  const active = layer.id === selectedId;
                  return (
                    <div
                      key={layer.id}
                      onClick={() => setSelectedId(layer.id)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-all ${
                        active
                          ? 'border-[#7fb0ee]/60 bg-[#7fb0ee]/15 text-white'
                          : 'border-white/[0.08] bg-white/[0.03] text-[#c8d4e6] hover:bg-white/[0.06]'
                      }`}
                    >
                      <span className="text-xs font-medium truncate flex-1">{layer.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayer(layer.id, { visible: !layer.visible });
                        }}
                        aria-label="Toggle visibility"
                        className="p-1 text-[#9aa7bc] hover:text-white"
                      >
                        {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(layer.id, 'up');
                        }}
                        aria-label="Maju"
                        className="p-1 text-[#9aa7bc] hover:text-white"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(layer.id, 'down');
                        }}
                        aria-label="Mundur"
                        className="p-1 text-[#9aa7bc] hover:text-white"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteLayer(layer.id);
                        }}
                        aria-label="Hapus"
                        className="p-1 text-[#ee7784] hover:opacity-80"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB: BACKGROUND */}
          {panelTab === 'bg' && (
            <div className="glass-panel rounded-2xl p-4 space-y-3.5">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'gradient', label: 'Gradasi' },
                    { id: 'solid', label: 'Solid' },
                    { id: 'image', label: 'Foto' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      if (mode.id === 'image' && !state.bgImageSrc) {
                        bgImgInputRef.current?.click();
                        return;
                      }
                      commitChange((p) => ({ ...p, bgType: mode.id }));
                    }}
                    className={`min-h-[36px] rounded-xl text-xs font-semibold ${
                      state.bgType === mode.id ? 'glass-btn-primary' : 'glass-btn-secondary'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {BG_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      commitChange((s) => ({ ...s, bgType: 'gradient', bgColor1: p.c1, bgColor2: p.c2 }))
                    }
                    className="px-2.5 py-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] flex items-center gap-1.5"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/25"
                      style={{ background: `linear-gradient(135deg, ${p.c1}, ${p.c2})` }}
                    />
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="text-[11px] text-[#9aa7bc] space-y-1">
                  <span>Warna Utama</span>
                  <input
                    type="color"
                    value={state.bgColor1}
                    onChange={(e) => setState((p) => ({ ...p, bgColor1: e.target.value }))}
                    className="w-full h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                  />
                </label>
                {state.bgType === 'gradient' && (
                  <label className="text-[11px] text-[#9aa7bc] space-y-1">
                    <span>Warna Kedua</span>
                    <input
                      type="color"
                      value={state.bgColor2}
                      onChange={(e) => setState((p) => ({ ...p, bgColor2: e.target.value }))}
                      className="w-full h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                    />
                  </label>
                )}
              </div>

              <button
                type="button"
                onClick={() => bgImgInputRef.current?.click()}
                className="w-full min-h-[40px] rounded-xl glass-btn-secondary text-xs font-medium flex items-center justify-center gap-2"
              >
                <ImagePlus className="w-4 h-4 text-[#7fb0ee]" />
                {state.bgImageSrc ? 'Ganti Foto Latar' : 'Unggah Foto Latar'}
              </button>

              {state.bgType === 'image' && state.bgImageSrc && (
                <div className="space-y-2">
                  <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                    <div className="flex justify-between">
                      <span>Gelap Overlay</span>
                      <span className="font-mono">{Math.round(state.bgOverlay * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.05}
                      value={state.bgOverlay}
                      onChange={(e) => setState((p) => ({ ...p, bgOverlay: Number(e.target.value) }))}
                      className="w-full accent-[#7fb0ee]"
                    />
                  </label>
                  <label className="block space-y-1 text-[11px] text-[#9aa7bc]">
                    <div className="flex justify-between">
                      <span>Blur Latar</span>
                      <span className="font-mono">{state.bgBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={state.bgBlur}
                      onChange={(e) => setState((p) => ({ ...p, bgBlur: Number(e.target.value) }))}
                      className="w-full accent-[#7fb0ee]"
                    />
                  </label>
                </div>
              )}

              <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#c8d4e6]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.showGridOverlay}
                    onChange={(e) => commitChange((p) => ({ ...p, showGridOverlay: e.target.checked }))}
                    className="accent-[#7fb0ee]"
                  />
                  Grid Halus
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.showBorderFrame}
                    onChange={(e) => commitChange((p) => ({ ...p, showBorderFrame: e.target.checked }))}
                    className="accent-[#7fb0ee]"
                  />
                  Bingkai Luar
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
