// Script Properties wajib: API_SECRET
const TZ = 'Asia/Jakarta', MAX_ACC = 30;
const HEAD = {
  EMPLOYEES: ['id','name','username','hash','department','position','status','registered_at','updated_at'],
  ATTENDANCE: ['id','request_id','employee_id','name','department','date','time','latitude','longitude','accuracy','maps_url','photo_id','description'],
  LOG: ['time','actor','action','target']
};
function setup() {
  const ss = SpreadsheetApp.getActive(), p = PropertiesService.getScriptProperties();
  for (const n in HEAD) if (!ss.getSheetByName(n)) write_(ss.insertSheet(n), 1, HEAD[n]);
  if (!p.getProperty('FOLDER_ID')) p.setProperty('FOLDER_ID', DriveApp.createFolder('ABSENSI_FOTO').getId());
}
const sheet_ = n => SpreadsheetApp.getActive().getSheetByName(n);
const now_ = f => Utilities.formatDate(new Date(), TZ, f || 'yyyy-MM-dd HH:mm:ss');
function write_(s, row, values) {
  s.getRange(row, 1, 1, values.length).setNumberFormat('@')
    .setValues([values.map(v => String(v).replace(/^=/, "'="))]);
}
function rows_(n) {
  const [h, ...r] = sheet_(n).getDataRange().getDisplayValues();
  return r.map((x, i) => Object.assign({ _row: i + 2 }, ...h.map((k, j) => ({ [k]: x[j] }))));
}
const add_ = (n, o) => write_(sheet_(n), sheet_(n).getLastRow() + 1, HEAD[n].map(k => o[k] ?? ''));
function locked_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(30000);
  try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}
function fail_(m) { throw new Error(m); }
function active_(u) {
  const e = rows_('EMPLOYEES').find(x => x.id === u.id);
  return e && e.status === 'active' ? e : fail_('Akun tidak aktif');
}

const ACT = {
  limit: d => locked_(() => {
    const c = CacheService.getScriptCache(), k = 'try_' + String(d.key).slice(0, 40), n = Number(c.get(k) || 0);
    if (n >= 10) fail_('Terlalu banyak percobaan, tunggu 15 menit');
    c.put(k, String(n + 1), 900);
  }),
  register: d => locked_(() => {
    if (rows_('EMPLOYEES').some(e => e.username === d.username)) fail_('Username sudah dipakai');
    add_('EMPLOYEES', { ...d, id: 'EMP-' + Utilities.getUuid().slice(0, 8), status: 'pending', registered_at: now_() });
  }),
  login: d => {
    const e = rows_('EMPLOYEES').find(x => x.username === d.username && x.hash === d.hash);
    if (!e || e.status !== 'active') fail_('Login gagal. Periksa data atau tunggu persetujuan admin');
    return { id: e.id, name: e.name, role: 'employee' };
  },
  employees: () => rows_('EMPLOYEES').map(({ hash, _row, ...e }) => e),
  status: (d, u) => locked_(() => {
    if (!['active','rejected','inactive','deleted'].includes(d.status)) fail_('Status salah');
    const e = rows_('EMPLOYEES').find(x => x.id === d.id) || fail_('Karyawan tidak ada');
    write_(sheet_('EMPLOYEES'), e._row, HEAD.EMPLOYEES.map(k => k === 'status' ? d.status : k === 'updated_at' ? now_() : e[k]));
    add_('LOG', { time: now_(), actor: u.id, action: d.status, target: d.id });
  }),
  list: (d, u) => {
    if (u.role !== 'admin') active_(u);
    return rows_('ATTENDANCE').filter(a => u.role === 'admin' || a.employee_id === u.id).map(({ _row, request_id, ...a }) => a).reverse();
  },
  photo: (d, u) => {
    if (u.role !== 'admin') active_(u);
    const a = rows_('ATTENDANCE').find(x => x.id === d.id && (u.role === 'admin' || x.employee_id === u.id)) || fail_('Foto tidak ditemukan');
    return Utilities.base64Encode(DriveApp.getFileById(a.photo_id).getBlob().getBytes());
  },
  submit: (d, u) => {
    const e = active_(u), lat = Number(d.latitude), lng = Number(d.longitude), acc = Number(d.accuracy);
    const desc = String(d.description || '').trim(), date = now_('yyyy-MM-dd');
    if (d.latitude == null || d.longitude == null || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && acc > 0 && acc <= MAX_ACC)) fail_('Lokasi tidak valid atau kurang akurat');
    if (desc.length < 10 || desc.length > 1000) fail_('Keterangan 10-1000 karakter');
    const bytes = Utilities.base64Decode(String(d.photo || ''));
    if (bytes.length < 1000 || bytes.length > 2e6 || (bytes[0] & 255) !== 255 || (bytes[1] & 255) !== 216) fail_('Foto tidak valid');
    const rid = String(d.request_id || '') || fail_('request_id kosong');
    const found = () => {
      const mine = rows_('ATTENDANCE').filter(a => a.employee_id === e.id);
      const same = mine.find(a => a.request_id === rid);
      if (!same && mine.some(a => a.date === date)) fail_('Anda sudah absen hari ini');
      return same;
    };
    if (found()) return 'Absensi sudah tersimpan';
    const id = 'ATT-' + Utilities.getUuid().slice(0, 8);
    const folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
    const file = folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', `${e.id}_${date}_IN_${id}.jpg`));
    let saved = false;
    try {
      locked_(() => {
        if (found()) return;
        add_('ATTENDANCE', { id, request_id: rid, employee_id: e.id, name: e.name, department: e.department, date, time: now_('HH:mm:ss'),
          latitude: lat, longitude: lng, accuracy: Math.round(acc), maps_url: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`, photo_id: file.getId(), description: desc });
        saved = true;
      });
    } finally { if (!saved) file.setTrashed(true); }
    return 'Absensi berhasil disimpan';
  }
};

function doPost(req) {
  let out;
  try {
    const b = JSON.parse(req.postData.contents), s = PropertiesService.getScriptProperties().getProperty('API_SECRET');
    if (!s || b.secret !== s) fail_('Tidak diizinkan');
    out = { ok: true, data: ACT[b.action](b.data || {}, b.user) ?? null };
  } catch (err) { out = { ok: false, error: err.message }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
