const express = require('express');
const User = require('../models/User');
const { protect, requireSuperAdmin } = require('../middleware/auth');
const { backupLimiter } = require('../middleware/security');
const { ApiError, catchAsync } = require('../utils/helpers');
const { env } = require('../config/env');
const logger = require('../utils/logger');
const backup = require('../services/backup');

// ===========================================================================
// Backup & Restore database — /api/backup
// ===========================================================================
// Fitur ini bisa membaca DAN menimpa seluruh isi database, jadi ia diberi
// keamanan berlapis yang jauh lebih ketat daripada endpoint biasa:
//
//   Lapisan 1 — JWT valid .................... middleware `protect`
//   Lapisan 2 — HANYA superadmin ............. middleware `requireSuperAdmin`
//   Lapisan 3 — DIAM-DIAM (stealth) .......... seluruh /api/backup hanya
//                                              terdaftar bila ENABLE_BACKUP
//                                              aktif; kalau tidak, rutenya
//                                              tidak ada sama sekali (404),
//                                              bukan 403 — penyerang tidak
//                                              mendapat petunjuk bahwa fitur
//                                              ini ada.
//   Lapisan 4 — Rate limit ketat ............. 5 percobaan / 15 menit / IP
//   Lapisan 5 — RE-AUTENTIKASI ............... setiap permintaan wajib
//                                              menyertakan kata sandi akun
//                                              milik pemanggil; sesi yang
//                                              dibajak saja TIDAK cukup untuk
//                                              mengunduh/menimpa database.
//   Lapisan 6 — Berkas selalu terenkripsi .... AES-256-GCM (services/backup.js)
//   Lapisan 7 — Batas ukuran unggahan ........ BACKUP_MAX_IMPORT_BYTES
//   Lapisan 8 — Audit log .................... setiap ekspor/impor dicatat
//                                              dengan identitas + IP pemanggil.
//
// Catatan: `protect` juga sudah menolak akun nonaktif (isActive=false) dan
// token yang dibatalkan oleh perubahan kata sandi (tokenVersion).

const router = express.Router();

// Header metadata untuk re-autentikasi. Dipakai (bukan query string) supaya
// kata sandi tidak pernah ikut tercatat di access log reverse proxy — morgan
// mencatat URL permintaan, termasuk query string, tetapi tidak header.
// Format: base64(JSON({ password, mode })). Base64 dipilih agar nilai aman
// dari karakter yang bermasalah di header (kutip, koma, non-ASCII).
const BACKUP_HEADER = 'x-backup-request';

function parseBackupHeader(req) {
  const raw = req.get(BACKUP_HEADER);
  if (!raw) {
    throw new ApiError(403, 'Konfirmasi kata sandi diperlukan untuk operasi backup.');
  }
  let decoded;
  try {
    decoded = JSON.parse(Buffer.from(String(raw), 'base64').toString('utf8'));
  } catch {
    throw new ApiError(400, 'Header konfirmasi backup tidak valid.');
  }
  if (!decoded || typeof decoded !== 'object') {
    throw new ApiError(400, 'Header konfirmasi backup tidak valid.');
  }
  return decoded;
}

// Re-autentikasi: pemilik sesi harus membuktikan identitasnya dengan kata
// sandi akunnya sendiri sebelum boleh menyentuh database. Ini sengaja tidak
// bisa dilewati dengan token apa pun.
const requireBackupAuth = catchAsync(async (req, res, next) => {
  const meta = parseBackupHeader(req);
  const password = meta.password;

  // 400 untuk input yang jelas cacat; 403 untuk kredensial yang salah. Sengaja
  // BUKAN 401: token JWT di sini valid (sudah lolos `protect`), yang gagal
  // hanyalah konfirmasi kata sandi tambahan. Memakai 401 akan membuat
  // interceptor frontend mengira token kedaluwarsa lalu memicu refresh sesi
  // yang tidak perlu.
  if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
    throw new ApiError(400, 'Kata sandi konfirmasi tidak boleh kosong.');
  }

  // `protect` sudah memuat req.user, tetapi password ber-select:false sehingga
  // harus diminta ulang secara eksplisit dengan .select('+password').
  const user = await User.findById(req.user._id).select('+password');
  if (!user) {
    throw new ApiError(403, 'Pengguna tidak ditemukan.');
  }

  const ok = await user.comparePassword(password);
  if (!ok) {
    logger.warn(`Backup: re-autentikasi GAGAL untuk ${user.email} dari ${req.ip}`);
    throw new ApiError(403, 'Kata sandi konfirmasi salah.');
  }

  req.backupMeta = meta;
  req.backupUser = user;
  next();
});

function audit(req, action, extra = {}) {
  logger.info(
    `Backup audit: ${action} oleh ${req.backupUser?.email || req.user?.email} (${req.user?._id}) dari ${req.ip} :: ${JSON.stringify(extra)}`
  );
}

// GET /api/backup/info
// Ringkasan konfigurasi kunci + daftar koleksi. Tidak membocorkan apa pun yang
// sensitif — hanya fingerprint kunci (hash, bukan kuncinya) dan jumlah koleksi.
router.get(
  '/info',
  protect,
  requireSuperAdmin,
  catchAsync(async (req, res) => {
    res.json({
      backup: {
        enabled: true,
        keySource: backup.describeKeySource(),
        keyFingerprint: backup.getKeyFingerprint(),
        maxImportBytes: env.BACKUP_MAX_IMPORT_BYTES,
        collections: backup.listCollectionNames(),
        formatVersion: backup.BACKUP_VERSION,
      },
    });
  })
);

// GET /api/backup/export
// Mengunduh seluruh database sebagai satu berkas terenkripsi. Wajib
// menyertakan kata sandi di header konfirmasi.
router.get(
  '/export',
  protect,
  requireSuperAdmin,
  backupLimiter,
  requireBackupAuth,
  catchAsync(async (req, res) => {
    const filename = backup.buildFilename();

    // Content-Disposition/Content-Type diberitahukan lebih dulu supaya
    // peramban mulai menyimpan berkas alih-alih menampilkannya.
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Backup-Key-Fingerprint', backup.getKeyFingerprint());
    res.setHeader('X-Backup-Filename', filename);
    // Berkas berisi seluruh database: jangan pernah disimpan di cache proxy.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    audit(req, 'export', { filename });

    const stream = backup.buildBackupStream();
    stream.on('error', (err) => {
      logger.error('Backup export gagal di tengah streaming', err);
      // Header sudah terkirim, jadi satu-satunya jalan keluar adalah memutus
      // koneksi agar klien tahu berkasnya tidak lengkap (bukan berkas valid).
      res.destroy(err);
    });
    stream.pipe(res);
  })
);

// POST /api/backup/inspect
// Memeriksa isi berkas backup TANPA menulis apa pun ke database. Dipakai UI
// untuk menampilkan pratinjau (berisi koleksi apa saja & berapa dokumen)
// sebelum pengguna menekan tombol Pulihkan.
router.post(
  '/inspect',
  protect,
  requireSuperAdmin,
  backupLimiter,
  // Body adalah berkas biner mentah (bukan JSON), jadi diurai sebagai Buffer.
  // Ditempatkan di level rute agar tidak mengganggu endpoint JSON lain.
  express.raw({ type: () => true, limit: env.BACKUP_MAX_IMPORT_BYTES }),
  requireBackupAuth,
  catchAsync(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new ApiError(400, 'Tidak ada berkas backup yang dikirim.');
    }
    const summary = backup.summarizeBackup(req.body);
    audit(req, 'inspect', { totalDocuments: summary.totalDocuments });
    res.json({ summary });
  })
);

// POST /api/backup/import
// Memulihkan database dari berkas backup terenkripsi. `mode` diambil dari
// header konfirmasi (bukan body, karena body dipakai untuk berkas).
router.post(
  '/import',
  protect,
  requireSuperAdmin,
  backupLimiter,
  express.raw({ type: () => true, limit: env.BACKUP_MAX_IMPORT_BYTES }),
  requireBackupAuth,
  catchAsync(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new ApiError(400, 'Tidak ada berkas backup yang dikirim.');
    }

    const mode = req.backupMeta.mode === 'replace' ? 'replace' : 'merge';

    // Operasi terberat di aplikasi ini (menimpa banyak koleksi sekaligus);
    // mode 'replace' bersifat destruktif untuk data yang tidak ada di berkas,
    // jadi selalu dicatat di log server sebagai jejak audit.
    audit(req, 'import:start', { mode, bytes: req.body.length });

    const result = await backup.restoreBackup(req.body, { mode });

    audit(req, 'import:done', {
      mode: result.mode,
      totalDocuments: result.totalDocuments,
      totalErrors: result.totalErrors,
    });

    res.json({
      message:
        result.totalErrors > 0
          ? 'Restore selesai dengan sebagian peringatan. Periksa detail di bawah.'
          : 'Restore berhasil. Muat ulang halaman untuk melihat data terbaru.',
      result,
    });
  })
);

module.exports = router;
