import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApplication } from '../src/app.mjs';
import { csrfToken, digest } from '../src/auth.mjs';
import { CaseStore } from '../src/store.mjs';

const migration = readFileSync(new URL('../migrations/0001_cases.sql', import.meta.url), 'utf8');
const origin = 'https://cases.example.test';
const email = 'simone@twoc.nl';
const secret = 'test-only-csrf-secret-with-at-least-32-characters';
const baseEnv = {
  VARIANA_PUBLIC_ORIGIN: origin,
  VARIANA_ALLOWED_EMAILS: `${email},randy@example.test`,
  VARIANA_CSRF_SECRET: secret,
  VARIANA_LIVE_SUBMISSIONS: 'true',
  ANTHROPIC_API_KEY: 'unit-test-not-a-secret',
  ANTHROPIC_AGENT_ID: 'agent_015htfm3CssfGBoqBjmYtA5J',
  ANTHROPIC_AGENT_VERSION: '123',
  ANTHROPIC_ENVIRONMENT_ID: 'env_01QH9WHg6xpZEaqVaWR1PRWU',
  ANTHROPIC_VAULT_IDS: 'vlt_011Chr7o3bG2EgHR9LsGv94M',
};

// Exercise the actual SQL constraints and atomic reservation statement through a
// small D1-compatible adapter, rather than mocking the reservation behavior.
function database(path = ':memory:', initialize = true) {
  const native = new DatabaseSync(path);
  if (initialize) native.exec(migration);
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() { return native.prepare(sql).get(...values) ?? null; },
            async run() {
              const result = native.prepare(sql).run(...values);
              return { meta: { changes: Number(result.changes) } };
            },
          };
        },
      };
    },
  };
  return { native, db, close: () => native.close() };
}

function fixture(t, options = {}) {
  const sqlite = options.sqlite ?? database();
  if (!options.sqlite) t.after(() => sqlite.close());
  const env = { ...baseEnv, ...options.env };
  const calls = [];
  const logs = [];
  let timestamp = Date.now();
  const now = () => timestamp;
  const store = options.store ?? new CaseStore(sqlite.db);
  const app = createApplication({
    env, store, now,
    authenticate: options.authenticate ?? (async request => {
      const identity = request.headers.get('x-test-email');
      return identity ? { email: identity } : null;
    }),
    assets: options.assets ?? (async () => new Response('<html lang="nl">Casusaanvraag</html>', { headers: { 'Content-Type': 'text/html' } })),
    log: event => logs.push(event),
    transport: async (url, init) => {
      calls.push({ url, ...init, body: JSON.parse(init.body) });
      return options.transport
        ? options.transport(url, init)
        : Response.json({ id: `sesn_test${calls.length}` }, { headers: { 'request-id': `req_test${calls.length}` } });
    },
    runtime: options.runtime ?? 'worker',
  });
  async function submit(overrides = {}, requestOptions = {}) {
    const identity = requestOptions.email ?? email;
    const headers = {
      'x-test-email': identity,
      'content-type': 'application/json',
      origin,
      'sec-fetch-site': 'same-origin',
      'x-csrf-token': await csrfToken(identity.trim().toLowerCase(), secret, now()),
      ...requestOptions.headers,
    };
    return app(new Request(requestOptions.url ?? `${origin}/api/cases`, {
      method: 'POST', headers,
      body: requestOptions.rawBody ?? JSON.stringify({ requestId: randomUUID(), title: 'Een testcasus', description: 'Oorspronkelijke invoer.', ...overrides }),
    }));
  }
  return { app, env, calls, logs, store, sqlite, now, submit, advance: ms => { timestamp += ms; } };
}

test('all pages and API calls require an allowed verified identity, including replay after removal', async t => {
  const f = fixture(t);
  for (const path of ['/', '/app.js', '/api/me', '/api/unknown']) {
    const missing = await f.app(new Request(`${origin}${path}`));
    assert.equal(missing.status, 401, path);
    const forbidden = await f.app(new Request(`${origin}${path}`, { headers: { 'x-test-email': 'outsider@example.test' } }));
    assert.equal(forbidden.status, 403, path);
  }
  assert.equal((await f.submit({}, { email: '' })).status, 401);
  assert.equal((await f.submit({}, { email: 'outsider@example.test' })).status, 403);
  assert.equal(f.calls.length, 0);
  assert.equal((await f.app(new Request(`${origin}/`, { headers: { 'x-test-email': ' Randy@Example.Test ' } }))).status, 200);
  const id = randomUUID();
  assert.equal((await f.submit({ requestId: id })).status, 200);
  f.env.VARIANA_ALLOWED_EMAILS = 'randy@example.test';
  assert.equal((await f.submit({ requestId: id })).status, 403);
  assert.equal(f.calls.length, 1);
});

test('valid case makes exactly one pinned Sessions REST call and persists its ID before success', async t => {
  const f = fixture(t);
  const requestId = randomUUID();
  const title = '  Originele titel — café  ';
  const description = '  Ongewijzigde klantinput\r\n\nMet “citaten”, € en een emoji: 🧪\n  ';
  const response = await f.submit({ requestId, title, description });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, 'started');
  assert.match(result.reference, /^VAR-/);
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.equal(call.url, 'https://api.anthropic.com/v1/sessions');
  assert.equal(call.method, 'POST');
  assert.equal(call.redirect, 'error');
  assert.deepEqual(call.headers, {
    Authorization: 'Bearer unit-test-not-a-secret',
    'Content-Type': 'application/json',
    'anthropic-version': '2026-10-21',
    'anthropic-beta': 'managed-agents-2026-04-01',
  });
  assert.deepEqual(call.body, {
    agent: { type: 'agent', id: baseEnv.ANTHROPIC_AGENT_ID, version: 123 },
    environment_id: baseEnv.ANTHROPIC_ENVIRONMENT_ID,
    vault_ids: [baseEnv.ANTHROPIC_VAULT_IDS],
    title,
    initial_events: [{ type: 'user.message', content: [{ type: 'text', text: description }] }],
    metadata: { portal_request_id: result.reference },
  });
  const persisted = await f.store.get(await digest(email), requestId);
  assert.equal(persisted.status, 'started');
  assert.equal(persisted.session_id, 'sesn_test1');
  assert.equal(persisted.anthropic_request_id, 'req_test1');
  assert.equal(persisted.reference, result.reference);
  const visible = JSON.stringify({ result, logs: f.logs });
  for (const privateValue of [title, description, baseEnv.ANTHROPIC_API_KEY]) assert.equal(visible.includes(privateValue), false);
  for (const event of f.logs) {
    assert.equal(Object.keys(event).every(key => ['reference', 'time', 'outcome', 'anthropicRequestId'].includes(key)), true);
    assert.equal(event.reference, result.reference);
    assert.equal(typeof event.time, 'string');
  }
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('optional budget and multi-workspace header come only from server configuration', async t => {
  const f = fixture(t, { env: { VARIANA_CASE_BUDGET_CENTS: '731', ANTHROPIC_WORKSPACE_ID: 'wrkspc_testWorkspace' } });
  assert.equal((await f.submit()).status, 200);
  assert.deepEqual(f.calls[0].body.budget, { type: 'limit', max_list_cost: { amount: '731', currency: 'USD' } });
  assert.equal(f.calls[0].headers['anthropic-workspace-id'], 'wrkspc_testWorkspace');
  assert.equal((await f.submit({ budget: '100000', agent: 'other' })).status, 400);
  assert.equal(f.calls.length, 1);
});

test('invalid production version, API key and budget fail closed without contacting Claude', async t => {
  for (const env of [
    { ANTHROPIC_AGENT_VERSION: '' }, { ANTHROPIC_AGENT_VERSION: 'latest' },
    { ANTHROPIC_AGENT_VERSION: '1.5' }, { ANTHROPIC_API_KEY: '' },
    { VARIANA_CASE_BUDGET_CENTS: '0' }, { VARIANA_CASE_BUDGET_CENTS: '-1' },
    { VARIANA_CASE_BUDGET_CENTS: '5.00' }, { VARIANA_CASE_BUDGET_CENTS: '0500' },
  ]) {
    const f = fixture(t, { env });
    const response = await f.submit();
    assert.equal(response.status, 503, JSON.stringify(env));
    assert.equal((await response.json()).code, 'configuration_required');
    assert.equal(f.calls.length, 0);
  }
});

test('double click and network retry share the reservation and never start a second session', async t => {
  let release;
  let notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture(t, { transport: async () => {
    notifyStarted();
    await gate;
    return Response.json({ id: 'sesn_concurrent' });
  } });
  const requestId = randomUUID();
  const first = f.submit({ requestId });
  await started;
  const concurrent = await f.submit({ requestId });
  assert.equal(concurrent.status, 202);
  const pending = await concurrent.json();
  assert.equal(pending.status, 'pending');
  release();
  const done = await (await first).json();
  const replay = await (await f.submit({ requestId })).json();
  assert.equal(done.status, 'started');
  assert.equal(replay.status, 'started');
  assert.equal(pending.reference, done.reference);
  assert.equal(replay.reference, done.reference);
  assert.equal(f.calls.length, 1);
});

test('same request ID with changed input is a conflict, while users have separate namespaces', async t => {
  const f = fixture(t);
  const requestId = randomUUID();
  const first = await (await f.submit({ requestId })).json();
  const changed = await f.submit({ requestId, description: 'Andere klantinput.' });
  assert.equal(changed.status, 409);
  const result = await changed.json();
  assert.equal(result.code, 'request_conflict');
  assert.equal(result.reference, first.reference);
  assert.equal(f.calls.length, 1);
  assert.equal((await f.submit({ requestId }, { email: 'randy@example.test' })).status, 200);
  assert.equal(f.calls.length, 2);
});

test('definite rejection is safe, persisted and returned on replay without raw provider errors', async t => {
  const f = fixture(t, { transport: async () => Response.json({ error: { message: 'SECRET private case details' } }, { status: 403, headers: { 'request-id': 'req_denied' } }) });
  const requestId = randomUUID();
  const first = await f.submit({ requestId });
  assert.equal(first.status, 502);
  const result = await first.json();
  assert.equal(result.status, 'rejected');
  const replay = await (await f.submit({ requestId })).json();
  assert.equal(replay.reference, result.reference);
  assert.equal(replay.status, 'rejected');
  assert.equal(f.calls.length, 1);
  assert.equal(JSON.stringify({ result, logs: f.logs }).includes('SECRET'), false);
});

test('network loss, server errors and invalid success responses remain uncertain and are never resent', async t => {
  for (const transport of [
    async () => { throw new TypeError('Network disconnected after send: PRIVATE'); },
    async () => Response.json({ error: { message: 'PRIVATE' } }, { status: 500 }),
    async () => Response.json({ error: { message: 'PRIVATE' } }, { status: 504 }),
    async () => Response.json({ id: 'unexpected_id' }),
    async () => Response.json({ id: ['sesn_mustNotAcceptAnArray'] }),
    async () => Response.json(null),
    async () => new Response('invalid json PRIVATE'),
  ]) {
    const f = fixture(t, { transport });
    const requestId = randomUUID();
    const first = await f.submit({ requestId });
    assert.equal(first.status, 409);
    const result = await first.json();
    assert.equal(result.status, 'uncertain');
    f.advance(3600000);
    const replay = await (await f.submit({ requestId })).json();
    assert.equal(replay.reference, result.reference);
    assert.equal(replay.status, 'uncertain');
    assert.equal(f.calls.length, 1);
    assert.equal(JSON.stringify({ result, logs: f.logs }).includes('PRIVATE'), false);
  }
});

test('uncertain reservation survives closing and reopening the durable database', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'variana-cases-test-'));
  const path = join(directory, 'cases.sqlite');
  const sqlite = database(path);
  let reopened;
  t.after(() => {
    reopened?.close();
    // The target is the specific temporary directory created by this test.
    assert.equal(resolve(directory).startsWith(resolve(tmpdir()) + '\\') || resolve(directory).startsWith(resolve(tmpdir()) + '/'), true);
    rmSync(directory, { recursive: true, force: true });
  });
  const f = fixture(t, { sqlite, transport: async () => { throw new Error('network'); } });
  const requestId = randomUUID();
  const initial = await (await f.submit({ requestId })).json();
  sqlite.close();
  reopened = database(path, false);
  const afterRestart = fixture(t, { sqlite: reopened });
  const replay = await (await afterRestart.submit({ requestId })).json();
  assert.equal(replay.reference, initial.reference);
  assert.equal(replay.status, 'uncertain');
  assert.equal(afterRestart.calls.length, 0);
});

test('a process crash leaving a pending reservation cannot restart it after the timeout', async t => {
  const f = fixture(t);
  const requestId = randomUUID();
  const owner = await digest(email);
  const hash = await digest(JSON.stringify(['Een testcasus', 'Oorspronkelijke invoer.']));
  assert.equal(await f.store.reserve({ owner, id: requestId, reference: 'VAR-crash', hash, now: f.now(), mode: 'live' }), true);
  f.advance(31000);
  const response = await f.submit({ requestId });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    reference: 'VAR-crash', status: 'uncertain',
    message: 'De uitkomst is onzeker. Laat Randy deze referentie controleren voordat je opnieuw indient.',
  });
  assert.equal(f.calls.length, 0);
});

test('failure to save the provider ID never reports success and keeps the reservation', async t => {
  const sqlite = database();
  t.after(() => sqlite.close());
  const store = new CaseStore(sqlite.db);
  store.finish = async () => { throw new Error('disk unavailable'); };
  const f = fixture(t, { sqlite, store });
  const requestId = randomUUID();
  const first = await f.submit({ requestId });
  assert.equal(first.status, 409);
  assert.equal((await first.json()).status, 'uncertain');
  f.advance(31000);
  assert.equal((await (await f.submit({ requestId })).json()).status, 'uncertain');
  assert.equal(f.calls.length, 1);
});

test('live submissions default to disabled; local simulation is explicit and cannot run in Worker mode', async t => {
  for (const flag of [undefined, 'false', '']) {
    const f = fixture(t, { env: { VARIANA_LIVE_SUBMISSIONS: flag } });
    const result = await f.submit();
    assert.equal(result.status, 503);
    assert.equal((await result.json()).status, 'disabled');
    assert.equal(f.calls.length, 0);
  }
  const productionMock = fixture(t, { env: { VARIANA_SIMULATION: 'true' } });
  assert.equal((await productionMock.submit()).status, 503);
  assert.equal(productionMock.calls.length, 0);
  const localMock = fixture(t, { runtime: 'local', env: { VARIANA_SIMULATION: 'true', VARIANA_LIVE_SUBMISSIONS: 'false', ANTHROPIC_API_KEY: '', ANTHROPIC_AGENT_VERSION: '' } });
  const simulated = await (await localMock.submit()).json();
  assert.equal(simulated.status, 'simulated');
  assert.equal(localMock.calls[0].body.agent.version, 1);
});

test('cross-origin requests, forged/expired CSRF, incorrect content type and malformed input are rejected', async t => {
  const f = fixture(t);
  for (const headers of [
    { origin: 'https://evil.example.test' }, { origin: '' },
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' },
    { 'x-csrf-token': 'forged' },
    { 'x-csrf-token': await csrfToken(email, secret, f.now() - 3600001) },
    { 'x-csrf-token': await csrfToken('randy@example.test', secret, f.now()) },
  ]) assert.equal((await f.submit({}, { headers })).status, 403);
  assert.equal((await f.submit({}, { url: 'https://other.example.test/api/cases' })).status, 403);
  assert.equal((await f.submit({}, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await f.submit({}, { rawBody: '{broken' })).status, 400);
  for (const body of [
    { title: '' }, { title: ' '.repeat(5) }, { title: 'x'.repeat(201) },
    { description: '' }, { description: '\r\n ' }, { description: 'x'.repeat(50001) },
    { title: 12 }, { description: null }, { requestId: 'not-a-uuid' }, { requestId: [randomUUID()] },
  ]) assert.equal((await f.submit(body)).status, 400);
  assert.equal((await f.submit({}, { rawBody: JSON.stringify({ description: 'x'.repeat(256 * 1024) }) })).status, 400);
  assert.equal(f.calls.length, 0);
});

test('asynchronous asset failure produces a safe generic response without leaking exception details', async t => {
  const f = fixture(t, { assets: async () => { throw new Error('PRIVATE infrastructure details'); } });
  const response = await f.app(new Request(`${origin}/`, { headers: { 'x-test-email': email } }));
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.code, 'unavailable');
  assert.equal(JSON.stringify({ result, logs: f.logs }).includes('PRIVATE'), false);
  assert.equal(f.calls.length, 0);
});

test('concurrent distinct requests enforce an atomic maximum of three per user per ten minutes', async t => {
  const f = fixture(t);
  const ids = Array.from({ length: 10 }, () => randomUUID());
  const responses = await Promise.all(ids.map(requestId => f.submit({ requestId })));
  assert.equal(responses.filter(response => response.status === 200).length, 3);
  assert.equal(responses.filter(response => response.status === 429).length, 7);
  assert.equal(f.calls.length, 3);
  for (const response of responses.filter(response => response.status === 429)) assert.equal(response.headers.get('retry-after'), '600');
  const count = f.sqlite.native.prepare('SELECT COUNT(*) AS count FROM case_requests').get();
  assert.equal(count.count, 3);
  const successfulIndex = responses.findIndex(response => response.status === 200);
  assert.equal((await f.submit({ requestId: ids[successfulIndex] })).status, 200);
  assert.equal(f.calls.length, 3);
  assert.equal((await f.submit({}, { email: 'randy@example.test' })).status, 200);
  f.advance(600001);
  assert.equal((await f.submit()).status, 200);
  assert.equal(f.calls.length, 5);
});
