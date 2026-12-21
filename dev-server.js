import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import exportHandler from './api/export.js';
import handler from './api/index.js';
import photoHandler from './api/photo.js';

const envPath = resolve('.env.local');
try {
  const contents = await readFile(envPath, 'utf8');
  for (const [index, line] of contents.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator < 1) throw new Error(`Format .env.local tidak valid pada baris ${index + 1}`);
    const key = line.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Nama variabel .env.local tidak valid pada baris ${index + 1}`);
    }

    let value = line.slice(separator + 1).trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const required = ['API_SECRET', 'SESSION_SECRET', 'PASSWORD_SECRET', 'ADMIN_PASSWORD', 'GOOGLE_SCRIPT_URL'];
const missing = required.filter(key => !process.env[key]);
if (missing.length) {
  console.error(`Konfigurasi belum lengkap: ${missing.join(', ')}. Salin .env.example ke .env.local, lalu isi nilainya.`);
  process.exit(1);
}

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT tidak valid');

const json = (res, status, data) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
};

const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    const apiRoutes = { '/api': handler, '/api/export': exportHandler, '/api/photo': photoHandler };
    const apiHandler = apiRoutes[pathname];
    if (apiHandler) {
      if (pathname === '/api/photo') {
        if (req.method !== 'GET') return json(res, 405, { error: 'Metode ditolak' });
      } else {
        if (req.method !== 'POST') return json(res, 405, { error: 'Metode ditolak' });
        if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
          return json(res, 405, { error: 'Metode ditolak' });
        }

        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 3 * 1024 * 1024) return json(res, 413, { error: 'Permintaan terlalu besar' });
          chunks.push(chunk);
        }
        try {
          req.body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return json(res, 400, { error: 'JSON tidak valid' });
        }
      }

      const response = {
        setHeader: (name, value) => res.setHeader(name, value),
        status(code) {
          res.statusCode = code;
          return this;
        },
        json(data) {
          if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(data));
          return this;
        },
        send(data) {
          res.end(data);
          return this;
        }
      };
      return await apiHandler(req, response);
    }

    if (req.method !== 'GET') return json(res, 405, { error: 'Metode ditolak' });
    const files = {
      '/': ['index.html', 'text/html; charset=utf-8'],
      '/index.html': ['index.html', 'text/html; charset=utf-8'],
      '/app.js': ['app.js', 'text/javascript; charset=utf-8']
    };
    const file = files[pathname];
    if (!file) return json(res, 404, { error: 'Tidak ditemukan' });

    res.setHeader('Content-Type', file[1]);
    res.end(await readFile(resolve('public', file[0])));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: 'Server bermasalah' });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Absensi berjalan di http://localhost:${port}`);
});
