# Modul Belajar Sistem Runut (Santai & To The Point)

Panduan ringkas buat memahami seluruh cara kerja **Runut** dari ujung ke ujung — mulai dari login, token, analisis AI, edit dokumen tanpa merusak template, riwayat, sampai fungsi Docker & deploy.

---

## 0. Peta Besar Arsitektur

```
[Browser / Vue 3 (src/)]
        │  HTTP + Cookie HttpOnly + Bearer JWT
        ▼
[Backend Express (server/src/ & api/index.js di Vercel)]
   ├── Auth & Keamanan       (routes/auth.js, middleware/auth.js)
   ├── Analisis & AI         (routes/analysis.js, services/prompts/, aiProvider.js)
   ├── Revisi & Export       (routes/documents.js, docxEditor.js, pdfEditor.js, pdfToDocxNative.js)
   ├── Token & Pembayaran    (routes/tokens.js, routes/payments.js, Midtrans)
   └── Penyimpanan           (PostgreSQL/Neon + File Store OCI/R2/Postgres)
```

---

## 1. Daftar Akun, Masuk (Login), Google, OTP, & Lupa Sandi

File utama: `src/views/LoginView.vue`, `src/store/auth.js`, `src/utils/api.js`, `server/src/routes/auth.js`, `server/src/middleware/auth.js`, `server/src/services/googleAuth.js`.

### A. Alur Daftar & Verifikasi OTP
1. User isi nama, email, dan kata sandi (minimal 8 karakter).
2. Password **tidak pernah disimpan mentah**, langsung diacak pakai **`bcryptjs`** (12 rounds di production).
3. Jika SMTP email aktif (`MAIL_HOST`/`MAIL_USER`/`MAIL_PASS` via **`nodemailer`**):
   - Server buat kode OTP 6 digit acak (`crypto.randomInt`), simpan **hash HMAC-SHA256**-nya ke database (berlaku 10 menit, maks 5x salah, cooldown kirim ulang 60 detik), lalu kirim ke email.
   - User masukkan OTP → email terverifikasi → sesi langsung diterbitkan.

### B. Alur Masuk (Email/Password & Google)
- **Email & Password:** Server cek kecocokan password via `bcrypt.compare`. Kalau email tidak ada, server tetap menjalankan `bcrypt.compare` palsu (*dummy hash*) biar waktu respons sama dan hacker tidak bisa menebak email terdaftar (*anti-enumeration*).
- **Login Google:** Browser kirim Google ID Token → server memverifikasi tanda tangan digital `RS256`-nya langsung ke kunci publik resmi Google (**JWKS** di `googleAuth.js`). Kalau sebelumnya ada akun lokal yang belum diverifikasi pakai email sama, password lamanya dihapus (*anti pre-hijacking*).

### C. Cara Kerja 2 Tiket Sesi (Access Token + Refresh Token)
1. **Access Token (JWT, `jsonwebtoken`, HS256):** Dipakai di header `Authorization: Bearer ...` tiap request. Disimpan **hanya di RAM/memori browser** (`src/utils/api.js`), bukan di `localStorage`, jadi aman dari pencurian skrip (XSS).
2. **Refresh Token (48 byte acak):** Hash SHA-256-nya disimpan di database, aslinya dikirim lewat **cookie `HttpOnly` + `Secure` + `SameSite=Lax`** (`__Secure-runut_refresh`) yang tidak bisa dibaca JavaScript.
3. **Auto-Refresh:** Kalau Access Token habis (`401`), `api.js` diam-diam menukar cookie refresh untuk dapat token baru (pakai *lock* agar request paralel tidak tabrakan) lalu mengulang request aslinya.
4. **Deteksi Pencurian Token (*Reuse Detection*):** Setiap refresh token hanya sah **1 kali pakai**. Kalau token bekas dipakai lagi, server langsung mencabut **semua sesi user** dan menaikkan `token_version` agar semua perangkat otomatis logout.

### D. Lupa Kata Sandi
- `POST /api/auth/forgot-password` mengirim kode OTP (10 menit) dan tautan reset (30 menit) ke email.
- Setelah password baru disimpan, `token_version` dinaikkan dan semua sesi lama otomatis hangus.

### E. Lapisan Keamanan Tambahan (`server/src/app.js`)
- **`express-rate-limit`:** Batas 30 req / 15 menit untuk auth, 10 req / menit untuk analisis.
- **`helmet`:** Header keamanan HTTP (CSP, HSTS, anti-clickjacking).
- **CORS ketat** + `Cache-Control: no-store` untuk semua endpoint `/api`.

---

## 2. Sistem Token & Pembayaran (Midtrans)

File utama: `server/src/services/tokens.js`, `server/src/routes/tokens.js`, `server/src/routes/payments.js`, `server/src/services/payments.js`.

### A. Rumus & Paket Token
- **Analisis:** `1 token per 1.000 kata` (`Math.ceil(wordCount / 1000)`), minimal 20 kata, maksimal 200.000 karakter.
- **Unduh hasil revisi:** `1 token` per unduhan.
- **Paket (harga dikunci 100% di server, browser cuma kirim `package_id`):**
  - `hemat`: 5 token — Rp5.000
  - `populer`: 10 token — Rp9.000
  - `lebih_hemat`: 20 token — Rp16.000

### B. Alur Beli Token (Midtrans)
1. User pilih paket & metode (QRIS, VA, e-wallet, kartu) → server buat tagihan ke Midtrans dan simpan di tabel `payments` status `pending`.
2. Untuk QRIS, gambar QR di-proxy lewat backend (`GET /api/payments/:orderId/qr`).
3. Status lunas dideteksi dari **2 jalur**: **Webhook Midtrans** (`POST /api/payments/notification`) + **Polling browser** (`GET /api/payments/:orderId`).
4. **Anti-Palsu:** Webhook wajib lolos cek tanda tangan **SHA-512** (`order_id + status_code + gross_amount + Midtrans Server Key`). Kalau palsu → ditolak `403`.
5. **Anti-Dobel:** Penambahan saldo memakai `idempotency_key: "payment:<order_id>"` sehingga 1 transaksi hanya bisa menambah saldo tepat 1 kali.
6. User bisa langsung unduh **Invoice PDF** otomatis (`GET /api/payments/:orderId/invoice`).

### C. Pengaman Saldo (Buku Besar `token_transactions`)
- **Atomik:** Pemotongan saldo dikunci di database agar tidak bisa minus walau ada 2 klik bersamaan.
- **Anti-Klik Dobel:** Setiap analisis membawa `idempotency-key` unik.
- **Auto-Refund:** Jika analisis gagal/timeout sebelum dokumen tersimpan, token dikembalikan penuh otomatis (`refund:<txId>`).
- **Unduh 2-Tahap (*Reserve → Commit / Cancel*):** Token ditahan dulu saat file disiapkan; baru dipotong permanen setelah file sukses terunduh di browser (kalau batal/gagal, token langsung kembali).

---

## 3. Inti Analisis Dokumen (6 Langkah Berurutan)

File utama: `server/src/routes/analysis.js`.

### Langkah 1 — Terima & Baca Dokumen (`extractDocument`)
- **Tools:** `multer` (upload memori, maks 5 MB), cek *magic bytes* (tolak gambar/file palsu/terenkripsi), `JSZip` + `@xmldom/xmldom` untuk `.docx`, LibreOffice untuk `.doc` lama, `pdfjs-dist` untuk `.pdf`, dan **`tesseract.js` (OCR)** khusus `.pdf` hasil scan gambar.
- **Validasi:** Minimal 20 kata, maks 200.000 karakter, dan persetujuan AI (`ai_consent`) dicentang.

### Langkah 2 — Hitung & Potong Token
- Hitung `Math.ceil(words / 1000)`, cek `idempotency-key`, potong saldo secara atomik (dengan jaminan *auto-refund* jika gagal).

### Langkah 3 — Cek Otomatis Tanpa AI (JavaScript Murni + Regex + API Gratis)
1. **Statistik & Pengulangan (`stats.js`):** Regex Unicode hitung kata/kalimat/paragraf, `Map` untuk kata berulang, n-gram 2–3 kata untuk frasa berulang, dan 3 kata pertama untuk pembuka kalimat seragam. Judul/Daftar Isi/caption (`isStructuralLine`) dikecualikan.
2. **Deteksi Bahasa & 7 Profil (`writingEngine.js`, `writingProfileDetector.js`):** *Keyword scoring* menentukan `id`/`en` dan 1 dari 7 profil (`academic`, `professional`, `business`, `technical`, `marketing`, `corporate`, `general`).
3. **Validasi Sitasi (`citations.js`, `academicSources.js`):** Regex mendeteksi posisi **Daftar Pustaka** (`bibliography_start`), gaya sitasi (APA 7th / Harvard / IEEE), *cross-check* kutipan vs daftar pustaka, dan (opsional) cek DOI ke API gratis **Crossref, OpenAlex, Unpaywall, Semantic Scholar, DOAJ**.
4. **Cek Kemiripan (`similarity.js`):** Bandingkan naskah dengan file referensi user, URL di dokumen, dan sumber OpenAlex memakai **n-gram shingling + Jaccard + Containment + Cosine Overlap** (mengecualikan frasa akademik umum & kutipan langsung).

### Langkah 4 — Pecah Teks, Rakit Prompt, & Kirim ke AI
- **Chunking (`chunk.js`):** `splitForAi` memecah teks di batas paragraf/kalimat sambil menyimpan `offset` karakter aslinya.
- **Prompt Modular (`services/prompts/`):** Menggabungkan aturan dari 7 sumber open-source (`THIRD_PARTY_NOTICES.md`):
  - Universal: `anti-ai-slop` (dharmawan-id), `humanize-text` (rijans), + `semanticPreservation.js` (Runut).
  - Per profil: `research-skills` (`academic`), `plain-writing-skill` (`professional`/`business`/`corporate`), Microsoft Style Guide (`professional`/`business`/`marketing`), Google Dev Docs Style Guide (`technical`), GSA Plain Language (`corporate`/`general`).
  - Anti *prompt-injection*: teks user dibungkus `<<< ... >>>` sebagai data tidak terpercaya.
- **Kirim Paralel & Failover (`aiProvider.js`):** `mapLimit` mengirim 2–3 potongan sekaligus lewat `fetch`.
  - **Konfigurasi aktif di `server/.env`:** Siboi (`https://api.siboi.dev/v1`) dengan model **`deepseek-v4.1-flash`**.
  - **Failover otomatis:** OpenRouter model gratis (`particle-1:free`, `ernie-5.5-flash-preview:free`, `ling-3.2-flash:free`, `openrouter/free`) → Google AI Studio (`gemini-3.1-flash-lite`).

### Langkah 5 — Saring Hasil AI & Cek KBBI (100% JavaScript + Regex)
- **Anti-Halusinasi (`aiValidate.js`):** Wajib cocok 100% `chunk.slice(start, end) === issue.text` dan masuk 6 kategori resmi. Kalau meleset 1 huruf → dibuang.
- **Skor Risiko (`riskScore`):** Ubah angka (`+2`), hilangkan nama (`+2`), panjang ekstrem (`+1`). Skor `>= 2` ditandai `needs_manual_review = true`.
- **Proteksi Area:** Buang saran di Daftar Pustaka (`start >= bibliography_start`) dan baris judul/caption (`isStructuralLine`).
- **KBBI / EYD V (`kbbiChecker.js`):** Kamus lokal kata tidak baku (`analisa → analisis`, `praktek → praktik`, dll.) digabung tanpa menimpa temuan AI, lalu diurutkan (`rankIssues`) maksimal **200 isu**.

### Langkah 6 — Simpan & Tampilkan
- Simpan ke **PostgreSQL (`pg` / Neon)** di 4 tabel: `documents`, `analyses`, `issues`, `token_transactions`.
- Simpan file binary asli (`.docx`/`.pdf`) secara **immutable** lewat `fileStore.js`.
- Frontend (**Vue 3**) menampilkan halaman `/hasil/:id` dan mewarnai *highlight* sesuai `start_pos`–`end_pos` dan warna 6 kategori.

---

## 4. Revisi, Template Preservation, & Konversi (DOCX ↔ PDF)

File utama: `server/src/routes/documents.js`, `docxEditor.js`, `pdfEditor.js`, `pdfToDocxNative.js`, `docxToPdf.js`.

| Operasi | Tools | Cara Kerja Singkat |
| :--- | :--- | :--- |
| **Edit `.DOCX`** | `jszip` + `@xmldom/xmldom` | Buka ZIP `.docx` asli → ganti teks **hanya di tag `<w:t>`** dalam `word/document.xml` → margin, font, bold/italic, tabel, gambar, header/footer 100% utuh → bungkus ulang ZIP. |
| **Edit `.PDF`** | `pdfjs-dist` + `@napi-rs/canvas` + `pdf-lib` | Cari koordinat `(x, y)` teks lama → ambil warna background asli → tutup teks lama & tulis teks baru di koordinat + font sama → cek kemiripan visual sebelum vs sesudah. |
| **PDF → DOCX (Vercel)** | `pdfjs-dist` + `docx` (`pdfToDocxNative.js`) | Baca ukuran kertas, margin, paragraf, perataan, bold/italic, dan page break tiap halaman PDF → susun ulang jadi `.docx` baru sambil langsung menerapkan revisi. Gratis & langsung jalan di Vercel tanpa server tambahan. |
| **DOCX → PDF / DOC → DOCX** | LibreOffice (lokal atau `converter-service`) | Edit dulu `.docx` aslinya, lalu LibreOffice headless "mencetak" jadi `.pdf` dengan tampilan presisi. |

---

## 5. Riwayat, Bandingkan, Detail Dokumen, & Retensi Otomatis

- **Riwayat (`/riwayat`, `HistoryView.vue`):** Menampilkan daftar semua dokumen yang pernah dianalisis user (hanya milik akun sendiri — dicek `user_id` di setiap endpoint). Bisa cari, ganti judul (`renameDocument`), atau hapus permanen (`deleteDocuments`, ikut menghapus file binary aslinya).
- **Detail Dokumen (`/dokumen/:id`, `DocumentDetailView.vue`):** Melihat ringkasan, skor, metadata preservasi, dan tombol unduh ulang.
- **Bandingkan (`/bandingkan/:id`, `CompareView.vue`):** Menampilkan perbandingan teks asli vs teks setelah revisi secara berdampingan.
- **Halaman Akun (`/akun`, `AccountView.vue`):** Profil user, sisa saldo token, riwayat transaksi token & pembelian.
- **Pembersihan Otomatis 30 Hari (`server/src/services/retention.js`):** Dokumen otomatis kedaluwarsa setelah 30 hari dan dibersihkan beserta file aslinya agar penyimpanan tetap hemat.

---

## 6. Infrastruktur, Env, OCI, OCR, & Fungsi Docker

### Jangan Sampai Ketukar (Istilah yang Mirip)
- **OCI (Oracle Cloud Infrastructure Object Storage):** **Gudang file di cloud** (kuota gratis 20 GB) untuk menyimpan file asli `.docx`/`.pdf` supaya tidak hilang dan tidak memenuhi database. Pilihan alternatif di `fileStore.js`: **PostgreSQL** (default di Vercel, batas aman 700 MB) atau **Cloudflare R2**.
- **OCR Tesseract (`tesseract.js`):** **Mesin pembaca huruf di dalam gambar** untuk mengubah PDF hasil scan/foto menjadi teks biasa (pakai kamus `ind.traineddata` & `eng.traineddata`).

### Fungsi Docker di Proyek Ini (`converter-service/`)
- **Apa itu Docker?** Bayangkan Docker seperti **kotak kontainer siap pakai** yang sudah membungkus sistem operasi kecil + semua software yang dibutuhkan aplikasi di dalamnya.
- **Kenapa ada `converter-service/Dockerfile`?**
  - Vercel (tempat web utama jalan) cuma bisa menjalankan Node.js ringan — tidak bisa install **Python (`pdf2docx`)** dan **LibreOffice**.
  - Dengan Docker, kita membungkus **Python 3.11 + `pdf2docx` + LibreOffice + FastAPI** ke dalam 1 paket kontainer (`converter-service/`).
  - Hasilnya **portabel**: suatu saat kamu punya VPS sendiri atau server Docker gratisan/berbayar mana pun, tinggal jalankan 1 perintah `docker build` & `docker run`, lalu isi `CONVERTER_SERVICE_URL` + `CONVERTER_SERVICE_SECRET` di Vercel — tanpa perlu install manual satu-satu di server.

### Di Mana Semua Rahasia & Pengaturan Disimpan?
- **Lokal (komputer ini):** di `server/.env` (masuk `.gitignore`, tidak ikut ke GitHub).
- **Web Live (Production):** di **Dashboard Vercel → Project → Settings → Environment Variables** (mis. `DATABASE_URL`, `JWT_ACCESS_SECRET`, `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`, `MIDTRANS_SERVER_KEY`, `GOOGLE_CLIENT_ID`, `MAIL_*`).
- **Cache dev lokal:** folder `server/.data/uploads/` hanya dipakai saat mode development lokal (diabaikan Git dan tidak dipakai di Vercel production).
