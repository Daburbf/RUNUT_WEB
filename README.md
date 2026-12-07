---
title: RUNUT
emoji: 📝
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 8080
pinned: false
---

<a id="readme-top"></a>

<div align="center">
  <img src="public/images/logo.svg" alt="Logo Runut" width="80" height="80" />

  <h1>Runut</h1>

  <p>
    <strong>Platform analisis dan penyuntingan pola tulisan berbahasa Indonesia berbasis sistem token.</strong><br />
    Tempel teks atau unggah DOCX/PDF, cek estimasi kata &amp; biaya token, tinjau temuan beserta saran perbaikan, lalu unduh hasilnya tanpa merusak tata letak dokumen asli.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Vue-3.4-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3" />
    <img src="https://img.shields.io/badge/Vite-5-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 20+" />
    <img src="https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white" alt="Express 4" />
    <img src="https://img.shields.io/badge/PostgreSQL-pg-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready" />
  </p>

  <p>
    <a href="#memulai">Memulai</a>
    ·
    <a href="#arsitektur-sistem">Arsitektur</a>
    ·
    <a href="#referensi-api">API</a>
    ·
    <a href="docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md">Deployment</a>
    ·
    <a href="docs/SECURITY_AUDIT_REPORT.md">Keamanan</a>
    ·
    <a href="docs/testing/RUNUT_TESTING_REPORT.md">Laporan Pengujian</a>
  </p>
</div>

---

<details>
  <summary><strong>Daftar Isi</strong></summary>

1. [Tentang Runut](#tentang-runut)
2. [Fitur Utama](#fitur-utama)
3. [Arsitektur Sistem](#arsitektur-sistem)
4. [Sistem Token & Tarif](#sistem-token--tarif)
5. [Teknologi yang Digunakan](#teknologi-yang-digunakan)
6. [Struktur Proyek](#struktur-proyek)
7. [Memulai](#memulai)
8. [Skema Database](#skema-database)
9. [Referensi API](#referensi-api)
10. [Alur Pembayaran Midtrans](#alur-pembayaran-midtrans)
11. [Pengujian](#pengujian)
12. [Keamanan & Privasi](#keamanan--privasi)
13. [Dokumentasi Terkait](#dokumentasi-terkait)

</details>

---

## Tentang Runut

**Runut** dirancang untuk mendeteksi dan memperbaiki **kebiasaan menulis** yang membuat naskah berbahasa Indonesia terasa kaku, berulang, atau generik — bukan sekadar pemeriksa ejaan biasa.

Enam kategori analisis yang diperiksa secara menyeluruh:

| # | Kategori | Kode | Fokus Pemeriksaan |
|---|---|---|---|
| 01 | **Pengulangan Kata** | `repetition` | Pengulangan diksi atau frasa berdekatan yang mengurangi keragaman bahasa |
| 02 | **Pola Kalimat** | `sentence_pattern` | Ritme dan konstruksi kalimat monoton yang mudah terdeteksi sebagai pola generik |
| 03 | **Struktur Seragam** | `uniform_structure` | Susunan paragraf atau panjang kalimat yang terlalu seragam |
| 04 | **Transisi** | `transition` | Penghubung antarkalimat/antarparagraf yang kaku atau tidak mulus |
| 05 | **Ejaan & Formalitas** | `formality` | Kesesuaian kaidah KBBI, ejaan baku, dan tingkat formalitas naskah |
| 06 | **Konsistensi Gaya** | `style_consistency` | Keselarasan sudut pandang, istilah, dan nada tulisan dari awal hingga akhir |

Setiap analisis menggunakan **saldo token** sesuai panjang teks. Tidak ada langganan bulanan dan tidak ada hasil yang dikunci: seluruh temuan, penjelasan, saran perbaikan, perbandingan teks (*diff*), serta ekspor dokumen terbuka penuh di setiap analisis.

---

## Fitur Utama

- **Analisis Mendalam & Skor Deterministik** — Menampilkan persentase **Similarity %** dan **Penggunaan AI %** yang dihitung deterministik di sisi server, dilengkapi penyorotan warna per kategori yang selaras dengan kartu temuan.
- **Preservasi Template Dokumen Asli** — Mendukung unggahan `.txt`, `.docx`, dan `.pdf` (termasuk PDF hasil pindai melalui OCR `tesseract.js` + `pdfjs-dist`) serta ekspor hasil revisi ke **DOCX**, **PDF**, dan **TXT** dengan menjaga tata letak dokumen asli (*Strict Template Preservation*).
- **Laporan Analisis Beranotasi** — Ekspor laporan lengkap berbentuk PDF dan DOCX yang memuat ringkasan metrik, temuan, dan saran perbaikan.
- **Multi-Model AI Failover** — Mendukung orkestrasi penyedia AI (OpenRouter, Google Gemini, dan endpoint kompatibel OpenAI) dengan mekanisme *failover* otomatis dan pemantauan kuota.
- **Autentikasi Lengkap** — Registrasi & masuk via Email/Password, verifikasi OTP & reset kata sandi melalui SMTP, serta **Google Sign-In (OAuth 2.0)**.
- **Pembayaran Token Otomatis** — Terintegrasi penuh dengan **Midtrans Core API & Snap** (QRIS, Virtual Account, GoPay, ShopeePay, Kartu Kredit/Debit, Alfamart, Indomaret) beserta unduhan faktur PDF.

---

## Arsitektur Sistem

```mermaid
flowchart LR
    User["Browser / Pengguna"] --> FE["Frontend\nVue 3 + Vite + Tailwind"]
    FE -->|"/api/* (REST + Cookie)"| API["Backend API\nNode.js + Express"]
    API --> PG[("PostgreSQL\nUsers, Ledger, Docs")]
    API --> OBJ[("Object Storage\nOCI / R2 / Local")]
    API --> AI["AI Model Registry\nOpenRouter / Gemini"]
    API --> DOC["Document Engine\nMammoth, PDF.js, OCR, LibreOffice"]
    API <--> MID["Midtrans\nCore API / Snap / Webhook"]
    API --> MAIL["SMTP / Google OAuth"]
```

---

## Sistem Token & Tarif

Pengguna baru mendapatkan saldo awal **0 token**. Biaya analisis dihitung secara progresif di backend (`server/src/services/tokens.js`) berdasarkan jumlah kata aktual (termasuk hasil ekstraksi DOCX/PDF):

```js
cost = Math.ceil(wordCount / 1000)
```

| Jumlah Kata | Biaya Token |
|---|---|
| `< 20` kata | Tidak dapat dianalisis (`0` token dipotong) |
| `20 – 1.000` kata | **1 token** |
| `1.001 – 2.000` kata | **2 token** |
| `2.001 – 3.000` kata | **3 token** |
| `3.001 – 4.000` kata | **4 token** |
| Setiap tambahan maks. `1.000` kata | **+1 token** *(mis. 7.200 kata = 8 token)* |

### Paket Pembelian Token (`/#/token`)

| Paket | ID | Jumlah Token | Harga Total | Harga per Token |
|---|---|---|---|---|
| **Hemat** | `hemat` | 5 Token | Rp5.000 | Rp1.000 / token |
| **Populer** ⭐ | `populer` | 10 Token | Rp9.000 | Rp900 / token |
| **Lebih Hemat** | `lebih_hemat` | 20 Token | Rp16.000 | Rp800 / token |

### Ketentuan Pemotongan & Refund
- Mengetik teks, mengunggah berkas, atau memeriksa estimasi (`POST /api/analysis/estimate`) **tidak** mengurangi saldo token.
- Pemotongan saldo dilakukan secara **atomik** saat `POST /api/analysis` dipanggil setelah validasi teks, batas ukuran (maks. `200.000` karakter / `5 MB`), dan persetujuan AI (`ai_consent: true`) terpenuhi.
- Jika saldo tidak mencukupi, server mengembalikan `HTTP 402 INSUFFICIENT_TOKENS` tanpa memanggil AI, dan draf tulisan pengguna tetap tersimpan.
- Jika seluruh provider AI gagal memproses permintaan, token yang terpotong **dikembalikan otomatis (*refund*)** dan dicatat di ledger `token_transactions`.

---

## Teknologi yang Digunakan

| Lapisan | Teknologi |
|---|---|
| **Frontend** | Vue 3, Vite 5, Vue Router (hash history), Tailwind CSS 3, Font Awesome |
| **Backend** | Node.js 20+ (engine 24.x), Express 4, Multer, Helmet, `express-rate-limit` |
| **Autentikasi** | `bcryptjs`, JWT Access Token (memori browser), HttpOnly Rotating Refresh Cookie, Google Identity Services (OAuth 2.0), Nodemailer (SMTP) |
| **AI & Analisis** | OpenRouter / Google Gemini / OpenAI-compatible API (`server/src/services/aiProvider.js`, `aiModelRegistry.js`) |
| **Pemrosesan Dokumen** | `mammoth`, `jszip`, `@xmldom/xmldom`, `pdfjs-dist`, `tesseract.js` (OCR), `docx`, `pdf-lib`, LibreOffice headless |
| **Database & Storage** | PostgreSQL (`pg`) untuk produksi; `.data/runut-storage.json` untuk pengembangan lokal; Oracle Cloud Object Storage (OCI) / Cloudflare R2 untuk berkas dokumen |
| **Pembayaran** | Midtrans Core API & Snap (`server/src/services/payments.js`) |
| **Deployment** | Docker & Docker Compose, Cloudflare Pages + Pages Functions, Render, Vercel, Hugging Face Spaces |

---

## Struktur Proyek

```text
.
├── api/                    # Serverless entrypoints (Vercel)
├── deploy/                 # Konfigurasi deployment tambahan
├── docs/                   # Laporan audit keamanan, pengujian, deployment & modul belajar
├── functions/              # Cloudflare Pages Functions proxy (/api/*)
├── public/                 # Aset statis (logo, _redirects)
├── server/                 # Backend Express API
│   ├── src/
│   │   ├── middleware/     # Auth JWT & error handler
│   │   ├── repositories/   # Adapter PostgreSQL, migrasi otomatis & fallback lokal
│   │   ├── routes/         # auth, tokens, analysis, documents, payments
│   │   └── services/       # AI registry, template preservation, OCR, reports, Midtrans
│   ├── test/               # 39 suite pengujian unit & integrasi (node:test + supertest)
│   └── .env.example        # Template lengkap variabel lingkungan backend
├── src/                    # Frontend Vue 3
│   ├── components/         # Komponen UI reusable
│   ├── router/             # Konfigurasi rute SPA
│   ├── store/              # State management (auth, analysis, documents)
│   ├── utils/              # API client & definisi kategori analisis
│   └── views/              # Halaman aplikasi (Landing, Analyze, Result, Compare, Token, Account, dll.)
├── Dockerfile              # Build multi-stage produksi (frontend + backend single-service)
├── docker-compose.yml      # Orkestrasi lokal dengan PostgreSQL
└── render.yaml             # Blueprint deployment Render
```

---

## Memulai

### Prasyarat
- **Node.js 20+** (disarankan Node.js 24 LTS) dan **npm**
- **PostgreSQL 15+** *(wajib di produksi; opsional di pengembangan lokal karena tersedia penyimpanan berkas otomatis)*
- **LibreOffice** *(opsional, untuk konversi DOCX ↔ PDF secara native)*

### 1. Instalasi Dependensi

```bash
# Clone repositori
git clone https://github.com/Daburbf/RUNUT_WEB.git
cd RUNUT_WEB

# Instal dependensi frontend (root)
npm install

# Instal dependensi backend & salin template konfigurasi
cd server
npm install
cp .env.example .env
```

> **Windows (PowerShell):** ganti `cp .env.example .env` dengan `Copy-Item .env.example .env`.

### 2. Konfigurasi `server/.env`

Konfigurasi minimal untuk pengembangan lokal (lihat [`server/.env.example`](server/.env.example) untuk daftar variabel lengkap termasuk OCI/R2, OCR, SMTP, dan Google OAuth):

```env
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

# Opsional di development (kosongkan untuk memakai .data/runut-storage.json)
# Wajib di production:
DATABASE_URL=postgres://postgres:rahasia@localhost:5432/runut

JWT_ACCESS_SECRET=<string-acak-minimal-32-karakter>
JWT_ACCESS_TTL=1h
REFRESH_TOKEN_DAYS=30

# AI Provider (OpenRouter / Google Gemini)
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=<kunci-api-openrouter>
GEMINI_API_KEY=<kunci-api-gemini>
AI_TIMEOUT_MS=90000

# Midtrans Payment Gateway
MIDTRANS_SERVER_KEY=SB-Mid-server-...
MIDTRANS_CLIENT_KEY=SB-Mid-client-...
MIDTRANS_IS_PRODUCTION=false
MIDTRANS_QRIS_ACQUIRER=gopay
PAYMENT_EXPIRY_HOURS=24
```

### 3. Menjalankan Secara Lokal

Jalankan backend dan frontend di dua terminal terpisah:

```bash
# Terminal 1 — Backend API (http://localhost:3000)
cd server
npm run dev

# Terminal 2 — Frontend Vite (http://localhost:5173)
npm run dev
```

### 4. Menjalankan dengan Docker

```bash
docker compose up --build
```

---

## Skema Database

Skema dibuat dan dimigrasikan secara otomatis (`CREATE TABLE IF NOT EXISTS` & `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) saat server terhubung ke PostgreSQL (`server/src/repositories/postgres.js`):

| Tabel | Deskripsi |
|---|---|
| `users` | Data akun, hash sandi, `token_balance` (default `0`), dan token reset sandi |
| `token_transactions` | Ledger mutasi token (`purchase`, `usage`, `refund`), `balance_after`, dan `idempotency_key` |
| `payments` | Pesanan pembayaran Midtrans (`order_id`, paket, metode, nominal, status, instruksi JSONB) |
| `documents` | Naskah asli & revisi, jumlah kata, biaya token, nama berkas, status, dan masa retensi |
| `analysis_results` | Hasil analisis, statistik deterministik (`stats` JSONB), metadata provider & latensi AI |
| `issues` | Daftar temuan per kategori, rentang posisi, penjelasan, saran, dan status keputusan |
| `refresh_tokens` | Hash refresh token aktif, `user_agent`, kedaluwarsa, dan status pencabutan |

---

## Referensi API

### Sistem & Autentikasi
| Metode & Path | Auth | Deskripsi |
|---|---|---|
| `GET /api/health` | Publik | Status penyimpanan, konfigurasi AI, paket token, dan batas sistem |
| `POST /api/auth/register` | Publik | Registrasi akun baru (saldo awal 0 token) |
| `POST /api/auth/login` | Publik | Masuk dan menerbitkan access token + HttpOnly refresh cookie |
| `POST /api/auth/refresh` | Cookie | Rotasi refresh token dan pemulihan sesi |
| `POST /api/auth/logout` | Publik | Mencabut sesi refresh token |
| `GET /api/auth/me` | Bearer | Profil pengguna beserta `token_balance`, `total_purchased`, dan `total_used` |

### Token, Analisis & Dokumen
| Metode & Path | Auth | Deskripsi |
|---|---|---|
| `GET /api/tokens` | Bearer | Ringkasan saldo token, total dibeli/dipakai, paket, dan tarif |
| `GET /api/tokens/transactions` | Bearer | Riwayat mutasi ledger token (`purchase`, `usage`, `refund`) |
| `GET /api/tokens/packages` | Publik | Daftar paket token dan ketentuan perhitungan biaya |
| `POST /api/analysis/estimate` | Bearer | Ekstraksi teks (TXT/DOCX/PDF), hitung kata, dan estimasi biaya tanpa memotong saldo |
| `POST /api/analysis` | Bearer | Validasi teks, potong token atomik, jalankan analisis AI, dan refund otomatis jika gagal |
| `GET /api/documents` | Bearer | Riwayat dokumen pengguna (mendukung `?q=` dan `?status=`) |
| `GET /api/documents/:id` | Bearer | Detail dokumen, hasil analisis, dan seluruh daftar temuan |
| `PATCH /api/documents/:id/issues` | Bearer | Menerapkan atau menolak saran perbaikan (`decisions` atau `accept_all: true`) |
| `POST /api/documents/:id/restore` | Bearer | Memulihkan teks asli dan mereset status keputusan saran |
| `GET /api/documents/:id/download` | Bearer | Mengunduh hasil revisi atau laporan beranotasi (`pdf`, `docx`, `txt`) |

### Pembayaran Midtrans
| Metode & Path | Auth | Deskripsi |
|---|---|---|
| `GET /api/payments` | Bearer | Katalog paket token, metode pembayaran Midtrans, dan riwayat pesanan |
| `POST /api/payments` | Bearer | Membuat pesanan pembelian token (`{ package_id, method }`) |
| `GET /api/payments/:orderId` | Bearer | Memeriksa status pembayaran terbaru ke Midtrans |
| `GET /api/payments/:orderId/qr` | Bearer | Proxy gambar QRIS asli dari Midtrans |
| `GET /api/payments/:orderId/invoice` | Bearer | Mengunduh bukti pembayaran / faktur PDF |
| `POST /api/payments/notify` | Webhook | Webhook notifikasi Midtrans (verifikasi SHA-512 & idempoten) |

---

## Alur Pembayaran Midtrans

1. Pengguna memilih paket (`hemat`, `populer`, atau `lebih_hemat`) dan metode pembayaran (QRIS, VA BCA/BNI/BRI/Permata, GoPay, ShopeePay, Kartu Kredit/Debit, Alfamart, Indomaret).
2. Frontend mengirim `POST /api/payments` dengan `{ package_id, method }`. Nominal Rupiah dan jumlah token ditentukan **sepenuhnya di backend** dari `TOKEN_PACKAGES`.
3. Backend memanggil Midtrans Core API (`/v2/charge`) atau Snap (`/snap/v1/transactions`) dan menyimpan pesanan berstatus `pending`.
4. Saat pembayaran lunas (`settlement` / `capture`) melalui webhook `POST /api/payments/notify` (dengan verifikasi tanda tangan `SHA512(order_id + status_code + gross_amount + serverKey)` serta kecocokan nominal) atau pengecekan `GET /api/payments/:orderId`, fungsi `markPaidIfPending` memastikan transisi status bersifat **idempoten** sehingga token hanya ditambahkan satu kali ke saldo pengguna dan tercatat di `token_transactions`.

---

## Pengujian

Repositori ini dilengkapi **39 suite pengujian** backend (unit, integrasi API, keamanan, pembayaran, dan preservasi dokumen):

```bash
# Jalankan seluruh pengujian backend
cd server
npm test

# Verifikasi build produksi frontend
cd ..
npm run build
```

Untuk menguji adapter PostgreSQL secara langsung:

```powershell
$env:RUNUT_TEST_DATABASE_URL='postgres://postgres:sandi@localhost:5432/runut'; npm test
```

---

## Keamanan & Privasi

- **Autentikasi Ketat** — Seluruh endpoint sensitif dilindungi `requireAuth` dengan JWT berumur pendek di memori dan refresh cookie `HttpOnly` berotasi.
- **Isolasi Data Pengguna** — Pengguna tidak dapat membaca atau memodifikasi dokumen, saldo, mutasi token, maupun pembayaran milik akun lain (`403 Forbidden`).
- **Proteksi Saldo Token** — Kolom `token_balance` tidak pernah dapat diubah dari permintaan klien (`users.update` memakai daftar putih kolom).
- **Operasi Atomik & Idempoten** — Pemotongan, pengembalian (*refund*), dan pengkreditan token menggunakan kunci idempotensi sehingga permintaan bersamaan tidak pernah menghasilkan saldo negatif atau pemotongan ganda.
- **Fail-Closed di Produksi** — Pada `NODE_ENV=production`, server wajib terhubung ke PostgreSQL (`DATABASE_URL`) dan menolak jatuh diam-diam ke penyimpanan lokal.

---

## Dokumentasi Terkait

- [Checklist Deployment Produksi](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md)
- [Laporan Audit Keamanan](docs/SECURITY_AUDIT_REPORT.md)
- [Checklist Hardening Keamanan](docs/SECURITY_HARDENING_CHECKLIST.md)
- [Laporan Pengujian Sistem](docs/testing/RUNUT_TESTING_REPORT.md)
- [Rencana Respons Insiden](docs/INCIDENT_RESPONSE_PLAN.md)
- [Batasan yang Diketahui](docs/KNOWN_LIMITATIONS.md)
- [Pemberitahuan Pihak Ketiga](THIRD_PARTY_NOTICES.md)

---

<div align="center">
  <sub>Dibuat untuk membantu penulis Indonesia menghasilkan naskah yang lebih jernih, alami, dan terstruktur.</sub><br />
  <a href="#readme-top">↑ Kembali ke atas</a>
</div>
