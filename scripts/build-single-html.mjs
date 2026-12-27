import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rootDir = process.cwd();
const outDir = path.join(rootDir, '.singlefile-dist');
const targetFile = path.join(rootDir, 'public', 'XZTOOLS_STANDALONE.html');

async function main() {
  process.env.NODE_ENV = 'production';
  fs.rmSync(outDir, { recursive: true, force: true });

  await build({
    configFile: false,
    mode: 'production',
    root: rootDir,
    base: './',
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: { '@': rootDir },
    },
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2018',
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: false,
      minify: 'esbuild',
      rollupOptions: {
        output: {
          format: 'iife',
          name: 'XZTOOLS',
          codeSplitting: false,
        },
      },
    },
  });

  const htmlPath = path.join(outDir, 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf8');

  // Make external Google Fonts stylesheet non-blocking so offline / local file:// opens INSTANTLY
  html = html.replace(
    /<link\b([^>]*href=["']https:\/\/fonts\.googleapis\.com[^"']*["'][^>]*)\/?>/gi,
    (_match, attrs) => {
      const cleaned = attrs
        .replace(/\s*media=["'][^"']*["']/gi, '')
        .replace(/\s*onload=["'][^"']*["']/gi, '');
      return `<link${cleaned} media="print" onload="this.media='all'" />`;
    }
  );

  // Remove preconnect tags that can stall slow offline HTML viewers on mobile
  html = html.replace(/<link\b[^>]*rel=["']preconnect["'][^>]*\/?>/gi, '');

  // Inline local stylesheets safely using callback replacement
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (match, href) => {
      if (/^https?:\/\//i.test(href)) return match;
      const assetPath = path.join(outDir, href.replace(/^\.?\//, ''));
      if (!fs.existsSync(assetPath)) return match;
      const css = fs.readFileSync(assetPath, 'utf8');
      return `<style>\n${css}\n</style>`;
    }
  );

  html = html.replace(
    /<link\b[^>]*href=["']([^"']+\.css)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (match, href) => {
      if (/^https?:\/\//i.test(href)) return match;
      const assetPath = path.join(outDir, href.replace(/^\.?\//, ''));
      if (!fs.existsSync(assetPath)) return match;
      const css = fs.readFileSync(assetPath, 'utf8');
      return `<style>\n${css}\n</style>`;
    }
  );

  // Extract built script(s) — escape closing script tags literally
  const scriptContents = [];
  html = html.replace(
    /<script\b[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
    (match, src) => {
      if (/^https?:\/\//i.test(src)) return match;
      const assetPath = path.join(outDir, src.replace(/^\.?\//, ''));
      if (!fs.existsSync(assetPath)) return match;
      const js = fs.readFileSync(assetPath, 'utf8').replace(/<\/script/gi, '<\\/script');
      scriptContents.push(js);
      return '';
    }
  );

  html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*\/?>/gi, '');

  // Add lightweight runtime error fallback so mobile viewers never show a silent blank screen
  const fallbackScript = `<script>
window.__xzFailed=false;
window.addEventListener('error',function(e){
  if(window.__xzFailed)return;
  var r=document.getElementById('root');
  if(!r||r.childElementCount>0)return;
  window.__xzFailed=true;
  var wrap=document.createElement('div');
  wrap.style.cssText='font-family:system-ui,sans-serif;background:#0e131c;color:#f2f6fc;min-height:100vh;padding:24px;display:flex;align-items:center;justify-content:center';
  var card=document.createElement('div');
  card.style.cssText='max-width:420px;width:100%;border:1px solid rgba(255,255,255,0.16);border-radius:16px;padding:20px;background:#121824';
  var title=document.createElement('h2');
  title.style.cssText='margin:0 0 8px;font-size:18px';
  title.textContent='Gagal memuat XZTOOLS';
  var desc=document.createElement('p');
  desc.style.cssText='margin:0;color:#9aa7bc;font-size:13px;line-height:1.5';
  desc.textContent='Browser atau penampil file ini mungkin tidak mendukung JavaScript penuh. Buka file menggunakan Google Chrome terbaru.';
  var pre=document.createElement('pre');
  pre.style.cssText='margin-top:12px;font-size:11px;color:#ffb4be;white-space:pre-wrap;word-break:break-word';
  pre.textContent=String(e&&e.message||'Error tidak dikenal');
  card.appendChild(title);card.appendChild(desc);card.appendChild(pre);wrap.appendChild(card);
  r.textContent='';r.appendChild(wrap);
});
</script>\n`;

  const inlineBlock = `${fallbackScript}<script>\n${scriptContents.join(';\n')}\n</script>\n`;

  const bodyCloseIdx = html.lastIndexOf('</body>');
  if (bodyCloseIdx !== -1) {
    html = html.slice(0, bodyCloseIdx) + inlineBlock + html.slice(bodyCloseIdx);
  } else {
    html = html + inlineBlock;
  }

  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.writeFileSync(targetFile, html, 'utf8');
  fs.rmSync(outDir, { recursive: true, force: true });

  const stat = fs.statSync(targetFile);
  console.log(`Generated ${targetFile} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
