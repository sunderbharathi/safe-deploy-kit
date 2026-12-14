import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSite } from '../checks/site-checks.mjs';

const script = fileURLToPath(new URL('../safedeploy.sh', import.meta.url)).replace(/\\/g, '/');
// On Windows, use Git Bash, not the WSL launcher that shares the name.
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
const run = (cwd, ...args) => execFileSync(bash, [script, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
const unix = p => process.platform === 'win32' ? p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => `/${d.toLowerCase()}`) : p;

test('deploy, gate block, preserve, prune and rollback against a local target', async () => {
  // .native expands Windows short names such as RUNNER~1, which the script rejects.
  const dir = realpathSync.native(await mkdtemp(join(tmpdir(), 'sd')));
  const live = join(dir, 'www', 'public'), page = () => readFile(join(live, 'index.html'), 'utf8');
  const build = text => writeFile(join(dir, 'dist', 'index.html'), text);
  const conf = gate => writeFile(join(dir, 'deploy.conf'),
    `HOST=local\nREMOTE_DIR='${unix(live)}'\nKEEP=1\nPRESERVE=(.well-known)\nGATES=("${gate}")\n`);
  await mkdir(join(dir, 'dist'), { recursive: true });
  await mkdir(join(live, '.well-known'), { recursive: true });
  await writeFile(join(live, 'index.html'), 'v0');
  await writeFile(join(live, '.well-known', 'x'), 'keep me');

  await conf('true'); await build('v1'); run(dir, 'deploy');
  assert.equal(await page(), 'v1');
  assert.equal(await readFile(join(live, '.well-known', 'x'), 'utf8'), 'keep me');

  await conf('false'); await build('bad');
  assert.throws(() => run(dir, 'deploy'));
  assert.equal(await page(), 'v1');

  await conf('true'); await new Promise(r => setTimeout(r, 1100)); await build('v2'); run(dir, 'deploy');
  assert.equal(run(dir, 'list').split('\n').filter(l => l.startsWith('before-')).length, 1);
  run(dir, 'rollback');
  assert.equal(await page(), 'v1');
  const ledger = await readFile(join(dir, 'deploys.csv'), 'utf8');
  assert.deepEqual(ledger.trim().split('\n').slice(1).map(l => l.split(',')[1]), ['deploy', 'deploy', 'rollback']);
  await rm(dir, { recursive: true, force: true });
});

test('refuses a dangerous target folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sd'));
  for (const bad of ['/', '/var', '/var/../etc', "/a/b'; rm x"]) {
    await writeFile(join(dir, 'deploy.conf'), `HOST=local\nREMOTE_DIR="${bad}"\n`);
    assert.throws(() => run(dir, 'list'), /REMOTE_DIR/, bad);
  }
  await rm(dir, { recursive: true, force: true });
});

test('site checks find each problem once', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sc'));
  await writeFile(join(dir, 'index.html'), '<title>t</title><meta name="description" content="d"><h1>a</h1><img src="a.png" alt=""><a href="/missing">m</a><a href="https://x.test">x</a>');
  await writeFile(join(dir, 'a.png'), 'same');
  await writeFile(join(dir, 'b.png'), 'same');
  await writeFile(join(dir, 'bad.html'), '<img src="a.png">');
  const types = (await checkSite(dir)).map(p => p.type).sort();
  assert.deepEqual(types, ['broken-link', 'duplicate-image', 'h1-count', 'no-alt', 'no-description', 'no-title']);
  assert.ok((await checkSite(dir, { maxPageKb: 0 })).some(p => p.type === 'heavy-page'));
  await rm(dir, { recursive: true, force: true });
});
