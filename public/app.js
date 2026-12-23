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
  return `<article class="attendance-card">
    <div class="attendance-card-head"><div><span class="eyebrow">${esc(a.name)} · ${esc(a.department)}</span><h3>${esc(a.date)}</h3></div><span class="time-chip">${esc(a.time)} WIB</span></div>
    <p class="attendance-description">${esc(a.description)}</p>
    <div class="attendance-meta"><span>Akurasi GPS <b>${esc(a.accuracy)} m</b></span><a href="${esc(a.maps_url)}" target="_blank" rel="noopener">Buka lokasi ↗</a><button class="alt" data-photo="${esc(a.id)}">Lihat foto</button></div>
  </article>`;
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
  const visits = list.filter(a => a.date === today).length;
  app.innerHTML = `<section class="dashboard-hero employee-hero"><div><span class="eyebrow">Ruang kerja karyawan</span><h1>Halo, ${esc(u.name)}</h1><p class="muted">Catat setiap kunjungan customer secara terpisah. Setiap absensi menyimpan waktu, lokasi, foto, dan log pekerjaan.</p></div><div class="today-badge"><span>Hari ini</span><strong>${esc(today)}</strong></div></section>
  <div class="stat-grid employee-stats"><section class="stat-card"><span>Kunjungan tercatat hari ini</span><strong>${visits}</strong><small>Anda dapat mencatat lebih dari satu kunjungan.</small></section><section class="stat-card"><span>Total riwayat absensi</span><strong>${list.length}</strong><small>Seluruh catatan kunjungan akun Anda.</small></section></div>
  <section class="action-panel"><div><h2>${visits ? 'Catat kunjungan berikutnya' : 'Mulai absensi hari ini'}</h2><p class="muted">Pastikan GPS presisi aktif dan siapkan foto serta log pekerjaan untuk kunjungan ini.</p></div><button id="start">${visits ? '＋ Absen kunjungan' : '＋ Mulai absensi'}</button><div id="form"></div></section>
  <div class="section-heading"><div><span class="eyebrow">Aktivitas</span><h2>Riwayat absensi</h2></div><span class="result-count">${list.length} catatan</span></div>
  <div class="attendance-list">${list.map(card).join('') || '<section class="empty-state"><strong>Belum ada catatan absensi</strong><p>Absensi pertama Anda akan muncul di sini setelah berhasil dikirim.</p></section>'}</div>`;
  photos();
  $('#start').onclick = e => run(() => attend(u), e.target);
}

async function attend(u) {
  const start = $('#start');
  const startLabel = start.textContent;
  start.textContent = 'Mencari GPS...';
  let gps;
  try {
    gps = await accurateLocation();
  } finally {
    if (start.isConnected) start.textContent = startLabel;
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
  const pending = emps.filter(e => e.status === 'pending');
  const manageable = emps.filter(e => e.status !== 'pending' && e.status !== 'deleted');
  const btn = (e, s, t) => `<button data-id="${esc(e.id)}" data-st="${s}">${t}</button>`;
  const employeeCard = e => `<article class="employee-card"><div class="employee-card-head"><div><h3>${esc(e.name)}</h3><span>${esc(e.username)} · ${esc(e.department)} · ${esc(e.position)}</span></div><span class="status-pill status-${esc(e.status)}">${esc(({ active: 'Aktif', inactive: 'Nonaktif', rejected: 'Ditolak' })[e.status] || e.status)}</span></div>
  <div class="employee-actions">${e.status === 'active' ? btn(e,'inactive','Nonaktifkan') : btn(e,'active','Aktifkan')}${btn(e,'deleted','Hapus')}</div></article>`;
  app.innerHTML = `<section class="dashboard-hero admin-hero"><div><span class="eyebrow">Ringkasan operasional</span><h1>Dashboard Admin</h1><p class="muted">Pantau persetujuan akun dan aktivitas kehadiran dengan ringkasan yang selalu mengikuti tanggal pilihan.</p></div><div class="today-badge"><span>Tanggal hari ini</span><strong>${esc(today)}</strong></div></section>
  <div class="stat-grid"><section class="stat-card"><span>Karyawan aktif</span><strong>${count('active')}</strong><small>Akun yang dapat melakukan absensi</small></section><section class="stat-card ${pending.length ? 'stat-attention' : ''}"><span>Menunggu persetujuan</span><strong>${pending.length}</strong><small>Perlu ditinjau oleh admin</small></section><section class="stat-card"><span>Absensi hari ini</span><strong>${list.filter(a => a.date === today).length}</strong><small>Termasuk beberapa kunjungan per karyawan</small></section></div>
  <section class="management-panel"><div class="section-heading"><div><span class="eyebrow">Persetujuan akun</span><h2>Karyawan baru</h2><p class="muted">Hanya pendaftar yang membutuhkan persetujuan ditampilkan di bagian ini.</p></div><span class="result-count">${pending.length} menunggu</span></div>
  <div class="employee-list">${pending.map(e => `<article class="employee-card pending-card"><div class="employee-card-head"><div><h3>${esc(e.name)}</h3><span>${esc(e.username)} · ${esc(e.department)} · ${esc(e.position)}</span></div><span class="status-pill status-pending">Menunggu</span></div><div class="employee-actions">${btn(e,'active','Setujui akun')}${btn(e,'rejected','Tolak')}${btn(e,'deleted','Hapus')}</div></article>`).join('') || '<div class="empty-state compact-empty"><strong>Tidak ada pendaftaran baru</strong><p>Permintaan persetujuan akun karyawan akan muncul di sini.</p></div>'}</div>
  <button type="button" class="alt reveal-button" id="toggleEmployees">Tampilkan karyawan (${manageable.length})</button><div id="employeeManagement" class="employee-list" hidden>${manageable.map(employeeCard).join('') || '<div class="empty-state compact-empty"><strong>Belum ada karyawan terdaftar</strong><p>Daftar karyawan aktif dan nonaktif akan muncul di sini.</p></div>'}</div></section>
  <section class="report-panel"><div class="section-heading"><div><span class="eyebrow">Pemantauan kehadiran</span><h2>Hasil absensi</h2><p class="muted">Pilih tanggal untuk menampilkan dan mengekspor catatan pada hari tersebut.</p></div><span class="result-count" id="attendanceCount">0 catatan</span></div>
  <div class="report-filters"><label class="filter-field">Tanggal absensi<input id="d" type="date" value="${esc(today)}"></label><label class="filter-field search-field">Cari karyawan<input id="q" placeholder="Nama atau departemen"></label><div class="filter-actions"><button type="button" class="alt" id="allDates">Semua tanggal</button><button type="button" id="xlsx">↓ Ekspor Excel</button></div></div>
  <p class="report-caption" id="reportCaption"></p><div id="list" class="attendance-list"></div></section>`;
  let shown = [];
  const toggle = $('#toggleEmployees'), management = $('#employeeManagement');
  toggle.onclick = () => {
    management.hidden = !management.hidden;
    toggle.textContent = management.hidden ? `Tampilkan karyawan (${manageable.length})` : 'Sembunyikan daftar karyawan';
  };
  const draw = () => {
    const q = $('#q').value.toLowerCase(), d = $('#d').value;
    shown = list.filter(a => (!d || a.date === d) && `${a.name} ${a.department}`.toLowerCase().includes(q));
    $('#attendanceCount').textContent = `${shown.length} catatan`;
    $('#reportCaption').textContent = d ? `Menampilkan absensi tanggal ${d}${q ? ` · pencarian “${$('#q').value.trim()}”` : ''}` : `Menampilkan semua tanggal${q ? ` · pencarian “${$('#q').value.trim()}”` : ''}`;
    $('#list').innerHTML = shown.map(card).join('') || '<div class="empty-state"><strong>Tidak ada absensi pada filter ini</strong><p>Coba pilih tanggal lain atau hapus kata pencarian.</p></div>';
    photos();
  };
  $('#q').oninput = $('#d').oninput = draw;
  $('#allDates').onclick = () => { $('#d').value = ''; draw(); };
  draw();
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
    const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1];
    link.download = filename || `Laporan-Absensi-Grafindo-${$('#d').value || 'Semua-Tanggal'}.xlsx`;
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
