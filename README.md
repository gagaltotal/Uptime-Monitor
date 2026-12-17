# Uptime Monitor

Aplikasi pemantauan server & situs web **self-hosted** — alternatif open-source untuk UptimeRobot yang bisa Anda jalankan sepenuhnya di infrastruktur Anda sendiri, tanpa data yang mengalir ke pihak ketiga.

## UI Interface

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/login.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard1.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard2.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard3.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard4.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard5.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard6.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard7.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard8.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard9.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard10.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard11.png)

![Screen Capture](https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/images/dashboard12.png)

## Fitur

- **Dashboard real-time** — gambaran umum seluruh monitor, terhubung lewat WebSocket sehingga status ter-update tanpa refresh.
- **Tiga jenis pengecekan**: HTTP(S), TCP port, dan ICMP ping.
- **Pemantauan sertifikat SSL** otomatis untuk setiap monitor HTTPS, lengkap dengan peringatan sebelum kedaluwarsa.
- **SSL & Domain Monitoring** — pemantauan khusus sertifikat TLS yang berdiri sendiri: domain, penerbit (issuer), tanggal kedaluwarsa, sisa hari, status, dan waktu notifikasi terakhir. Punya menu sendiri, tercatat sebagai insiden, dan bisa mengirim notifikasi. Cocok untuk memantau domain yang sertifikatnya perlu diperpanjang berkala. Lihat bagian [SSL & Domain Monitoring](#ssl--domain-monitoring).
- **Riwayat uptime/downtime & waktu respons**, divisualisasikan dalam grafik.
- **Deteksi insiden otomatis** — setiap kali layanan down, insiden tercatat lengkap dengan durasi.
- **Notifikasi Discord, Slack, Telegram & Email (SMTP)** saat layanan down, pulih kembali, atau SSL akan kedaluwarsa.
- **Halaman status publik** yang bisa dibuat dan dibagikan ke pengguna Anda (`/status/nama-halaman`).
- **Manajemen pengguna berperan (role)** — dua tingkat akses: **Super Admin** (akses penuh, termasuk mengelola pengguna) dan **Admin** (mengelola monitor & pengaturan, tanpa manajemen pengguna). Setiap akun juga punya status **Aktif/Nonaktif** yang bisa diubah kapan saja. Lihat bagian [Peran & Status Pengguna](#peran--status-pengguna).
- **Backup & Restore database (ekspor/impor MongoDB)** — cadangkan seluruh isi database ke satu berkas terenkripsi, dan pulihkan kembali kapan saja, langsung dari **Pengaturan → Backup** (khusus Super Admin). Berkas selalu dienkripsi **AES-256-GCM**, mendukung mode *Gabungkan* (merge) dan *Ganti Total* (replace), serta dilindungi lapisan keamanan berlapis (re-autentikasi kata sandi, rate limit, audit log). Lihat bagian [Backup & Restore Database](#backup--restore-database).
- **Captcha matematika di halaman login** — sebelum email dan kata sandi diperiksa, pengguna wajib menjawab soal aritmetika (hanya penjumlahan, pengurangan, perkalian, dan pembagian). Jawabannya tidak pernah dikirim ke browser dan setiap soal bersifat sekali pakai. Lihat bagian [Captcha Matematika di Login](#captcha-matematika-di-login).
- **Pemantauan melalui Agent** — pasang agen di server Anda dan dapatkan detail CPU, memori, disk, jaringan, proses, dan uptime host secara real-time. Bisa digunakan untuk memantau host yang tidak bisa diakses dari luar (di balik NAT/firewall).
- **Pemantauan service Linux** — agent mendeteksi service systemd/OpenRC yang gagal (`failed`/`crashed`) dan menampilkan namanya di halaman detail agent, serta membuat insiden otomatis.
- **Pemantauan Docker, Kubernetes & Proxmox** — agent juga memeriksa kontainer Docker, pod Kubernetes, dan guest LXC/VM Proxmox VE (plus daemon inti PVE). Semua komponen yang mati/gagal dilaporkan sebagai insiden, ditampilkan di daftar insiden dan bagian *Status Service → Container & Virtualisasi* pada halaman detail agent, serta dicatat ke log agent.
- **Panduan instalasi Agent di dashboard** — langkah instalasi lengkap dan tombol unduh file agent langsung dari menu Agent.
- **Cetak laporan insiden PDF** — laporan insiden yang rapi (format A4) dapat dicetak atau disimpan sebagai PDF dari menu Insiden.
- **Footer dinamis** — hak cipta dan rentang tahun diperbarui otomatis, dan tampilannya responsif di perangkat mobile.
- **Antarmuka dua bahasa (Indonesia ⇄ English)** — seluruh halaman, dialog, dan pesan aplikasi dapat diganti ke Bahasa Inggris lewat pemilih bahasa yang berada tepat di samping tombol tema gelap/terang (di sidebar desktop maupun toolbar mobile). Pilihan bahasa disimpan otomatis di browser. Lihat bagian [Bahasa & Tema](#bahasa--tema).
- Dikemas penuh dengan **Docker Compose** — satu perintah untuk menjalankan semuanya.

## Teknologi

| Bagian | Teknologi |
|---|---|
| Frontend | React 18 + Material UI 6 + Vite + `@mui/x-charts` |
| Backend | Node.js + Express 4 + Socket.IO |
| Database | MongoDB 7 (Mongoose) |
| Deployment | Docker + Docker Compose, nginx sebagai reverse proxy |

## Menjalankan dengan Docker (disarankan)

**Prasyarat:** Docker & Docker Compose terpasang.

```bash
# 1. Salin file environment lalu isi nilai-nilainya
cp .env.example .env

# 2. WAJIB: buat secret JWT yang kuat & acak (jalankan dua kali, hasilnya berbeda)
openssl rand -hex 64   # → tempel ke JWT_ACCESS_SECRET
openssl rand -hex 64   # → tempel ke JWT_REFRESH_SECRET
openssl rand -hex 24   # → tempel ke MONGO_ROOT_PASSWORD
openssl rand -hex 32   # → tempel ke BACKUP_SECRET (opsional, untuk fitur backup)

# 3. Edit .env dan isi ketiga nilai di atas (lihat komentar di dalam file)
nano .env

# 4. Jalankan seluruh stack
docker compose up -d --build

# 5. Buka di browser
open http://localhost:3000
```

Saat pertama kali dibuka, Anda akan diarahkan ke halaman **Setup** untuk membuat akun admin. Akun pertama ini otomatis berperan **Super Admin**. Setelah akun pertama dibuat, pendaftaran publik otomatis nonaktif — pengguna tambahan hanya bisa dibuat oleh Super Admin yang sudah login (menu **Pengaturan → Pengguna**).

### Menghentikan / memperbarui

```bash
docker compose down          # hentikan (data tetap tersimpan di volume)
docker compose up -d --build # jalankan ulang setelah ada perubahan kode
docker compose logs -f backend   # lihat log backend (mis. debug notifikasi)
```

## Konfigurasi (`.env`)

| Variabel | Wajib diganti? | Keterangan |
|---|---|---|
| `MONGO_ROOT_PASSWORD` | **Ya** | Password root MongoDB. |
| `JWT_ACCESS_SECRET` | **Ya** | Kunci penandatanganan access token (min. 32 karakter, harus acak). |
| `JWT_REFRESH_SECRET` | **Ya** | Kunci refresh token — **harus berbeda** dari `JWT_ACCESS_SECRET`. |
| `CORS_ORIGIN` | Ya, jika bukan `localhost` | Origin persis tempat Anda mengakses dashboard. |
| `COOKIE_SECURE` | Ya, saat pakai HTTPS | Set `true` hanya jika aplikasi sudah di belakang HTTPS. |
| `FRONTEND_PORT` | Opsional | Port host untuk mengakses dashboard (default `3000`). |
| `HEARTBEAT_RETENTION_DAYS` | Opsional | Berapa lama histori pengecekan disimpan (default 90 hari). |
| `AGENT_LOG_RETENTION_DAYS` | Opsional | Berapa lama log agent disimpan sebelum **dihapus otomatis** server lewat index TTL MongoDB (default `7` hari / seminggu, minimum 1). Lihat [Notifikasi & Retensi](#notifikasi--retensi). |
| `AGENT_METRIC_RETENTION_DAYS` | Opsional | Berapa lama metrik agent disimpan (default `30` hari). |
| `SSL_TICK_INTERVAL_MS` | Opsional | Seberapa sering engine SSL memeriksa jadwal pengecekan (default `30000` ms). |
| `SSL_WARN_THRESHOLD_DAYS` | Opsional | Ambang hari peringatan default untuk monitor SSL baru (default `14` hari). |
| `SSL_RENOTIFY_INTERVAL_HOURS` | Opsional | Jeda minimal antar notifikasi berulang untuk insiden SSL yang sama (default `24` jam). |
| `BACKUP_SECRET` | Disarankan (backup) | Kunci enkripsi AES-256-GCM berkas backup. Kosong = diturunkan dari `JWT_REFRESH_SECRET` (backup lama ikut tidak terbaca bila secret itu dirotasi). Isi dengan `openssl rand -hex 32`. Lihat [Backup & Restore Database](#backup--restore-database). |
| `BACKUP_MAX_IMPORT_BYTES` | Opsional | Batas ukuran berkas backup yang boleh diimpor, dalam byte (default `67108864` = 64 MB). Harus ≤ `client_max_body_size` pada `frontend/nginx.conf`. |
| `ENABLE_BACKUP` | Opsional | Saklar fitur backup/restore (default `true`). Set `false` untuk menghapus **seluruh** rute `/api/backup` sehingga dijawab `404` (bukan `403`). |
| `SEED_ADMIN_EMAIL` | Opsional | Jika diisi, akun admin dibuat otomatis saat backend start (tanpa halaman `/setup`). Lihat [Seeder Admin](#seeder-admin). |
| `SEED_ADMIN_ROLE` | Opsional | `superadmin` atau `admin`. Kosong = akun baru jadi `superadmin` dan role akun lama dipertahankan. Lihat [Memberi Role Superadmin pada Akun Lama](#memberi-role-superadmin-pada-akun-lama). |

### Mengakses dari domain atau IP LAN lain

Jika dashboard diakses lewat domain (mis. `https://status.contoh.com`) atau IP LAN (mis. `http://192.168.1.10:3000`), **wajib** ubah `CORS_ORIGIN` di `.env` agar sama persis dengan URL tersebut, lalu `docker compose up -d --build` ulang. Jika tidak, login akan gagal karena cookie refresh-token ditolak browser.

### Mengaktifkan HTTPS

Container frontend melayani HTTP polos di port 80 (dipetakan ke `FRONTEND_PORT`). Untuk HTTPS di produksi, tempatkan reverse proxy TLS-terminating (Caddy, Traefik, atau nginx-proxy-manager) di depannya, lalu set `COOKIE_SECURE=true` dan `CORS_ORIGIN` ke URL HTTPS Anda. Contoh minimal dengan Caddy:

```
status.contoh.com {
    reverse_proxy localhost:3000
}
```

## Migrasi Database & Seeder Admin

### Migrasi

Perubahan struktur/data database dikelola lewat file bernomor di `backend/src/migrations/`. Secara default migrasi **berjalan otomatis** setiap backend start (`AUTO_MIGRATE=true`) — aman karena setiap migrasi bersifat idempoten dan dilindungi lock, sehingga beberapa container yang start bersamaan tidak akan saling tabrakan.

Menjalankan manual:

```bash
docker compose exec backend npm run migrate           # jalankan yang tertunda
docker compose exec backend npm run migrate:status    # lihat status tiap migrasi
docker compose exec backend npm run migrate:down      # rollback 1 terakhir
docker compose exec backend npm run migrate:down -- 3 # rollback 3 terakhir
```

Membuat migrasi baru — cukup tambahkan file dengan prefix nomor urut berikutnya:

```js
// backend/src/migrations/004-nama-migrasi-anda.js
exports.description = 'Penjelasan singkat migrasi ini';

exports.up = async () => {
  // perubahan Anda di sini (tulis idempoten agar aman diulang)
};

exports.down = async () => {
  // cara membalikkannya (boleh dikosongkan jika tidak relevan)
};
```

### Seeder Admin

Secara default aplikasi memakai halaman **/setup** di browser untuk membuat admin pertama. Jika Anda lebih suka admin dibuat otomatis (misalnya untuk deployment otomatis), isi `SEED_ADMIN_EMAIL` di `.env`:

```bash
SEED_ADMIN_EMAIL=admin@contoh.com
SEED_ADMIN_NAME=Administrator
SEED_ADMIN_PASSWORD=          # kosongkan → sistem buatkan kata sandi acak
# SEED_ADMIN_ROLE=superadmin  # opsional, lihat bagian di bawah
```

Jika `SEED_ADMIN_PASSWORD` dikosongkan, seeder membuat kata sandi acak yang kuat dan menampilkannya **sekali** di log:

```bash
docker compose logs backend | grep -A4 "AKUN ADMIN DIBUAT"
```

Ini sengaja dijadikan perilaku default agar **tidak ada kredensial bawaan** yang tertulis di dalam proyek — dashboard pemantauan yang terekspos internet dengan admin `admin/admin123` adalah pintu terbuka. Kata sandi umum seperti `admin123` atau `password` akan **ditolak saat startup**, bukan sekadar diberi peringatan.

Menjalankan seeder manual:

```bash
docker compose exec backend npm run seed                       # buat admin dari .env
docker compose exec backend npm run seed:force                 # reset kata sandi admin
docker compose exec backend npm run seed -- --email a@b.com --password "RahasiaKuat123"
docker compose exec backend npm run seed -- --role superadmin  # ubah role akun yang sudah ada
```

Seeder bersifat idempoten: jika akun sudah ada, akun tersebut **tidak disentuh** kecuali Anda memakai `--force` atau menyetel `--role`/`SEED_ADMIN_ROLE` secara eksplisit (lihat bagian berikut).

> **Lupa kata sandi admin?** Gunakan `docker compose exec backend npm run seed:force` (dengan `SEED_ADMIN_EMAIL` terisi di `.env`). Kata sandi baru akan ditampilkan di log.

### Peran & Status Pengguna

Setiap akun punya dua atribut yang bisa diatur dari **Pengaturan → Pengguna**:

| Atribut | Nilai | Efek |
|---|---|---|
| **Peran** | `superadmin` | Akses penuh — termasuk menu **Pengguna** (buat/ubah/hapus akun). |
| | `admin` | Dapat mengelola monitor, SSL, agent, notifikasi, dan halaman status — tetapi **tidak** bisa mengelola pengguna. Menu Pengguna tidak muncul untuknya. |
| **Status** | `Aktif` | Akun dapat login seperti biasa. |
| | `Nonaktif` | Akun tidak bisa login **dan** seluruh sesinya langsung diputus (bukan menunggu token 15 menit kedaluwarsa). |

Akun **pertama** yang dibuat (lewat `/setup` atau seeder) selalu `superadmin` + aktif, karena dialah yang berhak mengatur sisanya.

Beberapa penjaga keselamatan penting:

- **Tidak bisa menghapus akun sendiri** dan **tidak bisa menghapus pengguna terakhir yang tersisa**.
- **Tidak bisa menurunkan, menonaktifkan, atau menghapus Super Admin aktif terakhir.** Tanpa penjaga ini, satu klik bisa membuat tidak ada satu pun akun yang berhak membuka menu Pengguna — sistem terkunci.
- **Reset kata sandi oleh Super Admin** otomatis membatalkan semua sesi login pengguna tersebut.
- **Menonaktifkan akun** juga langsung membatalkan semua sesinya.
- Field `role` dan `isActive` tidak bisa diubah dari halaman **Akun → Profil** — hanya endpoint manajemen pengguna (khusus Super Admin) yang menerimanya.

### Memberi Role Superadmin pada Akun Lama

**Situasi:** Anda sudah men-deploy versi lama (sebelum fitur role ada), lalu menarik pembaruan terbaru. Akun admin lama Anda tersimpan sebagai `admin` — karena dulu memang hanya itu satu-satunya role — sehingga menu **Pengguna** tidak muncul dan tidak ada cara menaikkannya dari dalam aplikasi.

Migrasi otomatis **tidak** menaikkan role akun yang sudah ada (nilainya sengaja dipertahankan agar perubahan yang Anda lakukan dari menu Pengguna tidak pernah ditimpa). Gunakan salah satu dari tiga cara berikut:

**Cara 1 — lewat `.env` (disarankan untuk Docker):**

```bash
# .env
SEED_ADMIN_ROLE=superadmin
```

```bash
docker compose up -d --build
docker compose logs --tail=30 backend | grep -i "role"
# [INFO] Seeder: role akun "admin@contoh.com" diubah dari "admin" menjadi "superadmin" (kata sandi tidak diubah).
```

Variabel ini membutuhkan `SEED_ADMIN_EMAIL` yang menunjuk ke akun tersebut dan hanya berpengaruh saat backend start.

> **Setelah berhasil, hapus/komentari kembali `SEED_ADMIN_ROLE`.** Selama variabel ini terisi, setiap restart akan memaksa role akun tersebut kembali ke nilai itu — termasuk bila Anda sengaja menurunkannya lewat menu Pengguna.

**Cara 2 — sekali jalan lewat CLI (tanpa menyentuh `.env`):**

```bash
docker compose exec backend npm run seed -- --role superadmin
```

Kata sandi akun tidak diubah, dan seluruh sesi login yang sedang berjalan tetap valid.

**Cara 3 — dari UI, jika Anda sudah punya superadmin lain:** buka **Pengaturan → Pengguna**, klik ikon pensil pada akun tersebut, lalu ubah **Peran** menjadi *Super Admin*.

> Perintah di atas **tidak** mengubah kata sandi, jadi akun lama Anda tetap bisa login dengan kredensial yang sama. Jika kata sandinya juga lupa, tambahkan `--force` (atau pakai `npm run seed:force`) untuk me-reset sekaligus.

## Backup & Restore Database

Fitur ini mencadangkan **seluruh isi database MongoDB** Anda ke **satu berkas terenkripsi**, dan memulihkannya kembali kapan saja — tanpa perlu `mongodump`/`mongorestore` dan tanpa menghentikan aplikasi. Berguna sebelum upgrade versi, sebelum mengubah konfigurasi berisiko, atau untuk memindahkan data antar server.

Fitur ini berada di **Pengaturan → Backup** dan **hanya tersedia untuk akun Super Admin**.

> **Berkas backup bersifat sangat sensitif.** Isinya memuat **semua** data — termasuk hash kata sandi pengguna dan token agent. Karena itu berkas **selalu dienkripsi** dan hanya bisa dibuka oleh instance dengan kunci yang sama. Perlakukan berkas backup sama rahasianya dengan berkas `.env`.

### Ekspor (Backup)

1. Buka **Pengaturan → Backup**.
2. Masukkan **Kata Sandi Akun Anda** pada kolom **Kata Sandi Konfirmasi** (lihat [Lapisan Keamanan](#lapisan-keamanan) — kata sandi ini wajib untuk mencegah sesi yang dibajak mengunduh seluruh database).
3. Klik **Unduh Backup**. Browser akan mengunduh satu berkas dengan nama seperti `uptime-backup-2026-12-15T07-05-00Z.enc.json`.

Berkas berisi seluruh koleksi aplikasi (monitor, heartbeat, insiden, agent, SSL, pengguna, dsb.) dalam format Extended JSON (EJSON), sehingga tipe data asli — `ObjectId`, tanggal, angka — tetap utuh saat dipulihkan.

### Impor (Restore)

1. Masukkan **Kata Sandi Konfirmasi** lebih dulu.
2. Klik **Pilih Berkas Backup** dan pilih berkas `*.enc.json` hasil ekspor. Sistem langsung **memeriksa berkas tanpa menulis apa pun** dan menampilkan pratinjau: tanggal pembuatan, jumlah dokumen, dan daftar koleksi. Koleksi yang tidak dikenali (dari versi aplikasi lain) ditandai dan akan dilewati.
3. Pilih **Mode Pemulihan**:

   | Mode | Perilaku |
   |---|---|
   | **Gabungkan** (*merge*) | Menimpa dokumen dengan `_id` yang sama (upsert), sisanya dipertahankan. Aman untuk menggabungkan dua instance. |
   | **Ganti Total** (*replace*) | Mengosongkan koleksi bawaan aplikasi lalu mengisi ulang dari berkas — menghasilkan "titik waktu" persis seperti saat ekspor. **Data yang tidak ada di berkas akan hilang.** Mode ini selalu dikonfirmasi ulang lewat dialog destruktif. |

4. Klik **Pulihkan Sekarang**. Setelah selesai, ringkasan per-koleksi ditampilkan (jumlah dokumen & kegagalan). Muat ulang halaman untuk melihat data terbaru.

Proses impor memvalidasi **seluruh** dokumen lebih dulu sebelum menulis satu pun, sehingga berkas yang rusak tidak akan meninggalkan database setengah terisi. Operasi ini juga bertahan lama (menulis banyak koleksi sekaligus) — batas waktu nginx untuk jalur ini dinaikkan otomatis.

### Lapisan Keamanan

Karena endpoint ini bisa **membaca dan menimpa seluruh database**, ia dilindungi jauh lebih ketat daripada API biasa:

| # | Lapisan | Penjelasan |
|---|---|---|
| 1 | **JWT valid** | Hanya sesi login yang sah (middleware `protect`). Akun nonaktif & token yang dibatalkan perubahan kata sandi otomatis ditolak. |
| 2 | **Hanya Super Admin** | Middleware `requireSuperAdmin` menolak admin biasa dengan `403`, bukan sekadar disembunyikan di UI. |
| 3 | **Stealth (tersembunyi)** | Bila `ENABLE_BACKUP=false`, seluruh rute `/api/backup` **tidak didaftarkan** sama sekali → dijawab `404` biasa (bukan `403`), sehingga keberadaan endpoint berkuasa ini tidak terungkap ke penyerang. |
| 4 | **Rate limit ketat** | 5 percobaan / 15 menit / IP — membuat tebakan kata sandi via re-autentikasi tidak praktis. |
| 5 | **Re-autentikasi kata sandi** | Setiap ekspor/impor wajib menyertakan **kata sandi akun** pemanggil. Sesi yang dibajak saja **tidak cukup** untuk mengunduh/menimpa database. Kata sandi dikirim lewat header (bukan query string) agar tidak tercatat di access log. |
| 6 | **Berkas selalu terenkripsi** | **AES-256-GCM** (AEAD) dengan kunci diturunkan dari `BACKUP_SECRET`/`JWT_REFRESH_SECRET` (label domain tersendiri). GCM sekaligus menjamin **integritas**: berkas yang diubah sedikit pun gagal didekripsi. |
| 7 | **Batas ukuran unggahan** | `BACKUP_MAX_IMPORT_BYTES` (default 64 MB), ditegakkan di backend **dan** di nginx. |
| 8 | **Audit log** | Setiap ekspor/impor dicatat di log server lengkap dengan identitas + IP pemanggil. |

Catatan: kegagalan re-autentikasi sengaja dijawab `403`/`400` (bukan `401`), agar frontend tidak salah mengira token kedaluwarsa lalu memicu refresh sesi yang tidak perlu.

### Konfigurasi Backup

| Variabel | Default | Keterangan |
|---|---|---|
| `BACKUP_SECRET` | kosong | Kunci enkripsi berkas. **Kosong** → diturunkan dari `JWT_REFRESH_SECRET`; praktis, tetapi mengganti `JWT_REFRESH_SECRET` membuat berkas backup lama tidak terbaca lagi. **Diisi** (disarankan) → backup tetap terbaca meski `JWT_REFRESH_SECRET` dirotasi. Isi dengan nilai acak tetap: `openssl rand -hex 32`. |
| `BACKUP_MAX_IMPORT_BYTES` | `67108864` | Batas ukuran berkas impor (byte). Harus ≤ `client_max_body_size` untuk `/api/backup/` di `frontend/nginx.conf`. |
| `ENABLE_BACKUP` | `true` | Saklar fitur. `false` → rute `/api/backup` dihapus total (404). |

> **Penting:** mengubah `BACKUP_SECRET` (atau `JWT_REFRESH_SECRET` bila `BACKUP_SECRET` kosong) membuat **berkas backup lama tidak bisa dipulihkan lagi**. Simpan nilai `BACKUP_SECRET` di tempat aman bersama berkas backup Anda.

Setelah mengubah nilai di `.env`, jalankan ulang: `docker compose up -d --build`.

## Keamanan

Aplikasi ini dirancang dengan asumsi akan diekspos ke internet (untuk memantau situs publik), sehingga setiap lapisan diberi perhatian khusus:

- **Injeksi NoSQL** — seluruh query memakai Mongoose (bukan string mentah), ditambah `express-mongo-sanitize` yang membuang operator (`$`, `.`) dari input pengguna, dan validasi tipe data via Joi yang secara alami menolak payload objek pada field yang seharusnya string (menutup celah bypass login klasik `{"email": {"$gt": ""}}`).
- **XSS** — React meng-escape seluruh output secara default (`dangerouslySetInnerHTML` tidak dipakai sama sekali di aplikasi ini), ditambah header `Content-Security-Policy` ketat dari nginx (`script-src 'self'` — tidak ada CDN eksternal, bahkan font di-self-host).
- **LFI (Local File Inclusion)** — aplikasi ini sengaja **tidak memiliki** fitur unggah/baca file berdasarkan path yang dikontrol pengguna (logo halaman status memakai URL eksternal, bukan upload), sehingga kelas kerentanan ini tidak memiliki permukaan serangan untuk dieksploitasi.
- **RCE (Remote Code Execution)** — tidak ada `eval`, `exec`, atau `child_process` dengan input mentah pengguna. Fitur ping memvalidasi ketat format hostname/IP lewat Joi sebelum diteruskan ke pustaka ping (yang sendiri menggunakan `spawn` dengan argumen array, bukan shell string).
- **Bypass token / CSRF** — access token JWT berumur pendek (15 menit) disimpan **di memori**, bukan `localStorage` (kebal dari pencurian via XSS). Refresh token disimpan di cookie `httpOnly` + `sameSite` (tidak bisa dibaca JavaScript maupun dikirim otomatis lintas situs), dan dirotasi setiap dipakai. Mengganti password otomatis membatalkan seluruh sesi lain via mekanisme `tokenVersion`.
- **Brute-force login** — rate limiting berlapis (per-IP di level aplikasi) ditambah penguncian akun otomatis 15 menit setelah 5x kegagalan login.
- **Captcha matematika di login** — sebelum kredensial diperiksa, pengguna wajib menjawab soal aritmetika (hanya `+`, `−`, `×`, `÷`). Jawaban benar **tidak pernah dikirim ke browser**: server hanya mengirim soal sebagai teks dan sebuah token terenkripsi **AES-256-GCM** yang mengikat jawaban, sidik jari browser (cookie `httpOnly`), dan masa berlaku 5 menit. Token bersifat **sekali pakai** (jawaban salah pun menghanguskannya), dibandingkan secara **constant-time**, dan kegagalan berulang per-IP diblokir sementara. Lihat [Captcha Matematika di Login](#captcha-matematika-di-login).
- **Mass assignment** — validasi Joi memakai `stripUnknown: true`, sehingga field yang tidak didefinisikan skema (mis. mencoba mengirim `role` atau `tokenVersion` lewat body request) otomatis dibuang sebelum mencapai database.
- **Kontrol akses berbasis peran** — endpoint manajemen pengguna dijaga oleh middleware `requireSuperAdmin` di sisi server, bukan hanya disembunyikan di UI. Admin biasa yang mengirim permintaan langsung ke API tetap ditolak `403`, dan kolom `role`/`isActive` tidak bisa diubah lewat endpoint profil sendiri. Penjaga tambahan mencegah penghapusan/penonaktifan Super Admin aktif terakhir atau akun sendiri, sehingga sistem tidak bisa terkunci. Akun yang dinonaktifkan langsung kehilangan akses (middleware `protect` menolak `isActive === false`), dan role serta status akun hanya bisa diubah oleh Super Admin.
- **Kontainer non-root** — backend berjalan sebagai user tanpa privilege; kapabilitas `NET_RAW` untuk ping diberikan secara presisi lewat `setcap` pada binary ping saja, bukan dengan menjalankan seluruh container sebagai root.
- **Isolasi jaringan** — MongoDB tidak memiliki akses ke internet maupun port yang terbuka ke host sama sekali (lihat `docker-compose.yml`); hanya bisa diakses dari container backend melalui jaringan Docker internal.
- **Halaman status publik** hanya mengembalikan label & status yang Anda tentukan — URL/host/port asli monitor tidak pernah diekspos ke pengunjung publik.
- **Backup & Restore database** — endpoint berkuasa ini (bisa membaca & menimpa seluruh database) dilindungi berlapis: JWT valid, **hanya Super Admin** (`requireSuperAdmin`), mode *stealth* (`ENABLE_BACKUP=false` → rute tidak terdaftar sama sekali, dijawab `404`), rate limit 5/15 menit per-IP, **re-autentikasi kata sandi akun** (sesi yang dibajak tidak cukup), berkas **selalu terenkripsi AES-256-GCM** dengan integritas terjaga, batas ukuran unggah, dan audit log. Lihat [Backup & Restore Database](#backup--restore-database).

> Tidak ada sistem yang 100% kebal. Selalu jaga `.env` tetap rahasia, perbarui image Docker secara berkala (`docker compose pull && docker compose up -d --build`), dan gunakan HTTPS + password admin yang kuat di produksi.

## Captcha Matematika di Login

Halaman login dilindungi **captcha matematika**: sebelum email dan kata sandi diperiksa, pengguna harus menjawab satu soal aritmetika. Fitur ini menambah lapisan pertahanan terhadap bot yang mencoba menebak kredensial secara otomatis — di atas rate limiting dan penguncian akun yang sudah ada.

### Cara Kerja

1. Saat halaman login dibuka, frontend memanggil `GET /api/auth/captcha`.
2. Server membuat soal acak dan membalas **soal dalam bentuk teks** beserta **token terenkripsi**, sekaligus men-set cookie pengikat di browser.
3. Pengguna mengetik jawabannya, lalu `POST /api/auth/login` mengirim `captchaToken` + `captchaAnswer` bersama email dan kata sandi.
4. Server memverifikasi captcha **lebih dulu**; bila gagal, kredensial tidak pernah diperiksa dan tidak ada percobaan login yang tercatat.

### Operasi yang Didukung

Soal hanya memakai empat operasi dasar — tidak ada operasi lain:

| Operasi | Simbol | Catatan |
|---|---|---|
| Penjumlahan | `+` | Hasil dijaga tetap kecil agar bisa dihitung di kepala. |
| Pengurangan | `−` | Tidak pernah menghasilkan bilangan negatif. |
| Perkalian | `×` | Pengali kecil dengan batas hasil yang sama. |
| Pembagian | `÷` | Pembagi selalu dipilih agar hasilnya **bilangan bulat**. |

Soal dapat berupa satu langkah (mis. `12 + 7`) atau dua langkah (mis. `6 × 3 − 4`), dihitung dari kiri ke kanan. Semua soal dirancang tetap ramah manusia — tujuannya menahan bot, bukan menyulitkan pengguna yang sah.

### Lapisan Keamanan

Fitur captcha dibuat berlapis, bukan sekadar soal teks biasa:

- **Jawaban tidak pernah dikirim ke browser.** Server hanya mengirim soal sebagai teks; jawaban benar hidup di dalam token yang dienkripsi **AES-256-GCM** dengan kunci yang diturunkan dari `JWT_REFRESH_SECRET` (dilabeli domain `captcha:` agar tidak pernah sama dengan kunci JWT mana pun). Token palsu atau hasil modifikasi gagal didekripsi dan langsung ditolak.
- **Terikat pada browser.** Token diikat juga ke cookie `cpt` (`httpOnly`, `path=/api/auth`), sehingga token yang dicuri dari perangkat/browser lain tetap ditolak.
- **Sekali pakai (anti-replay).** Setiap token langsung dihanguskan saat dipakai — baik jawaban **benar maupun salah**. Menebak berulang dengan soal yang sama tidak mungkin.
- **Masa berlaku 5 menit.** Token yang kedaluwarsa ditolak, dan entri cache-nya dibersihkan otomatis (jumlahnya dibatasi agar tidak tumbuh tanpa batas).
- **Perbandingan constant-time** (`crypto.timingSafeEqual`) supaya waktu respons tidak membocorkan jawaban.
- **Penalti per-IP.** Setelah 10 kegagalan captcha dalam 15 menit, IP tersebut diblokir sementara — pola khas skrip penebak jawaban.
- **Rate limiter khusus.** Endpoint penerbitan captcha dibatasi 60 permintaan / 15 menit per IP agar token tidak bisa dipanen dalam jumlah besar.
- **Kredensial diperiksa paling akhir.** Captcha diverifikasi **sebelum** validasi dan pengecekan email/kata sandi, jadi bot tidak bisa memakai endpoint login untuk menguji kredensial tanpa melewati captcha lebih dulu.

### Tampilan di Frontend

Komponen `frontend/src/components/auth/MathCaptcha.jsx` menampilkan soal dan kolom jawaban tepat di atas tombol **Masuk**, dan responsif:

- **Mobile (`< sm`)** — soal di atas, kolom jawaban di bawahnya (selebar penuh).
- **Desktop (`≥ sm`)** — soal di kiri, kolom jawaban di kanan dalam satu baris.

Tersedia tombol **muat ulang** (ikon ↻) untuk meminta soal baru. Setelah login gagal — apa pun penyebabnya — soal otomatis dimuat ulang, karena token server hanya bisa dipakai sekali.

> Captcha tidak menggantikan kata sandi yang kuat. Gunakan kata sandi yang panjang dan unik, serta aktifkan HTTPS di produksi.

### Troubleshooting

**Muncul pesan “Captcha sudah dipakai” / “Captcha sudah kedaluwarsa”.** Soal hanya berlaku 5 menit dan sekali pakai. Klik ikon muat ulang (↻) di kotak captcha untuk mendapatkan soal baru, lalu segera isi jawabannya.

**Muncul pesan “Terlalu banyak jawaban captcha yang salah”.** Perlindungan per-IP sedang aktif (10 kegagalan dalam 15 menit). Tunggu beberapa menit, lalu coba lagi.

**Captcha gagal dimuat.** Pastikan `CORS_ORIGIN` sudah benar dan backend dapat diakses. Bila endpoint `/api/auth/captcha` terhalang (mis. oleh proxy/nginx yang memblokir cookie), cookie pengikat tidak akan ter-set dan verifikasi akan selalu gagal.

## Bahasa & Tema

Dashboard dapat dipakai dalam **dua bahasa** — Bahasa Indonesia (default) dan **English** — serta dua mode tampilan: **gelap** dan **terang**.

### Pemilih Bahasa

Pemilih bahasa berada **tepat di samping tombol tema** (ikon bulan/matahari):

- **Desktop** — di baris paling bawah sidebar, bersebelahan dengan indikator status *Real-time* dan tombol tema.
- **Mobile** — di toolbar atas, di sisi kanan (bersama tombol tema).

Klik ikon globe untuk membuka daftar bahasa, lalu pilih **Indonesia** atau **English** (bahasa aktif ditandai centang). Perubahan langsung berlaku tanpa perlu me-refresh halaman, dan pilihan Anda disimpan di `localStorage` browser sehingga tetap terpakai pada kunjungan berikutnya.

### Cakupan Terjemahan

Seluruh teks antarmuka ikut berganti bahasa, meliputi:

- navigasi & kerangka aplikasi (sidebar, footer, dialog konfirmasi, paginasi);
- halaman **Login** & **Setup** (termasuk soal captcha matematika);
- **Dashboard**, detail monitor, grafik, dan bar heartbeat;
- **Insiden** beserta laporan cetak/PDF-nya;
- **SSL & Domain** (daftar, form, detail) dan seluruh label statusnya;
- halaman status (pengelolaan) serta **halaman status publik** yang dilihat pengunjung;
- menu **Agent** (daftar, form, dialog token, panduan instalasi) dan **detail Agent** (metrik, penyimpanan, status service, Docker/Kubernetes/Proxmox, log);
- **Pengaturan** — tab Notifikasi, Akun, dan Pengguna, termasuk seluruh dialog dan tooltip.

Format tanggal & waktu juga mengikuti bahasa yang dipilih (`id-ID` atau `en-US`).

### Mode Gelap / Terang

Tombol di samping pemilih bahasa mengganti tampilan antara mode gelap dan terang. Sama seperti bahasa, pilihan ini disimpan di browser dan berlaku di seluruh halaman.

### Catatan Teknis

Penerjemahan tidak memakai pustaka pihak ketiga — lapisan i18n dibuat sendiri dengan gaya *gettext*:

- `frontend/src/i18n/translations.js` — kamus Indonesia → English. **Teks Indonesia dipakai sebagai kunci**, sehingga tidak ada file terjemahan kedua yang perlu disinkronkan dan string yang belum diterjemahkan otomatis tampil apa adanya (fallback ke Bahasa Indonesia — tidak pernah muncul kunci mentah di layar).
- `frontend/src/context/LanguageContext.jsx` — `LanguageProvider` + hook `useLanguage()` (menyediakan `t()`, `lang`, `locale`, `setLang`) yang dipasang di `main.jsx` membungkus seluruh aplikasi.
- Mendukung interpolasi variabel (`t('Insiden: {n}', { n })`) dan bentuk jamak.

Menambah bahasa baru cukup dengan menyediakan satu objek kamus dan satu entri di daftar `LANGUAGES`; halaman lain tidak perlu diubah.

## Struktur Proyek

```
uptime-monitor/
├── docker-compose.yml
├── .env.example
├── agent/                 # Agent Monitoring
├── backend/               # API Node.js + Express + Socket.IO
│   └── src/
│       ├── models/        # Skema Mongoose (Agent, Monitor, Heartbeat, Incident, SslMonitor, SslIncident, ...)
│       ├── middleware/    # auth, keamanan (helmet/rate-limit/sanitize), error handler
│       ├── validators/    # Skema validasi Joi
│       ├── services/      # Engine pemantauan, Agent, SSE/SSL engine, checker HTTP/TCP/Ping/SSL, notifier, mailer (SMTP), backup (enkripsi AES-256-GCM & restore)
│       ├── migrations/    # Migrasi database bernomor + runner
│       ├── seeders/       # Seeder akun admin
│       ├── cli/           # Entry point `npm run migrate` & `npm run seed`
│       └── routes/        # Endpoint REST API (termasuk backup.routes.js)
└── frontend/               # Dashboard React + MUI
    └── src/
        ├── pages/          # Dashboard, Detail Monitor, Insiden, Halaman Status, Agent, SSL & Domain, dst.
        ├── components/     # Komponen UI (baris monitor, grafik, form, SSL, dsb.)
        ├── i18n/           # Kamus terjemahan Indonesia ⇄ English
        └── context/        # Autentikasi, koneksi real-time, & bahasa (i18n)
```

## Menjalankan untuk Pengembangan (tanpa Docker)

Butuh Node.js 20+ dan instance MongoDB (lokal atau Docker: `docker run -d -p 27017:27017 mongo:7`).

```bash
# Backend
cd backend
cp ../.env.example .env   # sesuaikan MONGO_URI ke mongodb://localhost:27017/uptime_monitor
npm install
npm run dev                # nodemon, restart otomatis saat kode berubah — http://localhost:5000

# Frontend (terminal terpisah)
cd frontend
npm install
npm run dev                 # http://localhost:5173, proxy otomatis ke backend
```

## Agent Monitoring

Fitur ini memungkinkan Anda memantau **server host secara menyeluruh** — CPU, memori, disk, jaringan, proses, uptime, dan load average — melalui agen ringan yang berjalan di masing-masing server. Agen mengirim metrik berkala ke backend dan membuat insiden otomatis saat ambang batas dilampaui.

### Membuat Agent di Dashboard

1. Buka **Agent** di sidebar navigasi.
2. Klik **Tambah Agent**, isi nama dan deskripsi opsional.
3. Setelah disimpan, token `agt_...` akan **ditampilkan sekali** — simpan dengan aman. Gunakan tombol **Salin** di dialog token untuk menyalinnya. Tombol ini tetap berfungsi meski dashboard diakses lewat HTTP (bukan HTTPS). Token ini digunakan agen untuk autentikasi (bukan JWT).
4. Pilih channel notifikasi yang ingin menerima alert dari agent ini (reuse notifikasi Discord/Slack/Telegram/Email yang sudah dikonfigurasi).

### Menginstal Agent Bash

Panduan lengkap juga tersedia di dashboard: buka menu **Agent** lalu klik **Panduan Instalasi Agent**. Dari sana Anda dapat mengunduh file `uptime-agent.sh`, `agent.conf.example`, dan `uptime-agent.service` langsung dari folder `agent/` di repository GitHub.

Salin skrip `agent/uptime-agent.sh` ke server yang akan dipantau:

```bash
# Di server target — buat user khusus & direktori config
sudo useradd --system --no-create-home --shell /usr/sbin/nologin uptime-agent 2>/dev/null || true
sudo install -d -m 750 -o root -g uptime-agent /etc/uptime-agent

# Agar agent bisa membaca kontainer Docker, tambahkan user agent ke grup "docker".
# (Lewati bila Docker tidak terpasang / tidak dipantau di host ini.)
sudo usermod -aG docker uptime-agent 2>/dev/null || true

# Salin skrip dan config example
sudo install -m 755 agent/uptime-agent.sh /usr/local/bin/uptime-agent.sh

# Salin config example dan sesuaikan
sudo install -m 640 -o root -g uptime-agent agent/agent.conf.example /etc/uptime-agent/agent.conf
```

> Pada distro tanpa systemd (Alpine, Gentoo, Devuan dengan OpenRC), jalankan skrip sebagai service OpenRC Anda sendiri atau gunakan `nohup`/`crontab @reboot`.

Edit `/etc/uptime-agent/agent.conf`:

```bash
UPTIME_SERVER_URL=https://uptime.example.com   # URL dashboard Anda
UPTIME_AGENT_TOKEN=agt_xxxxxxxxxxxxxxxxxxxx     # token dari dashboard
UPTIME_INTERVAL=60                              # detik antar laporan
UPTIME_SEND_LOGS=true                           # kirim log koneksi gagal
UPTIME_CHECK_DOCKER=true                        # periksa kontainer Docker
UPTIME_CHECK_KUBERNETES=true                    # periksa pod Kubernetes
UPTIME_CHECK_PROXMOX=true                       # periksa guest & daemon Proxmox VE
UPTIME_HTTP_TIMEOUT=10                           # detik
```

### Mode Jalannya

| Mode | Keterangan |
|---|---|
| (default) | Loop terus-menerus, kirim laporan setiap `UPTIME_INTERVAL` detik |
| `--once` | Kumpulkan dan kirim satu laporan, lalu keluar |
| `--print` | Kumpulkan dan cetak JSON payload tanpa kirim |
| `--selftest` | Kumpulkan metrik dan cetak ringkasan human-readable |
| `--update [--yes]` | Unduh script terbaru dari repository, pasang di tempat asal, lalu restart service |
| `--check-update` | Hanya periksa apakah ada versi script terbaru di repository |
| `--version` | Cetak versi script yang terpasang |
| `--uninstall [--yes]` | Hentikan dan hapus service, skrip, config, log, serta user `uptime-agent` (wajib root) |

Contoh:

```bash
/usr/local/bin/uptime-agent.sh --once
/usr/local/bin/uptime-agent.sh --print
/usr/local/bin/uptime-agent.sh --selftest
/usr/local/bin/uptime-agent.sh --version
/usr/local/bin/uptime-agent.sh --check-update    # ada update?
sudo /usr/local/bin/uptime-agent.sh --update     # pasang script terbaru + restart
sudo /usr/local/bin/uptime-agent.sh --uninstall        # minta konfirmasi
sudo /usr/local/bin/uptime-agent.sh --uninstall --yes  # tanpa konfirmasi
```

### Update Agent

Ketika script `agent/uptime-agent.sh` di repository berubah (fitur/metrik baru), host yang sudah terpasang tidak perlu di-uninstall. Jalankan salah satu dari cara berikut:

- **Manual sekali jalan:** `sudo /usr/local/bin/uptime-agent.sh --update`. Agent mengunduh script terbaru dari `UPTIME_UPDATE_URL`, memvalidasi sintaksnya, menyimpan cadangan `uptime-agent.sh.bak`, memasang script baru di lokasi yang sama, lalu merestart service agar laporan berikutnya memakai script terbaru.
- **Cek saja tanpa memasang:** `uptime-agent.sh --check-update` (tanpa sudo) — membaca berkas `uptime-agent.sh.version` di samping URL dan melaporkan bila ada versi lebih baru.
- **Otomatis:** set `UPTIME_AUTO_UPDATE="true"` di `agent.conf`. Setiap siklus loop agent memeriksa versi terbaru dan memasangnya sendiri bila berbeda, lalu keluar agar service memuat script baru.

Perbandingan versi memakai `SCRIPT_VERSION` di dalam script dan (bila tersedia) berkas `<UPTIME_UPDATE_URL>.version` di repository. Bila berkas versi tidak ada, agent membandingkan hash isi script sehingga perubahan apa pun di repository tetap terdeteksi. `--update` menolak berkas yang bukan script agent atau yang gagal validasi sintaks.

### Uninstall Agent

`--uninstall` membersihkan semua komponen yang dipasang:

- service systemd `uptime-agent` (dihentikan, dinonaktifkan, dan unit file dihapus) atau init script OpenRC jika ada;
- proses agent yang masih berjalan (mis. dari `nohup`);
- `/usr/local/bin/uptime-agent.sh`, `/etc/uptime-agent/` (termasuk token), dan `/var/log/uptime-agent.log`;
- user dan group sistem `uptime-agent`.

Tanpa `--yes`, skrip meminta konfirmasi terlebih dahulu. Jika ingin menghapus tanpa skrip, jalankan `sudo systemctl disable --now uptime-agent` lalu hapus file tersebut dan `sudo userdel uptime-agent` secara manual.

### Menjalankan sebagai systemd Service

Salin unit file dan aktifkan:

```bash
sudo cp agent/uptime-agent.service /etc/systemd/system/uptime-agent.service
sudo systemctl daemon-reload
sudo systemctl enable --now uptime-agent
sudo systemctl status uptime-agent
```

Log: `journalctl -u uptime-agent -f`

### Variabel Environment / Config

| Variabel | Default | Keterangan |
|---|---|---|
| `UPTIME_SERVER_URL` | — | URL dashboard (wajib) |
| `UPTIME_AGENT_TOKEN` | — | Token agent `agt_...` (wajib) |
| `UPTIME_INTERVAL` | `60` | Detik antar report |
| `UPTIME_SEND_LOGS` | `false` | Kirim log saat koneksi gagal & saat ada service/kontainer gagal |
| `UPTIME_CHECK_DOCKER` | `true` | Periksa kontainer Docker (`docker ps -a`) |
| `UPTIME_DOCKER_CMD` | _(otomatis)_ | Paksa perintah Docker tertentu (mis. socket rootless). Bila kosong, agent memakai `docker` lalu fallback `sudo -n docker`. |
| `UPTIME_CHECK_KUBERNETES` | `true` | Periksa pod Kubernetes (`kubectl get pods -A`) |
| `UPTIME_CHECK_PROXMOX` | `true` | Periksa guest LXC/VM & daemon inti Proxmox VE |
| `UPTIME_UPDATE_URL` | URL raw GitHub | Sumber script untuk `--update` (bisa diarahkan ke mirror internal) |
| `UPTIME_UPDATE_TARGET` | script yang berjalan | Berkas yang diganti saat `--update` |
| `UPTIME_AUTO_UPDATE` | `false` | `"true"` untuk memasang update otomatis tiap siklus loop |
| `UPTIME_HTTP_TIMEOUT` | `10` | Detik timeout HTTP |

Config precedence: environment variable → `/etc/uptime-agent/agent.conf`.

### Cara Kerja & Ambang Batas

- Agent mengirim metrik (`cpuPercent`, `memoryPercent`, `diskPercent`, `loadAverage`, `uptimeSeconds`, `processCount`) ke `POST /api/agents/report` dengan header `x-agent-token`.
- Insiden dibuat otomatis saat metrik **≥ 90%** (CPU, memori, disk) atau agent **tidak melaporkan selama 180 detik** (status `disconnected`).
- Insiden otomatis **resolve** saat metrik kembali normal atau agent melaporkan lagi.
- **Monitoring service** (`services` pada payload): agent memeriksa service yang gagal menggunakan `systemctl list-units --state=failed` (systemd) atau `rc-status --crashed` (OpenRC). Daftar nama, status, dan deskripsi disimpan di `currentServices` agent dan ditampilkan di halaman detail agent (bagian **Status Service**).
- Insiden bertipe `service` (**Service Gagal**) dibuat saat ada service yang gagal dan memuat daftar service tersebut. Insiden otomatis resolve saat tidak ada lagi service yang gagal. Notifikasi dikirim ke channel yang terpasang pada agent.
- **Monitoring Docker / Kubernetes / Proxmox** — bagian `services` pada payload juga memuat tiga blok opsional:

  ```jsonc
  {
    "docker":     { "available": true,  "total": 4, "running": 3, "failed": [{ "name": "web", "state": "exited", "description": "Exited (1) 2 minutes ago" }] },
    "kubernetes": { "available": true,  "total": 6, "running": 6, "failed": [] },
    "proxmox":    { "available": true,  "kind": "both", "total": 3, "running": 3, "failed": [] }
  }
  ```

  - **Docker** — `docker ps -a`; kontainer yang tidak `running` atau berstatus `unhealthy` dianggap gagal. Dilewati bila perintah `docker` tidak ada atau daemon tidak dapat dihubungi (`docker info` gagal).
  - **Kubernetes** — `kubectl get pods --all-namespaces`; pod dengan fase selain `Running`/`Completed`/`Succeeded` dianggap gagal.
  - **Proxmox VE** — dideteksi lewat `pveversion` atau `/etc/pve`. Guest LXC (`pct list`) dan VM (`qm list`) yang tidak berstatus `running` dianggap gagal, ditambah daemon inti PVE (`pveproxy`, `pvedaemon`, `pvestatd`, `pve-cluster`, `pve-firewall`, `spiceproxy`, `corosync`) yang gagal. Field `kind` berisi `lxc`, `qemu`, `both`, atau `pve`, dan field `reason` berisi penjelasan bila daftar guest tidak dapat dibaca. Karena `pct`/`qm` perlu akses `/etc/pve` (root), tambahkan user agent ke grup pemilik `/etc/pve` (biasanya `www-data`) agar guest LXC/VM ikut terpantau — lihat [Masalah Umum](#masalah-umum).
  - Snapshot terbaru disimpan di `currentServices.docker/kubernetes/proxmox` dan dirender di **Status Service → Container & Virtualisasi** pada halaman detail agent.
- Insiden bertipe `docker` (**Kontainer Docker**), `kubernetes` (**Pod Kubernetes**), dan `proxmox` (**Guest Proxmox**) dibuat otomatis saat ada komponen gagal, berisi daftar nama komponen (maks. 10 nama + jumlah sisanya). Insiden resolve otomatis saat semua komponen berjalan normal kembali.
- Saat ada service/kontainer gagal dan `UPTIME_SEND_LOGS=true`, agent juga mengirim satu log level `warn` berisi ringkasan komponen yang gagal.

### Log Agent di Dashboard

Di halaman detail agent, bagian **Log Agent** dapat difilter berdasarkan level: **Semua level**, Debug, Info, Warning, atau Error.

Log lama **dihapus otomatis oleh server setelah 7 hari** (default) agar koleksi tidak membengkak di disk server — lihat [Notifikasi & Retensi](#notifikasi--retensi).

### Laporan Insiden PDF

Di menu **Insiden**, klik **Cetak Laporan PDF**. Laporan memuat ringkasan (total, berlangsung, selesai), filter status yang aktif, dan tabel seluruh insiden dengan monitor, target, waktu mulai/selesai, dan durasi. Gunakan tujuan cetak **Simpan sebagai PDF** pada dialog cetak browser.
- Log dikirim ke `POST /api/agents/logs` (hanya jika `UPTIME_SEND_LOGS=true` dan ada ≥3 kegagalan berturut-turut).

### Deteksi Service Gagal

Deteksi service gagal bekerja di semua distro yang menggunakan **systemd** (Debian, Ubuntu, RHEL, Fedora, Arch, openSUSE, dll.) dan **OpenRC** (Alpine, Gentoo, Devuan). Pada host tanpa keduanya, fitur service dilewati dan ditandai `source: none`.

Agent juga memeriksa platform container/virtualisasi saat tool-nya tersedia:

| Platform | Cara deteksi | Komponen yang dilaporkan gagal |
|---|---|---|
| Docker | `docker ps -a` (butuh `docker info` sukses) | Kontainer yang `exited`/`dead`/`unhealthy` |
| Kubernetes | `kubectl get pods --all-namespaces` | Pod dengan fase selain Running/Completed/Succeeded |
| Proxmox VE | `pveversion` atau `/etc/pve` | Guest LXC (`pct list`) & VM (`qm list`) yang mati, plus daemon inti PVE. Butuh akses `/etc/pve` untuk membaca guest (tambahkan user agent ke grup `www-data`). |

Masing-masing dapat dimatikan lewat `UPTIME_CHECK_DOCKER`, `UPTIME_CHECK_KUBERNETES`, dan `UPTIME_CHECK_PROXMOX` (default `true`). Bila tool tidak terpasang, blok terkait akan berisi `available: false` dan tidak dianggap sebagai insiden.

### Notifikasi & Retensi

- Notifikasi **menggunakan ulang** channel Discord/Slack/Telegram/Email yang sudah ada — tidak ada infrastruktur notifikasi baru.
- Log agent **dihapus otomatis setiap 7 hari** (satu minggu) oleh index TTL MongoDB pada kolom `loggedAt`, sehingga koleksi tidak membengkak di disk server.
  - Index TTL dibangun oleh migrasi `006-agent-log-ttl-index.js` saat backend start (butuh `AUTO_MIGRATE=true`, default aktif). Migrasi ini juga langsung membersihkan backlog log yang sudah kedaluwarsa.
  - Ubah masa simpan lewat `AGENT_LOG_RETENTION_DAYS` di `.env` lalu `docker compose up -d`. Nilai baru diselaraskan otomatis oleh migrasi pada restart berikutnya (index lama di-drop dan dibuat ulang).
  - `services/retention.js` tetap menjalankan sapuan harian sebagai lapisan kedua, sehingga log tetap terpangkas meskipun index TTL belum sempat dibuat.
- Retensi default: metrik **30 hari**, log **7 hari** (bisa diubah di `.env`).

### Footer Dinamis

Footer aplikasi menampilkan hak cipta dengan tahun berjalan secara otomatis (contoh: `© 2026–2027`). Tampilan footer menyesuaikan lebar layar (responsif).

### Cross-Distro

Skrip agent mendukung **Debian/Ubuntu, RHEL/CentOS/Fedora, Alpine, Arch** — auto-detect package manager (`apt`, `yum/dnf`, `apk`, `pacman`) untuk menginstal `jq`, `bc`, `iproute2`/`ip`, `procps-ng`/`ps`, `df`, `uptime`.

## SSL & Domain Monitoring

Fitur ini memantau **masa berlaku sertifikat TLS/SSL** sebuah domain secara mandiri — terpisah dari monitor uptime biasa. Setiap domain yang Anda tambahkan akan dicek berkala, dan Anda bisa melihat sekilas: **Domain, Issuer (penerbit), Expiration Date (tanggal kedaluwarsa), Days Left (sisa hari), Status, dan Last Notified (terakhir dinotifikasi)**.

### Membuka Menu

Di sidebar navigasi klik **SSL & Domain**. Halaman ini menampilkan ringkasan (total, valid, segera expired, kedaluwarsa/gagal), kolom pencarian, dan daftar seluruh monitor SSL beserta statusnya.

### Menambah Monitor SSL

1. Klik **Tambah Monitor**.
2. Isi **Nama** (mis. “Website Perusahaan”).
3. Isi **Domain / URL** — boleh hostname (`example.com`), `host:port`, atau URL lengkap (`https://example.com`). Sistem akan menormalkannya otomatis.
4. Pilih **Port** (default `443` untuk HTTPS). Tersedia juga 8443, 9443, 465 (SMTPS), 993 (IMAPS), dan 995 (POP3S).
5. Atur **Interval pengecekan** (15 menit s/d 3 hari; default 6 jam — sertifikat jarang berubah, jadi tidak perlu dicek sesering uptime).
6. Atur **Ambang peringatan** (3–90 hari; default mengikuti `SSL_WARN_THRESHOLD_DAYS`). Notifikasi dikirim saat sisa hari ≤ nilai ini.
7. Atur **Timeout**, **Percobaan ulang**, **Tag**, dan **Status aktif** bila perlu.
8. Pilih **kanal notifikasi** yang ingin menerima alert untuk domain ini.
9. Simpan — sistem langsung melakukan pengecekan pertama.

### Kolom & Status

| Kolom | Arti |
|---|---|
| **Domain** | Hostname + port (menampilkan `:port` hanya bila bukan 443). |
| **Issuer** | Penerbit sertifikat, mis. `Let's Encrypt` atau `DigiCert Inc`. |
| **Expiration Date** | Tanggal sertifikat kedaluwarsa. |
| **Days Left** | Sisa hari. Hijau bila masih jauh, kuning saat masuk ambang peringatan, merah saat ≤ 7 hari atau sudah kedaluwarsa. Nilai negatif berarti sudah lewat. |
| **Status** | `pending` (belum pernah dicek), `valid`, `expiring` (≤ ambang peringatan), `expired`, atau `error` (gagal membaca sertifikat). |
| **Last Notified** | Kapan notifikasi terakhir dikirim untuk domain ini. |

### Halaman Detail

Klik baris mana pun untuk membuka detail, berisi:

- **Informasi Sertifikat** — domain, penerbit, subjek, nomor seri, berlaku sejak, tanggal kedaluwarsa, sisa hari, status, terakhir dinotifikasi, terakhir dicek.
- **Ringkasan** — sisa hari, jumlah insiden aktif, total insiden, interval, ambang peringatan, timeout, percobaan ulang, dan kanal notifikasi.
- **Riwayat Insiden** — seluruh insiden SSL (segera kedaluwarsa / kedaluwarsa / gagal dicek) beserta penyebab dan durasinya.
- Tombol **Periksa** untuk pengecekan manual, serta tombol aktif/nonaktif, ubah, dan hapus.

### Notifikasi

Sistem mengirim notifikasi ke kanal yang terpasang pada monitor SSL:

- **Segera kedaluwarsa** (warning) — saat status berubah menjadi `expiring`, dan diulang maksimal setiap `SSL_RENOTIFY_INTERVAL_HOURS` (default 24 jam) selama masih dalam ambang.
- **Kedaluwarsa** (critical) — saat sertifikat benar-benar lewat masa berlaku.
- **Gagal dicek** (critical) — saat pengecekan TLS gagal setelah melewati batas percobaan ulang.
- **Pulih** — saat status kembali `valid`.

Notifikasi **menggunakan ulang** channel Discord/Slack/Telegram/Email yang sudah ada di **Pengaturan → Notifikasi**. Setiap pengiriman mencatat waktunya ke kolom **Last Notified** sehingga notifikasi berulang tidak membanjiri kanal.

### Insiden

Insiden SSL otomatis dibuat saat sertifikat masuk ambang peringatan (`expiring`), sudah kedaluwarsa (`expired`), atau gagal dicek (`error`), dan otomatis **resolve** saat kembali valid. Insiden ini:

- muncul di tabel **SslIncident** dan tercatat lengkap dengan penyebab serta durasi;
- tampil di menu **Insiden** bila Anda memilih jenis **Insiden SSL & Domain** pada filter;
- ikut tercetak pada **Laporan Insiden PDF** — pilih “Insiden SSL & Domain” pada dialog cetak. Tabel laporan memuat kolom No, Monitor, Domain, Penerbit, Kedaluwarsa, Sisa Hari, Status, dan Mulai.

### Migrasi Database

Fitur ini menambahkan migrasi `004-create-ssl-monitor-indexes.js` yang membuat index untuk koleksi `sslmonitors` dan `sslincidents`. Migrasi berjalan otomatis saat backend start (lihat [Migrasi](#migrasi)) atau manual dengan `docker compose exec backend npm run migrate`.

## Masalah Umum

**Kontainer Docker di dashboard tertulis "Tidak terdeteksi / tidak dapat diakses".** Agent berjalan sebagai user tanpa hak istimewa (`uptime-agent`) dan tidak boleh membaca socket Docker secara default. Solutions:

```bash
# 1. Tambahkan user agent ke grup docker lalu restart service
sudo usermod -aG docker uptime-agent
sudo systemctl restart uptime-agent

# 2. Verifikasi dari sudut pandang user agent (harus menampilkan daftar kontainer)
sudo -u uptime-agent docker ps
sudo /usr/local/bin/uptime-agent.sh --selftest   # baris "docker" harus "true"
```

Bila menambahkan ke grup `docker` tidak memungkinkan (mis. kebijakan keamanan), berikan izin `sudo -n docker` (allowlist NOPASSWD) — agent otomatis memakai fallback tersebut. Untuk socket rootless atau lokasi kustom, set `UPTIME_DOCKER_CMD` di `agent.conf` (mis. `UPTIME_DOCKER_CMD="DOCKER_HOST=unix:///run/user/1000/docker.sock docker"`). Setelah berubah, tunggu satu siklus laporan (≤ `UPTIME_INTERVAL` detik) lalu muat ulang halaman detail agent.

**Guest Proxmox tidak muncul di dashboard (hanya daemon PVE seperti `corosync` yang terlihat).** `pct list`/`qm list` perlu membaca `/etc/pve` yang hanya bisa diakses root, sedangkan service agent berjalan sebagai user tanpa hak istimewa (`uptime-agent`). Akibatnya guest LXC/VM tidak terbaca dan jumlah `x/y` di dashboard lebih kecil dari hasil `--selftest` (mis. dashboard `6/7` padahal root `7/10`). Perbaikannya:

```bash
# 1. Tambahkan user agent ke grup pemilik /etc/pve (biasanya www-data) lalu restart
sudo usermod -aG www-data uptime-agent
sudo systemctl restart uptime-agent

# 2. Verifikasi dari sudut pandang user agent (harus menampilkan daftar guest)
sudo -u uptime-agent pct list
sudo -u uptime-agent qm list
sudo /usr/local/bin/uptime-agent.sh --selftest   # baris "proxmox" harus menampilkan guest
```

Grup pemilik `/etc/pve` berbeda antar distro — cek dengan `stat -c '%G' /etc/pve`. Jika menambah grup tidak memungkinkan, berikan izin `sudo -n pct` / `sudo -n qm` (allowlist NOPASSWD) — agent otomatis memakai fallback tersebut (perhatikan `NoNewPrivileges=true` pada unit systemd memblokir fallback `sudo`, sama seperti Docker). Agent juga menampilkan alasan ini langsung di kartu Proxmox pada halaman detail agent dan pada `--selftest` ketika daftar guest tidak dapat dibaca.

**Monitor tipe "Ping" selalu gagal.** ICMP ping butuh kapabilitas jaringan khusus di dalam container. Pastikan `cap_add: [NET_RAW]` pada service `backend` di `docker-compose.yml` tidak dihapus. Jika masih gagal di host tertentu (beberapa kernel membatasi ICMP unprivileged), gunakan monitor tipe **TCP Port** sebagai alternatif — HTTP dan TCP tidak memerlukan kapabilitas khusus sama sekali.

**Login gagal / langsung ter-logout setelah refresh halaman.** Biasanya karena `CORS_ORIGIN` di `.env` tidak sama persis dengan URL yang dipakai mengakses dashboard di browser. Perbaiki lalu `docker compose up -d --build` ulang.

**Notifikasi Discord/Slack tidak terkirim.** Gunakan tombol uji coba (ikon 🧪) di **Pengaturan → Notifikasi** untuk memastikan URL webhook benar. Backend menolak URL yang tidak cocok dengan pola resmi Discord/Slack.

**Notifikasi Email tidak terkirim.** Di **Pengaturan → Notifikasi** pilih tipe **Email (SMTP)** lalu isi:

| Field | Keterangan |
|---|---|
| **Host SMTP** | Nama host atau IP server SMTP, mis. `smtp.gmail.com`. |
| **Port** | `587` untuk STARTTLS (paling umum), `465` untuk TLS langsung, `25` untuk relay internal. |
| **Gunakan TLS langsung** | Nyalakan hanya untuk port `465`. |
| **Username / Password SMTP** | Kosongkan keduanya bila server SMTP tidak memakai autentikasi (mis. relay internal). Untuk Gmail gunakan **App Password**, bukan password akun. |
| **Email Pengirim (From)** | Opsional. Bila kosong dipakai username SMTP, lalu `uptime-monitor@<host>`. |
| **Email Penerima (To)** | Satu atau beberapa alamat, dipisah koma. |

Password SMTP **tidak pernah dikirim balik ke browser**. Saat mengedit channel, biarkan field password kosong agar nilai lama dipertahankan, lalu gunakan tombol uji coba (ikon 🧪) untuk memverifikasi.

**Notifikasi Telegram tidak terkirim.** Di **Pengaturan → Notifikasi**, pilih tipe **Telegram** lalu isi **Bot Token** (dari [@BotFather](https://t.me/BotFather)) dan **Chat ID** tujuan (ID pengguna, grup, atau channel). Pastikan bot sudah pernah menerima pesan/kirim `/start` pada chat tersebut, dan untuk grup/channel bot harus ditambahkan sebagai anggota. Gunakan tombol uji coba (ikon 🧪) untuk memverifikasi bot token dan chat ID.

**Menu “Pengguna” di Pengaturan tidak muncul.** Menu itu hanya tampil untuk akun berperan **Super Admin**. Akun yang dibuat sebelum fitur role ada tersimpan sebagai `admin`, jadi Anda perlu menaikkannya sekali:

```bash
# Cara tercepat: naikkan role akun yang ditunjuk SEED_ADMIN_EMAIL di .env
docker compose exec backend npm run seed -- --role superadmin

# Lalu cek apakah berhasil (keluarannya menyebut role: superadmin)
docker compose logs --tail=30 backend | grep -i "role akun"
```

Kata sandi Anda tidak berubah. Langkah lengkap (termasuk cara lewat `.env`) ada di [Memberi Role Superadmin pada Akun Lama](#memberi-role-superadmin-pada-akun-lama). Jika Anda sudah punya Super Admin lain, cara termudah adalah mengubah **Peran** akun tersebut dari menu Pengguna.

**Monitor SSL berstatus `error` / “Gagal Dicek”.** Penyebab paling umum:

- **DNS gagal** — pastikan domain dapat di-resolve dari dalam container backend. Uji dengan `docker compose exec backend node -e "require('dns').lookup('example.com', console.log)"`.
- **Port tertutup atau salah** — server tidak mendengarkan TLS di port tersebut. Coba port `443` (HTTPS), `465` (SMTPS), `993` (IMAPS), `995` (POP3S), atau sesuaikan port kustom Anda.
- **Timeout terlalu ketat** — naikkan nilai **Timeout** pada monitor SSL bila server tujuan lambat.
- **Koneksi internet backend terputus** — monitor SSL memerlukan akses keluar ke domain target.

Detail pesan kegagalan ditampilkan pada halaman detail monitor SSL dan disimpan sebagai `cause` pada insiden terkait. Setelah masalah teratasi, klik **Periksa** untuk memverifikasi ulang — status akan kembali `valid` dan insiden otomatis resolve.

**Sertifikat sudah diperpanjang tetapi status masih `expired`.** Status diperbarui pada pengecekan berikutnya. Klik **Periksa** pada halaman detail untuk memperbarui segera tanpa menunggu interval.

**Menu/tab Backup tidak muncul di Pengaturan.** Tab ini hanya tampil untuk akun berperan **Super Admin**. Naikkan role akun Anda lewat cara di [Memberi Role Superadmin pada Akun Lama](#memberi-role-superadmin-pada-akun-lama). Jika tab tetap tidak muncul padahal role sudah superadmin, kemungkinan fitur dimatikan: pastikan `ENABLE_BACKUP=true` di `.env` lalu `docker compose up -d --build`.

**Gagal mendekripsi berkas backup** (“Kunci enkripsi berbeda” / berkas ditolak). Berkas backup **selalu terenkripsi** dengan kunci turunan `BACKUP_SECRET`. Penyebab paling umum:

- **`BACKUP_SECRET` berubah** sejak berkas dibuat — pulihkan nilai lama untuk membaca berkas tersebut.
- **`BACKUP_SECRET` kosong dan `JWT_REFRESH_SECRET` dirotasi** — bila `BACKUP_SECRET` kosong, kunci diturunkan dari `JWT_REFRESH_SECRET`; mengubahnya membuat berkas lama tidak terbaca. **Solusi:** set `BACKUP_SECRET` ke nilai tetap (`openssl rand -hex 32`) agar backup tidak lagi terikat pada rotasi JWT.
- **Berkas rusak/terpotong** — unduh ulang dari Sumber Asli; enkripsi GCM memverifikasi integritas sehingga berkas yang diubah sedikit pun otomatis ditolak.

> Karena itu, simpan nilai `BACKUP_SECRET` di tempat aman (mis. password manager) **bersamaan** dengan berkas backup Anda.

**Impor backup ditolak: “Berkas melebihi batas ukuran.”** Naikkan `BACKUP_MAX_IMPORT_BYTES` di `.env` **dan** `client_max_body_size` untuk blok `/api/backup/` di `frontend/nginx.conf` (keduanya harus lebih besar dari ukuran berkas), lalu `docker compose up -d --build`.

**Impor berhasil tetapi ada koleksi yang dilewati.** Koleksi yang tidak dikenali (mis. dari versi aplikasi yang berbeda) sengaja dilewati agar tidak merusak skema. Ringkasan hasil impor menampilkan jumlah dokumen dan kegagalan per-koleksi — periksa daftar tersebut.

**Impor mode “Ganti Total” menghilangkan data.** Mode *replace* memang mengosongkan koleksi bawaan aplikasi lalu mengisi ulang hanya dari isi berkas, jadi data yang tidak ada di berkas akan hilang. Selalu lakukan **Backup (Ekspor)** sebelum menjalankan mode *replace*.

## Lisensi

MIT — bebas digunakan, dimodifikasi, dan disebarkan.
