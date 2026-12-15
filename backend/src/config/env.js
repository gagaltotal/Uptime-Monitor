// Centralized environment configuration.
// All process.env access happens here so the rest of the app never touches
// process.env directly — makes it easy to audit what config the app depends on.
require('dotenv').config();

const required = ['MONGO_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT, 10) || 5000,

  MONGO_URI: process.env.MONGO_URI,

  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  JWT_REFRESH_EXPIRES_MS: 7 * 24 * 60 * 60 * 1000,

  CORS_ORIGIN: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  COOKIE_SECURE: process.env.COOKIE_SECURE === 'true',
  COOKIE_SAMESITE: process.env.COOKIE_SAMESITE || 'lax',

  HEARTBEAT_RETENTION_DAYS: parseInt(process.env.HEARTBEAT_RETENTION_DAYS, 10) || 90,
  MIN_CHECK_INTERVAL_SECONDS: parseInt(process.env.MIN_CHECK_INTERVAL_SECONDS, 10) || 20,

  // --- Agent monitoring ---
  // How many days of agent metrics/logs to keep before pruning.
  AGENT_METRIC_RETENTION_DAYS: parseInt(process.env.AGENT_METRIC_RETENTION_DAYS, 10) || 30,
  // Log agent adalah data bervolume tinggi (satu baris per kejadian per agent),
  // jadi defaultnya 7 hari (seminggu). Nilai <= 0 dianggap tidak valid dan
  // dikembalikan ke 7 — angka negatif akan membuat cutoff berada di masa depan
  // dan menghapus hampir seluruh log.
  AGENT_LOG_RETENTION_DAYS: Math.max(1, parseInt(process.env.AGENT_LOG_RETENTION_DAYS, 10) || 7),
  // An agent that has not reported within this window is flagged as
  // disconnected. Defaults to 3x the recommended 60s agent interval so a
  // single missed beat does not raise a false incident.
  AGENT_OFFLINE_THRESHOLD_SECONDS: parseInt(process.env.AGENT_OFFLINE_THRESHOLD_SECONDS, 10) || 180,

  // --- SSL & Domain monitoring ---
  // How often the SSL engine wakes up to look for monitors that are due.
  SSL_TICK_INTERVAL_MS: parseInt(process.env.SSL_TICK_INTERVAL_MS, 10) || 30000,
  // Days-left threshold at which a certificate is treated as "expiring" and
  // alerts begin. Can be overridden per-monitor via alertThresholdDays.
  SSL_WARN_THRESHOLD_DAYS: parseInt(process.env.SSL_WARN_THRESHOLD_DAYS, 10) || 14,
  // Minimum gap between re-notifications for an ongoing SSL problem so a
  // long-expiring certificate doesn't spam every channel on every check.
  SSL_RENOTIFY_INTERVAL_HOURS: parseInt(process.env.SSL_RENOTIFY_INTERVAL_HOURS, 10) || 24,

  // --- Backup & Restore database ---
  // Secret untuk menurunkan kunci enkripsi AES-256-GCM berkas backup.
  // Berkas backup TIDAK PERNAH ditulis dalam bentuk polos: seluruh isinya
  // (termasuk hash kata sandi pengguna) dienkripsi, sehingga berkas yang
  // bocor dari folder unduhan tetap tidak bisa dibaca tanpa secret ini.
  //
  // Kosong = diturunkan otomatis dari JWT_REFRESH_SECRET dengan label domain
  // tersendiri (pola yang sama dengan kunci captcha di routes/auth.routes.js).
  // Sengaja tidak pernah sama dengan kunci JWT mana pun.
  //
  // CATATAN OPERASIONAL: mengubah nilai ini membuat berkas backup lama TIDAK
  // bisa dipulihkan lagi. Isi dengan nilai acak tetap (openssl rand -hex 32)
  // bila Anda ingin berkas backup portabel antar instance/rebuild.
  BACKUP_SECRET: process.env.BACKUP_SECRET || '',

  // Batas ukuran berkas backup yang boleh diunggah untuk dipulihkan.
  BACKUP_MAX_IMPORT_BYTES: Math.max(1, parseInt(process.env.BACKUP_MAX_IMPORT_BYTES, 10) || 64 * 1024 * 1024),

  // Saklar utama fitur backup/restore. Saat false, rute /api/backup tidak
  // didaftarkan sama sekali (404, bukan 403) sehingga keberadaan endpoint
  // berkuasa ini tidak terungkap. Default menyala karena fitur ini sudah
  // dilindungi superadmin + re-autentikasi kata sandi.
  ENABLE_BACKUP: process.env.ENABLE_BACKUP !== 'false',

  TRUST_PROXY: process.env.TRUST_PROXY === 'true',

  // --- Migrations & seeding ---
  // Migrations run automatically on boot by default: they're idempotent and
  // the app can misbehave against an un-migrated schema, so "on" is the safe
  // default. Set AUTO_MIGRATE=false to manage them manually via `npm run migrate`.
  AUTO_MIGRATE: process.env.AUTO_MIGRATE !== 'false',

  SEED_ADMIN_NAME: process.env.SEED_ADMIN_NAME || 'Administrator',
  SEED_ADMIN_EMAIL: process.env.SEED_ADMIN_EMAIL || '',
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD || '',
  // Opsional. String kosong berarti "operator tidak menentukan role": akun baru
  // dibuat sebagai superadmin (perilaku lama) dan akun yang sudah ada tidak
  // disentuh sama sekali.
  //
  // Bila DIISI, nilainya juga dipaksakan ke akun yang sudah ada (tanpa mengubah
  // kata sandinya). Inilah cara memberi role superadmin pada user admin yang
  // telanjur dibuat sebelum fitur role ada:
  //   SEED_ADMIN_ROLE=superadmin  →  docker compose up -d --build
  SEED_ADMIN_ROLE: (process.env.SEED_ADMIN_ROLE || '').trim().toLowerCase(),
  // Seeding on boot is opt-in: it only happens when SEED_ADMIN_EMAIL is set,
  // so the default first-run experience stays the interactive /setup page.
  AUTO_SEED_ADMIN:
    process.env.AUTO_SEED_ADMIN === 'true' ||
    (process.env.AUTO_SEED_ADMIN !== 'false' && !!process.env.SEED_ADMIN_EMAIL),
};

function assertValidEnv() {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    // Fail fast and loud — never boot with an incomplete/insecure config.
    // eslint-disable-next-line no-console
    console.error(`[FATAL] Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }

  const weakSecrets = ['changeme', 'secret', 'password', ''];
  if (
    weakSecrets.includes(env.JWT_ACCESS_SECRET) ||
    weakSecrets.includes(env.JWT_REFRESH_SECRET) ||
    env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET
  ) {
    console.error(
      '[FATAL] JWT_ACCESS_SECRET / JWT_REFRESH_SECRET are missing, weak, or identical. ' +
        'Generate strong unique values, e.g.: openssl rand -hex 64'
    );
    process.exit(1);
  }

  if (env.JWT_ACCESS_SECRET.length < 32 || env.JWT_REFRESH_SECRET.length < 32) {
    console.error('[FATAL] JWT secrets must be at least 32 characters long.');
    process.exit(1);
  }

  if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
    // Not fatal — some self-hosted setups run plain HTTP behind a trusted LAN —
    // but the operator should make an explicit, informed choice.
    console.warn(
      '[WARN] Running in production with COOKIE_SECURE=false. ' +
        'Set COOKIE_SECURE=true once the app is served over HTTPS.'
    );
  }

  // A seeded admin is a real, login-capable account on a dashboard that is
  // often internet-facing, so a guessable seed password is treated as a
  // hard failure rather than a warning.
  if (env.SEED_ADMIN_PASSWORD) {
    const commonPasswords = [
      'admin', 'admin123', 'password', 'password123', '12345678', '123456789',
      'qwerty123', 'changeme', 'letmein', 'adminadmin', 'root', 'secret',
    ];
    if (commonPasswords.includes(env.SEED_ADMIN_PASSWORD.toLowerCase())) {
      console.error(
        '[FATAL] SEED_ADMIN_PASSWORD adalah kata sandi yang umum/mudah ditebak. ' +
          'Gunakan kata sandi kuat, atau kosongkan agar dibuat otomatis secara acak.'
      );
      process.exit(1);
    }
    if (env.SEED_ADMIN_PASSWORD.length < 8) {
      console.error('[FATAL] SEED_ADMIN_PASSWORD minimal 8 karakter.');
      process.exit(1);
    }
  }

  // Salah tulis role di sini akan tampak sebagai "role tidak berubah" tanpa
  // pesan apa pun, jadi nilai yang tidak dikenal dihentikan saat startup.
  if (env.SEED_ADMIN_ROLE && !['superadmin', 'admin'].includes(env.SEED_ADMIN_ROLE)) {
    console.error(
      `[FATAL] SEED_ADMIN_ROLE tidak dikenal: "${env.SEED_ADMIN_ROLE}". ` +
        'Gunakan "superadmin" atau "admin", atau kosongkan untuk melewatinya.'
    );
    process.exit(1);
  }
}

module.exports = { env, assertValidEnv };
