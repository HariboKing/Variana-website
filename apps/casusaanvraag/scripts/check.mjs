import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
for (const dir of ['src','scripts','public','test']) {
  for (const name of await readdir(new URL(`../${dir}/`, import.meta.url))) {
    if (!/\.(mjs|js)$/.test(name)) continue;
    const result = spawnSync(process.execPath, ['--check', `${dir}/${name}`], { cwd: root, encoding: 'utf8' });
    if (result.status !== 0) { console.error(result.stderr); process.exit(1); }
  }
}
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
if (/<(?:script|link|img)\b[^>]*(?:src|href)=["'](?:https?:)?\/\//i.test(html) || /<script\b[^>]*>\s*[^<\s]/i.test(html) || /<style\b|\son[a-z]+=["']/i.test(html)) {
  throw new Error('Frontend must use local assets and external scripts compatible with CSP.');
}
console.log('JavaScript-syntaxis en lokale frontend-assets gecontroleerd.');
