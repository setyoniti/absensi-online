const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const MAX_GPS_ACCURACY = 30, GPS_TIMEOUT = 10000;
async function api(action, data) {
  const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data }) });
  const j = await r.json().catch(() => ({ error: 'Server bermasalah, coba lagi' }));
  if (!r.ok) throw new Error(j.error);
  return j.data;
}
function notify(message, type = 'info') {
  const kinds = {
    success: { title: 'Berhasil', icon: '✓', duration: 4500 },
    error: { title: 'Perlu diperhatikan', icon: '!', duration: 8000 },
    info: { title: 'Informasi', icon: 'i', duration: 5500 }
  };
  const kind = kinds[type] || kinds.info;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type in kinds ? type : 'info'}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = kind.icon;
  const copy = document.createElement('div');
  copy.className = 'toast-copy';
  const title = document.createElement('strong');
  title.textContent = kind.title;
  const text = document.createElement('p');
  text.textContent = String(message ?? '');
  copy.append(title, text);
  const close = document.createElement('button');
  close.className = 'toast-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Tutup notifikasi');
  close.textContent = '×';
  toast.append(icon, copy, close);
  $('#notifications').append(toast);
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    toast.classList.add('toast-leaving');
    setTimeout(() => toast.remove(), 200);
  };
  close.onclick = dismiss;
  requestAnimationFrame(() => toast.classList.add('toast-visible'));
  timer = setTimeout(dismiss, kind.duration);
}
function confirmAction(message) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    const dialog = document.createElement('section');
    dialog.className = 'confirm-dialog';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'confirm-title');
    const title = document.createElement('h2');
    title.id = 'confirm-title';
    title.textContent = 'Konfirmasi tindakan';
    const text = document.createElement('p');
    text.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'dialog-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'alt';
    cancel.textContent = 'Batal';
    const accept = document.createElement('button');
    accept.type = 'button';
    accept.textContent = 'Ya, lanjutkan';
    const finish = answer => {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(answer);
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') finish(false);
    };
    cancel.onclick = () => finish(false);
    accept.onclick = () => finish(true);
    overlay.onclick = event => { if (event.target === overlay) finish(false); };
    document.addEventListener('keydown', onKeyDown);
    actions.append(cancel, accept);
    dialog.append(title, text, actions);
    overlay.append(dialog);
    document.body.append(overlay);
    cancel.focus();
  });
}
const run = async (fn, btn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) { notify(e.message, 'error'); } if (btn) btn.disabled = false; };
const field = (name, label, type = 'text') => `<input name="${name}" type="${type}" placeholder="${label}" aria-label="${label}" required>`;

async function encodePhoto(file) {
  if (!file || (file.type && !file.type.startsWith('image/'))) throw new Error('Pilih file gambar yang valid.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Ukuran foto maksimal 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Foto tidak dapat dibuka. Pilih gambar JPEG, PNG, atau WebP.'));
      img.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Foto tidak valid.');
    const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Foto tidak dapat diproses di browser ini.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.7, 0.6, 0.5, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      const size = Math.floor(data.length * 3 / 4);
      if (size >= 1000 && size <= 1900000) return data;
    }
    throw new Error('Foto tidak dapat diperkecil ke ukuran yang didukung. Pilih foto lain.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function accurateLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Browser tidak mendukung akses lokasi.'));
    let best, watchId, settled = false;
    const finish = (error, coords) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      if (error) reject(error);
      else resolve(coords);
    };
    const timer = setTimeout(() => {
      if (best && best.accuracy <= MAX_GPS_ACCURACY) return finish(null, best);
      if (best) return finish(new Error(`Akurasi terbaik ${Math.round(best.accuracy)} m setelah mencoba ${GPS_TIMEOUT / 1000} detik (maks. ${MAX_GPS_ACCURACY} m). Coba di area terbuka lalu ulangi.`));
      finish(new Error('Lokasi gagal didapat. Aktifkan GPS dan izinkan akses lokasi, lalu coba lagi.'));
    }, GPS_TIMEOUT);
    try {
      watchId = navigator.geolocation.watchPosition(({ coords }) => {
        if (!Number.isFinite(coords.accuracy) || coords.accuracy <= 0) return;
        if (!best || coords.accuracy < best.accuracy) best = coords;
        if (best.accuracy <= MAX_GPS_ACCURACY) finish(null, best);
      }, error => {
        if (error.code === 1) finish(new Error('Izin lokasi ditolak. Izinkan akses lokasi lalu coba lagi.'));
      }, { enableHighAccuracy: true, timeout: GPS_TIMEOUT, maximumAge: 0 });
    } catch {
      finish(new Error('Lokasi gagal didapat. Aktifkan GPS dan izinkan akses lokasi, lalu coba lagi.'));
    }
  });
}

function auth(reg) {
  $('#out').hidden = true;
  app.innerHTML = `<section class="auth-card"><span class="eyebrow">${reg ? 'Registrasi karyawan' : 'Portal karyawan'}</span>
  <h1>${reg ? 'Buat akun' : 'Selamat datang'}</h1><p class="muted">${reg ? 'Lengkapi data untuk mengajukan akun absensi.' : 'Masuk untuk mencatat kehadiran dan melihat riwayat absensi.'}</p><form>
  ${reg ? field('name','Nama lengkap') + field('department','Departemen') + field('position','Jabatan') : ''}
  ${field('username','Username')}${field('password', reg ? 'Password (min. 10)' : 'Password','password')}
  ${reg ? field('confirm','Ulangi password','password') : ''}<button>${reg ? 'Daftar akun' : 'Masuk ke akun'}</button></form>
  <button type="button" class="alt switch-button" id="sw">${reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}</button></section>`;
  $('#sw').onclick = () => auth(!reg);
  $('form').onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    run(async () => {
      if (!reg) return home(await api('login', d));
      if (d.password !== d.confirm) throw new Error('Konfirmasi password tidak sama');
      await api('register', d); notify('Pendaftaran berhasil dikirim. Silakan tunggu persetujuan admin.', 'success'); auth();
    }, e.submitter);
  };
}

function card(a) {
  return `<article><b>${esc(a.name)}</b> (${esc(a.department)})<br>${esc(a.date)} ${esc(a.time)} WIB, akurasi ${esc(a.accuracy)} m<br>${esc(a.description)}<br>
  <a href="${esc(a.maps_url)}" target="_blank" rel="noopener">Buka di Google Maps</a><br><button data-photo="${esc(a.id)}">Lihat foto</button></article>`;
}
function photos() {
  document.querySelectorAll('[data-photo]').forEach(b => b.onclick = () => run(async () => {
    const img = new Image(); img.alt = 'Foto absensi';
    img.src = 'data:image/jpeg;base64,' + await api('photo', { id: b.dataset.photo });
    b.replaceWith(img);
  }, b));
}

async function home(u) {
  $('#out').hidden = false;
  app.innerHTML = 'Memuat...';
  if (u.role === 'admin') return admin(u);
  const list = await api('list');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const done = list.some(a => a.date === today);
  app.innerHTML = `<section><h2>Halo, ${esc(u.name)}</h2>${done ? 'Anda sudah absen hari ini.' : '<button id="start">Absen masuk</button><div id="form"></div>'}</section><h3>Riwayat</h3>${list.map(card).join('') || 'Belum ada absensi.'}`;
  photos();
  if (!done) $('#start').onclick = e => run(() => attend(u), e.target);
}

async function attend(u) {
  const start = $('#start');
  start.textContent = 'Mencari GPS...';
  let gps;
  try {
    gps = await accurateLocation();
  } finally {
    if (start.isConnected) start.textContent = 'Absen masuk';
  }
  $('#form').innerHTML = `<p>Akurasi lokasi ${Math.round(gps.accuracy)} m</p>
  <h3>Foto absensi</h3><input id="camera" type="file" accept="image/*" capture="user" hidden>
  <input id="gallery" type="file" accept="image/*" hidden>
  <button type="button" id="cameraBtn">Buka kamera</button><button type="button" id="galleryBtn" class="alt">Pilih dari galeri</button>
  <img id="prev" hidden alt="Pratinjau foto absensi">
  <label for="worklog">Log kerja hari ini</label><textarea id="worklog" rows="4" minlength="10" maxlength="1000" placeholder="Tulis aktivitas pekerjaan hari ini (10-1000 karakter)" required></textarea>
  <button id="send" disabled>Kirim absensi</button>`;
  const camera = $('#camera'), gallery = $('#gallery'), preview = $('#prev'), send = $('#send');
  const request_id = crypto.randomUUID();
  let photo = null;
  const choosePhoto = (input, button) => {
    button.onclick = () => input.click();
    input.onchange = () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      photo = null;
      preview.hidden = true;
      send.disabled = true;
      run(async () => {
        photo = await encodePhoto(file);
        preview.src = `data:image/jpeg;base64,${photo}`;
        preview.hidden = false;
        send.disabled = false;
      }, button);
    };
  };
  choosePhoto(camera, $('#cameraBtn'));
  choosePhoto(gallery, $('#galleryBtn'));
  $('#send').onclick = e => run(async () => {
    const description = $('#worklog').value.trim();
    if (!photo) throw new Error('Ambil foto dengan kamera atau pilih dari galeri.');
    if (description.length < 10 || description.length > 1000) throw new Error('Log kerja harus berisi 10-1000 karakter.');
    notify(await api('submit', { request_id, photo, latitude: gps.latitude, longitude: gps.longitude, accuracy: gps.accuracy, description }), 'success');
    await home(u);
  }, e.target);
}

async function admin(u) {
  const [emps, list] = await Promise.all([api('employees'), api('list')]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const count = s => emps.filter(e => e.status === s).length;
  const btn = (e, s, t) => `<button data-id="${esc(e.id)}" data-st="${s}">${t}</button>`;
  app.innerHTML = `<section>Karyawan aktif: <b>${count('active')}</b><br>Menunggu persetujuan: <b>${count('pending')}</b><br>Absen hari ini: <b>${list.filter(a => a.date === today).length}</b></section>
  <h3>Karyawan</h3>${emps.filter(e => e.status !== 'deleted').map(e => `<article><b>${esc(e.name)}</b> (${esc(e.username)})<br>${esc(e.department)}, ${esc(e.position)}. Status: ${esc(e.status)}<br>
  ${e.status === 'pending' ? btn(e,'active','Setujui') + btn(e,'rejected','Tolak') : e.status === 'active' ? btn(e,'inactive','Nonaktifkan') : btn(e,'active','Aktifkan')}${btn(e,'deleted','Hapus')}</article>`).join('')}
  <h3>Absensi</h3><section><input id="q" placeholder="Cari nama atau departemen"><input id="d" type="date" aria-label="Tanggal"><button id="xlsx">Ekspor laporan Excel (.xlsx)</button></section><div id="list"></div>`;
  let shown = [];
  const draw = () => {
    const q = $('#q').value.toLowerCase(), d = $('#d').value;
    shown = list.filter(a => (!d || a.date === d) && `${a.name} ${a.department}`.toLowerCase().includes(q));
    $('#list').innerHTML = shown.map(card).join('') || 'Tidak ada data.';
    photos();
  };
  $('#q').oninput = $('#d').oninput = draw; draw();
  $('#xlsx').onclick = e => run(async () => {
    const response = await fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: $('#q').value, date: $('#d').value })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || 'Gagal membuat file Excel.');
    }
    if (!response.headers.get('Content-Type')?.includes('spreadsheetml')) {
      throw new Error('Server tidak mengirim file Excel yang valid.');
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Laporan-Absensi-Grafindo.xlsx';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Laporan Excel berhasil dibuat dan diunduh.', 'success');
  }, e.currentTarget);
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
    confirmAction(`${b.textContent} akun karyawan ini?`).then(confirmed => {
      if (confirmed) run(async () => { await api('status', { id: b.dataset.id, status: b.dataset.st }); notify('Status karyawan berhasil diperbarui.', 'success'); await home(u); }, b);
    });
  });
}
$('#out').onclick = () => run(async () => { await api('logout'); notify('Anda berhasil keluar.', 'success'); auth(); });
api('me').then(u => home(u).catch(e => { notify(e.message, 'error'); auth(); }), () => auth());
