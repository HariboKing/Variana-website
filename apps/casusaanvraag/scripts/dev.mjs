// This module is never imported into the Worker. Local test identities cannot reach production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SignJWT, jwtVerify } from 'jose';
import { createApplication } from '../src/app.mjs';
import { CaseStore } from '../src/store.mjs';
import { allowedEmails } from '../src/auth.mjs';
import { openLocalDatabase } from './sqlite.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Gebruik een geldige lokale poort.');
if (process.env.VARIANA_LIVE_SUBMISSIONS === 'true') throw new Error('Deze lokale server ondersteunt alleen simulatie. Gebruik de goedgekeurde productieomgeving voor de echte E2E-test.');
const origin = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  VARIANA_PUBLIC_ORIGIN: origin,
  VARIANA_ALLOWED_EMAILS: process.env.VARIANA_ALLOWED_EMAILS || 'simone@twoc.nl,beheerder@example.invalid',
  VARIANA_LIVE_SUBMISSIONS: 'false',
  VARIANA_SIMULATION: process.env.VARIANA_SIMULATION || 'true',
  VARIANA_CSRF_SECRET: crypto.randomUUID() + crypto.randomUUID(),
  ANTHROPIC_AGENT_ID: 'agent_015htfm3CssfGBoqBjmYtA5J',
  ANTHROPIC_ENVIRONMENT_ID: 'env_01QH9WHg6xpZEaqVaWR1PRWU',
  ANTHROPIC_VAULT_IDS: 'vlt_011Chr7o3bG2EgHR9LsGv94M',
};
const key = crypto.getRandomValues(new Uint8Array(32));
const { db, close } = await openLocalDatabase(resolve(root, '.local/cases.sqlite'));
async function authenticate(request) {
  const token = /(?:^|;\s*)variana_dev=([^;]+)/.exec(request.headers.get('cookie') || '')?.[1];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { issuer: origin, audience: 'variana-local-only', algorithms: ['HS256'] });
    return { email: payload.email };
  } catch { return null; }
}
const mock = async () => {
  const outcome = env.VARIANA_MOCK_OUTCOME || 'success';
  if (outcome === 'uncertain') throw new Error('simulated_disconnect');
  if (outcome === 'rejected') return Response.json({ error: 'simulation' }, { status: 403 });
  return Response.json({ id: `sesn_mock${crypto.randomUUID().replaceAll('-','')}` });
};
const app = createApplication({
  env, runtime: 'local', store: new CaseStore(db), authenticate, transport: mock,
  assets: async request => {
    const path = new URL(request.url).pathname;
    if (!['/','/index.html','/app.css','/app.js'].includes(path)) return new Response('Niet gevonden', { status: 404 });
    const name = path === '/' ? '/index.html' : path;
    const type = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }[extname(name)];
    return new Response(await readFile(resolve(root, 'public', name.slice(1))), { headers: { 'Content-Type': type } });
  },
});
const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== new URL(origin).host) { res.writeHead(403); res.end(); return; }
    const url = new URL(req.url, origin);
    const request = new Request(url, { method: req.method, headers: req.headers, ...(!['GET','HEAD'].includes(req.method) ? { body: req, duplex: 'half' } : {}) });
    if (req.method === 'GET' && url.pathname === '/__dev/login') {
      if (req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403); res.end(); return; }
      const email = url.searchParams.get('as') === 'admin' ? [...allowedEmails(env)].find(v => v !== 'simone@twoc.nl') : 'simone@twoc.nl';
      const token = await new SignJWT({ email }).setProtectedHeader({ alg: 'HS256' }).setIssuer(origin).setAudience('variana-local-only').setExpirationTime('1h').sign(key);
      res.writeHead(303, { Location: '/', 'Set-Cookie': `variana_dev=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600`, 'Cache-Control': 'no-store' }); res.end(); return;
    }
    if (url.pathname === '/__dev/logout') {
      res.writeHead(303, { Location: '/', 'Set-Cookie': 'variana_dev=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); res.end(); return;
    }
    if (req.method === 'GET' && url.pathname === '/' && !await authenticate(request)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'" });
      res.end('<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Variana lokale simulator</title><h1>Variana lokale simulator</h1><p>Alleen fictieve testinput. Er wordt geen echte Claude-sessie gestart.</p><p><a href="/__dev/login?as=simone">Testen als Simone</a></p><p><a href="/__dev/login?as=admin">Testen als beheerder</a></p></html>'); return;
    }
    const response = await app(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
  } catch {
    // Never print exception details: request streams may contain client content.
    if (!res.headersSent) res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('De lokale simulator is tijdelijk niet beschikbaar.');
  }
});
server.requestTimeout = 30000;
server.listen(port, '127.0.0.1', () => console.log(`Lokale simulator: ${origin} (geen live-inzendingen)`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => server.close(() => { close(); process.exit(0); }));
