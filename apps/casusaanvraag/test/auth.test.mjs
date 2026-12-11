import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { verifyAccess } from '../src/auth.mjs';

const team = 'https://variana-test.cloudflareaccess.com';
const audience = 'variana-cases-test-audience';
const env = { CLOUDFLARE_ACCESS_TEAM_DOMAIN: team, CLOUDFLARE_ACCESS_AUD: audience };
let privateKey;
let keySet;
let otherPrivateKey;

before(async () => {
  const generated = await generateKeyPair('RS256');
  privateKey = generated.privateKey;
  const publicJwk = await exportJWK(generated.publicKey);
  keySet = createLocalJWKSet({ keys: [{ ...publicJwk, kid: 'access-test', alg: 'RS256', use: 'sig' }] });
  otherPrivateKey = (await generateKeyPair('RS256')).privateKey;
});

async function signed(overrides = {}, key = privateKey) {
  const seconds = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: team, aud: audience, sub: 'verified-idp-user', email: ' Simone@TWOC.NL ',
    iat: seconds, exp: seconds + 300, ...overrides,
  }).setProtectedHeader({ alg: 'RS256', kid: 'access-test' }).sign(key);
}
function request(token, headers = {}) {
  return new Request('https://cases.example.test/api/cases', {
    headers: { ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}), ...headers },
  });
}

test('Access accepts a signed token only for the configured issuer and application audience', async () => {
  assert.deepEqual(await verifyAccess(request(await signed()), env, keySet), { email: 'simone@twoc.nl' });
  assert.deepEqual(await verifyAccess(request(await signed({ aud: ['other', audience] })), env, keySet), { email: 'simone@twoc.nl' });
});

test('Access rejects email-header spoofing and missing token instead of trusting proxy-looking headers', async () => {
  const forged = request(null, { 'Cf-Access-Authenticated-User-Email': 'simone@twoc.nl', 'x-user-email': 'simone@twoc.nl' });
  assert.equal(await verifyAccess(forged, env, keySet), null);
  assert.equal(await verifyAccess(request('garbage'), env, keySet), null);
  const good = await signed({ email: 'other@example.test' });
  assert.deepEqual(await verifyAccess(request(good, { 'Cf-Access-Authenticated-User-Email': 'simone@twoc.nl' }), env, keySet), { email: 'other@example.test' });
});

test('Access rejects altered signature, wrong issuer/audience, expiry and not-yet-valid tokens', async () => {
  const seconds = Math.floor(Date.now() / 1000);
  const tokens = [
    await signed({}, otherPrivateKey),
    await signed({ iss: 'https://attacker.cloudflareaccess.com' }),
    await signed({ aud: 'different-application' }),
    await signed({ exp: seconds - 1 }),
    await signed({ nbf: seconds + 600 }),
    await signed({ email: '' }),
    await signed({ email: '   ' }),
    await signed({ email: 123 }),
  ];
  for (const token of tokens) assert.equal(await verifyAccess(request(token), env, keySet), null);
});

test('Access requires exp, iat, sub and email claims and rejects unexpected algorithms', async () => {
  for (const claim of ['exp', 'iat', 'sub', 'email']) {
    const token = await signed({ [claim]: undefined });
    assert.equal(await verifyAccess(request(token), env, keySet), null, claim);
  }
  const hsToken = await new SignJWT({ iss: team, aud: audience, sub: 'subject', email: 'simone@twoc.nl', iat: 1, exp: 9999999999 })
    .setProtectedHeader({ alg: 'HS256' }).sign(new Uint8Array(32));
  assert.equal(await verifyAccess(request(hsToken), env, keySet), null);
});

test('Access fails closed on missing audience and untrusted team-domain configuration', async () => {
  const token = await signed();
  for (const invalid of [
    { ...env, CLOUDFLARE_ACCESS_AUD: '' },
    { ...env, CLOUDFLARE_ACCESS_TEAM_DOMAIN: 'http://variana-test.cloudflareaccess.com' },
    { ...env, CLOUDFLARE_ACCESS_TEAM_DOMAIN: 'https://attacker.example.test' },
    { ...env, CLOUDFLARE_ACCESS_TEAM_DOMAIN: `${team}/evil` },
  ]) await assert.rejects(verifyAccess(request(token), invalid, keySet), /auth_config/);
});
