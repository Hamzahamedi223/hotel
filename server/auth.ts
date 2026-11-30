import crypto from 'node:crypto';

/**
 * Stateless session tokens: base64url(JSON payload) + "." + HMAC-SHA256.
 * The server never trusts a user id sent by the browser — it takes it from
 * a token only it could have signed.
 */

const TTL_SECONDS = 60 * 60 * 24 * 30; // stay signed in on a phone for 30 days

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET is not configured.');
  return 'dev-only-secret-do-not-use-in-production';
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = (body: string) => crypto.createHmac('sha256', secret()).update(body).digest('base64url');

export function issueToken(userId: number): string {
  const body = b64(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }));
  return `${body}.${sign(body)}`;
}

/** Returns the user id, or null if the token is missing, forged or expired. */
export function verifyToken(token: string | undefined | null): number | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = sign(body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const { uid, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof uid !== 'number' || typeof exp !== 'number' || exp < Date.now() / 1000) return null;
    return uid;
  } catch {
    return null;
  }
}

/**
 * Guest kiosk tokens (a tablet at the front desk). They carry `kid` instead of
 * `uid`, so verifyToken rejects them: a kiosk can only call the kiosk:* methods,
 * never the staff app. `kid` is the staff member who set the tablet up; the
 * kiosk stops working if that account is deactivated, and `v` must match the
 * `kiosk_version` setting (an admin bumps it to switch every tablet off).
 */
const KIOSK_TTL_SECONDS = 60 * 60 * 24 * 365;

export function issueKioskToken(userId: number, version: string): string {
  const body = b64(JSON.stringify({ kid: userId, v: version, exp: Math.floor(Date.now() / 1000) + KIOSK_TTL_SECONDS }));
  return `${body}.${sign(body)}`;
}

export function verifyKioskToken(token: string | undefined | null): { userId: number; version: string } | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = sign(body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const { kid, v, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof kid !== 'number' || typeof exp !== 'number' || exp < Date.now() / 1000) return null;
    return { userId: kid, version: String(v ?? '') };
  } catch {
    return null;
  }
}

/**
 * Phone photo links: the kiosk shows a QR code with one of these, the guest's
 * phone opens it and can add photos to that one kiosk report (`up` session)
 * for 30 minutes. `by` is the kiosk's staff owner. No `uid` / `kid`, so it
 * opens neither the staff app nor the kiosk calls.
 */
const UPLOAD_TTL_SECONDS = 30 * 60;

export function issueUploadToken(sessionId: string, ownerId: number): string {
  const body = b64(JSON.stringify({ up: sessionId, by: ownerId, exp: Math.floor(Date.now() / 1000) + UPLOAD_TTL_SECONDS }));
  return `${body}.${sign(body)}`;
}

export function verifyUploadToken(token: string | undefined | null): { sessionId: string; ownerId: number } | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = sign(body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const { up, by, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof up !== 'string' || typeof by !== 'number' || typeof exp !== 'number' || exp < Date.now() / 1000) return null;
    return { sessionId: up, ownerId: by };
  } catch {
    return null;
  }
}
