# Modul Belajar Lengkap: Konsep & Alur Fitur Analisis RUNUT

Panduan ini menjelaskan **secara menyeluruh, runtut, dan mudah dipahami** bagaimana fitur **Analisis RUNUT** bekerja dari awal sampai akhir — mulai dari saat dokumen diunggah/ditempel, dipratinjau, dianalisis secara deterministik & AI, disorot pada teks maupun template PDF/DOCX, diterapkan revisinya hingga skor similarity turun maksimal, sampai diunduh sebagai **Dokumen Revisi** maupun **Laporan Analisis ber-Logo & QR Sertifikat**.

---

## 1. Konsep Inti: Kenapa Analisis RUNUT Menggunakan Pendekatan *Hybrid*?

RUNUT **tidak** menyerahkan seluruh pemeriksaan hanya kepada AI (LLM), karena AI bisa berhalusinasi posisi teks, salah menghitung kata, atau mengarang skor. Sebagai gantinya, RUNUT menggabungkan **dua mesin** secara berurutan:

1. **Mesin Deterministik (JavaScript Murni + Regex + Algoritma Teks + API Publik Gratis)**
   - Tugasnya mengerjakan semua hal yang harus **pasti, konsisten, dan bisa dibuktikan secara matematis**: hitung kata, cek bahasa, deteksi struktur judul/caption, cek pengulangan kata/frasa/pembuka kalimat, validasi sitasi & daftar pustaka, deteksi kemiripan (*similarity*) internal & eksternal, pemeriksaan ejaan baku **KBBI / EYD V**, serta perhitungan skor sebelum & sesudah revisi.
2. **Mesin AI / LLM (Model Gratis dengan Failover Otomatis)**
   - Tugasnya mengerjakan hal yang butuh **pemahaman konteks & bahasa manusia**: memperbaiki kekakuan kalimat, menghilangkan klise khas tulisan AI (*anti-AI-slop*), memperbaiki transisi antar kalimat, serta melakukan **parafrase struktural mendalam** pada bagian yang berulang atau terindikasi kemiripan tinggi agar makna tetap utuh.

### Peta Alur Lengkap Analisis (End-to-End)

```
[1. INPUT & PRATINJAU DI BROWSER (Vue 3)]
   Tempel teks / Unggah .TXT, .DOC, .DOCX, .PDF (maks 5 MB)
   ├── Pratinjau Template Asli di Browser (pdfjs-dist untuk PDF, docx-preview untuk DOCX)
   └── Estimasi Gratis (POST /api/analysis/estimate) → hitung kata, token, & cek bahasa
                                    │
                                    ▼
[2. VALIDASI & KEAMANAN TOKEN (server/src/routes/analysis.js)]
   ├── Ekstraksi teks + cek magic bytes keamanan file (+ OCR tesseract.js bila PDF scan)
   ├── Cek syarat: >= 20 kata, <= 200.000 karakter, persetujuan AI (ai_consent)
   ├── Kebijakan Bahasa Indonesia 3-Zona (languagePolicy.js) — blokir full Inggris sebelum potong token
   └── Potong token atomik (1 token / 1.000 kata) + idempotency-key + jaminan auto-refund jika gagal
                                    │
                                    ▼
[3. PIPELINE DETERMINISTIK (TANPA AI — CEPAT & OBJEKTIF)]
   ├── 3A. Statistik & skor dasar (stats.js)
   ├── 3B. Deteksi otomatis 1 dari 7 profil tulisan (writingProfileDetector.js)
   ├── 3C. Validasi sitasi, kutipan langsung, & Daftar Pustaka (citations.js + academicSources.js)
   └── 3D. Deteksi Similarity multi-sumber paralel (similarity.js + OpenAlex + Semantic Scholar + Crossref)
                                    │
                                    ▼
[4. PIPELINE AI PENYUNTINGAN & PARAFRASE (aiProvider.js)]
   ├── Pemecahan teks per potongan ber-offset (chunk.js)
   ├── Perakitan bukti deterministik (buildEvidenceBrief) + Prompt Modular (services/prompts/)
   └── Kirim paralel (mapLimit) ke provider AI gratis dengan failover otomatis
                                    │
                                    ▼
[5. SARING, KALIBRASI, KBBI, & PERINGKAT]
   ├── Kalibrasi posisi verbatim (calibrateIssues) + validasi anti-halusinasi (aiValidate.js)
   ├── Penilaian risiko (riskScore → needs_manual_review)
   ├── Proteksi area terlarang (Daftar Pustaka, kutipan langsung, paragraf Inggris, judul/caption)
   ├── Gabung temuan ejaan baku KBBI/EYD V lokal (kbbiChecker.js)
   └── Urutkan berdasarkan bukti (rankIssues, maks 200 temuan)
                                    │
                                    ▼
[6. SIMPAN & TAMPILKAN HASIL INTERAKTIF (ResultView.vue)]
   ├── Simpan ke PostgreSQL (documents, analysis_results, issues) + file biner asli (immutable)
   ├── 7 Warna Laporan Analisis di Sorotan Teks DAN langsung di atas Template PDF / DOCX
   └── Terapkan Revisi (per kartu / Terapkan Semua / Cek Manual) → skor similarity turun maksimal
                                    │
                                    ▼
[7. EKSPOR HASIL (1 Token per Unduhan)]
   ├── Dokumen Revisi (.DOCX / .PDF / .TXT) → template asli utuh, 100% tanpa watermark RUNUT
   └── Laporan Analisis (.PDF / .DOCX) → Logo RUNUT + Sertifikat + QR Code Verifikasi Publik (/verifikasi)
```

---

## 2. Tahap 1 — Input, Pratinjau Template Asli, & Ekstraksi Dokumen

**File terkait:**
- Frontend: `src/views/AnalyzeView.vue`, `src/components/DocumentPreview.vue`, `src/store/analysis.js`, `src/assets/main.css`
- Backend: `server/src/routes/analysis.js` (`extractDocument`, `estimateAnalysis`), `server/src/services/docxEditor.js`, `server/src/services/pdfEditor.js`, `server/src/services/docxToPdf.js`, `server/src/services/ocr.js`

### A. Yang Terjadi Saat User Mengunggah File di Browser
1. **Validasi awal di browser:** Cek ukuran file maksimal **5 MB**, tolak file gambar/screenshot (`.jpg`, `.png`, `.webp`, dll.), dan terima hanya `.txt`, `.doc`, `.docx`, `.pdf`.
2. **Pratinjau Template Asli Gratis (Client-Side):**
   - Begitu file `.pdf` atau `.docx` dipilih, RUNUT otomatis membuka tab **Pratinjau Dokumen** menggunakan `DocumentPreview.vue`:
     - **`.PDF`** dirender halaman demi halaman ke `<canvas>` resolusi tinggi memakai **`pdfjs-dist`** (Apache 2.0, Mozilla) dengan *worker* lokal hasil bundle Vite.
     - **`.DOCX`** dirender menjadi halaman kertas A4 lengkap dengan logo, margin, rata tengah, font, header/footer, dan tabel memakai **`docx-preview`** + **`jszip`** (MIT).
   - Kertas pratinjau memakai kelas `.runut-paper-sheet` yang dilindungi di `main.css` agar **tetap putih bersih dengan tinta hitam** walau user menyalakan mode gelap (*dark mode*).
   - User tetap bisa berpindah ke **Mode Teks** (`<textarea>`) kapan saja, dan bisa memperbesar/memperkecil tampilan (*zoom* 55%–160%).
3. **Persistensi Draf & File:**
   - Teks & judul draf disimpan di `sessionStorage`, sedangkan file biner `.docx`/`.pdf` disimpan di **`IndexedDB`** (`src/store/analysis.js`). Jadi kalau saldo token kurang dan user pindah ke halaman `/token` lalu kembali ke `/analisis`, file tidak hilang. Jika teks sempat kosong saat file dipulihkan, RUNUT otomatis mengekstrak ulang teksnya.
4. **Estimasi Pra-Analisis Gratis (`POST /api/analysis/estimate`):**
   - Browser mengirim file ke server untuk mengekstrak teks, menghitung jumlah kata, memperkirakan biaya token, dan mengecek bahasa **tanpa memotong saldo token**.

### B. Yang Terjadi Saat Backend Mengekstrak File (`extractDocument`)
1. **Upload aman:** File diterima di RAM via **`multer`** (`memoryStorage`, maks 5 MB), tidak langsung ditulis sembarangan ke disk.
2. **Cek *Magic Bytes* & Keamanan File:**
   - Menolak file gambar yang menyamar jadi dokumen.
   - Untuk `.docx`: cek header ZIP (`PK`), tolak file terenkripsi kata sandi (OLE2), tolak ZIP bomb, path traversal, XXE (`DOCTYPE`/`ENTITY`), makro VBA (`vbaProject.bin`), dan relasi eksternal berbahaya.
   - Untuk `.pdf`: cek header `%PDF-`, tolak PDF berisi skrip `/JavaScript`, aksi `/Launch`, atau jumlah halaman melebihi batas aman (`MAX_PDF_PAGES = 200`).
3. **Ekstraksi Teks per Format:**
   - **`.TXT`**: dibaca UTF-8 (menolak data biner `0x00`).
   - **`.DOCX`**: dibaca strukturnya lewat `inspectDocx()` (`JSZip` + `@xmldom/xmldom`), dengan fallback **`mammoth`** jika struktur XML tidak standar.
   - **`.DOC` (Word lama)**: dikonversi dulu ke `.docx` lewat **LibreOffice** (`convertDocBufferToDocx`).
   - **`.PDF`**: diekstrak lewat `inspectPdf()` (`pdfjs-dist` + `pdf-lib`). Jika PDF terdeteksi sebagai **hasil pindai/scan gambar** dan teks aslinya minim, pipeline OCR otomatis dijalankan memakai **`tesseract.js`** (`ind+eng`) di `ocr.js`.

---

## 3. Tahap 2 — Kebijakan Bahasa 3-Zona & Pengamanan Token

**File terkait:** `server/src/services/languagePolicy.js`, `server/src/services/tokens.js`, `server/src/routes/analysis.js`

### A. Validasi Pra-Pemotongan Token
Sebelum 1 token pun dipotong, server memeriksa:
1. Teks tidak kosong dan minimal **20 kata** (`MIN_ANALYSIS_WORDS`).
2. Panjang teks maksimal **200.000 karakter** (`AI_MAX_CHARS`).
3. User sudah mencentang persetujuan pengiriman teks ke layanan AI (`ai_consent = true`).

### B. Kebijakan Bahasa Indonesia 3-Zona (`evaluateDocumentLanguagePolicy`)
RUNUT difokuskan untuk naskah berbahasa Indonesia, tetapi tetap ramah terhadap karya ilmiah yang punya *Abstract* atau istilah bahasa Inggris:
- **Zona 1 — Dominan Indonesia:** Langsung diproses penuh.
- **Zona 2 — Indonesia dengan Sebagian Inggris:** Tetap diperbolehkan! Paragraf berbahasa Inggris utuh (misalnya *Abstract* atau kutipan blok asing) dicatat rentang karakternya (`english_paragraph_ranges`) dan **otomatis dilindungi dari suntingan** agar analisis tetap fokus pada bagian Bahasa Indonesia.
- **Zona 3 — Penuh/Dominan Inggris atau Aksara Non-Latin:** Ditolak dengan kode `422 UNSUPPORTED_LANGUAGE` **sebelum token dipotong**.

### C. Perhitungan & Pengamanan Saldo Token
- **Rumus biaya analisis:** `Math.ceil(jumlah_kata / 1000)` token (contoh: 1–1.000 kata = 1 token; 1.001–2.000 kata = 2 token).
- **Pemotongan Atomik:** Saldo dicek dan dipotong dalam satu transaksi database (`token_transactions`) sehingga tidak mungkin minus meski ada 2 klik bersamaan.
- **Anti-Klik Dobel (*Idempotency*):** Setiap klik "Mulai Analisis" membawa `idempotency-key` unik. Jika request terkirim dua kali karena jaringan putus-sambung, server mengembalikan hasil analisis yang sama tanpa memotong token kedua kalinya.
- **Jaminan *Auto-Refund*:** Server memasang batas waktu keras (*hard deadline*, 265 detik di Vercel). Jika seluruh provider AI gagal atau timeout sebelum dokumen tersimpan, token **langsung dikembalikan penuh** ke saldo user.

---

## 4. Tahap 3 — Mesin Analisis Deterministik (Tanpa AI)

Semua proses di tahap ini berjalan di server menggunakan **JavaScript murni + algoritma teks + API akademik publik gratis** — cepat, transparan, dan 100% gratis.

### 3A. Statistik Teks & Skor Dasar (`server/src/services/stats.js`)
1. **Filter Baris Struktural (`isStructuralLine`):**
   - Baris seperti `BAB I PENDAHULUAN`, `1.2 Rumusan Masalah`, `Tabel 2.1 ...`, `Gambar 3 ...`, entri Daftar Isi (`.... 12`), dan metadata halaman sampul (`Kode Mata Kuliah`, `Disusun oleh`, `Dosen Pengampu`) **dikeluarkan dari hitungan pengulangan**, karena wajar muncul di dokumen resmi. URL dan alamat email juga disaring.
2. **Metrik yang Dihitung (`computeStats`):**
   - `word_count`, `unique_word_count`, `char_count`, `paragraph_count`, `sentence_count`.
   - `avg_sentence_length` & `sentence_length_variation` (simpangan baku panjang kalimat).
   - `top_words` (frekuensi kata >2 huruf, menandai kata umum seperti `yang`, `dan`, `dengan`).
   - `top_phrases` (frasa berulang 2 kata & 3 kata).
   - `repeated_openings` (pembuka kalimat 3 kata pertama yang muncul berulang).
3. **Dua Skor Awal (`computeScores`, skala 0–100%):**
   - **Skor Similarity Internal:** Gabungan bobot `50% repeat_content` + `30% repeat_phrase` + `20% repeat_opening`.
   - **Skor Indikator Gaya AI:** Gabungan bobot `35% sentence_uniformity` (keseragaman panjang kalimat) + `25% repeat_opening` + `20% repeat_phrase` + `20% no_short_sentence` (ketiadaan kalimat pendek). *Catatan: ini hanya indikator pola gaya tulisan, bukan bukti pasti penulisan AI.*

### 3B. Deteksi Profil Penulisan Otomatis (`writingProfileDetector.js`)
- Tanpa user perlu memilih mode secara manual, sistem menganalisis kata kunci dan struktur teks untuk mendeteksi 1 dari **7 profil**:
  1. `academic` (skripsi, laporan praktikum, jurnal, makalah)
  2. `professional` (laporan kerja, memo, proposal formal)
  3. `business` (rencana bisnis, analisis pasar, eksekutif)
  4. `technical` (dokumentasi teknis, spesifikasi sistem, SDD/SRS)
  5. `marketing` (artikel promosi, kampanye, copywriting)
  6. `corporate` (kebijakan perusahaan, SOP, siaran pers)
  7. `general` (tulisan umum/esai populer)
- Profil ini menentukan nada (*tone*), audiens, dan panduan gaya yang dimasukkan ke prompt AI.

### 3C. Validasi Sitasi, Kutipan Langsung, & Daftar Pustaka (`citations.js`, `academicSources.js`)
1. **Deteksi Daftar Pustaka:** Mencari heading `Daftar Pustaka`, `Referensi`, `References`, `Bibliography`, dll. Posisi mulainya (`bibliography_start`) dicatat agar **seluruh daftar pustaka dilindungi** dari pengubahan AI dan dikecualikan dari skor similarity.
2. **Deteksi Gaya Sitasi:** Mengenali pola **APA 7th** `(Santoso, 2024)`, **Harvard**, dan **IEEE** `[1]`, termasuk format `et al.`, `dkk.`, dan multi-sitasi.
3. **Pemeriksaan Integritas Sitasi:**
   - **Pustaka Hilang (`missing_references`):** Dikutip di naskah, tapi tidak ada di Daftar Pustaka.
   - **Pustaka Tidak Dipakai (`unused_references`):** Ada di Daftar Pustaka, tapi tidak pernah dikutip di naskah.
   - **Duplikat (`duplicate_references`)** & **Ketidaksesuaian Metadata (`metadata_mismatches`)** (misalnya di naskah tertulis tahun 2022, padahal di DOI resminya tahun 2024).
4. **Deteksi Kutipan Langsung (`extractDirectQuotations`):** Menangkap teks di dalam tanda petik `"..."` / `“...”`, mengecek apakah ada sitasi dan nomor halaman di dekatnya, lalu melindunginya dari parafrase otomatis.
5. **Verifikasi Daring Memakai API Publik Gratis (`academicSources.js`):**
   - **Apa itu API Publik Gratis?** Layanan basis data karya ilmiah resmi di internet yang **boleh diakses gratis dan legal** lewat permintaan HTTP (`fetch`) tanpa perlu beli langganan seperti Turnitin/Scopus berbayar.
   - **Daftar lengkap API Publik Gratis yang dipakai RUNUT & perannya:**

| Nama API Publik | Endpoint / Basis Data | Peran Spesifik di RUNUT |
| --- | --- | --- |
| **OpenAlex** | `api.openalex.org` (Indeks karya ilmiah terbuka dunia, mencakup banyak jurnal Indonesia SINTA/Garuda) | Mencari sumber pembanding similarity secara independen dari kata kunci paragraf + cek referensi & rekonstruksi abstrak |
| **Crossref** | `api.crossref.org` (Lembaga resmi pendaftaran DOI internasional) | Mengecek apakah DOI di Daftar Pustaka valid/asli, mencocokkan judul-penulis-tahun, dan mencari abstrak pembanding |
| **Semantic Scholar** | `api.semanticscholar.org` (Basis data riset dari Allen Institute for AI) | Mencari paper & abstrak ilmiah yang topiknya dekat dengan paragraf di dokumen user |
| **Unpaywall** | `api.unpaywall.org` (Pencari versi legal *Open Access* dari sebuah DOI) | Mengecek apakah jurnal ber-DOI punya salinan gratis legal (*Open Access*) atau terkunci (*Paywalled*) |
| **DOAJ** | `doaj.org/api` (*Directory of Open Access Journals*) | Verifikasi jurnal *open access* resmi pada entri daftar pustaka |
| **PubMed Central / Europe PMC** | Basis data jurnal sains & kesehatan terbuka | Verifikasi referensi ilmiah dan mengambil teks terbuka bila tersedia |
| **DataCite / arXiv / Open Library** | Repositori dataset, preprint informatika/sains, & katalog buku | Verifikasi tambahan untuk DOI dataset, paper *preprint*, serta referensi buku |

   - **Aturan kejujuran & legalitas:** RUNUT **tidak pernah** melakukan *scraping* ilegal atau menembus *paywall* jurnal berbayar. Jika artikel terkunci *paywall*, RUNUT menandai statusnya secara jujur sebagai `Paywalled` atau `Metadata Only`.

### 3C-Tambahan: Mana yang Korpus/Kamus Lokal (Bukan API) vs Mana yang REST API?

Agar tidak bingung saat presentasi atau tanya-jawab, ini pembagian tegasnya di kode RUNUT:

1. **Korpus Dokumen Plagiarisme Lokal Bawaan: `0 dokumen`**
   - RUNUT **tidak** menyimpan database jutaan jurnal/skripsi lokal di server (agar ringan, legal, dan 100% gratis di Vercel).
2. **Data & Kamus Lokal di Dalam Kode Server (Bukan API — jalan langsung di memori, 0 ms, tanpa internet):**
   - **243 kata tidak baku KBBI / EYD V** (+ aturan kata depan *di/ke*, awalan pasif, & pleonasme) di `server/src/services/kbbiChecker.js`.
   - **40 frasa klise AI** (**27 Bahasa Indonesia** + **13 Bahasa Inggris**) di `server/src/services/prompts/antiAiSlop.js`.
   - **13 frasa akademik umum** yang dikecualikan dari similarity di `server/src/services/similarity.js`.
3. **Korpus Pembanding Dinamis per Sesi (Bukan API):**
   - **Internal dokumen user sendiri** (cek pengulangan paragraf, kalimat, & frasa 5-gram).
   - **File referensi opsional** yang ikut diunggah user (`reference_files`, maks 5 file).
   - **URL publik di dalam dokumen user** (maks 4 URL langsung di-`fetch` sebagai halaman HTML, TXT, atau PDF publik dengan proteksi SSRF).
4. **Sumber Eksternal dari Internet (Semuanya REST API Publik Gratis via `fetch()`):**
   - **Untuk Similarity:** **OpenAlex**, **Semantic Scholar**, dan **Crossref** (semuanya REST API berformat JSON).
   - **Untuk Verifikasi Sitasi & DOI:** **OpenAlex, Crossref, Semantic Scholar, Unpaywall, DOAJ, PubMed Central (NCBI), Europe PMC, DataCite, Open Library** (REST API JSON) serta **arXiv** (REST API XML).

### 3D. Mesin Kemiripan / Similarity Multi-Sumber (`similarity.js`, `sourceFetcher.js`)
1. **Pemeriksaan Internal Dokumen (Membandingkan Teks dengan Dirinya Sendiri):**
   - **Duplikasi Paragraf Penuh (`repeated_paragraph`):** Menangkap 2 paragraf yang sama persis.
   - **Kemiripan Paragraf Tinggi (`paragraph_overlap`):** Menangkap paragraf yang sebagian besar isinya mengulang paragraf sebelumnya.
   - **Kalimat Berulang Identik (`repeated_sentence`):** Menangkap kalimat yang muncul ulang di bagian lain.
   - **Frasa 5 Kata Berulang (`exact_phrase_matching`):** Menangkap rangkaian 5 kata berurutan yang berulang (mengecualikan frasa akademik umum seperti *"penelitian ini bertujuan untuk"*).
2. **Pencarian Sumber Eksternal Paralel & Gratis (`discoverMultiSources`):**
   - Mengumpulkan korpus pembanding dari **4 sumber sekaligus**:
     1. **File referensi tambahan** (jika user ikut mengunggah dokumen pembanding `reference_files`).
     2. **URL yang tertulis di dalam dokumen** — diambil oleh `sourceFetcher.js` dengan **proteksi SSRF** (SSRF = serangan yang memaksa server mengakses jaringan internal; RUNUT memblokir `localhost`, IP privat `10.x`/`192.168.x`, dan IP metadata cloud).
     3. **Abstrak/teks dari sumber sitasi** yang sudah terverifikasi di langkah 3C.
     4. **Pencarian Independen Paralel** — RUNUT mengambil hingga 5 potongan kata kunci distingtif dari paragraf awal, tengah, dan akhir dokumen (setelah membuang kata sambung/*stopwords* seperti *yang, dengan, untuk, adalah*), lalu menembakkannya serentak (`Promise.allSettled`) ke **OpenAlex + Semantic Scholar + Crossref** dengan batas waktu internal (`maxBudgetMs`). Jadi kalau salah satu API sedang lambat, hasil dari API lain yang sudah masuk **tetap dipakai** (tidak dibuang).
3. **Penjelasan Algoritma Pencocokan Teks (Biar Kebayang Cara Hitungnya):**
   - **Normalized Exact Match:** Huruf dikecilkan semua & tanda baca dibersihkan, lalu dicek apakah satu kalimat muncul persis di sumber pembanding.
   - **N-gram (3-gram & 5-gram):** Memecah kalimat menjadi potongan berurutan per 3 kata atau 5 kata. Contoh: *"sistem evaluasi usability website"* → 3-gram: `["sistem evaluasi usability", "evaluasi usability website"]`.
   - **Containment:** Menghitung berapa persen potongan n-gram dari kalimat user yang muncul di sumber pembanding (misal 4 dari 5 potongan 3-gram cocok → 80%).
   - **Jaccard Similarity:** Rasio irisan dibanding gabungan himpunan n-gram kedua teks (`|A ∩ B| / |A ∪ B|`).
   - **Longest Common Phrase (LCP):** Mencari rangkaian kata berurutan terpanjang yang sama persis antara kalimat user dan sumber (jika >= 6 kata berurutan sama persis, langsung ditandai).
   - **Cosine Overlap:** Mengukur kemiripan berdasarkan frekuensi kemunculan kata meski urutan katanya sudah dibolak-balik — dipakai untuk memisahkan **kemiripan leksikal** (susunan kata mirip) dengan **kemiripan semantik** (gagasan/topik sangat dekat).
   - **Pengelompokan *Turnitin-Style*:** Kalimat-kalimat berurutan dalam 1 paragraf yang cocok dengan sumber sama otomatis digabung menjadi **1 blok paragraf utuh** agar sorotan rapi.
4. **Integrasi ke Skor Similarity Utama:**
   - Jika ditemukan kecocokan pada korpus pembanding (`corpus_similarity_percent > 0`), skor similarity utama digabung dengan sinyal `external_corpus_match` sehingga angka di layar mencerminkan pengulangan internal sekaligus kecocokan eksternal.

---

## 5. Tahap 4 — Mesin AI Penyuntingan & Parafrase Mendalam

**File terkait:** `server/src/services/chunk.js`, `server/src/services/prompts/writingEngine.js`, `server/src/services/aiProvider.js`, `server/src/services/aiModelRegistry.js`, `server/src/services/aiQuota.js`

### A. Pemecahan Teks (`chunk.js` → `splitForAi`)
- Naskah panjang dipecah menjadi beberapa *chunk* (sekitar 2.800 karakter per chunk di Vercel) tepat di batas paragraf atau kalimat.
- Setiap chunk menyimpan `offset` karakter aslinya sehingga posisi temuan dari chunk ke-2, ke-3, dst. bisa dikembalikan ke koordinat dokumen utuh tanpa selisih 1 karakter pun.

### B. Perakitan Bukti & Prompt Modular (`services/prompts/`)
1. **Bukti Deterministik (`buildEvidenceBrief`):** Server merangkum frasa berulang, pembuka berulang, kata dominan, serta hingga **14 bagian teks ber-similarity tinggi** (`WAJIB-PARAFRASE-SIMILARITY`) lalu menyuntikkannya ke prompt agar AI tahu persis bagian mana yang wajib diperbaiki.
2. **Modul Aturan Prompt (`writingEngine.js`):**
   - `semanticPreservation.js`: larangan mengubah makna, angka, tanggal, nama, rumus, istilah teknis, dan sitasi.
   - `indonesianEydSkill.js`: kaidah **EYD V / KBBI** (peluluhan K-T-S-P, kata depan *di/ke*, anti-pleonasme).
   - `antiAiSlop.js`: daftar pola klise AI (*"Dalam era perkembangan teknologi saat ini"*, *"tidak dapat dipungkiri bahwa"*, dll.).
   - `humanizeText.js`: menjaga suara penulis agar alami, tidak kaku.
   - `profiles/index.js`: aturan gaya spesifik sesuai profil tulisan yang terdeteksi.
   - **Instruksi Penurunan Similarity Maksimal:** AI diinstruksikan melakukan **audit per paragraf** dan menangkap **kalimat utuh atau paragraf penuh** untuk melakukan **parafrase struktural mendalam** (mengubah susunan klausa, aktif/pasif, pembuka kalimat, dan pilihan diksi alami) — bukan sekadar menukar 1–2 kata — agar irisan n-gram turun drastis.
3. **Batas Keamanan Anti *Prompt-Injection*:** Seluruh teks dokumen user dibungkus di dalam delimiter `<<< ... >>>` dengan instruksi ketat bahwa isinya adalah **data tidak terpercaya**, bukan perintah sistem.

### C. Pengiriman Paralel & Failover 100% Gratis (`aiProvider.js`)
- `mapLimit` mengirim hingga **3 chunk secara paralel** agar proses cepat.
- **Kebijakan Nol Biaya (`STRICT_FREE_AI_ONLY=true`):** Hanya mengizinkan model gratis terverifikasi. Jika model utama sibuk (`429`/`503`), macet (*stalling stream*), atau habis kuota, sistem otomatis berpindah (*failover*) ke model gratis cadangan:
  - OpenRouter gratis (`particle-1:free` → `ernie-5.5-flash-preview:free` → `ling-3.2-flash:free` → `openrouter/free`) → Google Gemini Free (`gemini-3.1-flash-lite`).

---

## 6. Tahap 5 — Kalibrasi, Validasi Anti-Halusinasi, KBBI, & Peringkat

**File terkait:** `server/src/services/aiProvider.js` (`calibrateIssues`), `server/src/services/aiValidate.js`, `server/src/services/kbbiChecker.js`

1. **Kalibrasi Posisi Otomatis (`calibrateIssues`):**
   - AI tidak disuruh menghitung indeks karakter (karena LLM sering salah hitung angka indeks). AI cukup menyalin kutipan `"text"` persis (*verbatim*), lalu server mencari posisi `start` dan `end` yang akurat pada chunk (termasuk toleransi selisih spasi).
2. **Validasi Ketat (`validateAiIssues`):**
   - Kategori wajib salah satu dari **6 kategori resmi**:
     1. `repetition` (Pengulangan Kata)
     2. `sentence_pattern` (Pola Kalimat)
     3. `uniform_structure` (Struktur Seragam)
     4. `transition` (Transisi)
     5. `formality` (Tingkat Formalitas)
     6. `style_consistency` (Konsistensi Gaya)
   - Wajib memenuhi `originalText.slice(start, end) === text`. Jika meleset 1 huruf saja, temuan langsung dibuang (*anti-halusinasi*).
3. **Skor Risiko (`riskScore`):**
   - Mengubah angka (`+2`), menghilangkan nama proper di tengah kalimat (`+2`), saran terlalu panjang/pendek ekstrem (`+1`).
   - Jika skor `>= 2`, saran ditandai `needs_manual_review = true` (perlu cek manual).
   - Huruf kapital di awal kalimat berikutnya (setelah `. ! ? : ;`) **diabaikan** dari cek nama proper agar parafrase multi-kalimat tidak salah ditandai cek manual.
4. **Proteksi Area Terlarang:**
   - Membuang otomatis setiap saran yang jatuh di dalam **Daftar Pustaka**, **kutipan langsung**, **paragraf Inggris utuh**, atau **baris struktural** (judul BAB/caption) — kecuali perbaikan ejaan/typo KBBI.
5. **Pemeriksa Ejaan KBBI/EYD V Lokal (`kbbiChecker.js`):**
   - Menjalankan kamus lokal kata tidak baku Indonesia (`analisa → analisis`, `sistim → sistem`, `praktek → praktik`, `aktifitas → aktivitas`, dll.) dengan **0 biaya AI**, lalu menggabungkannya tanpa menimpa rentang yang sudah ditandai AI.
6. **Peringkat Bukti (`rankIssues`):**
   - Mengurutkan semua temuan (maksimal **200 temuan**) secara objektif berdasarkan jumlah kemunculan di dokumen, sebaran lintas paragraf, dan panjang frasa.

---

## 7. Tahap 6 — Tampilan Hasil Interaktif, Sorotan 7 Warna, & Penurunan Similarity

**File terkait:** `src/views/ResultView.vue`, `src/utils/highlightMarks.js`, `src/components/HighlightedText.vue`, `src/components/DocumentPreview.vue`, `src/utils/revisionHighlight.js`, `server/src/services/postRevision.js`, `server/src/routes/documents.js`

### A. Penyimpanan Dokumen & File Asli
- Data teks, statistik, dan daftar temuan disimpan ke **PostgreSQL (Neon)** di tabel `documents`, `analysis_results`, dan `issues`.
- Berkas unggahan asli (`.docx`/`.pdf`) disimpan secara **immutable** (tidak pernah ditimpa) melalui `fileStore.js` agar template asli selalu utuh saat pratinjau maupun unduhan.

### B. 7 Warna Laporan Analisis (Teks & Template PDF/DOCX)
Baik pada mode **Sorotan Teks** (`HighlightedText.vue`) maupun mode **Template PDF / DOCX** (`DocumentPreview.vue` yang mengambil berkas gratis lewat `GET /api/documents/:id/preview`), RUNUT memakai satu sumber kebenaran (`src/utils/highlightMarks.js`) untuk menandai **7 kelompok warna**:

| Warna | Grup | Arti |
| --- | --- | --- |
| Biru | `ai` | Indikator Gaya AI (Pola Kalimat, Struktur Seragam, Transisi, Konsistensi Gaya) |
| Ungu | `formality` | Ejaan & Formalitas (KBBI / EYD V) |
| Kuning / Okre | `sim` | Kemiripan Umum & Pengulangan |
| Merah | `strong` | Kecocokan Kuat Tanpa Sitasi |
| Oranye | `citation` | Masalah Sitasi & Daftar Pustaka |
| Hijau | `safe` | Aman / Kutipan Bersitasi Benar (dan saran yang sudah diterapkan pada tab Perbaikan) |
| Abu-abu | `neutral` | Ungkapan Umum / Bagian Dikecualikan (Daftar Pustaka) |

### C. Cara Kerja Sorotan & Navigasi 2 Arah pada Template PDF & DOCX
- **Pada Template PDF:** `pdfjs-dist` mengekstrak koordinat bounding box teks tiap halaman (`page.getTextContent()`), lalu `highlightMarks.js` mencocokkan teks temuan memakai indeks ternormalisasi (`buildNormalizedIndex` + `findMatchInNormalizedIndex`) yang tahan terhadap pemotongan baris, spasi ganda, *smart quotes*, dan *ligature*. Hasilnya digambar sebagai overlay `<mark>` berbasis persentase tepat di atas `<canvas>` PDF.
- **Pada Template DOCX:** Setelah `docx-preview` selesai merender DOM halaman Word, `DocumentPreview.vue` memetakan seluruh *text node*, mencocokkan temuan dengan indeks ternormalisasi yang sama, lalu membungkus rentang teks dengan `<mark>` reversibel (dibersihkan & diterapkan ulang otomatis tanpa merusak tabel/logo/format).
- **Navigasi Interaktif 2 Arah:**
  - Klik salah satu dari **7 tombol Warna Laporan Analisis** → langsung melompat ke sorotan warna tersebut di halaman PDF/DOCX dan meredupkan warna lain.
  - Klik kartu **Temuan** (atau panah Atas/Bawah) → langsung menggulir ke lokasi `#m-<id>` di teks maupun halaman PDF/DOCX dengan ring aktif `#FF3000`.
  - Klik sorotan langsung di halaman PDF/DOCX → otomatis memilih kartu saran yang sesuai di panel **Temuan**.

### D. Menerapkan Revisi & Penurunan Similarity Maksimal
- Di bagian atas panel **Temuan**, tersedia tombol **Terapkan Semua (N)** (menerapkan semua saran aman sekaligus) dan tombol **Cek Manual (N)** (dengan konfirmasi eksplisit untuk saran yang menyentuh angka/nama/istilah), atau terima/tolak per kartu (`PATCH /api/documents/:id/issues`).
- **Pemetaan Koordinat Real-Time (`projectIssuesToRevised`, `projectStatsToRevised`):** Saat revisi diterapkan, posisi seluruh sorotan, sitasi, dan daftar pustaka bergeser otomatis mengikuti perubahan panjang teks, sementara temuan similarity yang sudah diperbaiki otomatis hilang.
- **Perhitungan Skor Pasca-Revisi (`computePostRevisionScores` di frontend & `computeBackendPostRevision` di backend):**
  - Menghitung ulang metrik teks hasil revisi, rasio temuan similarity yang terselesaikan (`resolvedSimRatio`), serta tingkat kebaruan struktur/diksi parafrase (*rewrite novelty* berbasis perbedaan kata & *bigram*).
  - Semakin banyak temuan diterapkan dengan parafrase yang kuat, skor **Similarity** dan **Indikator Gaya AI** turun secara proporsional dan maksimal (hingga masuk zona **Aman <20%**), dan angka ini **sinkron** antara tampilan layar, tab **Ringkasan (Sesudah Revisi)**, dan **Laporan Analisis** yang diunduh.

---

## 8. Tahap 7 — Ekspor: Dokumen Revisi vs Laporan Analisis + QR Sertifikat

**File terkait:** `server/src/routes/documents.js`, `server/src/services/docxEditor.js`, `server/src/services/pdfEditor.js`, `server/src/services/templatePreservationEngine.js`, `server/src/services/reports/analysisReportService.js`, `server/src/services/reports/reportPdfService.js`, `server/src/services/reports/reportDocxService.js`, `server/src/services/reports/certificateService.js`, `src/views/VerifyCertificateView.vue`

### A. Dokumen Revisi · 1 Token (Template Asli Utuh, 0% Watermark)
- Menggunakan transaksi unduhan **2-Fase (*Reserve → Save → Commit / Cancel*)**: token ditahan sementara saat file disiapkan; baru dipotong permanen setelah file berhasil tersimpan di perangkat user (jika dibatalkan, token kembali).
- **`.DOCX`:** `docxEditor.js` & `templatePreservationEngine.js` hanya mengubah isi node teks `<w:t>` yang disetujui pada file `.docx` asli, lalu memverifikasi *structural fingerprint* (logo, halaman sampul, header/footer, tabel, margin, daftar pustaka tetap 100% utuh).
- **`.PDF`:** `pdfEditor.js` mengedit teks secara *in-place* dan mengecek kemiripan visual (`comparePdfVisually`). Jika suatu suntingan berisiko merusak layout (overflow/font subset/PDF scan), sistem menolak suntingan berisiko tersebut dan menjaga PDF asli tetap utuh.
- **Bersih total:** Dokumen revisi milik user **tidak pernah** diberi watermark, logo, maupun metadata pembuat RUNUT.

### B. Laporan Analisis · 1 Token (Dengan Logo RUNUT + QR Sertifikat Verifikasi)
Terpisah dari dokumen revisi, user dapat mengunduh **Laporan Analisis PDF** atau **Laporan Analisis DOCX** (serta **Salinan Asli Beranotasi**) yang berfungsi sebagai **bukti pemeriksaan resmi**:
1. **Logo Resmi RUNUT** dirender tajam oleh `certificateService.js` menggunakan `@napi-rs/canvas` (mengikuti geometri resmi `public/images/logo.svg`).
2. **Kartu Sertifikat Bukti Pemeriksaan** memuat:
   - **ID Sertifikat** (`RNT-YYYY-XXXXXXXXXX`)
   - **Sidik Jari Dokumen (SHA-256)**
   - **Skor Similarity & Indikator AI** (termasuk penurunan sebelum → sesudah revisi)
   - **Jumlah Kata & Revisi Diterapkan** serta **Waktu Pemeriksaan**
3. **QR Code Verifikasi Daring (100% Gratis & Offline):**
   - Dibuat memakai library **`qrcode`** (MIT) berisi URL verifikasi publik bertanda tangan kriptografi **HMAC-SHA256** (`https://runut-web.vercel.app/#/verifikasi?c=<signedToken>`).
   - Saat dosen/penilai memindai QR tersebut dari HP, browser langsung membuka halaman publik **`/verifikasi`** (`VerifyCertificateView.vue`) yang memanggil **`GET /api/verify`** tanpa perlu login — menampilkan status **`TERVERIFIKASI ASLI`** (atau menolak otomatis bila kode sertifikat diubah/dipalsukan).

---

## 9. Ringkasan Semua Teknologi & Library yang Dipakai di Fitur Analisis (100% Gratis)

| Bagian | Library / Layanan | Lisensi / Biaya | Peran di Fitur Analisis |
| --- | --- | --- | --- |
| **Frontend UI** | Vue 3, Vite 5, Tailwind CSS | MIT (Gratis) | Editor analisis, tab hasil, panel temuan, halaman verifikasi QR |
| **Pratinjau PDF (Browser)** | `pdfjs-dist` | Apache 2.0 (Gratis) | Render halaman PDF ke `<canvas>` + ekstrak koordinat sorotan 7 warna |
| **Pratinjau DOCX (Browser)** | `docx-preview` + `jszip` | MIT (Gratis) | Render kertas A4 Word (logo, margin, tabel) + sorotan DOM 7 warna |
| **Upload & Keamanan** | `multer`, `helmet`, `express-rate-limit` | MIT (Gratis) | Upload memori 5 MB, header keamanan CSP, pembatasan rate |
| **Baca & Edit DOCX** | `jszip`, `@xmldom/xmldom`, `mammoth`, `docx` | MIT / BSD (Gratis) | Ekstraksi teks, edit in-place jaga template, buat Laporan DOCX |
| **Baca, Edit, & Buat PDF** | `pdfjs-dist`, `pdf-lib`, `@napi-rs/canvas` | Apache 2.0 / MIT (Gratis) | Ekstraksi teks, edit in-place, validasi visual, buat Laporan PDF |
| **OCR PDF Scan** | `tesseract.js` | Apache 2.0 (Gratis) | Membaca teks dari PDF hasil pindai gambar (`ind+eng`) |
| **Konversi `.DOC` Lama** | LibreOffice (headless) | MPL 2.0 (Gratis) | Konversi `.doc` lama ke `.docx` & `.docx` ke `.pdf` |
| **Sitasi & Similarity Eksternal** | OpenAlex, Crossref, Semantic Scholar, Unpaywall, DOAJ, PMC | API Publik Gratis | Verifikasi DOI/daftar pustaka & pencarian korpus pembanding paralel |
| **Penyuntingan AI** | OpenRouter (`:free`) & Google Gemini Free | Free Tier (Gratis) | Audit per paragraf, anti-AI-slop, & parafrase struktural mendalam |
| **Sertifikat & QR Code** | `qrcode` + Node `crypto` (HMAC-SHA256) | MIT / Built-in (Gratis) | Membuat QR verifikasi offline & tanda tangan digital anti-pemalsuan |
| **Database & File Store** | PostgreSQL (Neon Free) + `pg` | Free Tier (Gratis) | Simpan dokumen, analisis, temuan, token atomik, & file template asli |

---

## 10. Contoh Simulasi Nyata 1 Dokumen dari Awal Sampai Selesai

Supaya makin mudah dibayangkan, begini perjalanan nyata saat kamu mengunggah `LAPORAN_PROYEK_AKHIR_IMK.docx` berisi **1.500 kata** (ada halaman sampul berlogo, 5 bab, dan Daftar Pustaka):

1. **Unggah File di `/analisis`:**
   - Browser langsung menampilkan halaman sampul berlogo & isi Word lewat **`docx-preview`** (kertas tetap putih meski dark mode aktif).
   - Server menghitung estimasi gratis lewat `/api/analysis/estimate`: `1.500 kata → 2 token`, Bahasa Indonesia valid.
2. **Klik "Mulai Analisis · 2 Token":**
   - Server cek *magic bytes* DOCX (aman, bukan terenkripsi/makro), ekstrak teks XML, cek kebijakan bahasa 3-zona (misal *Abstract* Inggris otomatis dilindungi), lalu memotong **2 token** secara atomik.
3. **Mesin Deterministik Berjalan (~2–5 detik):**
   - `stats.js` mengabaikan halaman sampul, judul BAB, & caption Tabel/Gambar, lalu menghitung kata/frasa/pembuka berulang.
   - `writingProfileDetector.js` mendeteksi profil **`academic`**.
   - `citations.js` menemukan `Daftar Pustaka`, mengecek sitasi `(Santoso, 2024)`, dan memverifikasi DOI-nya ke **Crossref / OpenAlex / Unpaywall**.
   - `similarity.js` mengambil kata kunci distingtif dari paragraf awal, tengah, & akhir, lalu menanyakan **OpenAlex + Semantic Scholar + Crossref** secara paralel untuk mencari kecocokan eksternal & pengulangan internal.
4. **Mesin AI + Penyaringan Berjalan:**
   - Teks dipecah menjadi potongan ber-offset (`chunk.js`), lalu dikirim paralel ke model AI gratis dengan membawa bukti temuan similarity agar AI membuat **parafrase struktural mendalam**.
   - `calibrateIssues` & `aiValidate.js` memastikan setiap kutipan cocok 100% di naskah, membuang saran yang menyentuh Daftar Pustaka/kutipan langsung/Abstract Inggris, lalu menggabungkan perbaikan ejaan baku dari kamus lokal **KBBI/EYD V** (`kbbiChecker.js`).
5. **Review di `/hasil/:id`:**
   - File `.docx` asli tersimpan utuh di database. Kamu bisa melihat sorotan **7 Warna Laporan Analisis** baik di mode **Sorotan Teks** maupun langsung di atas **Template DOCX** (klik warna untuk melompat, klik kartu Temuan untuk langsung mengarah ke halaman Word-nya).
   - Di panel **Temuan**, klik **Terapkan Semua** → skor **Similarity** langsung turun signifikan (mis. dari `58%` ke `<20%` zona **Aman**) dan terlihat perbandingannya di tab **Ringkasan (Sebelum vs Sesudah Revisi)**.
6. **Unduh Hasil:**
   - **Dokumen Revisi (.DOCX · 1 Token):** Hanya teks yang disetujui yang berubah di dalam XML Word — logo sampul, margin, tabel, dan Daftar Pustaka tetap 100% utuh, **tanpa watermark RUNUT**.
   - **Laporan Analisis (.PDF / .DOCX · 1 Token):** Berisi **Logo RUNUT**, **ID Sertifikat (`RNT-...`)**, sidik jari **SHA-256**, skor sebelum→sesudah revisi, seluruh rincian temuan berwarna, dan **QR Code** yang bila dipindai membuka halaman verifikasi publik `/verifikasi`.

