import { createRemoteJWKSet, jwtVerify } from 'jose';

const keySets = new Map();
const encoder = new TextEncoder();
export const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
export function allowedEmails(env) {
  return new Set(String(env.VARIANA_ALLOWED_EMAILS || '').split(',').map(normalizeEmail).filter(Boolean));
}
export async function verifyAccess(request, env, testKeySet) {
  const team = env.CLOUDFLARE_ACCESS_TEAM_DOMAIN;
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team || '') || !env.CLOUDFLARE_ACCESS_AUD) throw new Error('auth_config');
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  if (!keySets.has(team) && !testKeySet) keySets.set(team, createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`)));
  try {
    const { payload } = await jwtVerify(token, testKeySet || keySets.get(team), {
      issuer: team, audience: env.CLOUDFLARE_ACCESS_AUD, algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'email'],
    });
    if (!normalizeEmail(payload.email)) return null;
    return { email: normalizeEmail(payload.email) };
  } catch { return null; }
}
export async function digest(value) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))].map(n => n.toString(16).padStart(2, '0')).join('');
}
async function hmacKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('csrf_config');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign','verify']);
}
export async function csrfToken(email, secret, now = Date.now()) {
  const expiry = String(now + 3600000);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(`${email}:${expiry}`)));
  return `${expiry}.${[...signature].map(n => n.toString(16).padStart(2,'0')).join('')}`;
}
export async function validCsrf(token, email, secret, now = Date.now()) {
  const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(token || '');
  if (!match || +match[1] < now || +match[1] > now + 3600000) return false;
  const bytes = Uint8Array.from(match[2].match(/../g), v => parseInt(v, 16));
  return crypto.subtle.verify('HMAC', await hmacKey(secret), bytes, encoder.encode(`${email}:${match[1]}`));
}
