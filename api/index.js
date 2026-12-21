import crypto from 'node:crypto';
import { assertEnvironment, gas, getSession, signSession } from './shared.js';

const E = process.env;
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const hash = (u, p) => crypto.scryptSync(p, u + E.PASSWORD_SECRET, 32).toString('hex');
const cookie = (v, age) => `s=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    assertEnvironment();
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return res.status(405).json({ error: 'Metode ditolak' });
    const { action, data = {} } = req.body;
    const username = String(data.username || '').trim().toLowerCase();
    const password = String(data.password || '');
    const adminName = E.ADMIN_USERNAME || 'admin';
    let user = getSession(req), out;
    if (action === 'register') {
      const clean = k => String(data[k] || '').trim().slice(0, 100);
      if (clean('name').length < 2 || !clean('department') || !clean('position')) throw new Error('Lengkapi nama, departemen, dan jabatan');
      if (!/^[a-z0-9._]{4,30}$/.test(username) || username === adminName) throw new Error('Username tidak valid atau tidak boleh dipakai');
      if (password.length < 10 || password.length > 100) throw new Error('Password 10-100 karakter');
      out = await gas('register', { username, hash: hash(username, password), name: clean('name'), department: clean('department'), position: clean('position') });
    } else if (action === 'login') {
      await gas('limit', { key: username });
      if (username === adminName && same(password, E.ADMIN_PASSWORD)) user = { id: 'ADMIN', role: 'admin', name: 'Administrator' };
      else user = await gas('login', { username, hash: hash(username, password.slice(0, 100)) });
      const body = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + 8 * 36e5 })).toString('base64url');
      res.setHeader('Set-Cookie', cookie(`${body}.${signSession(body)}`, 28800));
      out = user;
    } else if (action === 'logout') {
      res.setHeader('Set-Cookie', cookie('', 0));
    } else {
      if (!user) return res.status(401).json({ error: 'Silakan login' });
      const allowed = user.role === 'admin' ? ['me', 'list', 'employees', 'status', 'photo'] : ['me', 'list', 'submit', 'photo'];
      if (!allowed.includes(action)) return res.status(403).json({ error: 'Akses ditolak' });
      out = action === 'me' ? user : await gas(action, data, user);
    }
    res.json({ data: out ?? null });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
}
