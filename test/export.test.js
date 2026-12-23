import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import JSZip from 'jszip';
import apiHandler from '../api/index.js';
import exportHandler from '../api/export.js';
import photoHandler from '../api/photo.js';
import { getSession } from '../api/shared.js';

Object.assign(process.env, {
  API_SECRET: 'test-api-secret',
  SESSION_SECRET: 'test-session-secret',
  PASSWORD_SECRET: 'test-password-secret',
  ADMIN_PASSWORD: 'test-admin-password',
  GOOGLE_SCRIPT_URL: 'https://example.invalid/exec'
});

function sessionCookie(role) {
  const body = Buffer.from(JSON.stringify({
    id: role === 'admin' ? 'ADMIN' : 'EMP-TEST',
    role,
    name: 'Test User',
    exp: Date.now() + 60000
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(body).digest('base64url');
  return `s=${body}.${signature}`;
}

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; }
  };
}

test('employee login issues a session cookie accepted by protected routes', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    const data = request.action === 'login'
      ? { id: 'EMP-TEST', name: 'Test User', role: 'employee' }
      : null;
    return new Response(JSON.stringify({ ok: true, data }), { status: 200 });
  };

  const res = responseRecorder();
  await apiHandler({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: { action: 'login', data: { username: 'testuser', password: 'valid-test-password' } }
  }, res);

  assert.equal(res.statusCode, 200);
  const cookie = res.headers['set-cookie'];
  assert.match(cookie, /^s=[^;]+;/);
  const user = getSession({ headers: { cookie } });
  assert.equal(user.id, 'EMP-TEST');
  assert.equal(user.role, 'employee');
});

const attendance = [
  {
    id: 'ATT-11111111',
    employee_id: 'EMP-11111111',
    name: 'Ana Test',
    department: 'Operasional',
    date: '2026-12-21',
    time: '08:30:00',
    latitude: -6.2,
    longitude: 106.8,
    accuracy: 24,
    maps_url: 'https://www.google.com/maps/search/?api=1&query=-6.2,106.8',
    photo_id: 'DRIVE-FILE-1',
    description: 'Pemeriksaan operasional harian'
  },
  {
    id: 'ATT-22222222',
    employee_id: 'EMP-22222222',
    name: 'Budi Test',
    department: 'Gudang',
    date: '2026-12-20',
    time: '09:00:00',
    latitude: -6.3,
    longitude: 106.9,
    accuracy: 28,
    maps_url: 'https://www.google.com/maps/search/?api=1&query=-6.3,106.9',
    photo_id: 'DRIVE-FILE-2',
    description: 'Pengecekan persediaan'
  },
  {
    id: 'ATT-33333333',
    employee_id: 'EMP-11111111',
    name: 'Ana Test',
    department: 'Operasional',
    date: '2026-12-21',
    time: '13:15:00',
    latitude: -6.21,
    longitude: 106.81,
    accuracy: 18,
    maps_url: 'https://www.google.com/maps/search/?api=1&query=-6.21,106.81',
    photo_id: 'DRIVE-FILE-3',
    description: 'Kunjungan customer kedua'
  }
];

test('admin export creates a filtered XLSX with authorized photo and map links', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let gasRequest;
  globalThis.fetch = async (_url, options) => {
    gasRequest = JSON.parse(options.body);
    return new Response(JSON.stringify({ ok: true, data: attendance }), { status: 200 });
  };

  const res = responseRecorder();
  await exportHandler({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: sessionCookie('admin'),
      host: 'localhost:3000'
    },
    body: { query: 'ana', date: '2026-12-21' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /spreadsheetml/);
  assert.match(res.headers['content-disposition'], /Laporan-Absensi-Grafindo-2026-12-21\.xlsx/);
  assert.equal(gasRequest.action, 'list');

  const workbook = await JSZip.loadAsync(res.body);
  const sheet = await workbook.file('xl/worksheets/sheet1.xml').async('string');
  const strings = await workbook.file('xl/sharedStrings.xml').async('string');
  const links = await workbook.file('xl/worksheets/_rels/sheet1.xml.rels').async('string');
  assert.match(strings, /PT\. GRAFINDO MITRASEMESTA/);
  assert.match(strings, /Ana Test/);
  assert.doesNotMatch(strings, /Budi Test/);
  assert.match(sheet, /autoFilter/);
  assert.match(sheet, /r="7"/);
  assert.match(links, /https:\/\/www\.google\.com\/maps/);
  assert.match(links, /http:\/\/localhost:3000\/api\/photo\?id=ATT-11111111/);
});

test('photo link requires a session and returns a private JPEG for an authenticated request', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const bytes = Buffer.alloc(1200, 0x44);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  let gasRequest;
  globalThis.fetch = async (_url, options) => {
    gasRequest = JSON.parse(options.body);
    return new Response(JSON.stringify({ ok: true, data: bytes.toString('base64') }), { status: 200 });
  };

  const unauthenticated = responseRecorder();
  await photoHandler({ method: 'GET', headers: {}, url: '/api/photo?id=ATT-11111111' }, unauthenticated);
  assert.equal(unauthenticated.statusCode, 401);
  assert.equal(gasRequest, undefined);

  const authenticated = responseRecorder();
  await photoHandler({
    method: 'GET',
    headers: { cookie: sessionCookie('employee') },
    url: '/api/photo?id=ATT-11111111'
  }, authenticated);
  assert.equal(authenticated.statusCode, 200);
  assert.equal(authenticated.headers['content-type'], 'image/jpeg');
  assert.equal(authenticated.headers['cache-control'], 'private, no-store');
  assert.deepEqual(authenticated.body, bytes);
  assert.equal(gasRequest.action, 'photo');
  assert.equal(gasRequest.data.id, 'ATT-11111111');
  assert.equal(gasRequest.user.role, 'employee');
});

test('export rejects employees before loading attendance data', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('Should not reach Apps Script'); };

  const res = responseRecorder();
  await exportHandler({
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: sessionCookie('employee') },
    body: {}
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});
