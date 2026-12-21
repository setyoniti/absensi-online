import Excel from 'excel4node';
import { assertEnvironment, gas, getSession } from './shared.js';

const columns = [
  { header: 'No.', width: 7 },
  { header: 'ID Absensi', width: 20 },
  { header: 'ID Karyawan', width: 20 },
  { header: 'Nama Karyawan', width: 27 },
  { header: 'Departemen', width: 23 },
  { header: 'Tanggal', width: 15 },
  { header: 'Waktu', width: 13 },
  { header: 'Latitude', width: 15 },
  { header: 'Longitude', width: 15 },
  { header: 'Akurasi (m)', width: 15 },
  { header: 'Tautan Lokasi', width: 19 },
  { header: 'Tautan Foto', width: 19 },
  { header: 'Log Kerja', width: 48 }
];

function originFromRequest(req) {
  const host = String(req.headers.host || '').trim();
  if (!host || /[\s/\\]/.test(host)) throw new Error('Alamat aplikasi tidak valid untuk tautan foto');
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const protocol = String(req.headers['x-forwarded-proto'] || (isLocal ? 'http' : 'https')).split(',')[0].trim();
  if (!['http', 'https'].includes(protocol)) throw new Error('Protokol aplikasi tidak valid');
  return `${protocol}://${host}`;
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function addLink(cell, url, label) {
  if (!url) {
    cell.string('Tidak tersedia');
    return;
  }
  cell.link(url, label, label);
  cell.style({ font: { color: '#126B67', underline: true } });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    assertEnvironment();
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) {
      return res.status(405).json({ error: 'Metode ditolak' });
    }
    const user = getSession(req);
    if (!user) return res.status(401).json({ error: 'Silakan login kembali' });
    if (user.role !== 'admin') return res.status(403).json({ error: 'Ekspor hanya tersedia untuk admin' });

    const query = String(req.body?.query || '').trim().slice(0, 100).toLowerCase();
    const date = String(req.body?.date || '').trim();
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Format tanggal tidak valid' });
    const records = await gas('list', {}, user);
    if (!Array.isArray(records)) throw new Error('Data absensi tidak valid');
    const rows = records.filter(record => {
      const matchesDate = !date || record.date === date;
      const text = `${record.name || ''} ${record.department || ''}`.toLowerCase();
      return matchesDate && (!query || text.includes(query));
    });

    const workbook = new Excel.Workbook();
    const sheet = workbook.addWorksheet('Laporan Absensi');
    const lastColumn = columns.length;
    const titleStyle = workbook.createStyle({
      font: { bold: true, size: 18, color: '#FFFFFF' },
      fill: { type: 'pattern', patternType: 'solid', fgColor: '#172B45' },
      alignment: { vertical: 'center', horizontal: 'left', indent: 1 }
    });
    const reportTitleStyle = workbook.createStyle({ font: { bold: true, size: 14, color: '#126B67' } });
    const metadataStyle = workbook.createStyle({ font: { size: 10, color: '#64748B' } });
    const headerStyle = workbook.createStyle({
      font: { bold: true, color: '#FFFFFF' },
      fill: { type: 'pattern', patternType: 'solid', fgColor: '#126B67' },
      alignment: { vertical: 'center', horizontal: 'center', wrapText: true },
      border: { bottom: { style: 'medium', color: '#D3A75D' } }
    });
    const dataStyle = workbook.createStyle({
      font: { size: 10, color: '#172B45' },
      alignment: { vertical: 'top', wrapText: true },
      border: { bottom: { style: 'thin', color: '#E2E8F0' } }
    });
    const alternateStyle = workbook.createStyle({
      font: { size: 10, color: '#172B45' },
      fill: { type: 'pattern', patternType: 'solid', fgColor: '#F4F8FA' },
      alignment: { vertical: 'top', wrapText: true },
      border: { bottom: { style: 'thin', color: '#E2E8F0' } }
    });
    const coordinateStyle = workbook.createStyle({
      numberFormat: '0.000000',
      alignment: { vertical: 'top', horizontal: 'right' }
    });
    const accuracyStyle = workbook.createStyle({
      numberFormat: '0',
      alignment: { vertical: 'top', horizontal: 'right' }
    });
    columns.forEach((column, index) => sheet.column(index + 1).setWidth(column.width));
    sheet.cell(1, 1, 1, lastColumn, true).string('PT. GRAFINDO MITRASEMESTA').style(titleStyle);
    sheet.cell(2, 1, 2, lastColumn, true).string('LAPORAN ABSENSI KARYAWAN').style(reportTitleStyle);
    sheet.cell(3, 1, 3, lastColumn, true).string(`Diekspor: ${new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta'
    }).format(new Date())} WIB`).style(metadataStyle);
    sheet.cell(4, 1, 4, lastColumn, true).string(`Filter nama/departemen: ${query || 'Semua'} | Tanggal: ${date || 'Semua'} | Jumlah data: ${rows.length}`).style(metadataStyle);
    sheet.row(1).setHeight(32);
    sheet.row(2).setHeight(25);
    sheet.row(3).setHeight(22);
    sheet.row(4).setHeight(22);
    columns.forEach((column, index) => sheet.cell(5, index + 1).string(column.header).style(headerStyle));
    sheet.row(5).setHeight(30);
    sheet.row(5).freeze();
    sheet.row(5).filter({ firstRow: 5, firstColumn: 1, lastRow: Math.max(5, rows.length + 5), lastColumn });

    const origin = originFromRequest(req);
    rows.forEach((record, index) => {
      const rowNumber = index + 6;
      const rowStyle = index % 2 ? alternateStyle : dataStyle;
      const values = [
        index + 1,
        record.id,
        record.employee_id,
        record.name,
        record.department,
        record.date,
        record.time
      ];
      sheet.row(rowNumber).setHeight(38);
      values.forEach((value, columnIndex) => {
        const cell = sheet.cell(rowNumber, columnIndex + 1);
        if (typeof value === 'number') cell.number(value);
        else cell.string(String(value ?? ''));
        cell.style(rowStyle);
      });
      [record.latitude, record.longitude, record.accuracy].forEach((value, index) => {
        const number = value == null || value === '' ? NaN : Number(value);
        const cell = sheet.cell(rowNumber, index + 8);
        if (Number.isFinite(number)) cell.number(number);
        else cell.string('');
        cell.style(rowStyle);
        if (index < 2) cell.style(coordinateStyle);
        else cell.style(accuracyStyle);
      });
      addLink(sheet.cell(rowNumber, 11).style(rowStyle), safeHttpsUrl(record.maps_url), 'Buka peta');
      const photoUrl = record.id ? `${origin}/api/photo?id=${encodeURIComponent(record.id)}` : null;
      addLink(sheet.cell(rowNumber, 12).style(rowStyle), photoUrl, 'Buka foto');
      sheet.cell(rowNumber, 13).string(String(record.description || '')).style(rowStyle);
    });

    const file = await workbook.writeToBuffer();
    const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Jakarta'
    }).formatToParts(new Date()).map(part => [part.type, part.value]));
    const filename = `Laporan-Absensi-Grafindo-${dateParts.year}-${dateParts.month}-${dateParts.day}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', file.length);
    return res.status(200).send(file);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}
