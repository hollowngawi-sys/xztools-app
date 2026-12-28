import { useRef, useState, type ChangeEvent } from 'react';
import {
  Battery,
  Check,
  CheckCheck,
  Download,
  MessageSquare,
  Signal,
  Smartphone,
  Wifi,
} from 'lucide-react';

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '😱'];

const MENU_ITEMS = [
  { label: 'Balas', icon: '↩️' },
  { label: 'Teruskan', icon: '↪️' },
  { label: 'Salin', icon: '📋' },
  { label: 'Beri Bintang', icon: '⭐' },
  { label: 'Sematkan', icon: '📌' },
  { label: 'Laporkan', icon: '⚠️' },
  { label: 'Hapus', icon: '🗑️', danger: true },
];

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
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
      if (ctx.measureText(test).width <= maxW) {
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

export function FakeWaChat() {
  // Status Bar States
  const [phoneTime, setPhoneTime] = useState('19:46');
  const [battery, setBattery] = useState(85);
  const [network, setNetwork] = useState('5G');
  const [showWifi, setShowWifi] = useState(true);

  // Header States
  const [contactName, setContactName] = useState('Doi ❤️');
  const [contactStatus, setContactStatus] = useState('online');
  const [avatarUrl, setAvatarUrl] = useState('');

  // Chat & Context Menu States
  const [bgUrl, setBgUrl] = useState('');
  const [blurBackground, setBlurBackground] = useState(true);
  const [senderType, setSenderType] = useState<'incoming' | 'outgoing'>('incoming');
  const [messageText, setMessageText] = useState('Nanti malam jadi keluar bareng kan?');
  const [msgTime, setMsgTime] = useState('19.46');
  const [tickStatus, setTickStatus] = useState<'none' | 'single' | 'double' | 'read'>('read');
  const [showContextMenu, setShowContextMenu] = useState(true);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>('❤️');
  const [exporting, setExporting] = useState(false);

  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

  // Real 1-click HD PNG Export via HTML5 Canvas (960x1920, zero external libraries needed!)
  const handleDownload = async () => {
    setExporting(true);
    try {
      const canvas = exportCanvasRef.current || document.createElement('canvas');
      const W = 960;
      const H = 1920;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Base background
      ctx.fillStyle = '#0b141a';
      ctx.fillRect(0, 0, W, H);

      const bgImg = await loadImg(bgUrl);
      if (bgImg) {
        ctx.save();
        if (blurBackground) ctx.filter = 'blur(26px)';
        const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight) * 1.08;
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.globalAlpha = blurBackground ? 0.45 : 0.85;
        ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(31,44,52,0.55)';
        for (let y = 24; y < H; y += 48) {
          for (let x = 24; x < W; x += 48) {
            ctx.beginPath();
            ctx.arc(x, y, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (blurBackground && showContextMenu) {
        ctx.fillStyle = 'rgba(6,10,14,0.48)';
        ctx.fillRect(0, 0, W, H);
      }

      // 2. Status bar
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(phoneTime, 54, 62);

      // Right status icons (battery + wifi + network)
      ctx.textAlign = 'right';
      const rightLabel = `${network}   ${showWifi ? 'Wi-Fi   ' : ''}${battery}%`;
      ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(rightLabel, W - 118, 62);

      // Crisp battery icon
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
      drawRoundRect(ctx, W - 102, 46, 52, 32, 6);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W - 48, 56, 5, 12);
      const fillW = Math.max(4, Math.round(42 * (Math.max(1, Math.min(100, battery)) / 100)));
      ctx.fillStyle = battery <= 20 ? '#ef4444' : '#ffffff';
      ctx.fillRect(W - 97, 51, fillW, 22);

      // 3. WA Header
      ctx.fillStyle = 'rgba(31,44,52,0.92)';
      ctx.fillRect(0, 112, W, 150);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0, 260, W, 2);

      ctx.fillStyle = '#e9edef';
      ctx.font = '600 48px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('←', 36, 187);

      // Avatar circle
      const avImg = await loadImg(avatarUrl);
      const avX = 152;
      const avY = 187;
      const avR = 46;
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
        ctx.fillStyle = '#475569';
        ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 40px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText((contactName || 'W').charAt(0).toUpperCase(), avX, avY + 2);
      }
      ctx.restore();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(contactName.slice(0, 26), 224, 170);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(contactStatus.slice(0, 32), 224, 214);

      // 4. Center Chat Cluster
      const isOut = senderType === 'outgoing';
      ctx.font = '500 38px "DM Sans", system-ui, sans-serif';
      const maxBubbleW = W * 0.72;
      const lines = wrapLines(ctx, messageText || ' ', maxBubbleW - 70);
      const lineH = 52;
      const longestLine = Math.max(
        180,
        ...lines.map((l) => ctx.measureText(l).width)
      );
      const tickPad = isOut && tickStatus !== 'none' ? 56 : 0;
      const bubbleW = Math.min(maxBubbleW, Math.max(longestLine + 64, 250) + 120 + tickPad);
      const bubbleH = Math.max(110, lines.length * lineH + 58);

      const totalH = (showContextMenu ? 120 : 0) + bubbleH + (selectedEmoji ? 30 : 0) + (showContextMenu ? 540 : 0);
      let cursorY = Math.max(320, Math.round((H + 260 - totalH) / 2));

      // Emoji reaction pill
      if (showContextMenu) {
        const barW = 730;
        const barH = 98;
        const barX = isOut ? W - 48 - barW : 48;
        ctx.fillStyle = '#233138';
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        drawRoundRect(ctx, barX, cursorY, barW, barH, barH / 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = '46px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        EMOJIS.forEach((em, idx) => {
          const ex = barX + 64 + idx * 88;
          if (selectedEmoji === em) {
            ctx.fillStyle = 'rgba(255,255,255,0.16)';
            ctx.beginPath();
            ctx.arc(ex, cursorY + barH / 2, 34, 0, Math.PI * 2);
            ctx.fill();
          }
          // Reset fillStyle to opaque white so emojis never inherit translucent pill alpha
          ctx.fillStyle = '#ffffff';
          ctx.fillText(em, ex, cursorY + barH / 2 + 2);
        });
        // Plus icon circle
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.arc(barX + barW - 52, cursorY + barH / 2, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 38px system-ui, sans-serif';
        ctx.fillText('+', barX + barW - 52, cursorY + barH / 2 + 1);

        cursorY += barH + 22;
      }

      // Chat Bubble
      const bubbleX = isOut ? W - 48 - bubbleW : 48;
      ctx.fillStyle = isOut ? '#005c4b' : '#202c33';
      drawRoundRect(ctx, bubbleX, cursorY, bubbleW, bubbleH, 28);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '500 38px "DM Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.forEach((l, idx) => {
        ctx.fillText(l, bubbleX + 34, cursorY + 26 + idx * lineH);
      });

      // Timestamp & ticks
      const tickStr =
        !isOut || tickStatus === 'none'
          ? ''
          : tickStatus === 'single'
            ? ' ✓'
            : ' ✓✓';
      ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(226,232,240,0.78)';
      ctx.fillText(msgTime, bubbleX + bubbleW - (tickStr ? 66 : 26), cursorY + bubbleH - 18);
      if (tickStr) {
        ctx.fillStyle = tickStatus === 'read' ? '#38bdf8' : 'rgba(226,232,240,0.78)';
        ctx.font = '700 26px system-ui, sans-serif';
        ctx.fillText(tickStr.trim(), bubbleX + bubbleW - 22, cursorY + bubbleH - 18);
      }

      // Selected emoji reaction badge on bubble
      if (selectedEmoji) {
        const badgeX = bubbleX + 36;
        const badgeY = cursorY + bubbleH - 6;
        ctx.fillStyle = '#233138';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3;
        drawRoundRect(ctx, badgeX, badgeY - 18, 66, 52, 26);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '32px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(selectedEmoji, badgeX + 33, badgeY + 9);
      }

      cursorY += bubbleH + (selectedEmoji ? 44 : 24);

      // Context menu pop-up
      if (showContextMenu) {
        const menuW = 540;
        const rowH = 74;
        const menuH = MENU_ITEMS.length * rowH;
        const menuX = isOut ? W - 48 - menuW : 48;
        ctx.fillStyle = 'rgba(35,49,56,0.96)';
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 2;
        drawRoundRect(ctx, menuX, cursorY, menuW, menuH, 32);
        ctx.fill();
        ctx.stroke();

        MENU_ITEMS.forEach((item, idx) => {
          const ry = cursorY + idx * rowH;
          if (idx > 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.06)';
            ctx.fillRect(menuX + 24, ry, menuW - 48, 2);
          }
          ctx.fillStyle = item.danger ? '#fb7185' : '#f1f5f9';
          ctx.font = '500 34px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.label, menuX + 36, ry + rowH / 2);

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'right';
          ctx.font = '30px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
          ctx.fillText(item.icon, menuX + menuW - 36, ry + rowH / 2);
        });
      }

      const link = document.createElement('a');
      link.download = `xztools-fake-wa-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png', 1.0);
      link.click();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" data-testid="fakewa-view">
      <canvas ref={exportCanvasRef} className="hidden" />

      {/* PANEL PENGATURAN */}
      <div className="lg:col-span-7 min-w-0 overflow-hidden glass-panel rounded-3xl p-5 space-y-5 text-slate-100">
        <h2 className="font-display text-lg font-bold flex items-center gap-2 text-[#4fd1a2]">
          <MessageSquare className="w-5 h-5" /> Generator Fake Chat &amp; Menu WA
        </h2>

        {/* 1. Status Bar HP */}
        <div className="space-y-3 border-t border-white/[0.08] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-[#7fb0ee]" /> Indikator Status Bar
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Jam HP</label>
              <input
                type="text"
                value={phoneTime}
                onChange={(e) => setPhoneTime(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1 whitespace-nowrap">Baterai ({battery}%)</label>
              <input
                type="range"
                min="1"
                max="100"
                value={battery}
                onChange={(e) => setBattery(Number(e.target.value))}
                className="w-full accent-[#4fd1a2] mt-2"
              />
            </div>
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Jaringan</label>
              <select
                value={network}
                onChange={(e) => setNetwork(e.target.value)}
                className="w-full glass-input rounded-xl px-2.5 py-2 text-sm bg-[#0b0f17] text-white"
              >
                <option value="5G">5G</option>
                <option value="4G+">4G+</option>
                <option value="4G">4G</option>
                <option value="LTE">LTE</option>
                <option value="H+">H+</option>
              </select>
            </div>
            <div className="flex items-end pb-2 min-w-0">
              <label className="flex items-center gap-2 text-xs cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showWifi}
                  onChange={(e) => setShowWifi(e.target.checked)}
                  className="accent-[#4fd1a2]"
                />
                Ikon Wi-Fi
              </label>
            </div>
          </div>
        </div>

        {/* 2. Profil & Kontak */}
        <div className="space-y-3 border-t border-white/[0.08] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
            Header Kontak
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Nama Chat</label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Status</label>
              <input
                type="text"
                value={contactStatus}
                onChange={(e) => setContactStatus(e.target.value)}
                placeholder="online / mengetik..."
                className="w-full glass-input rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2 min-w-0">
              <span className="text-xs text-[#9aa7bc] block mb-1">Foto Profil</span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[38px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer">
                  <span>{avatarUrl ? 'Ganti Foto Profil' : 'Pilih Foto Profil'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, setAvatarUrl)}
                    className="sr-only"
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="min-h-[38px] px-3 rounded-xl glass-btn-secondary text-xs text-[#ee7784]"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Isi Pesan & Efek Menu */}
        <div className="space-y-3 border-t border-white/[0.08] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
            Pesan &amp; Tampilan Menu
          </h3>
          <div>
            <label className="text-xs text-[#9aa7bc] block mb-1">Isi Teks Pesan</label>
            <textarea
              rows={2}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              data-testid="fakewa-message-input"
              className="w-full glass-input rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Posisi Chat</label>
              <select
                value={senderType}
                onChange={(e) => setSenderType(e.target.value as 'incoming' | 'outgoing')}
                className="w-full glass-input rounded-xl px-2.5 py-2 text-xs bg-[#0b0f17] text-white"
              >
                <option value="incoming">Masuk (Kiri)</option>
                <option value="outgoing">Keluar (Kanan)</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Jam Pesan</label>
              <input
                type="text"
                value={msgTime}
                onChange={(e) => setMsgTime(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="min-w-0">
              <label className="text-xs text-[#9aa7bc] block mb-1">Centang</label>
              <select
                value={tickStatus}
                onChange={(e) => setTickStatus(e.target.value as 'none' | 'single' | 'double' | 'read')}
                className="w-full glass-input rounded-xl px-2.5 py-2 text-xs bg-[#0b0f17] text-white"
              >
                <option value="none">Tanpa Centang</option>
                <option value="single">Centang 1</option>
                <option value="double">Centang 2 Abu</option>
                <option value="read">Centang 2 Biru</option>
              </select>
            </div>
            <div className="min-w-0">
              <span className="text-xs text-[#9aa7bc] block mb-1">Wallpaper Chat</span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[36px] px-3 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
                  <span>{bgUrl ? 'Ganti Wallpaper' : 'Pilih Wallpaper'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, setBgUrl)}
                    className="sr-only"
                  />
                </label>
                {bgUrl && (
                  <button
                    type="button"
                    onClick={() => setBgUrl('')}
                    className="min-h-[36px] px-2.5 rounded-xl glass-btn-secondary text-xs text-[#ee7784]"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showContextMenu}
                onChange={(e) => setShowContextMenu(e.target.checked)}
                className="accent-[#4fd1a2]"
              />
              Tampilkan Pop-up Reaksi &amp; Menu
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={blurBackground}
                onChange={(e) => setBlurBackground(e.target.checked)}
                className="accent-[#4fd1a2]"
              />
              Efek Blur Latar Belakang
            </label>
          </div>
        </div>
      </div>

      {/* PREVIEW LAYAR HP */}
      <div className="lg:col-span-5 min-w-0 flex flex-col items-center space-y-4">
        <div
          className="w-full max-w-[320px] h-[640px] bg-[#0b141a] rounded-[34px] border-[6px] border-slate-800 overflow-hidden relative flex flex-col shadow-2xl select-none"
          data-testid="fakewa-phone-preview"
        >
          {/* Wallpaper Layer */}
          <div
            className={`absolute inset-0 bg-cover bg-center transition-all ${
              blurBackground ? 'blur-md scale-105 opacity-40' : 'opacity-80'
            }`}
            style={{
              backgroundImage: bgUrl
                ? `url(${bgUrl})`
                : 'radial-gradient(#1f2c34 1px, transparent 1px)',
              backgroundSize: bgUrl ? 'cover' : '16px 16px',
            }}
          />

          {/* Status Bar */}
          <div className="relative z-10 flex justify-between items-center px-5 pt-2.5 pb-1 text-[11px] font-semibold text-white">
            <span>{phoneTime}</span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px]">{network}</span>
              <Signal className="w-3.5 h-3.5" />
              {showWifi && <Wifi className="w-3.5 h-3.5" />}
              <div className="flex items-center gap-0.5">
                <span className="text-[10px]">{battery}%</span>
                <Battery className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* WA Header */}
          <div
            className={`relative z-10 flex items-center gap-2.5 px-3 py-2 bg-[#1f2c34]/90 border-b border-white/5 ${
              blurBackground && showContextMenu ? 'blur-[1.5px] opacity-65' : ''
            }`}
          >
            <span className="text-lg">←</span>
            <div className="w-8 h-8 rounded-full bg-slate-600 overflow-hidden flex items-center justify-center text-xs font-bold shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt="avatar" className="w-full h-full object-cover" />
              ) : (
                contactName.charAt(0)
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate">{contactName}</div>
              <div className="text-[11px] text-slate-300 truncate">{contactStatus}</div>
            </div>
          </div>

          {/* Chat Area */}
          <div className="relative z-10 flex-1 p-4 flex flex-col justify-center">
            {showContextMenu && (
              <div
                className={`mb-2 bg-[#233138] px-3 py-1.5 rounded-full shadow-xl flex items-center gap-2 border border-white/10 ${
                  senderType === 'outgoing' ? 'self-end' : 'self-start'
                }`}
              >
                {EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setSelectedEmoji(emoji === selectedEmoji ? null : emoji)}
                    className={`text-base hover:scale-125 transition-transform ${
                      selectedEmoji === emoji ? 'bg-white/15 rounded-full px-1' : ''
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
                <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-xs text-slate-300">
                  +
                </span>
              </div>
            )}

            {/* Chat Bubble */}
            <div
              className={`max-w-[86%] px-3 py-2 rounded-xl shadow-md relative ${
                senderType === 'outgoing'
                  ? 'self-end bg-[#005c4b] text-white rounded-tr-none'
                  : 'self-start bg-[#202c33] text-white rounded-tl-none'
              }`}
            >
              <div className="flex items-end gap-2">
                <span className="text-[13px] leading-snug break-words">{messageText}</span>
                <span className="text-[10px] text-slate-300/80 flex items-center gap-0.5 shrink-0 translate-y-0.5">
                  {msgTime}
                  {senderType === 'outgoing' && tickStatus === 'single' && <Check className="w-3 h-3" />}
                  {senderType === 'outgoing' && tickStatus === 'double' && <CheckCheck className="w-3 h-3" />}
                  {senderType === 'outgoing' && tickStatus === 'read' && (
                    <CheckCheck className="w-3 h-3 text-sky-400" />
                  )}
                </span>
              </div>
              {selectedEmoji && (
                <div className="absolute -bottom-3 left-2 bg-[#233138] border border-slate-700 rounded-full px-1.5 text-xs shadow">
                  {selectedEmoji}
                </div>
              )}
            </div>

            {/* Context Menu */}
            {showContextMenu && (
              <div
                className={`mt-3 w-48 bg-[#233138]/95 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 overflow-hidden divide-y divide-white/5 ${
                  senderType === 'outgoing' ? 'self-end' : 'self-start'
                }`}
              >
                {MENU_ITEMS.map((item) => (
                  <div
                    key={item.label}
                    className={`px-4 py-2 text-[12px] flex items-center justify-between ${
                      item.danger ? 'text-rose-400' : 'text-slate-100'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="text-xs opacity-80">{item.icon}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={exporting}
          data-testid="fakewa-download-btn"
          className="w-full max-w-[320px] min-h-[48px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm rounded-2xl transition-colors"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Menyimpan PNG HD...' : 'Simpan Gambar PNG HD'}
        </button>
      </div>
    </div>
  );
}
