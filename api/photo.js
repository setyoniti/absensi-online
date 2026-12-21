import { assertEnvironment, gas, getSession } from './shared.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    assertEnvironment();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Metode ditolak' });
    const user = getSession(req);
    if (!user) return res.status(401).json({ error: 'Silakan login untuk membuka foto' });
    const id = new URL(req.url, 'http://localhost').searchParams.get('id') || '';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return res.status(400).json({ error: 'ID foto tidak valid' });

    const base64 = await gas('photo', { id }, user);
    const photo = Buffer.from(base64, 'base64');
    if (photo.length < 1000 || photo.length > 2e6 || photo[0] !== 0xff || photo[1] !== 0xd8) {
      throw new Error('Data foto tidak valid');
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Disposition', 'inline; filename=\"foto-absensi.jpg\"');
    return res.status(200).send(photo);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}
