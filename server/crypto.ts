import crypto from 'node:crypto';

const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SIGNING_KEY;
}

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(getSigningSecret()).digest();
}

export function randomToken(prefix: string, bytes = 24): string {
  return `${prefix}${crypto.randomBytes(bytes).toString('base64url')}`;
}

export function signClientSecret(clientId: string): string {
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`client_secret:${clientId}`)
    .digest('base64url');
  return `vsec_${clientId}.${sig}`;
}

export function verifyClientSecret(clientId: string, clientSecret: string): boolean {
  const expected = signClientSecret(clientId);
  const a = Buffer.from(expected);
  const b = Buffer.from(clientSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sealTokenPayload(prefix: string, payload: Record<string, unknown>): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${prefix}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealTokenPayload<T extends Record<string, unknown>>(prefix: string, token: string): T | null {
  if (!token.startsWith(prefix)) return null;
  const raw = token.slice(prefix.length);
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [ivStr, tagStr, dataStr] = parts;
  if (!ivStr || !tagStr || !dataStr) return null;
  try {
    const iv = Buffer.from(ivStr, 'base64url');
    const tag = Buffer.from(tagStr, 'base64url');
    const encrypted = Buffer.from(dataStr, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  const computed = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const a = Buffer.from(computed);
  const b = Buffer.from(expectedChallenge);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signJwt(payload: Record<string, unknown>, expiresInSeconds = 3600): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const body = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(body)).toString('base64url');
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}
