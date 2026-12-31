import { useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BadgeCheck,
  Battery,
  Camera,
  Check,
  CheckCheck,
  Copy,
  Download,
  Flag,
  Forward,
  Lock,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Reply,
  Signal,
  Smile,
  Smartphone,
  Star,
  Trash2,
  Video,
  Wifi,
} from 'lucide-react';

type WaTheme = 'dark' | 'light';
type TickStatus = 'none' | 'single' | 'double' | 'read';

interface WaMessage {
  id: string;
  sender: 'incoming' | 'outgoing';
  text: string;
  time: string;
  tick: TickStatus;
  reaction?: string | null;
}

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const MENU_ITEMS = [
  { key: 'reply', label: 'Balas', Icon: Reply },
  { key: 'forward', label: 'Teruskan', Icon: Forward },
  { key: 'copy', label: 'Salin', Icon: Copy },
  { key: 'star', label: 'Beri Bintang', Icon: Star },
  { key: 'pin', label: 'Sematkan', Icon: Pin },
  { key: 'report', label: 'Laporkan', Icon: Flag },
  { key: 'delete', label: 'Hapus', Icon: Trash2, danger: true },
] as const;

const WA_PALETTE: Record<
  WaTheme,
  {
    bg: string;
    headerBg: string;
    headerBorder: string;
    textMain: string;
    textSub: string;
    inBubble: string;
    outBubble: string;
    chipBg: string;
    chipText: string;
    encryptBg: string;
    encryptText: string;
    composeBg: string;
    composePlaceholder: string;
    menuBg: string;
    menuBorder: string;
    doodleStroke: string;
  }
> = {
  dark: {
    bg: '#0b141a',
    headerBg: '#1f2c34',
    headerBorder: 'rgba(255,255,255,0.06)',
    textMain: '#e9edef',
    textSub: '#8696a0',
    inBubble: '#202c33',
    outBubble: '#005c4b',
    chipBg: '#182229',
    chipText: '#8696a0',
    encryptBg: '#182229',
    encryptText: '#ffd279',
    composeBg: '#1f2c34',
    composePlaceholder: '#8696a0',
    menuBg: '#233138',
    menuBorder: 'rgba(255,255,255,0.08)',
    doodleStroke: 'rgba(255,255,255,0.045)',
  },
  light: {
    bg: '#efeae2',
    headerBg: '#008069',
    headerBorder: 'rgba(0,0,0,0.08)',
    textMain: '#111b21',
    textSub: '#667781',
    inBubble: '#ffffff',
    outBubble: '#d9fdd3',
    chipBg: '#ffffff',
    chipText: '#54656f',
    encryptBg: '#ffeecd',
    encryptText: '#54656f',
    composeBg: '#ffffff',
    composePlaceholder: '#667781',
    menuBg: '#ffffff',
    menuBorder: 'rgba(0,0,0,0.09)',
    doodleStroke: 'rgba(17,27,33,0.06)',
  },
};

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${line} ${words[i]}`;
      if (ctx.measureText(test).width <= maxW) line = test;
      else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawVectorTicks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  status: TickStatus,
  color: string
) {
  if (status === 'none') return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // First check
  ctx.beginPath();
  ctx.moveTo(x - 28, y - 4);
  ctx.lineTo(x - 21, y + 4);
  ctx.lineTo(x - 9, y - 10);
  ctx.stroke();
  if (status === 'double' || status === 'read') {
    ctx.beginPath();
    ctx.moveTo(x - 19, y - 4);
    ctx.lineTo(x - 12, y + 4);
    ctx.lineTo(x, y - 10);
    ctx.stroke();
  }
  ctx.restore();
}

function getDoodleSvgDataUrl(stroke: string): string {
  const s = encodeURIComponent(stroke);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120' fill='none' stroke='${s}' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><rect x='12' y='14' width='22' height='15' rx='5'/><path d='M16 29l-3 5 8-5'/><path d='M84 36c-8-6-8-14 0-9 8-5 8 3 0 9z'/><circle cx='34' cy='76' r='8'/><path d='M28 76h12M34 70v12'/><rect x='74' y='74' width='20' height='14' rx='3'/><circle cx='84' cy='81' r='3.5'/><path d='M58 46l2.5 5 5.5 2-5.5 2L58 60l-2.5-5-5.5-2 5.5-2z'/><path d='M100 18a7 7 0 1 1-7-7'/></svg>`;
  return `url("data:image/svg+xml,${svg}")`;
}

function drawDoodleWallpaper(ctx: CanvasRenderingContext2D, W: number, H: number, stroke: string) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const stepX = 180;
  const stepY = 180;
  for (let row = 0; row * stepY < H + stepY; row++) {
    for (let col = 0; col * stepX < W + stepX; col++) {
      const ox = col * stepX + (row % 2 ? 90 : 20);
      const oy = row * stepY + 20;
      const variant = (row * 5 + col * 3) % 5;
      ctx.beginPath();
      if (variant === 0) {
        // chat bubble outline
        ctx.roundRect(ox, oy, 54, 36, 12);
        ctx.moveTo(ox + 10, oy + 36);
        ctx.lineTo(ox + 4, oy + 48);
        ctx.lineTo(ox + 22, oy + 36);
      } else if (variant === 1) {
        // heart
        ctx.moveTo(ox + 26, oy + 42);
        ctx.bezierCurveTo(ox + 4, oy + 26, ox + 4, oy + 4, ox + 26, oy + 16);
        ctx.bezierCurveTo(ox + 48, oy + 4, ox + 48, oy + 26, ox + 26, oy + 42);
      } else if (variant === 2) {
        // crescent moon
        ctx.arc(ox + 24, oy + 24, 18, 0.4, Math.PI * 1.7);
      } else if (variant === 3) {
        // camera shape
        ctx.roundRect(ox, oy + 10, 50, 34, 8);
        ctx.moveTo(ox + 33, oy + 27);
        ctx.arc(ox + 25, oy + 27, 9, 0, Math.PI * 2);
      } else {
        // star / sparkle
        ctx.moveTo(ox + 24, oy + 2);
        ctx.lineTo(ox + 30, oy + 18);
        ctx.lineTo(ox + 46, oy + 24);
        ctx.lineTo(ox + 30, oy + 30);
        ctx.lineTo(ox + 24, oy + 46);
        ctx.lineTo(ox + 18, oy + 30);
        ctx.lineTo(ox + 2, oy + 24);
        ctx.lineTo(ox + 18, oy + 18);
        ctx.closePath();
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function FakeWaChat() {
  const [theme, setTheme] = useState<WaTheme>('dark');
  const [phoneTime, setPhoneTime] = useState('19:46');
  const [battery, setBattery] = useState(84);
  const [network, setNetwork] = useState('5G');
  const [showWifi, setShowWifi] = useState(true);

  const [contactName, setContactName] = useState('Nadia Putri');
  const [contactStatus, setContactStatus] = useState('online');
  const [verified, setVerified] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bgUrl, setBgUrl] = useState('');

  const [dateChip, setDateChip] = useState('HARI INI');
  const [showEncryption, setShowEncryption] = useState(true);
  const [messages, setMessages] = useState<WaMessage[]>([
    {
      id: 'm1',
      sender: 'incoming',
      text: 'Halo, nanti malam jadi ketemu kan di kafe biasa?',
      time: '19.44',
      tick: 'none',
    },
    {
      id: 'm2',
      sender: 'outgoing',
      text: 'Jadi dong! Aku berangkat jam 19.30 ya, tunggu sebentar 😊',
      time: '19.45',
      tick: 'read',
    },
    {
      id: 'm3',
      sender: 'incoming',
      text: 'Sip, aku udah pesan meja di pojok dekat jendela.',
      time: '19.46',
      tick: 'none',
      reaction: '❤️',
    },
  ]);

  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [blurOnMenu, setBlurOnMenu] = useState(true);
  const [exporting, setExporting] = useState(false);

  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pal = WA_PALETTE[theme];

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>, setter: (val: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const updateMessage = (id: string, patch: Partial<WaMessage>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const addMessage = (sender: 'incoming' | 'outgoing') => {
    const nowId = `m-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: nowId,
        sender,
        text: sender === 'incoming' ? 'Oke siap!' : 'Siap, meluncur!',
        time: phoneTime.replace(':', '.'),
        tick: sender === 'outgoing' ? 'read' : 'none',
      },
    ]);
  };

  const removeMessage = (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    if (selectedMsgId === id) setSelectedMsgId(null);
  };

  const moveMessage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= messages.length) return;
    setMessages((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleDownload = async () => {
    setExporting(true);
    try {
      const canvas = exportCanvasRef.current || document.createElement('canvas');
      const W = 1080;
      const H = 2400;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Authentic Wallpaper
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);
      const bgImg = await loadImg(bgUrl);
      if (bgImg) {
        ctx.save();
        if (blurOnMenu && selectedMsgId) ctx.filter = 'blur(22px)';
        const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        drawDoodleWallpaper(ctx, W, H, pal.doodleStroke);
      }

      const menuActive = Boolean(selectedMsgId && messages.some((m) => m.id === selectedMsgId));
      if (menuActive && blurOnMenu) {
        ctx.fillStyle = theme === 'dark' ? 'rgba(6,10,14,0.52)' : 'rgba(17,27,33,0.38)';
        ctx.fillRect(0, 0, W, H);
      }

      // 2. Android Status Bar
      ctx.fillStyle = theme === 'light' ? pal.headerBg : pal.headerBg;
      ctx.fillRect(0, 0, W, 118);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 36px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(phoneTime, 58, 62);

      // Signal bars + Wi-Fi + Battery
      ctx.textAlign = 'right';
      ctx.font = '600 30px "Plus Jakarta Sans", system-ui, sans-serif';
      const rightInfo = `${network}${showWifi ? '  Wi-Fi' : ''}  ${battery}%`;
      ctx.fillText(rightInfo, W - 128, 62);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3.5;
      drawRoundRect(ctx, W - 110, 44, 56, 36, 7);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W - 52, 55, 6, 14);
      const fillW = Math.max(6, Math.round(44 * (Math.max(1, Math.min(100, battery)) / 100)));
      ctx.fillStyle = battery <= 20 ? '#ef4444' : '#ffffff';
      ctx.fillRect(W - 104, 50, fillW, 24);

      // 3. WhatsApp Header
      const headerTop = 118;
      const headerH = 166;
      ctx.fillStyle = pal.headerBg;
      ctx.fillRect(0, headerTop, W, headerH);
      ctx.fillStyle = pal.headerBorder;
      ctx.fillRect(0, headerTop + headerH - 2, W, 2);

      // Back arrow
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(64, headerTop + 83);
      ctx.lineTo(36, headerTop + 83);
      ctx.moveTo(50, headerTop + 67);
      ctx.lineTo(34, headerTop + 83);
      ctx.lineTo(50, headerTop + 99);
      ctx.stroke();

      // Avatar
      const avImg = await loadImg(avatarUrl);
      const avX = 148;
      const avY = headerTop + 83;
      const avR = 52;
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avR, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      if (avImg) {
        const s = Math.max((avR * 2) / avImg.naturalWidth, (avR * 2) / avImg.naturalHeight);
        const dw = avImg.naturalWidth * s;
        const dh = avImg.naturalHeight * s;
        ctx.drawImage(avImg, avX - dw / 2, avY - dh / 2, dw, dh);
      } else {
        ctx.fillStyle = '#526570';
        ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((contactName || 'W').charAt(0).toUpperCase(), avX, avY + 2);
      }
      ctx.restore();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 42px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const displayContact = contactName.slice(0, 22);
      ctx.fillText(displayContact, 224, headerTop + 66);
      if (verified) {
        const tw = ctx.measureText(displayContact).width;
        ctx.fillStyle = '#25d366';
        ctx.beginPath();
        ctx.arc(224 + tw + 26, headerTop + 66, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(224 + tw + 18, headerTop + 66);
        ctx.lineTo(224 + tw + 24, headerTop + 72);
        ctx.lineTo(224 + tw + 35, headerTop + 59);
        ctx.stroke();
      }
      ctx.fillStyle = theme === 'light' ? 'rgba(255,255,255,0.88)' : '#aebac1';
      ctx.font = '400 30px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(contactStatus.slice(0, 32), 224, headerTop + 112);

      // Header right icons (video, phone, 3 dots)
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      // Video camera
      drawRoundRect(ctx, W - 266, headerTop + 65, 42, 34, 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W - 224, headerTop + 76);
      ctx.lineTo(W - 208, headerTop + 67);
      ctx.lineTo(W - 208, headerTop + 97);
      ctx.lineTo(W - 224, headerTop + 88);
      ctx.stroke();
      // Phone icon arc
      ctx.beginPath();
      ctx.arc(W - 144, headerTop + 82, 18, 0.3, Math.PI * 1.15);
      ctx.stroke();
      // 3 vertical dots
      ctx.fillStyle = '#ffffff';
      for (const dy of [-18, 0, 18]) {
        ctx.beginPath();
        ctx.arc(W - 62, headerTop + 82 + dy, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Messages stream
      let y = headerTop + headerH + 34;

      if (dateChip.trim()) {
        ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
        const dw = Math.max(170, ctx.measureText(dateChip.toUpperCase()).width + 54);
        ctx.fillStyle = pal.chipBg;
        drawRoundRect(ctx, (W - dw) / 2, y, dw, 58, 18);
        ctx.fill();
        ctx.fillStyle = pal.chipText;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dateChip.toUpperCase(), W / 2, y + 30);
        y += 88;
      }

      if (showEncryption) {
        ctx.fillStyle = pal.encryptBg;
        drawRoundRect(ctx, 90, y, W - 180, 114, 22);
        ctx.fill();
        ctx.fillStyle = pal.encryptText;
        ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Pesan dan panggilan terenkripsi secara end-to-end.', W / 2, y + 40);
        ctx.fillText('Tidak seorang pun di luar chat ini yang dapat membacanya.', W / 2, y + 76);
        y += 148;
      }

      const maxBubbleW = Math.round(W * 0.76);
      const lineH = 52;
      ctx.font = '400 38px "DM Sans", system-ui, sans-serif';

      for (let i = 0; i < messages.length; i++) {
        const m = messages[i];
        const prev = i > 0 ? messages[i - 1] : null;
        const isFirstOfGroup = !prev || prev.sender !== m.sender;
        const isOut = m.sender === 'outgoing';
        const isSelected = selectedMsgId === m.id;
        const lines = wrapLines(ctx, m.text || ' ', maxBubbleW - 140);
        const longest = Math.max(130, ...lines.map((l) => ctx.measureText(l).width));
        const timeReserve = isOut && m.tick !== 'none' ? 168 : 112;
        const singleLineFits =
          lines.length === 1 && longest + timeReserve + 54 <= maxBubbleW;
        const bubbleW = singleLineFits
          ? longest + timeReserve + 54
          : Math.min(maxBubbleW, Math.max(longest + 58, 280));
        const bubbleH = singleLineFits ? 94 : lines.length * lineH + 64;
        const bx = isOut ? W - 46 - bubbleW : 46;

        // If selected context menu active, draw reaction pill above
        if (isSelected) {
          const pillW = 620;
          const pillH = 92;
          const px = isOut ? W - 46 - pillW : 46;
          ctx.fillStyle = pal.menuBg;
          drawRoundRect(ctx, px, y, pillW, pillH, pillH / 2);
          ctx.fill();
          ctx.font = '44px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          EMOJIS.forEach((em, idx) => {
            const ex = px + 62 + idx * 84;
            if (m.reaction === em) {
              ctx.fillStyle = 'rgba(255,255,255,0.16)';
              ctx.beginPath();
              ctx.arc(ex, y + pillH / 2, 32, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillText(em, ex, y + pillH / 2 + 2);
          });
          y += pillH + 16;
        }

        // Bubble shadow (subtle in light mode)
        ctx.save();
        if (theme === 'light') {
          ctx.shadowColor = 'rgba(0,0,0,0.08)';
          ctx.shadowBlur = 4;
          ctx.shadowOffsetY = 2;
        }
        ctx.fillStyle = isOut ? pal.outBubble : pal.inBubble;
        drawRoundRect(ctx, bx, y, bubbleW, bubbleH, 24);
        ctx.fill();

        // Authentic SVG-like Bubble Tail on first message of group
        if (isFirstOfGroup) {
          ctx.beginPath();
          if (isOut) {
            ctx.moveTo(bx + bubbleW - 14, y);
            ctx.lineTo(bx + bubbleW + 18, y);
            ctx.quadraticCurveTo(bx + bubbleW + 4, y + 18, bx + bubbleW - 2, y + 32);
          } else {
            ctx.moveTo(bx + 14, y);
            ctx.lineTo(bx - 18, y);
            ctx.quadraticCurveTo(bx - 4, y + 18, bx + 2, y + 32);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // Text
        ctx.fillStyle = pal.textMain;
        ctx.font = '400 38px "DM Sans", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        lines.forEach((l, li) => {
          ctx.fillText(l, bx + 28, y + 22 + li * lineH);
        });

        // Time + crisp ticks
        ctx.font = '400 24px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = theme === 'dark' ? 'rgba(233,237,239,0.62)' : 'rgba(17,27,33,0.52)';
        const tickOffset = isOut && m.tick !== 'none' ? 62 : 22;
        ctx.fillText(m.time, bx + bubbleW - tickOffset, y + bubbleH - 16);
        if (isOut && m.tick !== 'none') {
          const tickColor =
            m.tick === 'read' ? '#53bdeb' : theme === 'dark' ? 'rgba(233,237,239,0.68)' : '#667781';
          drawVectorTicks(ctx, bx + bubbleW - 18, y + bubbleH - 25, m.tick, tickColor);
        }

        // Reaction badge
        if (m.reaction) {
          const rx = isOut ? bx + 26 : bx + 26;
          const ry = y + bubbleH - 8;
          ctx.fillStyle = pal.menuBg;
          ctx.strokeStyle = pal.bg;
          ctx.lineWidth = 4;
          drawRoundRect(ctx, rx, ry - 12, 62, 48, 24);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '30px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(m.reaction, rx + 31, ry + 13);
          y += 28;
        }

        // Context menu below selected message
        if (isSelected) {
          const menuW = 540;
          const rowH = 74;
          const menuH = MENU_ITEMS.length * rowH;
          const mx = isOut ? W - 46 - menuW : 46;
          y += bubbleH + 18;
          ctx.fillStyle = pal.menuBg;
          drawRoundRect(ctx, mx, y, menuW, menuH, 28);
          ctx.fill();
          MENU_ITEMS.forEach((it, idx) => {
            const ry = y + idx * rowH;
            if (idx > 0) {
              ctx.fillStyle = pal.menuBorder;
              ctx.fillRect(mx + 24, ry, menuW - 48, 2);
            }
            ctx.fillStyle = 'danger' in it && it.danger ? '#f15c6d' : pal.textMain;
            ctx.font = '500 34px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(it.label, mx + 36, ry + rowH / 2);
          });
          y += menuH + 22;
        } else {
          y += bubbleH + (isFirstOfGroup ? 20 : 12);
        }
      }

      // 5. Authentic Bottom Compose Bar + Mic Button
      const barY = H - 156;
      ctx.fillStyle = pal.composeBg;
      drawRoundRect(ctx, 26, barY, W - 186, 114, 57);
      ctx.fill();
      ctx.fillStyle = pal.composePlaceholder;
      ctx.font = '400 38px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('Ketik pesan', 124, barY + 58);
      // Emoji circle
      ctx.strokeStyle = pal.composePlaceholder;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(76, barY + 57, 22, 0, Math.PI * 2);
      ctx.stroke();

      // Green mic FAB
      ctx.fillStyle = '#00a884';
      ctx.beginPath();
      ctx.arc(W - 88, barY + 57, 57, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      drawRoundRect(ctx, W - 101, barY + 30, 26, 40, 13);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(W - 88, barY + 56, 22, 0, Math.PI);
      ctx.moveTo(W - 88, barY + 78);
      ctx.lineTo(W - 88, barY + 90);
      ctx.stroke();

      // Android gesture pill bar
      ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.34)' : 'rgba(17,27,33,0.28)';
      drawRoundRect(ctx, (W - 320) / 2, H - 30, 320, 12, 6);
      ctx.fill();

      const link = document.createElement('a');
      link.download = `xztools-wa-${theme}-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png', 1.0);
      link.click();
    } finally {
      setExporting(false);
    }
  };

  const selectedMessage = messages.find((m) => m.id === selectedMsgId) || null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" data-testid="fakewa-view">
      <canvas ref={exportCanvasRef} className="hidden" />

      {/* SETTINGS PANEL */}
      <div className="lg:col-span-7 min-w-0 overflow-hidden glass-panel rounded-3xl p-5 space-y-5 text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold flex items-center gap-2 text-[#4fd1a2]">
            <MessageSquare className="w-5 h-5" /> Generator Chat WA Realistis
          </h2>
          <div className="inline-flex rounded-xl border border-white/12 p-0.5 bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                theme === 'dark' ? 'bg-white text-[#0b0f17]' : 'text-[#9aa7bc]'
              }`}
            >
              Gelap
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                theme === 'light' ? 'bg-white text-[#0b0f17]' : 'text-[#9aa7bc]'
              }`}
            >
              Terang
            </button>
          </div>
        </div>

        {/* Status Bar */}
        <div className="space-y-3 border-t border-white/[0.08] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-[#7fb0ee]" /> Status Bar HP
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-[#9aa7bc] block mb-1">Jam</label>
              <input
                type="text"
                value={phoneTime}
                onChange={(e) => setPhoneTime(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-1.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs text-[#9aa7bc] block mb-1">Baterai ({battery}%)</label>
              <input
                type="range"
                min="1"
                max="100"
                value={battery}
                onChange={(e) => setBattery(Number(e.target.value))}
                className="w-full accent-[#4fd1a2] mt-2"
              />
            </div>
            <div>
              <label className="text-xs text-[#9aa7bc] block mb-1">Jaringan</label>
              <select
                value={network}
                onChange={(e) => setNetwork(e.target.value)}
                className="w-full glass-input rounded-xl px-2.5 py-1.5 text-sm bg-[#0b0f17] text-white"
              >
                <option value="5G">5G</option>
                <option value="4G+">4G+</option>
                <option value="4G">4G</option>
                <option value="LTE">LTE</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showWifi}
                  onChange={(e) => setShowWifi(e.target.checked)}
                  className="accent-[#4fd1a2]"
                />
                Wi-Fi
              </label>
            </div>
          </div>
        </div>

        {/* Contact Header */}
        <div className="space-y-3 border-t border-white/[0.08] pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#9aa7bc] block mb-1">Nama Kontak</label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-[#9aa7bc] block mb-1">Status</label>
              <input
                type="text"
                value={contactStatus}
                onChange={(e) => setContactStatus(e.target.value)}
                placeholder="online / mengetik... / terakhir dilihat"
                className="w-full glass-input rounded-xl px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="min-h-[34px] px-3 rounded-xl glass-btn-secondary inline-flex items-center cursor-pointer">
              <span>{avatarUrl ? 'Ganti Foto Profil' : 'Foto Profil'}</span>
              <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, setAvatarUrl)} className="sr-only" />
            </label>
            <label className="min-h-[34px] px-3 rounded-xl glass-btn-secondary inline-flex items-center cursor-pointer">
              <span>{bgUrl ? 'Ganti Wallpaper' : 'Wallpaper Kustom'}</span>
              <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, setBgUrl)} className="sr-only" />
            </label>
            {bgUrl && (
              <button type="button" onClick={() => setBgUrl('')} className="text-[#ee7784] hover:underline">
                Reset Wallpaper
              </button>
            )}
            <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
              <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} className="accent-[#4fd1a2]" />
              Centang Hijau
            </label>
          </div>
        </div>

        {/* Multi-Message Conversation Editor */}
        <div className="space-y-3 border-t border-white/[0.08] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
              Daftar Pesan ({messages.length})
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => addMessage('incoming')}
                className="px-2.5 py-1.5 rounded-lg glass-btn-secondary text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Masuk
              </button>
              <button
                type="button"
                onClick={() => addMessage('outgoing')}
                className="px-2.5 py-1.5 rounded-lg glass-btn-primary text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Keluar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <input
              type="text"
              value={dateChip}
              onChange={(e) => setDateChip(e.target.value)}
              placeholder="Label tanggal (contoh: HARI INI)"
              className="glass-input rounded-xl px-3 py-1.5 text-xs"
            />
            <div className="flex flex-wrap items-center gap-3 px-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEncryption}
                  onChange={(e) => setShowEncryption(e.target.checked)}
                  className="accent-[#4fd1a2]"
                />
                Info Enkripsi
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blurOnMenu}
                  onChange={(e) => setBlurOnMenu(e.target.checked)}
                  className="accent-[#4fd1a2]"
                />
                Blur Menu
              </label>
            </div>
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {messages.map((m, idx) => (
              <div
                key={m.id}
                className={`rounded-2xl p-3 border space-y-2 ${
                  selectedMsgId === m.id
                    ? 'bg-[#4fd1a2]/10 border-[#4fd1a2]/40'
                    : 'bg-white/[0.03] border-white/[0.08]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={m.sender}
                      onChange={(e) => updateMessage(m.id, { sender: e.target.value as 'incoming' | 'outgoing' })}
                      className="glass-input rounded-lg px-2 py-1 bg-[#0b0f17] text-white"
                    >
                      <option value="incoming">Masuk</option>
                      <option value="outgoing">Keluar</option>
                    </select>
                    <input
                      type="text"
                      value={m.time}
                      onChange={(e) => updateMessage(m.id, { time: e.target.value })}
                      className="w-16 glass-input rounded-lg px-2 py-1 font-mono"
                    />
                    {m.sender === 'outgoing' && (
                      <select
                        value={m.tick}
                        onChange={(e) => updateMessage(m.id, { tick: e.target.value as TickStatus })}
                        className="glass-input rounded-lg px-1.5 py-1 bg-[#0b0f17] text-white"
                      >
                        <option value="read">Biru</option>
                        <option value="double">2 Abu</option>
                        <option value="single">1 Abu</option>
                        <option value="none">No Tick</option>
                      </select>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedMsgId((s) => (s === m.id ? null : m.id))}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold ${
                        selectedMsgId === m.id ? 'bg-[#4fd1a2] text-[#0b0f17]' : 'bg-white/10 text-white'
                      }`}
                    >
                      Menu Tekan
                    </button>
                    <button
                      type="button"
                      onClick={() => moveMessage(idx, -1)}
                      aria-label="Naikkan pesan"
                      className="p-1 rounded bg-white/5 hover:bg-white/15"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMessage(m.id)}
                      aria-label="Hapus pesan"
                      className="p-1 rounded text-[#ee7784] hover:bg-white/10"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={m.text}
                  onChange={(e) => updateMessage(m.id, { text: e.target.value })}
                  data-testid={idx === 0 ? 'fakewa-message-input' : undefined}
                  className="w-full glass-input rounded-xl px-3 py-1.5 text-xs"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-[#8f9eb6] shrink-0">Reaksi:</span>
                  {EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => updateMessage(m.id, { reaction: m.reaction === em ? null : em })}
                      className={`w-6 h-6 shrink-0 rounded-full text-xs flex items-center justify-center ${
                        m.reaction === em ? 'bg-white/25' : 'bg-white/5 hover:bg-white/15'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* PHONE PREVIEW */}
      <div className="lg:col-span-5 min-w-0 flex flex-col items-center space-y-4">
        <div
          className="w-full max-w-[330px] h-[680px] rounded-[34px] border-[6px] border-slate-800 overflow-hidden relative flex flex-col shadow-2xl select-none"
          style={{ backgroundColor: pal.bg }}
          data-testid="fakewa-phone-preview"
        >
          {/* Wallpaper */}
          <div
            className={`absolute inset-0 bg-cover bg-center ${
              blurOnMenu && selectedMessage ? 'blur-[6px] scale-105' : ''
            }`}
            style={{
              backgroundImage: bgUrl
                ? `url(${bgUrl})`
                : getDoodleSvgDataUrl(theme === 'dark' ? 'rgba(255,255,255,0.055)' : 'rgba(17,27,33,0.07)'),
              backgroundSize: bgUrl ? 'cover' : '118px 118px',
              backgroundPosition: bgUrl ? 'center' : '0 0',
              backgroundRepeat: bgUrl ? 'no-repeat' : 'repeat',
            }}
          />
          {blurOnMenu && selectedMessage && (
            <div className={`absolute inset-0 ${theme === 'dark' ? 'bg-black/45' : 'bg-black/30'}`} />
          )}

          {/* Status Bar */}
          <div
            className="relative z-10 flex justify-between items-center px-5 pt-2 pb-1 text-[11px] font-semibold text-white"
            style={{ backgroundColor: pal.headerBg }}
          >
            <span>{phoneTime}</span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px]">{network}</span>
              <Signal className="w-3 h-3" />
              {showWifi && <Wifi className="w-3 h-3" />}
              <span className="text-[10px]">{battery}%</span>
              <Battery className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* WA Header */}
          <div
            className="relative z-10 flex items-center gap-1.5 px-2 py-2 text-white"
            style={{
              backgroundColor: pal.headerBg,
              borderBottom: `1px solid ${pal.headerBorder}`,
            }}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <div className="w-8 h-8 rounded-full bg-[#526570] overflow-hidden flex items-center justify-center text-xs font-bold shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt="avatar" className="w-full h-full object-cover" />
              ) : (
                contactName.charAt(0).toUpperCase()
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1 text-[13px] font-semibold leading-tight">
                <span className="truncate">{contactName}</span>
                {verified && <BadgeCheck className="w-3.5 h-3.5 text-[#25d366] shrink-0" />}
              </div>
              <div className="text-[10.5px] opacity-80 truncate leading-tight">{contactStatus}</div>
            </div>
            <Video className="w-4 h-4 shrink-0 opacity-90" />
            <Phone className="w-3.5 h-3.5 shrink-0 opacity-90 ml-1" />
            <MoreVertical className="w-4 h-4 shrink-0 opacity-90" />
          </div>

          {/* Messages */}
          <div className="relative z-10 flex-1 overflow-y-auto px-3 py-3 space-y-1.5 flex flex-col">
            {dateChip.trim() && (
              <div
                className="self-center px-3 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wide shadow-sm mb-1"
                style={{ backgroundColor: pal.chipBg, color: pal.chipText }}
              >
                {dateChip}
              </div>
            )}

            {showEncryption && (
              <div
                className="self-center max-w-[92%] px-3 py-1.5 rounded-lg text-[9.5px] leading-snug text-center mb-2 flex items-start gap-1.5 shadow-sm"
                style={{ backgroundColor: pal.encryptBg, color: pal.encryptText }}
              >
                <Lock className="w-2.5 h-2.5 shrink-0 mt-0.5" />
                <span>Pesan dan panggilan terenkripsi secara end-to-end. Tidak seorang pun di luar chat ini yang dapat membacanya.</span>
              </div>
            )}

            {messages.map((m, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const isFirst = !prev || prev.sender !== m.sender;
              const isOut = m.sender === 'outgoing';
              const isSelected = selectedMsgId === m.id;
              return (
                <div
                  key={m.id}
                  onClick={() => setSelectedMsgId((s) => (s === m.id ? null : m.id))}
                  className={`flex flex-col ${isOut ? 'items-end' : 'items-start'} ${isFirst ? 'mt-2' : 'mt-0.5'} cursor-pointer`}
                >
                  {isSelected && (
                    <div
                      className="mb-1 px-2.5 py-1 rounded-full shadow-xl flex items-center gap-1.5 border"
                      style={{ backgroundColor: pal.menuBg, borderColor: pal.menuBorder }}
                    >
                      {EMOJIS.map((em) => (
                        <span key={em} className="text-sm">{em}</span>
                      ))}
                    </div>
                  )}

                  <div
                    className={`relative max-w-[82%] px-2.5 py-1.5 rounded-xl text-[12.5px] leading-snug shadow-sm ${
                      isFirst ? (isOut ? 'rounded-tr-none' : 'rounded-tl-none') : ''
                    } ${m.reaction ? 'mb-2.5' : ''}`}
                    style={{
                      backgroundColor: isOut ? pal.outBubble : pal.inBubble,
                      color: pal.textMain,
                    }}
                  >
                    {/* Authentic Bubble Tail */}
                    {isFirst && (
                      <svg
                        viewBox="0 0 8 13"
                        className={`w-2 h-3 absolute top-0 ${isOut ? '-right-1.5' : '-left-1.5 scale-x-[-1]'}`}
                        fill={isOut ? pal.outBubble : pal.inBubble}
                      >
                        <path d="M5.188 1H0v11.193l6.467-8.625C7.526 2.156 6.958 1 5.188 1z" />
                      </svg>
                    )}

                    <span className="break-words">{m.text}</span>
                    <span
                      className="inline-flex items-center gap-0.5 float-right ml-2 mt-1.5 text-[9.5px] leading-none"
                      style={{ color: theme === 'dark' ? 'rgba(233,237,239,0.62)' : '#667781' }}
                    >
                      {m.time}
                      {isOut && m.tick === 'single' && <Check className="w-3 h-3" />}
                      {isOut && m.tick === 'double' && <CheckCheck className="w-3 h-3" />}
                      {isOut && m.tick === 'read' && <CheckCheck className="w-3 h-3 text-[#53bdeb]" />}
                    </span>

                    {m.reaction && (
                      <span
                        className="absolute -bottom-3 left-2 px-1.5 py-0.2 rounded-full text-[10px] shadow border"
                        style={{ backgroundColor: pal.menuBg, borderColor: pal.bg }}
                      >
                        {m.reaction}
                      </span>
                    )}
                  </div>

                  {isSelected && (
                    <div
                      className="mt-1.5 w-44 rounded-xl shadow-2xl border overflow-hidden divide-y"
                      style={{ backgroundColor: pal.menuBg, borderColor: pal.menuBorder }}
                    >
                      {MENU_ITEMS.map(({ key, label, Icon, ...rest }) => {
                        const danger = 'danger' in rest && rest.danger;
                        return (
                          <div
                            key={key}
                            className="px-3.5 py-2 text-[11.5px] flex items-center justify-between"
                            style={{ color: danger ? '#f15c6d' : pal.textMain }}
                          >
                            <span>{label}</span>
                            <Icon className="w-3.5 h-3.5 opacity-80" />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Authentic Bottom Compose Bar */}
          <div className="relative z-10 px-2 pb-2 pt-1 flex items-center gap-1.5">
            <div
              className="flex-1 h-10 rounded-full px-3 flex items-center gap-2 shadow-sm"
              style={{ backgroundColor: pal.composeBg }}
            >
              <Smile className="w-4 h-4 shrink-0" style={{ color: pal.composePlaceholder }} />
              <span className="flex-1 text-[13px]" style={{ color: pal.composePlaceholder }}>
                Ketik pesan
              </span>
              <Paperclip className="w-4 h-4 shrink-0 -rotate-45" style={{ color: pal.composePlaceholder }} />
              <Camera className="w-4 h-4 shrink-0" style={{ color: pal.composePlaceholder }} />
            </div>
            <div className="w-10 h-10 rounded-full bg-[#00a884] text-white flex items-center justify-center shrink-0 shadow-md">
              <Mic className="w-4 h-4" />
            </div>
          </div>
          {/* Android Gesture Navigation Pill */}
          <div className="relative z-10 pb-2 pt-0.5 flex justify-center">
            <div
              className="w-24 h-1 rounded-full"
              style={{ backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.34)' : 'rgba(17,27,33,0.28)' }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={exporting}
          data-testid="fakewa-download-btn"
          className="w-full max-w-[330px] min-h-[48px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm rounded-2xl transition-colors"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Menyimpan PNG HD...' : 'Simpan Gambar PNG HD (1080×2400)'}
        </button>
      </div>
    </div>
  );
}
