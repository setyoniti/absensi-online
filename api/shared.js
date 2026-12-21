import crypto from 'node:crypto';

const E = process.env;
const REQUIRED_ENV = ['API_SECRET', 'SESSION_SECRET', 'PASSWORD_SECRET', 'ADMIN_PASSWORD', 'GOOGLE_SCRIPT_URL'];

export function assertEnvironment() {
  if (REQUIRED_ENV.some(key => !E[key])) throw new Error('Environment variable belum lengkap');
}

export const signSession = value => crypto.createHmac('sha256', E.SESSION_SECRET).update(value).digest('base64url');
const same = (left, right) => {
  const hash = value => crypto.createHash('sha256').update(String(value)).digest();
  return crypto.timingSafeEqual(hash(left), hash(right));
};

export function getSession(req) {
  const value = (req.headers.cookie || '').match(/(?:^|; )s=([^;]+)/)?.[1] || '';
  const [body, signature] = value.split('.');
  if (!signature || !same(signature, signSession(body))) return null;
  try {
    const user = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return user.exp > Date.now() ? user : null;
  } catch {
    return null;
  }
}

export async function gas(action, data, user) {
  const response = await fetch(E.GOOGLE_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: E.API_SECRET, action, data, user })
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
