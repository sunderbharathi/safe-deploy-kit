#!/usr/bin/env node
// Pre-release checks on a built static site. Usage: node site-checks.mjs dist [--max-page-kb 1500]
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, posix } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2).find(v => v !== undefined);

export async function checkSite(dir, { maxPageKb = 1500 } = {}) {
  const files = new Set();
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true }))
    if (e.isFile()) files.add(relative(dir, join(e.parentPath ?? e.path, e.name)).replace(/\\/g, '/'));
  const problems = [];
  const add = (page, type, message) => problems.push({ page, type, message });
  const exists = p => files.has(p) || files.has(posix.join(p, 'index.html')) || p === '' || p === '.';

  const hashes = new Map();
  for (const f of files) {
    if (!/\.(png|jpe?g|webp|avif|gif)$/i.test(f)) continue;
    const h = createHash('sha256').update(await readFile(join(dir, f))).digest('hex');
    if (hashes.has(h)) add(f, 'duplicate-image', `same bytes as ${hashes.get(h)}`);
    else hashes.set(h, f);
  }

  for (const page of files) {
    if (!page.endsWith('.html')) continue;
    const html = (await readFile(join(dir, page), 'utf8')).replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/gi, '');
    if (!/<title>\s*[^<\s]/i.test(html)) add(page, 'no-title', 'missing <title>');
    if (!/<meta\s[^>]*name=["']description["']/i.test(html)) add(page, 'no-description', 'missing meta description');
    const h1 = html.match(/<h1[\s>]/gi)?.length ?? 0;
    if (h1 !== 1) add(page, 'h1-count', `${h1} <h1> elements`);
    let bytes = (await stat(join(dir, page))).size;
    const seen = new Set();
    for (const [tag, name] of html.matchAll(/<(a|img|link)\b[^>]*>/gi)) {
      const isImg = name.toLowerCase() === 'img';
      if (isImg && attr(tag, 'alt') === undefined) add(page, 'no-alt', attr(tag, 'src') ?? 'image');
      const url = attr(tag, isImg ? 'src' : 'href');
      if (!url || /^([a-z]+:|\/\/|#)/i.test(url)) continue;
      let path;
      try { path = decodeURI(url.split(/[?#]/)[0]); } catch { add(page, 'broken-link', url); continue; }
      if (!path) continue;
      const target = (path.startsWith('/') ? posix.normalize(path.slice(1)) : posix.join(posix.dirname(page), path)).replace(/\/$/, '');
      if (!exists(target)) add(page, 'broken-link', url);
      else if (name.toLowerCase() !== 'a' && files.has(target) && !seen.has(target)) { seen.add(target); bytes += (await stat(join(dir, target))).size; }
    }
    if (bytes > maxPageKb * 1024) add(page, 'heavy-page', `${Math.round(bytes / 1024)} KB of HTML, images and stylesheets`);
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, flag, value] = process.argv.slice(2);
  if (!dir) { console.error('Usage: node site-checks.mjs <folder> [--max-page-kb N]'); process.exit(1); }
  const found = await checkSite(dir, flag === '--max-page-kb' ? { maxPageKb: Number(value) } : {});
  for (const p of found) console.log(`${p.page}  ${p.type}  ${p.message}`);
  console.log(`${found.length} problem(s)`);
  process.exitCode = found.length ? 1 : 0;
}
