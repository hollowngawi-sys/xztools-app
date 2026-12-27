export interface ProjectFile {
  id: string;
  name: string;
  content: string;
  language: ZxLanguage;
  updatedAt: number;
}

export type ZxLanguage = 'html' | 'css' | 'javascript' | 'python' | 'json' | 'markdown' | 'xml' | 'text';

const BLOCKED_EXTENSIONS = new Set(['.apk', '.aab', '.apks', '.xapk', '.dex', '.so']);
const BLOCKED_MIMES = new Set([
  'application/vnd.android.package-archive',
  'application/x-authorware-bin',
]);

export function validateZxFileName(fileName: string, mimeType?: string): {
  ok: boolean;
  error?: string;
  cleanName?: string;
} {
  const raw = fileName.trim();
  if (!raw) {
    return { ok: false, error: 'Nama file tidak boleh kosong.' };
  }
  if (raw.includes('..') || /[<>:"|?*\x00-\x1f]/.test(raw)) {
    return { ok: false, error: 'Nama file mengandung karakter atau path yang tidak diizinkan.' };
  }
  const clean = raw.replace(/\\/g, '/').split('/').pop() || '';
  if (!clean) {
    return { ok: false, error: 'Nama file tidak boleh kosong.' };
  }

  const dotIdx = clean.lastIndexOf('.');
  const ext = dotIdx >= 0 ? clean.slice(dotIdx).toLowerCase() : '';

  if (BLOCKED_EXTENSIONS.has(ext) || (mimeType && BLOCKED_MIMES.has(mimeType.toLowerCase()))) {
    return {
      ok: false,
      error: `File ${ext ? ext.toUpperCase() : 'APK'} ditolak. ZXDeploy mendukung HTML, CSS, JS, Python, JSON, MD, TXT, dll. (kecuali APK).`,
    };
  }

  return { ok: true, cleanName: clean };
}

export function detectLanguage(fileName: string): ZxLanguage {
  const ext = fileName.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'ts':
    case 'jsx':
    case 'tsx':
      return 'javascript';
    case 'py':
      return 'python';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'xml':
    case 'svg':
      return 'xml';
    default:
      return 'text';
  }
}

export function buildHtmlPreviewBundle(files: ProjectFile[], entryName = 'index.html'): string {
  const entry =
    files.find((f) => f.name.toLowerCase() === entryName.toLowerCase()) ||
    files.find((f) => f.language === 'html');

  const cssFiles = files.filter((f) => f.language === 'css');
  const jsFiles = files.filter((f) => f.language === 'javascript');

  const bridgeScript = `
<script>
(function() {
  function send(level, args) {
    try {
      var text = Array.prototype.map.call(args, function(item) {
        if (typeof item === 'object' && item !== null) {
          try { return JSON.stringify(item, null, 2); } catch (e) { return String(item); }
        }
        return String(item);
      }).join(' ');
      parent.postMessage({ source: 'zxdeploy', level: level, text: text }, '*');
    } catch (e) {}
  }
  ['log', 'info', 'warn', 'error'].forEach(function(lvl) {
    var orig = console[lvl];
    console[lvl] = function() {
      send(lvl, arguments);
      if (orig) orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function(ev) {
    send('error', [ev.message + (ev.lineno ? ' (baris ' + ev.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', function(ev) {
    send('error', ['Promise error: ' + String(ev.reason)]);
  });
})();
</script>`;

  const escapeInlineScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');

  if (!entry) {
    const cssText = cssFiles.map((f) => f.content).join('\n');
    const jsText = escapeInlineScript(jsFiles.map((f) => f.content).join('\n'));
    return `<!doctype html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>body{font-family:system-ui,sans-serif;background:#0c0f16;color:#f2f5fa;padding:20px;margin:0}${cssText}</style>
${bridgeScript}
</head>
<body>
<div id="app"></div>
<script>${jsText}</script>
</body>
</html>`;
  }

  let html = entry.content;

  // Inline local stylesheet references
  html = html.replace(/<link[^>]+href=["'](?:\.\/)?([^"']+\.css)["'][^>]*>/gi, (full, href) => {
    const found = cssFiles.find((f) => f.name.toLowerCase() === String(href).toLowerCase());
    return found ? `<style>\n${found.content}\n</style>` : full;
  });

  // Inline local script references
  html = html.replace(/<script[^>]+src=["'](?:\.\/)?([^"']+\.js)["'][^>]*><\/script>/gi, (full, src) => {
    const found = jsFiles.find((f) => f.name.toLowerCase() === String(src).toLowerCase());
    return found ? `<script>\n${escapeInlineScript(found.content)}\n</script>` : full;
  });

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, (_full, attrs: string) => `<head${attrs}>${bridgeScript}`);
  } else {
    html = `${bridgeScript}\n${html}`;
  }

  return html;
}
