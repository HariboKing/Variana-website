import { allowedEmails, csrfToken, digest, normalizeEmail, validCsrf } from './auth.mjs';
import { createSession, sessionBody, sessionConfig } from './claude.mjs';

const MAX_BODY_BYTES = 256 * 1024;
const messages = {
  started: 'Casus gestart. De uitwerking gaat zelfstandig verder. Je kunt dit tabblad sluiten.',
  simulated: 'Testaanvraag ontvangen. Er is geen echte Claude-sessie gestart.',
  pending: 'De aanvraag wordt verwerkt. Bewaar de referentie; dien deze casus niet opnieuw in.',
  uncertain: 'De uitkomst is onzeker. Laat Randy deze referentie controleren voordat je opnieuw indient.',
  rejected: 'De casus kon niet worden gestart. Geef de referentie door aan Randy.',
  disabled: 'Het starten van casussen is nog niet vrijgegeven.',
};
function modeFor(env, runtime) {
  if (!['true','false',undefined,''].includes(env.VARIANA_LIVE_SUBMISSIONS)) throw new Error('live_config');
  if (runtime !== 'local' && env.VARIANA_SIMULATION === 'true') throw new Error('simulation_not_allowed');
  return runtime === 'local' && env.VARIANA_SIMULATION === 'true' ? 'mock' : env.VARIANA_LIVE_SUBMISSIONS === 'true' ? 'live' : 'disabled';
}
function json(data, status = 200) { return Response.json(data, { status }); }
function error(reference, code, message, status = 400) { return json({ reference, code, message }, status); }
function headersFor(response) {
  const headers = new Headers(response.headers);
  for (const [k,v] of Object.entries({
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })) headers.set(k,v);
  headers.delete('Access-Control-Allow-Origin');
  return new Response(response.body, { status: response.status, headers });
}
async function readJson(request) {
  if (+request.headers.get('content-length') > MAX_BODY_BYTES) throw new Error('body_too_large');
  let length = 0;
  const chunks = [];
  const reader = request.body?.getReader();
  if (!reader) throw new Error('invalid_json');
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) { await reader.cancel(); throw new Error('body_too_large'); }
    chunks.push(value);
  }
  const combined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(combined));
}
function validInput(body) {
  return body && typeof body === 'object' && !Array.isArray(body) &&
    typeof body.requestId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.requestId || '') &&
    typeof body.title === 'string' && body.title.trim().length > 0 && body.title.length <= 200 &&
    typeof body.description === 'string' && body.description.trim().length > 0 && body.description.length <= 50000 &&
    Object.keys(body).every(key => ['requestId','title','description'].includes(key));
}
function recordResponse(record, now) {
  const status = record.status === 'pending' && now - record.created_at > 30000 ? 'uncertain' : record.status;
  const http = { started: 200, simulated: 200, pending: 202, uncertain: 409, rejected: 502 }[status];
  return json({ reference: record.reference, status, message: messages[status] }, http);
}
export function createApplication({ env, store, authenticate, assets, transport, runtime = 'worker', log = event => console.log(JSON.stringify(event)), now = Date.now }) {
  const operationalLog = (reference, outcome, anthropicRequestId) => log({ reference, time: new Date(now()).toISOString(), outcome, ...(anthropicRequestId ? { anthropicRequestId } : {}) });
  async function handle(request) {
    let reference = `VAR-${crypto.randomUUID()}`;
    try {
      const url = new URL(request.url);
      const user = await authenticate(request);
      if (!user?.email) return json({ code: 'login_required', message: 'Meld je aan om een casus in te dienen.', ...(runtime === 'local' ? { development: true } : {}) }, 401);
      const email = normalizeEmail(user.email);
      if (!allowedEmails(env).has(email)) {
        operationalLog(reference, 'forbidden');
        return error(reference, 'forbidden', 'Dit account heeft geen toegang.', 403);
      }
      if (url.origin !== env.VARIANA_PUBLIC_ORIGIN) return error(reference, 'origin', 'Dit adres is niet beschikbaar.', 403);
      const mode = modeFor(env, runtime);
      if (request.method === 'GET' && url.pathname === '/api/me') {
        return json({ email, mode, csrfToken: await csrfToken(email, env.VARIANA_CSRF_SECRET, now()) });
      }
      if (url.pathname === '/api/cases' && request.method === 'POST') {
        if (request.headers.get('origin') !== env.VARIANA_PUBLIC_ORIGIN ||
          (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin')) {
          operationalLog(reference, 'cross_origin');
          return error(reference, 'origin', 'Deze aanvraag is niet toegestaan.', 403);
        }
        if (!await validCsrf(request.headers.get('x-csrf-token'), email, env.VARIANA_CSRF_SECRET, now())) return error(reference, 'csrf', 'Je aanmelding is verlopen. Vernieuw de pagina.', 403);
        if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') || '')) return error(reference, 'content_type', 'Ongeldige aanvraag.', 415);
        let body;
        try { body = await readJson(request); } catch { return error(reference, 'invalid_json', 'De aanvraag is ongeldig of te groot.', 400); }
        if (!validInput(body)) return error(reference, 'validation', 'Vul een titel (maximaal 200 tekens) en omschrijving (maximaal 50.000 tekens) in.', 400);
        const owner = await digest(email);
        const hash = await digest(JSON.stringify([body.title, body.description]));
        const existing = await store.get(owner, body.requestId);
        if (existing) {
          if (existing.payload_hash !== hash) return error(existing.reference, 'request_conflict', 'Deze referentie hoort bij een andere invoer. Laat Randy dit controleren.', 409);
          return recordResponse(existing, now());
        }
        if (mode === 'disabled') return json({ reference, status: 'disabled', message: messages.disabled }, 503);
        let config;
        try { config = sessionConfig(env, mode); } catch {
          operationalLog(reference, 'configuration_required');
          return error(reference, 'configuration_required', 'Het starten van casussen is nog niet ingericht. Geef de referentie door aan Randy.', 503);
        }
        const reserved = await store.reserve({ owner, id: body.requestId, reference, hash, now: now(), mode });
        if (!reserved) {
          const concurrent = await store.get(owner, body.requestId);
          if (concurrent) {
            if (concurrent.payload_hash !== hash) return error(concurrent.reference, 'request_conflict', 'Deze referentie hoort bij een andere invoer.', 409);
            return recordResponse(concurrent, now());
          }
          operationalLog(reference, 'rate_limited');
          return new Response(JSON.stringify({ reference, code: 'rate_limited', message: 'Er zijn te veel aanvragen. Probeer het over tien minuten opnieuw.' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '600' } });
        }
        operationalLog(reference, 'reserved');
        const result = await createSession(env, sessionBody(config, body.title, body.description, reference), transport);
        const status = result.status === 'started' && mode === 'mock' ? 'simulated' : result.status;
        try {
          await store.finish(owner, body.requestId, status, result.sessionId, result.requestId, now());
        } catch {
          // The durable reservation survives. Never return success or repeat the POST.
          operationalLog(reference, 'registration_uncertain', result.requestId);
          return json({ reference, status: 'uncertain', message: messages.uncertain }, 409);
        }
        operationalLog(reference, status, result.requestId);
        return recordResponse({ reference, status, created_at: now() }, now());
      }
      if (url.pathname.startsWith('/api/')) return error(reference, 'not_found', 'Deze route bestaat niet.', 404);
      // Protect static assets as well, including direct origin access without the proxy.
      if (!['GET','HEAD'].includes(request.method)) return error(reference, 'method', 'Deze aanvraag is niet toegestaan.', 405);
      return await assets(request);
    } catch {
      operationalLog(reference, 'unavailable');
      return error(reference, 'unavailable', 'De aanvraag kan nu niet worden verwerkt. Geef de referentie door aan Randy.', 503);
    }
  }
  return async request => {
    const response = await handle(request);
    if (response.status >= 400 && response.headers.get('content-type')?.includes('application/json')) {
      const result = await response.clone().json();
      if (/^VAR-[0-9a-f-]{36}$/.test(result.reference || '')) operationalLog(result.reference, result.code || result.status || 'request_failed');
    }
    return headersFor(response);
  };
}
