import { useEffect, useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, Music2, Sparkles, Type } from 'lucide-react';
import { formatBytes } from '../../utils/audioWav';

type StickerMode = 'image' | 'video';

export function StudioStiker() {
  const [mode, setMode] = useState<StickerMode>('image');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [mp3File, setMp3File] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputName, setOutputName] = useState('stiker-xztools.png');
  const [outputType, setOutputType] = useState<'image' | 'video'>('image');

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (outputUrl && outputUrl.startsWith('blob:')) URL.revokeObjectURL(outputUrl);
    };
  }, [imageUrl, videoUrl, outputUrl]);

  const handleModeSwitch = (nextMode: StickerMode) => {
    setMode(nextMode);
    setError(null);
    if (nextMode === 'video') {
      // Clear MP3 state when switching to video because MP4 keeps its own native audio
      setMp3File(null);
    }
    if (outputUrl && outputUrl.startsWith('blob:')) URL.revokeObjectURL(outputUrl);
    setOutputUrl(null);
  };

  const handlePickImage = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Pilih file gambar valid (PNG, JPG, WebP).');
      return;
    }
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setImageFile(file);
    setImageUrl(URL.createObjectURL(file));
    setOutputUrl(null);
    setError(null);
  };

  const handlePickMp3 = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.mp3$/i.test(file.name)) {
      setError('Pilih file audio / MP3 yang valid.');
      return;
    }
    setMp3File(file);
    setOutputUrl(null);
    setError(null);
  };

  const handlePickVideo = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.mp4$/i.test(file.name)) {
      setError('Pilih file video MP4 / WebM yang valid.');
      return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setOutputUrl(null);
    setError(null);
  };

  const drawStickerCanvas = async (imgSrc: string, text: string): Promise<HTMLCanvasElement> => {
    const img = new Image();
    img.src = imgSrc;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Gagal memuat gambar stiker.'));
    });

    const size = 720;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas browser tidak tersedia.');

    ctx.fillStyle = '#080a0f';
    ctx.fillRect(0, 0, size, size);

    const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);

    if (text.trim()) {
      ctx.save();
      ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(0,0,0,0.92)';
      ctx.fillStyle = '#ffffff';
      const maxWidth = size - 64;
      const lines: string[] = [];
      const words = text.trim().split(/\s+/);
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
      const startY = size - 36;
      for (let i = 0; i < Math.min(lines.length, 3); i++) {
        const y = startY - (Math.min(lines.length, 3) - 1 - i) * 62;
        ctx.strokeText(lines[i], size / 2, y);
        ctx.fillText(lines[i], size / 2, y);
      }
      ctx.restore();
    }

    return canvas;
  };

  const handleBuildImageSticker = async () => {
    if (!imageUrl || !imageFile) {
      setError('Pilih gambar terlebih dahulu.');
      return;
    }
    setProcessing(true);
    setError(null);
    if (outputUrl && outputUrl.startsWith('blob:')) URL.revokeObjectURL(outputUrl);
    setOutputUrl(null);

    try {
      const canvas = await drawStickerCanvas(imageUrl, caption);

      // If NO MP3 selected, export sharp static PNG sticker
      if (!mp3File) {
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat PNG.'))), 'image/png');
        });
        setOutputUrl(URL.createObjectURL(blob));
        setOutputName('stiker-xztools.png');
        setOutputType('image');
        return;
      }

      // Image + MP3 -> Combine into playable video with music embedded (up to 15s preview clip)
      if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
        throw new Error('Browser ini tidak mendukung perekaman media gabungan gambar + MP3.');
      }

      const audioUrl = URL.createObjectURL(mp3File);
      const audio = new Audio(audioUrl);
      audio.crossOrigin = 'anonymous';
      audioRef.current = audio;

      await new Promise<void>((resolve, reject) => {
        audio.onloadedmetadata = () => resolve();
        audio.onerror = () => reject(new Error('File MP3 tidak dapat diputar oleh browser.'));
      });

      const clipDurationMs = Math.min(Math.max(audio.duration * 1000, 3000), 15000);
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const actx = new AudioCtx();
      const source = actx.createMediaElementSource(audio);
      const dest = actx.createMediaStreamDestination();
      source.connect(dest);

      const canvasStream = canvas.captureStream(24);
      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

      const recorder = mimeType
        ? new MediaRecorder(combined, { mimeType })
        : new MediaRecorder(combined);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      });

      recorder.start();
      // Keep canvas frame painting actively for smooth MediaRecorder capture
      const ctx2d = canvas.getContext('2d');
      const keepAlive = setInterval(() => {
        if (ctx2d) ctx2d.drawImage(canvas, 0, 0);
      }, 100);

      await audio.play();
      await new Promise((r) => setTimeout(r, clipDurationMs));

      clearInterval(keepAlive);
      audio.pause();
      recorder.stop();
      const finalBlob = await donePromise;
      await actx.close().catch(() => undefined);
      URL.revokeObjectURL(audioUrl);

      setOutputUrl(URL.createObjectURL(finalBlob));
      setOutputName('stiker-musik-xztools.webm');
      setOutputType('video');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat stiker.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="studio-stiker-view">
      {/* Mode Switch: Gambar (+ Optional MP3) vs Video MP4 (Native Audio Only) */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-white/[0.04] border border-white/12">
        <button
          type="button"
          onClick={() => handleModeSwitch('image')}
          data-testid="stiker-mode-image"
          className={`min-h-[44px] rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            mode === 'image' ? 'bg-[#e8eef7] text-[#080a0f]' : 'text-[#9aa4b4] hover:text-white'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>Gambar</span>
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('video')}
          data-testid="stiker-mode-video"
          className={`min-h-[44px] rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            mode === 'video' ? 'bg-[#e8eef7] text-[#080a0f]' : 'text-[#9aa4b4] hover:text-white'
          }`}
        >
          <Film className="w-4 h-4" />
          <span>Video MP4</span>
        </button>
      </div>

      {mode === 'image' ? (
        <div className="space-y-4">
          {/* 1. Image Upload */}
          <label className="block rounded-2xl border border-dashed border-white/22 bg-white/[0.03] hover:bg-white/[0.06] p-5 text-center cursor-pointer transition-colors">
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handlePickImage(e.target.files?.[0])}
            />
            {imageUrl ? (
              <div className="flex items-center gap-4 text-left">
                <img
                  src={imageUrl}
                  alt="Pratinjau stiker"
                  className="w-20 h-20 rounded-xl object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">{imageFile?.name}</div>
                  <div className="text-xs text-[#9aa4b4] mt-0.5">{formatBytes(imageFile?.size || 0)}</div>
                  <div className="text-xs text-[#7aa7e0] mt-1">Ketuk untuk ganti gambar</div>
                </div>
              </div>
            ) : (
              <div className="space-y-2 py-2">
                <ImageIcon className="w-7 h-7 mx-auto text-[#9aa4b4]" />
                <div className="text-sm font-medium text-white">Pilih Gambar Stiker</div>
                <div className="text-xs text-[#7f8ba0]">PNG, JPG, atau WebP</div>
              </div>
            )}
          </label>

          {/* 2. Text Overlay */}
          <div className="space-y-1.5">
            <label htmlFor="stiker-text" className="flex items-center gap-1.5 text-xs font-medium text-[#d4dceb]">
              <Type className="w-3.5 h-3.5 text-[#7aa7e0]" />
              Teks pada Stiker (opsional)
            </label>
            <input
              id="stiker-text"
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Contoh: Gas terus, santai dulu..."
              className="w-full glass-input rounded-xl px-4 py-3 text-sm"
            />
          </div>

          {/* 3. Format MP3 / Audio RIGHT BELOW TEXT (ONLY visible for Image mode!) */}
          <div className="space-y-1.5" data-testid="stiker-mp3-section">
            <label htmlFor="stiker-mp3-input" className="flex items-center gap-1.5 text-xs font-medium text-[#d4dceb]">
              <Music2 className="w-3.5 h-3.5 text-[#49c496]" />
              Format MP3 / Lagu (opsional — jadi gambar bermusik)
            </label>
            <label
              htmlFor="stiker-mp3-input"
              className="flex items-center justify-between gap-3 glass-input rounded-xl px-4 py-3 cursor-pointer hover:border-white/25"
            >
              <span className="text-sm text-[#c9d4e6] truncate">
                {mp3File ? `${mp3File.name} (${formatBytes(mp3File.size)})` : 'Pilih file MP3 / audio untuk dipasangkan ke gambar'}
              </span>
              <span className="text-xs font-mono text-[#7aa7e0] shrink-0">MP3</span>
            </label>
            <input
              id="stiker-mp3-input"
              type="file"
              accept="audio/mpeg,audio/mp3,audio/*"
              className="hidden"
              onChange={(e) => handlePickMp3(e.target.files?.[0])}
            />
            {mp3File && (
              <button
                type="button"
                onClick={() => setMp3File(null)}
                className="text-xs text-[#e86f7c] hover:underline"
              >
                Hapus lagu MP3 (kembali ke stiker PNG biasa)
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleBuildImageSticker()}
            disabled={!imageFile || processing}
            className="w-full min-h-[48px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {processing
                ? mp3File
                  ? 'Menggabungkan gambar + lagu (maks 15 dtk)...'
                  : 'Memproses stiker...'
                : mp3File
                  ? 'Buat Gambar + Musik'
                  : 'Buat Stiker PNG'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-4" data-testid="stiker-video-panel">
          <p className="text-xs leading-relaxed text-[#9aa4b4] rounded-xl bg-white/[0.03] border border-white/10 p-3.5">
            Mode Video MP4 menggunakan <strong className="text-white">audio bawaan asli dari video</strong> — input format MP3 disembunyikan otomatis agar suara tetap sinkron dan tidak bertumpuk.
          </p>

          <label className="block rounded-2xl border border-dashed border-white/22 bg-white/[0.03] hover:bg-white/[0.06] p-5 text-center cursor-pointer transition-colors">
            <input
              type="file"
              accept="video/mp4,video/*"
              className="hidden"
              onChange={(e) => handlePickVideo(e.target.files?.[0])}
            />
            <Film className="w-7 h-7 mx-auto text-[#9aa4b4]" />
            <div className="mt-2 text-sm font-medium text-white">
              {videoFile ? videoFile.name : 'Pilih Video MP4'}
            </div>
            <div className="text-xs text-[#7f8ba0] mt-0.5">
              {videoFile ? formatBytes(videoFile.size) : 'Video akan diputar dengan audio bawaannya sendiri'}
            </div>
          </label>

          {videoUrl && (
            <div className="space-y-3 rounded-2xl glass-panel p-3.5">
              <video
                src={videoUrl}
                controls
                playsInline
                className="w-full max-h-[360px] rounded-xl bg-black"
              />
              <a
                href={videoUrl}
                download={videoFile?.name || 'stiker-video.mp4'}
                className="w-full min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Simpan Video (Audio Asli)</span>
              </a>
            </div>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {outputUrl && (
        <div className="rounded-2xl glass-panel p-4 space-y-3 animate-xz-fade">
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#49c496]">
            Hasil Siap
          </div>
          {outputType === 'image' ? (
            <img src={outputUrl} alt="Hasil stiker" className="w-full max-w-[280px] mx-auto rounded-xl border border-white/15" />
          ) : (
            <video src={outputUrl} controls playsInline className="w-full max-h-[320px] rounded-xl bg-black" />
          )}
          <a
            href={outputUrl}
            download={outputName}
            className="w-full min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Unduh {outputName}</span>
          </a>
        </div>
      )}
    </div>
  );
}
