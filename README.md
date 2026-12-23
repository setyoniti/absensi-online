# Cara memasang
1. Buat Google Spreadsheet kosong, buka Extensions > Apps Script, tempel apps-script/Code.gs.
2. Project Settings > Script Properties: tambah API_SECRET (acak, 32 karakter).
3. Pilih fungsi `setup`, klik Run, izinkan akses. Sheet dan folder foto dibuat otomatis (privat).
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Salin URL /exec.
5. Upload folder ini ke GitHub, import di Vercel (Framework: Other).
6. Isi Environment Variables sesuai .env.example, lalu Deploy.
Jika Code.gs diubah: Deploy > Manage deployments > Edit > New version.

# Menjalankan lokal
1. Pastikan Google Apps Script sudah disiapkan dan dideploy seperti langkah di atas.
2. Salin `.env.example` menjadi `.env.local`, lalu isi `API_SECRET` dengan nilai yang sama seperti di Script Properties. Isi juga `SESSION_SECRET`, `PASSWORD_SECRET`, `ADMIN_PASSWORD`, dan URL Apps Script yang benar.
3. Jalankan `npm install`, lalu `npm run dev`.
4. Buka `http://localhost:3000`. Jangan commit `.env.local`.

# Proses absensi karyawan
- Lokasi harus memiliki akurasi maksimal 30 meter. Aplikasi mencoba mendapatkan lokasi hingga 10 detik; jika masih kurang akurat, coba lagi di area terbuka.
- Uji GPS dari ponsel dengan izin lokasi presisi aktif. Laptop biasanya tidak memiliki GPS, dan halaman lokal hanya dianggap aman di `localhost` pada perangkat yang sama.
- Foto dapat diambil dari kamera atau dipilih dari galeri. Catatan log kerja wajib berisi 10-1000 karakter.
- Karyawan dapat mengirim beberapa absensi dalam satu hari, misalnya untuk mencatat kunjungan ke beberapa customer. Setiap kunjungan memerlukan foto, lokasi, dan log kerja masing-masing.
- Admin melihat pendaftar baru yang menunggu persetujuan terlebih dahulu. Daftar karyawan aktif/nonaktif dapat dibuka dari tombol **Tampilkan karyawan**.
- Laporan admin secara default menampilkan absensi hari ini. Pilih tanggal atau **Semua tanggal** untuk mengubah cakupan; ekspor Excel `.xlsx` mengikuti tanggal dan pencarian yang sedang dipakai, termasuk tautan Google Maps dan foto privat. Tautan foto hanya dapat dibuka saat sudah login dan berhak melihat absensi tersebut.
- Jika memperbarui `apps-script/Code.gs`, terapkan juga versi terbaru melalui **Deploy > Manage deployments > Edit > New version** agar beberapa absensi per hari aktif di backend.

# Akun admin
Username default: admin
Password: nilai `ADMIN_PASSWORD` di `.env.local` saat lokal atau di Environment Variables Vercel setelah deploy. Ganti nilai contoh sebelum digunakan.
