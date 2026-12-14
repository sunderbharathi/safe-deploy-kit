#!/usr/bin/env node
// Screenshots pages at phone and desktop widths with an installed Chrome or Edge, and writes
// one review sheet with a blur ("squint test") switch. Usage: node screens.mjs <out-folder> <url>...
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile, stat, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SIZES = [['phone', 500, 900], ['desktop', 1366, 768]];

export function sheet(shots) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return `<!doctype html><meta charset="utf-8"><title>Screen review</title>
<style>body{font:14px system-ui;margin:1rem}figure{display:inline-block;vertical-align:top;margin:0 1rem 1rem 0}img{width:auto;max-width:100%;height:420px;border:1px solid #999}#squint:checked~figure img{filter:blur(6px)}</style>
<input type="checkbox" id="squint"><label for="squint">Squint test (blur): is the most important thing still obvious?</label><br>
${shots.map(s => `<figure><img src="${esc(s.file)}" alt="${esc(s.url)}"><figcaption>${esc(s.size)}: ${esc(s.url)}</figcaption></figure>`).join('\n')}
`;
}

function browser() {
  const found = [process.env.BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && existsSync(p));
  if (!found) throw new Error('No Chrome or Edge found. Set BROWSER to its full path.');
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [out, ...urls] = process.argv.slice(2);
  if (!out || !urls.length || urls.some(u => !/^(https?|file):/.test(u))) { console.error('Usage: node screens.mjs <out-folder> <url>...'); process.exit(1); }
  await mkdir(out, { recursive: true });
  const exe = browser(), profile = await mkdtemp(join(tmpdir(), 'screens-')), shots = [];
  for (const [i, url] of urls.entries()) {
    for (const [size, w, h] of SIZES) {
      const file = `${i + 1}-${size}.png`;
      execFileSync(exe, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${profile}`, `--window-size=${w},${h}`, `--screenshot=${resolve(out, file)}`, url], { stdio: 'ignore', timeout: 60000 });
      await stat(resolve(out, file)); // fail loudly if no image was written
      shots.push({ file, size, url });
    }
  }
  await writeFile(join(out, 'index.html'), sheet(shots));
  await rm(profile, { recursive: true, force: true }).catch(() => {});
  console.log(`Open ${join(out, 'index.html')}`);
}
