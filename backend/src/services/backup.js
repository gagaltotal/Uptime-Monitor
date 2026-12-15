// ===========================================================================
// Backup & Restore database (ekspor / impor MongoDB)
// ===========================================================================
// Tujuan: memindahkan seluruh isi database (semua koleksi aplikasi) ke satu
// berkas portabel tanpa bergantung pada binary eksternal (mongodump/mongorestore),
// sehingga tetap berjalan di image produksi yang minimal (backend/Dockerfile).
//
// RANCANGAN KEAMANAN (semuanya mandiri di file ini, tanpa dependensi baru):
//
//   1. ENKRIPSI WAJIB, BUKAN OPSI. Seluruh isi berkas selalu dienkripsi
//      AES-256-GCM sebelum keluar dari server. Ini penting karena backup
//      memuat hash kata sandi pengguna, tokenVersion, dan token agent — berkas
//      polos di folder unduhan adalah kebocoran kredensial.
//      GCM sekaligus menjamin integritas (AEAD): berkas yang diubah sedikit pun
//      gagal didekripsi, jadi hasil impor tidak bisa "disisipi" dokumen palsu.
//
//   2. Kunci diturunkan dari secret server (BACKUP_SECRET, atau JWT_REFRESH_SECRET
//      dengan label domain tersendiri bila BACKUP_SECRET kosong). Secret tidak
//      pernah dikirim ke klien dan tidak pernah tersimpan di berkas.
//
//   3. Berkas diberi cap (format + versi + fingerprint kunci) supaya berkas
//      asing / dari versi lain ditolak dengan pesan yang jelas, bukan gagal
//      setengah jalan.
//
//   4. Untuk impor, seluruh dokumen DIVALIDASI lebih dulu sebelum ada satu pun
//      penulisan. Berkas yang rusak di tengah tidak akan meninggalkan database
//      setengah jadi.
//
//   5. Lapisan otorisasi (re-auth kata sandi, peran superadmin, rate limit,
//      audit log) berada di routes/backup.routes.js — file ini hanya menangani
//      kriptografi dan akses database, tanpa asumsi tentang pemanggilnya.
//
// CATATAN: backup ini SENGAJA menyertakan hash kata sandi (tanpa itu, memulihkan
// database akan mengunci semua pengguna). Karena itu berkas hasil ekspor harus
// diperlakukan sebagai rahasia tingkat tinggi — sama sensitifnya dengan .env.

const crypto = require('crypto');
const { Readable } = require('stream');
const mongoose = require('mongoose');
const { env } = require('../config/env');
const { ApiError } = require('../utils/helpers');
const logger = require('../utils/logger');

// EJSON (Extended JSON) mempertahankan tipe BSON yang hilang bila memakai
// JSON.parse biasa — terutama ObjectId dan Date. Tanpa ini, _id dan seluruh
// timestamp kembali sebagai string dan relasi antar dokumen rusak.
const { EJSON } = mongoose.mongo.BSON;

const BACKUP_FORMAT = 'uptime-monitor-backup';
const BACKUP_VERSION = 1;

// Panjang tetap untuk AES-256-GCM: IV 12 byte (ukuran yang disarankan NIST),
// auth tag 16 byte.
const GCM_IV_LEN = 12;
const GCM_TAG_LEN = 16;

// Banyak dokumen per satu operasi tulis saat impor. Cukup besar untuk efisien,
// cukup kecil agar satu batch tidak memakan banyak memori.
const WRITE_BATCH_SIZE = 500;

function getKey() {
  const secret = env.BACKUP_SECRET || `backup:${env.JWT_REFRESH_SECRET}`;
  // sha256 menghasilkan tepat 32 byte (256 bit) yang dibutuhkan AES-256.
  // Label domain ("backup-key:") memastikan kunci ini tidak pernah identik
  // dengan kunci JWT mana pun meskipun secret-nya sama.
  return crypto.createHash('sha256').update(`backup-key:${secret}`).digest();
}

// Fingerprint publik kunci: aman ditampilkan di UI/di header respons untuk
// memastikan dua berkas berasal dari instance & BACKUP_SECRET yang sama, tanpa
// membocorkan kunci itu sendiri.
function getKeyFingerprint() {
  return crypto.createHash('sha256').update(`backup-fingerprint:${getKey().toString('hex')}`).digest('hex').slice(0, 16);
}

// Apakah kunci berasal dari secret khusus atau diturunkan dari JWT_REFRESH_SECRET.
// Dipakai UI untuk memperingatkan operator bahwa berkas backup lama akan tidak
// terbaca bila JWT_REFRESH_SECRET diganti.
function describeKeySource() {
  return env.BACKUP_SECRET ? 'dedicated' : 'jwt-derived';
}

// Semua koleksi milik model aplikasi (bukan koleksi sistem/admin). Dipakai
// bersama oleh ekspor dan impor supaya keduanya selalu sinkron — model baru
// otomatis ikut ter-backup tanpa perlu mengubah daftar apa pun.
function listCollectionNames() {
  return mongoose
    .modelNames()
    .map((name) => mongoose.model(name).collection.name)
    .sort();
}

// --- Kriptografi -----------------------------------------------------------

function encryptStream() {
  const iv = crypto.randomBytes(GCM_IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);

  // Tata letak berkas: [IV 12B][ciphertext...][auth tag 16B]
  // GCM menaruh tag di akhir, jadi ukuran total = IV + plaintext + tag
  // (AES-GCM tidak menambah panjang selain tag).
  function feed(text) {
    return cipher.update(text, 'utf8');
  }

  function finish() {
    return Buffer.concat([cipher.final(), cipher.getAuthTag()]);
  }

  return { iv, feed, finish };
}

function decryptBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < GCM_IV_LEN + GCM_TAG_LEN + 1) {
    throw new ApiError(400, 'Berkas backup tidak valid atau rusak (terlalu pendek).');
  }
  const iv = buf.subarray(0, GCM_IV_LEN);
  const tag = buf.subarray(buf.length - GCM_TAG_LEN);
  const ciphertext = buf.subarray(GCM_IV_LEN, buf.length - GCM_TAG_LEN);

  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);

  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    // Pesan sengaja tidak menyebut detail kriptografis. Penyebab paling umum:
    // (a) BACKUP_SECRET/JWT_REFRESH_SECRET berbeda dari saat mengekspor, atau
    // (b) berkas diubah/rusak saat dipindahkan (tag GCM tidak cocok).
    throw new ApiError(
      400,
      'Gagal mendekripsi berkas backup. Pastikan berkas berasal dari instance ini ' +
        '(BACKUP_SECRET / JWT_REFRESH_SECRET sama) dan tidak rusak atau berubah.'
    );
  }
}

// --- Ekspor ----------------------------------------------------------------

// Membuat stream berkas backup terenkripsi. Dokumentasi ditulis satu per satu
// langsung dari cursor MongoDB, jadi memori yang dibutuhkan tidak bergantung
// pada besar koleksi (koleksi heartbeat bisa berisi ratusan ribu dokumen).
function buildBackupStream() {
  const { iv, feed, finish } = encryptStream();
  const collections = listCollectionNames();
  const db = mongoose.connection.db;

  async function* generate() {
    yield iv;

    yield feed(
      `{"format":${JSON.stringify(BACKUP_FORMAT)},"version":${BACKUP_VERSION},` +
        `"createdAt":${JSON.stringify(new Date().toISOString())},` +
        `"keyFingerprint":${JSON.stringify(getKeyFingerprint())},` +
        `"collections":[`
    );

    let firstCollection = true;
    for (const name of collections) {
      const coll = db.collection(name);
      // Estimasi cepat dari metadata; angka pastinya tetap dilaporkan saat impor.
      const count = await coll.estimatedDocumentCount();

      yield feed(`${firstCollection ? '' : ','}{"name":${JSON.stringify(name)},"count":${count},"documents":[`);
      firstCollection = false;

      let firstDoc = true;
      const cursor = coll.find({});
      for await (const doc of cursor) {
        yield feed(`${firstDoc ? '' : ','}${EJSON.stringify(doc)}`);
        firstDoc = false;
      }

      yield feed(']}');
    }

    yield feed(']}');
    yield finish();
  }

  return Readable.from(generate());
}

// Nama berkas unduhan, mis. uptime-backup-2026-12-15T07-05-00Z.enc.json
function buildFilename(date = new Date()) {
  const stamp = date.toISOString().replace(/[:.]/g, '-');
  return `uptime-backup-${stamp}.enc.json`;
}

// --- Impor -----------------------------------------------------------------

// Membaca + memvalidasi berkas backup. Tidak menyentuh database sama sekali,
// sehingga bisa dipakai untuk memeriksa berkas tanpa efek samping.
function decodeBackup(buf) {
  const text = decryptBuffer(buf);

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'Isi berkas backup tidak dapat dibaca (bukan JSON yang valid).');
  }

  if (!data || data.format !== BACKUP_FORMAT) {
    throw new ApiError(400, 'Berkas ini bukan berkas backup Uptime Monitor.');
  }
  if (data.version !== BACKUP_VERSION) {
    throw new ApiError(400, `Versi berkas backup (${data.version}) tidak didukung oleh server ini (v${BACKUP_VERSION}).`);
  }
  if (data.keyFingerprint !== getKeyFingerprint()) {
    throw new ApiError(
      400,
      'Berkas backup dienkripsi dengan kunci berbeda. Server ini memakai BACKUP_SECRET ' +
        '(atau JWT_REFRESH_SECRET) yang lain — periksa konfigurasi lalu coba lagi.'
    );
  }
  if (!Array.isArray(data.collections)) {
    throw new ApiError(400, 'Struktur berkas backup tidak lengkap.');
  }

  return data;
}

// Ringkasan isi berkas tanpa menulis apa pun ke database.
function summarizeBackup(buf) {
  const data = decodeBackup(buf);
  const known = new Set(listCollectionNames());

  const collections = [];
  for (const entry of data.collections) {
    if (!entry || typeof entry.name !== 'string' || !Array.isArray(entry.documents)) {
      continue;
    }
    collections.push({
      name: entry.name,
      documents: entry.documents.length,
      // Koleksi dari versi aplikasi lain (model yang sudah dihapus/ditambah)
      // ditandai agar pengguna tahu dokumennya sengaja tidak dipulihkan.
      recognized: known.has(entry.name),
    });
  }

  return {
    createdAt: data.createdAt || null,
    keyFingerprint: data.keyFingerprint || null,
    totalDocuments: collections.reduce((sum, c) => sum + c.documents, 0),
    collections,
  };
}

async function restoreBackup(buf, { mode = 'merge' } = {}) {
  const data = decodeBackup(buf);
  const db = mongoose.connection.db;
  const known = new Set(listCollectionNames());

  // FASE 1 — validasi seluruh dokumen SEBELUM menulis satu pun. Ini yang
  // membuat impor berkas rusak bersifat "gagal bersih": tidak ada perubahan
  // parsial yang meninggalkan database setengah terisi.
  const plans = [];
  for (const entry of data.collections) {
    if (!entry || typeof entry.name !== 'string' || !Array.isArray(entry.documents)) {
      throw new ApiError(400, 'Struktur berkas backup tidak lengkap.');
    }
    // Koleksi yang tidak dikenal (mis. dibuat oleh model di versi yang lebih
    // baru/lebih lama) dilewati, bukan digagalkan — tujuannya agar backup lama
    // tetap bisa dipulihkan ke versi aplikasi yang lebih baru.
    if (!known.has(entry.name)) {
      logger.warn(`Backup: koleksi "${entry.name}" dilewati (tidak ada model yang cocok).`);
      continue;
    }
    for (const doc of entry.documents) {
      if (!doc || typeof doc !== 'object' || Array.isArray(doc) || doc._id == null) {
        throw new ApiError(400, `Dokumen tidak valid pada koleksi "${entry.name}" (setiap dokumen wajib punya _id).`);
      }
    }
    plans.push({ name: entry.name, documents: entry.documents });
  }

  // FASE 2 — penulisan.
  //   merge   : upsert per _id. Data yang tidak ada di berkas dibiarkan utuh
  //             (aman untuk menggabungkan dua instance).
  //   replace : kosongkan koleksi dulu, lalu masukkan isi berkas. Ini yang
  //             menghasilkan "restore titik waktu" persis seperti saat ekspor.
  const summary = [];

  for (const plan of plans) {
    const coll = db.collection(plan.name);
    const errors = [];
    let written = 0;

    if (mode === 'replace') {
      // Wajib: menjalankan deleteMany pada koleksi model aplikasi saja,
      // bukan koleksi sistem — daftar `known` sudah menjamin itu.
      await coll.deleteMany({});
    }

    for (let i = 0; i < plan.documents.length; i += WRITE_BATCH_SIZE) {
      const batch = plan.documents.slice(i, i + WRITE_BATCH_SIZE);
      if (batch.length === 0) continue;
      try {
        if (mode === 'replace') {
          const result = await coll.insertMany(batch, { ordered: false });
          written += result.insertedCount ?? batch.length;
        } else {
          const ops = batch.map((doc) => ({
            replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
          }));
          const result = await coll.bulkWrite(ops, { ordered: false });
          written += (result.upsertedCount || 0) + (result.modifiedCount || 0) + (result.matchedCount || 0);
        }
      } catch (err) {
        // Dengan `ordered: false` MongoDB tetap melanjutkan sisa batch, jadi
        // kita kumpulkan pesan errornya (mis. bentrok index unik antar dokumen)
        // alih-alih menggagalkan seluruh impor.
        const writeErrors = err?.writeErrors || err?.result?.writeErrors;
        if (Array.isArray(writeErrors) && writeErrors.length > 0) {
          for (const we of writeErrors) {
            if (errors.length < 5) errors.push(we.errmsg || `kode ${we.code}`);
          }
        } else if (errors.length < 5) {
          errors.push(err.message || 'kesalahan penulisan tidak diketahui');
        }
        logger.warn(`Backup restore: sebagian dokumen gagal ditulis ke "${plan.name}": ${err.message}`);
      }
    }

    summary.push({ collection: plan.name, documents: written, errors });
  }

  return {
    mode,
    createdAt: data.createdAt || null,
    totalDocuments: summary.reduce((sum, s) => sum + s.documents, 0),
    totalErrors: summary.reduce((sum, s) => sum + s.errors.length, 0),
    collections: summary,
  };
}

module.exports = {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackupStream,
  buildFilename,
  summarizeBackup,
  restoreBackup,
  getKeyFingerprint,
  describeKeySource,
  listCollectionNames,
};
