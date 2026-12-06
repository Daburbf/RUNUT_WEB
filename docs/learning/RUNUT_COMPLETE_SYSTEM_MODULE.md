# MODUL PEMBELAJARAN SISTEM LENGKAP RUNUT

## Gambaran Produk, Arsitektur Perangkat Lunak, Dokumentasi Teknis, Model Bisnis, dan Alur Sistem Ujung-ke-Ujung

---

## Informasi Dokumen

| Atribut | Keterangan |
|---|---|
| **Judul Dokumen** | Modul Pembelajaran Sistem Lengkap RUNUT (*Complete System Learning Module*) |
| **Versi Dokumen** | 1.0 (Edisi Investigasi Kode Sumber Aktual) |
| **Tanggal Penyusunan** | 30 November 2026 |
| **Repositori Sumber** | `RUNUT_WEB` (`https://github.com/Daburbf/RUNUT_WEB.git`, branch `main`, commit `a8e6cb7`) |
| **Bahasa Dokumen** | Bahasa Indonesia |
| **Target Pembaca** | Mahasiswa, Dosen, Pengembang Perangkat Lunak, Evaluator Proyek, Pemangku Kepentingan Teknis, dan Calon Pengguna |
| **Sifat Dokumen** | Modul Pembelajaran, Referensi Teknis, Panduan *Onboarding* Pengembang, dan Panduan Persiapan Presentasi |

### Riwayat Revisi

| Versi | Tanggal | Ringkasan Perubahan |
|---|---|---|
| 1.0 | 30 November 2026 | Penyusunan perdana modul pembelajaran lengkap (21 Bab) berdasarkan investigasi forensik langsung terhadap kode sumber frontend, backend, migrasi database v1–v11, *pipeline* AI, sistem token, integrasi pembayaran Midtrans/QRIS, preservasi dokumen 3-tahap, dan infrastruktur *deployment*. |

### Konvensi Klasifikasi Status Implementasi

Setiap fitur dan komponen sistem dalam modul ini diberi klasifikasi status secara konsisten berdasarkan bukti kode sumber aktual:

- **`IMPLEMENTED`**: Fitur atau komponen benar-benar ada, aktif, dan dibuktikan langsung oleh kode sumber serta pengujian.
- **`PARTIALLY IMPLEMENTED`**: Sebagian fungsionalitas tersedia di kode, tetapi alur ujung-ke-ujung belum lengkap atau terdapat celah/batasan signifikan.
- **`PLANNED`**: Tercatat sebagai kebutuhan atau desain masa depan, tetapi belum diimplementasikan di kode aktif.
- **`DEPRECATED`**: Pernah ada pada versi sebelumnya (misalnya kolom langganan `is_premium` atau model `llama-3.3-70b-versatile`), tetapi telah dihapus atau diblokir dari sistem aktif.
- **`UNVERIFIED`**: Bukti pada repositori tidak mencukupi untuk memastikan status operasionalnya di lingkungan produksi nyata.

---

# BAB 1. PENGANTAR RUNUT

## 1.1 Apa Itu RUNUT?

**RUNUT** adalah aplikasi web (*Single Page Application* berbasis Vue 3 dengan backend REST API Node.js/Express) yang dirancang untuk menganalisis, mengevaluasi, dan membantu memperbaiki kualitas tulisan—khususnya tulisan berbahasa Indonesia—melalui kombinasi **analisis statistik deterministik**, **pemrosesan kecerdasan buatan (AI) berbasis profil penulisan**, **pemeriksaan kemiripan dan sitasi**, serta **preservasi tata letak dokumen asli** (*DOCX* dan *PDF*).

Berbeda dari pemeriksa ejaan (*spell checker*) sederhana yang hanya mencari salah ketik, RUNUT berfokus pada **kebiasaan dan pola penulisan** yang membuat sebuah naskah terasa kaku, berulang, seragam, atau generik seperti keluaran AI mentah (*AI slop*). Sistem memeriksa **enam kategori pola penulisan utama** (`server/src/services/stats.js:7-14`, `src/utils/categories.js`):

1. **Pengulangan Kata (`repetition`)** — kata atau frasa yang muncul berulang kali secara berlebihan.
2. **Pola Kalimat (`sentence_pattern`)** — pembukaan atau susunan kalimat yang monoton.
3. **Struktur Seragam (`uniform_structure`)** — panjang dan ritme kalimat yang terlalu rata tanpa variasi alami.
4. **Transisi (`transition`)** — kata hubung yang kurang mengalir atau menumpuk secara birokratis.
5. **Tingkat Formalitas (`formality`)** — ketidaksesuaian ragam bahasa terhadap konteks dokumen (akademik, bisnis, teknis, dan sebagainya).
6. **Konsistensi Gaya (`style_consistency`)** — pergeseran sudut pandang, istilah, atau nada penulisan antarbagian naskah.

Selain analisis pola penulisan, RUNUT menyediakan **sistem ekonomi token** (*pay-as-you-go*, tanpa langganan bulanan), pembayaran otomatis melalui **Midtrans** (termasuk **QRIS dinamis 10 menit**), **pengeditan dokumen berbasis keputusan pengguna** (*terapkan*/*tolak* per temuan), **perbandingan *diff* tingkat kata**, **laporan analisis bergaya laporan kemiripan** (PDF, DOCX, dan dokumen teranotasi), serta **ekspor dokumen revisi yang mempertahankan format asli**.

## 1.2 Latar Belakang dan Motivasi

Banyak penulis di Indonesia—mulai dari mahasiswa penyusun skripsi, peneliti, hingga pekerja profesional—menghadapi kesenjangan antara **menulis draf cepat** dan **menyunting naskah hingga rapi dan natural**. Di satu sisi, penyuntingan manual membutuhkan waktu lama dan kepekaan gaya bahasa yang tinggi. Di sisi lain, penggunaan *chatbot* AI generik sering memicu masalah baru:

- Teks hasil *rewrite* AI kehilangan fakta, angka, istilah teknis, atau kutipan asli penulis.
- Muncul pola kalimat klise khas AI (misalnya *"dalam era perkembangan teknologi saat ini"*, *"tidak dapat dipungkiri bahwa"*).
- Format dokumen asli (gaya *heading*, tabel, *margin*, *header*/*footer*, catatan kaki pada DOCX/PDF) rusak ketika teks disalin-tempel ke *chatbot* lalu dikembalikan ke pengolah kata.
- Model langganan bulanan (*subscription*) pada alat bantu penulisan internasional terasa mahal bagi pengguna yang hanya butuh memeriksa naskah secara berkala.

RUNUT dikembangkan untuk menjawab celah tersebut melalui pendekatan terstruktur: analisis terukur yang menjaga makna semantik asli (`server/src/services/prompts/semanticPreservation.js`), sistem bayar sesuai panjang teks berbasis token Rupiah, serta mesin preservasi template dokumen 3-tahap (`server/src/services/templatePreservationEngine.js`).

## 1.3 Masalah yang Diatasi oleh RUNUT

1. **Kesulitan Mendeteksi Pengulangan dan Monotoni Sendiri**: Penulis sering tidak menyadari pengulangan frasa, awalan kalimat yang sama, atau panjang kalimat yang seragam karena terlalu akrab dengan naskahnya sendiri.
2. **Risiko Perubahan Makna saat Revisi AI**: Alat *paraphrase* umum kerap mengubah angka statistik, nama tokoh, atau sitasi ilmiah.
3. **Kerusakan Format Dokumen**: Menyunting teks dari DOCX atau PDF secara manual setelah dianalisis sering merusak tata letak asli dokumen.
4. **Ketidakkonsistenan Sitasi dan Daftar Pustaka**: Pada naskah akademik, referensi dalam teks sering tidak sinkron dengan daftar pustaka atau memiliki metadata DOI yang keliru.
5. **Hambatan Biaya Langganan**: Pengguna insidental (misalnya mahasiswa akhir semester) tidak memerlukan langganan bulanan yang mahal.

## 1.4 Tujuan RUNUT

- Menyediakan analisis pola penulisan bahasa Indonesia (dan dukungan dwibahasa Indonesia/Inggris otomatis) yang transparan, terukur, dan berbasis bukti posisi karakter (*character offset*).
- Memberikan kendali penuh kepada pengguna untuk meninjau, menerapkan, atau menolak setiap saran perbaikan secara selektif, lengkap dengan penanda tinjauan manual (*manual review*) jika saran berisiko mengubah angka atau nama entitas.
- Menjaga keutuhan dokumen unggahan (DOCX/PDF) melalui prinsip *original immutability* dan verifikasi struktural/visual sebelum ekspor.
- Menawarkan model akses berbasis token yang transparan, atomik, dan aman secara transaksi (termasuk pengembalian otomatis/*refund* jika analisis gagal dan mekanisme *2-phase download reservation*).

## 1.5 Pengguna Sasaran (*Intended Users*)

Berdasarkan deteksi profil penulisan yang diimplementasikan pada `server/src/services/prompts/writingProfileDetector.js`, RUNUT **tidak dibatasi hanya untuk penulisan akademik**, melainkan secara eksplisit mendukung **7 profil domain penulisan**:

1. **Akademik (`academic`)**: Mahasiswa S1/S2/S3, dosen, dan peneliti (skripsi, tesis, artikel jurnal, makalah).
2. **Profesional (`professional`)**: Pekerja kantoran dan manajer (laporan kerja, memo eksekutif, komunikasi tim).
3. **Bisnis (`business`)**: Wirausaha, analis bisnis, dan konsultan (proposal, laporan klien, dokumen investor).
4. **Teknis (`technical`)**: Insinyur perangkat lunak, *technical writer*, dan tim operasional (dokumentasi teknis, SOP, panduan sistem).
5. **Pemasaran (`marketing`)**: *Copywriter* dan pemasar konten (artikel promosi, kampanye percakapan).
6. **Korporat (`corporate`)**: Humas dan sekretaris perusahaan (siaran pers, pernyataan resmi organisasi).
7. **Umum (`general`)**: Penulis esai, blog, atau tulisan berbahasa Indonesia umum.

## 1.6 Kasus Penggunaan Utama (*Main Use Cases*)

- **Analisis Teks Langsung**: Menempelkan teks (minimal 20 kata, maksimal 200.000 karakter) untuk memperoleh statistik, skor heuristik kemiripan internal & pola AI, serta daftar saran perbaikan interaktif.
- **Analisis Dokumen Unggahan (TXT, DOC, DOCX, PDF)**: Mengunggah dokumen hingga 5 MB, termasuk PDF hasil pindaian (*scan*) yang diproses melalui OCR (`tesseract.js` bahasa `ind+eng`).
- **Verifikasi Sitasi & Kemiripan Multi-Sumber**: Memeriksa kecocokan sitasi dalam teks dengan daftar pustaka, memverifikasi metadata DOI melalui API publik (Crossref, OpenAlex, Unpaywall, Semantic Scholar, DOAJ, PMC), dan membandingkan teks dengan dokumen pembanding atau abstrak publik.
- **Revisi Selektif & Perbandingan *Diff***: Menerapkan sebagian atau seluruh saran, meninjau perubahan kata per paragraf secara berdampingan, lalu memulihkan teks asli kapan saja.
- **Ekspor Laporan Analisis & Dokumen Revisi**: Mengunduh laporan analisis (PDF, DOCX, atau dokumen asli beranotasi sorotan warna) serta mengunduh dokumen revisi (TXT, DOCX, PDF) dengan preservasi template.
- **Pembelian Token via Midtrans/QRIS**: Membeli paket 5, 10, atau 20 token menggunakan QRIS dinamis 10 menit, Virtual Account, e-wallet, kartu, atau gerai ritel.

## 1.7 Ruang Lingkup Produk (*Product Scope*)

RUNUT mencakup seluruh siklus hidup perbaikan naskah: autentikasi akun (email+OTP, Google OAuth, reset sandi), estimasi biaya tanpa potong saldo, analisis AI multi-model berbiaya nol (*strict free AI policy*), pengelolaan riwayat dokumen (retensi 30 hari), sistem dompet & buku besar (*ledger*) token, pembayaran Midtrans, serta pengolahan dokumen lanjutan. RUNUT **bukan** pengolah kata penuh (*word processor* seperti Microsoft Word) dan **bukan** layanan deteksi plagiarisme berbayar setara Turnitin/iThenticate (hal ini secara eksplisit dinyatakan pada kode `server/src/services/similarity.js`).

## 1.8 Peran RUNUT dalam Ekosistem Penulisan Bahasa Indonesia

Sebagian besar alat penyuntingan AI global dioptimalkan untuk bahasa Inggris. RUNUT hadir sebagai sistem yang memprioritaskan kaidah dan nuansa bahasa Indonesia—terlihat dari daftar *stopwords* Indonesia (`server/src/services/stats.js`), daftar 16 frasa *AI-slop* khas bahasa Indonesia (`server/src/services/prompts/antiAiSlop.js`), paket pelatihan OCR `server/ind.traineddata`, antarmuka berbahasa Indonesia penuh, serta dukungan kanal pembayaran lokal Indonesia (QRIS, VA bank lokal, GoPay, ShopeePay, Alfamart/Indomaret).

### Tabel 1.1 Perbandingan Masalah Pengguna dan Kapabilitas Terverifikasi RUNUT

| Masalah Umum Pengguna | Kapabilitas Terverifikasi RUNUT | Manfaat yang Diharapkan Pengguna | Status & Bukti Kode |
|---|---|---|---|
| Pengulangan kata dan frasa yang tidak disadari | Analisis statistik `top_words`, `top_phrases` (2-gram & 3-gram), `repeated_openings`, dan kategori `repetition` | Memudahkan identifikasi pengulangan secara instan beserta posisi sorotan dalam teks | `IMPLEMENTED` (`server/src/services/stats.js`, `src/components/HighlightedText.vue`) |
| Kalimat kaku, seragam, dan terkesan seperti keluaran AI mentah | Analisis kategori `sentence_pattern`, `uniform_structure`, `transition` + aturan *Anti-AI-Slop* & *Humanize Text* | Menghasilkan variasi ritme kalimat yang lebih alami tanpa mengubah makna inti | `IMPLEMENTED` (`server/src/services/prompts/antiAiSlop.js`, `humanizeText.js`) |
| Revisi manual memakan waktu dan berisiko mengubah angka/fakta | Saran perbaikan otomatis per segmen + sistem `riskScore` & penanda `needs_manual_review` | Penyuntingan lebih cepat namun tetap aman dari perubahan angka, nama, atau sitasi | `IMPLEMENTED` (`server/src/services/aiValidate.js:16-44`) |
| Ketidaksesuaian sitasi dengan daftar pustaka | Validasi sitasi APA/Harvard/IEEE, proteksi daftar pustaka, dan verifikasi metadata DOI eksternal | Mengurangi kesalahan sitasi dan referensi tidak terpakai pada naskah akademik | `IMPLEMENTED` (`server/src/services/citations.js`, `academicSources.js`) |
| Format DOCX/PDF rusak saat disunting ulang | Mesin preservasi template 3-tahap, pengeditan XML DOCX *in-place*, dan 5 strategi PDF | Dokumen hasil revisi mempertahankan gaya, tabel, gambar, dan struktur asli | `IMPLEMENTED` (`server/src/services/templatePreservationEngine.js`, `docxEditor.js`, `pdfEditor.js`) |
| PDF hasil pindaian (*scan*) tidak bisa disalin teksnya | *Pipeline* OCR hibrida berbasis `tesseract.js` (`ind+eng`) + laporan tingkat kepercayaan | Dokumen pindaian tetap dapat dianalisis teksnya tanpa mengubah PDF asli | `IMPLEMENTED` (`server/src/services/ocr.js`) |

> **Catatan Audit — Diskrepansi Dokumentasi Lama (`README.md`) vs Kode Sumber Aktual**:
> Investigasi repositori menemukan beberapa ketidaksinkronan penting antara `README.md` (serta beberapa laporan lama di `docs/`) dengan implementasi kode terbaru:
> 1. **Biaya Unduh Dokumen Revisi**: `README.md`, `AboutView.vue`, dan `PremiumView.vue` menyatakan token hanya dipakai saat analisis, padahal implementasi aktual mengenakan **1 token per unduhan dokumen revisi** (`DOWNLOAD_TOKEN_COST = 1`) melalui transaksi 2-tahap (`reserve` → `file` → `commit`/`cancel`). Unduhan **laporan analisis** (`analysis-report`) tetap gratis (0 token).
> 2. **Jumlah Tabel Database**: `README.md` hanya mencantumkan 7 tabel, padahal migrasi aktual (`server/src/repositories/migrations.js` v1–v11) mengelola **15 tabel** PostgreSQL.
> 3. **Penyedia AI & Versi Node.js**: `README.md` menyebut Node 20+ dan `AI_PROVIDER=gemini` sebagai default, padahal kode aktif mewajibkan **Node.js 24** dan menggunakan **`AI_PROVIDER=openrouter`** dengan *Free Multi-Model Registry* (`STRICT_FREE_AI_ONLY=true`) serta *failover* ke Gemini, Token Harbor, dan BeatAPI.
> 4. **Tautan Rusak & UI Persetujuan AI**: Tautan `docs/KEPUTUSAN_TEKNIS.md` dan `docs/PERUBAHAN_SRS_SDD.md` di `README.md` tidak ada di repositori. Selain itu, backend mewajibkan `ai_consent: true`, namun pada `src/views/AnalyzeView.vue` tidak terdapat *checkbox* persetujuan di *template* UI (nilai `aiConsent` secara implisit *default* `true`).

---

# BAB 2. POSISI PRODUK DAN PROPOSISI NILAI

## 2.1 Visi Produk

Menjadi platform asisten analisis dan penyuntingan tulisan berbahasa Indonesia yang presisi, transparan, terjangkau, dan menghormati keutuhan struktur dokumen asli pengguna.

## 2.2 Misi Produk

1. Mengubah proses penyuntingan naskah dari tebakan subjektif menjadi analisis pola yang dapat diverifikasi pada tingkat karakter dan paragraf.
2. Melindungi integritas fakta, data numerik, sitasi, dan tata letak dokumen asli selama proses revisi berbantuan AI.
3. Menyediakan akses layanan AI berkualitas secara inklusif melalui model bayar-per-pakai (*token-based*) dalam Rupiah dengan kanal pembayaran lokal Indonesia.

## 2.3 Segmen Pengguna Target

| Segmen | Profil Pengguna | Kebutuhan Utama | Profil Penulisan RUNUT |
|---|---|---|---|
| **Akademik** | Mahasiswa tugas akhir, peneliti, dosen | Mengurangi pengulangan, merapikan gaya ilmiah, cek sitasi & daftar pustaka, menjaga template kampus (DOCX/PDF) | `academic` |
| **Profesional & Bisnis** | Analis, manajer proyek, konsultan, staf kantor | Menyelaraskan nada laporan eksekutif/proposal klien agar ringkas dan bebas klise AI | `professional`, `business`, `corporate` |
| **Teknis** | *Developer*, *technical writer*, tim QA/SOP | Memperjelas SOP tanpa mengubah istilah teknis baku, perintah CLI, atau kunci konfigurasi | `technical` |
| **Kreator & Umum** | Penulis konten, pemasar, penulis esai | Memperbaiki alur transisi dan menjaga gaya percakapan yang natural | `marketing`, `general` |

## 2.4 Masalah dan *Pain Points* Pengguna

- **Kelelahan Penyuntingan (*Revision Fatigue*)**: Sulit menemukan pola kalimat berulang pada dokumen ribuan kata.
- **Ketakutan Halusinasi AI**: Pengguna khawatir AI mengarang referensi atau mengubah angka hasil riset.
- **Biaya Langganan Kaku**: Alat bantu tulis asing umumnya mematok langganan bulanan dalam USD dengan kartu kredit.
- **Kerusakan Tata Letak**: Dokumen skripsi atau laporan resmi yang sudah diatur *margin*, tabel, dan *header*-nya berantakan saat disalin ke luar aplikasi pengolah kata.

## 2.5 Proposisi Nilai Inti (*Core Value Proposition*)

> **Pernyataan Proposisi Nilai RUNUT**:
> *"RUNUT membantu penulis naskah berbahasa Indonesia mendeteksi dan memperbaiki enam pola kekakuan tulisan secara terukur—lengkap dengan perlindungan fakta/sitasi, preservasi format dokumen DOCX/PDF asli, dan biaya token Rupiah yang transparan tanpa langganan bulanan."*

## 2.6 Diferensiasi Produk

Berdasarkan fitur yang benar-benar terimplementasi di kode sumber:

1. **Analisis Berbasis Offset Eksak & Kontrol Granular**: Setiap temuan memiliki koordinat `start_pos`–`end_pos` tervalidasi terhadap teks asli sehingga pengguna dapat menerima atau menolak tiap perubahan satu per satu.
2. **Keamanan Semantik Berlapis**: Gabungan aturan *prompt* (`semanticPreservation.js`), pemfilteran blok daftar pustaka (`start >= bibliography_start`), dan skor risiko deterministik (`riskScore` di `aiValidate.js`) yang otomatis menandai perubahan angka/nama untuk tinjauan manual.
3. **Preservasi Template Dokumen 3-Tahap**: Pengeditan XML DOCX *in-place* yang diverifikasi dengan *20-point structural fingerprint* dan 5 strategi pengeditan PDF beserta validasi visual piksel—bukan sekadar mengekspor ulang teks polos.
4. **Arsitektur AI Multi-Model Berbiaya Nol (*Zero-Cost Policy*)**: Sistem *registry* dan *failover* otomatis lintas model gratis (OpenRouter, Gemini, opsional Token Harbor & BeatAPI) menjaga biaya operasional sangat rendah sehingga harga token tetap terjangkau (Rp800–Rp1.000/token).
5. **Transaksi Token Aman & Atomik**: *Auto-refund* bila analisis gagal, ditambah mekanisme *2-phase download reservation* agar pengguna tidak kehilangan token bila proses ekspor gagal atau dialog *Save As* dibatalkan.

## 2.7 Posisi Kompetitif (*Competitive Positioning*)

Tabel berikut membandingkan pendekatan RUNUT secara objektif dengan kategori alat bantu tulis yang umum digunakan (tanpa mengklaim keunggulan akurasi yang tidak memiliki bukti uji banding):

| Aspek Perbandingan | Proofreading Manual | Pemeriksa Ejaan / Tata Bahasa Umum | Chatbot AI Generik (mis. ChatGPT/Gemini Web) | Alat Cek Kemiripan Institusional (mis. Turnitin) | RUNUT (Implementasi Aktual) |
|---|---|---|---|---|---|
| **Fokus Utama** | Menyeluruh sesuai keahlian editor | Ejaan, tanda baca, tata bahasa dasar | Generasi & parafrase teks bebas | Pencocokan teks terhadap basis data akademik global berbayar | Pola kekakuan tulisan Indonesia (6 kategori), *anti-AI-slop*, sitasi, dan revisi terstruktur |
| **Kontrol Perubahan** | Komentar / *Track Changes* manual | Saran per kata/kalimat | Menghasilkan teks baru utuh; sulit melacak perubahan kecil | Hanya laporan kemiripan (tidak merevisi teks) | Sorotan per segmen + *Terapkan/Tolak* + *diff* kata per paragraf |
| **Preservasi Format DOCX/PDF** | Tinggi (edit langsung di Word) | Tinggi jika berupa *add-in* | Rendah (salin-tempel merusak format) | Tidak mengubah dokumen | Tinggi untuk DOCX (edit XML *in-place* terverifikasi); terkendali untuk PDF (5 strategi, *fallback* aman) |
| **Deteksi Plagiarisme / AI** | Subjektif | Tidak tersedia | Tidak tersedia | Standar institusional berbayar (korpus tertutup luas) | Heuristik internal deterministik + pencarian korpus publik terbatas (OpenAlex/Semantic Scholar/URL); **bukan** pengganti Turnitin |
| **Model Biaya** | Jasa per halaman / waktu | *Freemium* / langganan bulanan | Gratis terbatas / langganan bulanan USD | Lisensi institusi | Sistem token Rupiah (Rp5.000–Rp16.000) via Midtrans/QRIS (saldo awal 0 token) |

## 2.8 Manfaat Praktis bagi Pengguna

- Menghemat waktu menyunting naskah panjang (hingga 200.000 karakter per dokumen, diproses paralel dalam *chunk* 6.000 karakter).
- Melihat secara transparan mengapa sebuah kalimat ditandai, bukan sekadar menerima teks pengganti tanpa penjelasan.
- Memperoleh dua jenis keluaran berbeda sesuai kebutuhan: **Laporan Analisis** gratis (PDF/DOCX/teranotasi) untuk bahan tinjauan, serta **Dokumen Revisi** (TXT/DOCX/PDF) yang siap pakai.

## 2.9 Keterbatasan Produk (*Product Limitations*)

Berdasarkan audit kode sumber dan `docs/KNOWN_LIMITATIONS.md`:

1. **Skor Kemiripan & AI Bersifat Heuristik**: `stats.scores.similarity` mengukur pengulangan internal, dan `stats.scores.ai_usage` mengukur keseragaman ritme kalimat—keduanya **bukan** bukti objektif plagiarisme global ataupun detektor AI berbasis *machine learning*.
2. **Ketergantungan LibreOffice untuk Konversi DOCX ↔ PDF**: Pada lingkungan *serverless* seperti Vercel (tanpa biner LibreOffice), konversi DOCX → PDF dan `.doc` → `.docx` tidak tersedia (`503`).
3. **Keterbatasan Pengeditan PDF Pindaian/Kompleks**: PDF hasil pindaian (*scan*), berlatar fotografis, atau memiliki *subset font* dengan *ToUnicode CMap* tidak lengkap tidak diedit secara *in-place*; sistem mempertahankan PDF asli untuk mencegah kerusakan visual.
4. **Kuota Provider AI Gratis**: Kebijakan `STRICT_FREE_AI_ONLY=true` bergantung pada batas kuota harian/menitan penyedia gratis (misalnya 50 RPD pada OpenRouter gratis). Saat semua penyedia mencapai batas, analisis sementara tertolak (`503 AI_FREE_QUOTA_EXHAUSTED`) dan token dikembalikan.
5. **Retensi Dokumen 30 Hari**: Dokumen secara otomatis dijadwalkan kedaluwarsa setelah 30 hari.

## 2.10 Peluang Pengembangan Masa Depan

- Menambahkan antarmuka *checkbox* persetujuan AI eksplisit dan pemilih profil penulisan manual di `AnalyzeView.vue` (saat ini profil selalu `auto` dan persetujuan implisit `true`).
- Memperbaiki pembersihan retensi otomatis (`server/src/services/retention.js`) agar memanggil `deleteOriginalUploadPersistent` sehingga objek pada OCI/R2 juga terhapus otomatis.
- Menyediakan *background job queue* persisten (misalnya berbasis tabel PostgreSQL atau Redis/BullMQ) untuk analisis dokumen sangat panjang dan konversi LibreOffice asinkron.
- Menambahkan dukungan *account-level* pemulihan riwayat ekspor dan integrasi pengolah kata (*Word Add-in* / *Google Docs Add-on*).

---

# BAB 3. KATALOG FITUR LENGKAP

Seluruh fitur berikut telah diverifikasi langsung melalui inspeksi kode sumber pada direktori `src/` (frontend) dan `server/src/` (backend).

### Tabel 3.1 Inventaris Lengkap Fitur RUNUT

| ID Fitur | Fitur | Tujuan Pengguna | Fungsi Frontend | Fungsi Backend | Status |
|---|---|---|---|---|---|
| **F-01** | Registrasi & Verifikasi Email OTP | Mendaftar akun baru secara aman (saldo awal 0 token) | `RegisterView.vue`, `auth.register()`, `auth.verifyOtp()`, `auth.resendOtp()` | `POST /api/auth/register`, `verify-otp`, `resend-otp` (`routes/auth.js`, `mailer.js`) | `IMPLEMENTED` |
| **F-02** | Login Email/Sandi & Google OAuth | Masuk ke akun dengan kredensial lokal atau akun Google | `LoginView.vue`, `GoogleSignInButton.vue`, `auth.login()`, `auth.loginWithGoogle()` | `POST /api/auth/login`, `POST /api/auth/google` (`googleAuth.js` JWKS RS256) | `IMPLEMENTED` |
| **F-03** | Pemulihan Sesi, Rotasi Token & Lupa Sandi | Menjaga sesi aman tanpa simpan token di `localStorage` & mereset sandi | `api.js` (`refreshPair`, `restoreSession`), `ForgotPasswordView.vue`, `ResetPasswordView.vue` | `POST /api/auth/refresh`, `logout`, `forgot-password`, `reset-password` | `IMPLEMENTED` |
| **F-04** | Estimasi Kata & Biaya Token | Mengecek jumlah kata, ekstraksi file, dan biaya token sebelum memotong saldo | `AnalyzeView.vue`, `analysis.js` (`estimateJob`) | `POST /api/analysis/estimate` (`routes/analysis.js`, `tokens.js`) | `IMPLEMENTED` |
| **F-05** | Analisis Tulisan Berbasis AI (6 Kategori) | Mendeteksi pola kekakuan tulisan & menerima saran perbaikan per segmen | `AnalyzeView.vue`, `analysis.js` (`startJob`), `AppHeader.vue` (status bar global) | `POST /api/analysis` (`aiProvider.js`, `prompts/writingEngine.js`, `aiValidate.js`) | `IMPLEMENTED` |
| **F-06** | Persetujuan AI Eksplisit (*AI Consent UI*) | Memastikan pengguna menyetujui pengiriman teks ke penyedia AI eksternal | `AnalyzeView.vue` (`aiConsent` default `true`, **belum ada checkbox di template**) | Validasi wajib `ai_consent === true` di `routes/analysis.js:270-272` | `PARTIALLY IMPLEMENTED` |
| **F-07** | Unggah Dokumen (TXT, DOC, DOCX, PDF) & OCR | Menganalisis dokumen langsung tanpa salin-tempel, termasuk PDF pindaian | `AnalyzeView.vue` (input file + IndexedDB `pending_upload`) | `extractDocument()`, `docxEditor.js`, `pdfEditor.js`, `ocr.js` (`tesseract.js`) | `IMPLEMENTED` |
| **F-08** | Metrik Statistik, Kemiripan & Validasi Sitasi | Melihat statistik kalimat, skor kemiripan internal/eksternal, dan cek sitasi/DOI | `ResultView.vue` (laci Ringkasan & Rincian), `HighlightedText.vue` | `stats.js`, `similarity.js`, `citations.js`, `academicSources.js`, `sourceFetcher.js` | `IMPLEMENTED` |
| **F-09** | Peninjauan Interaktif, Penerapan Saran & Pemulihan | Menerima/menolak saran satu per satu atau sekaligus, dan memulihkan teks asli | `ResultView.vue`, `SuggestionCard.vue`, `documents.decide()`, `documents.restore()` | `PATCH /api/documents/:id/issues`, `POST /api/documents/:id/restore` | `IMPLEMENTED` |
| **F-10** | Perbandingan *Diff* & Status Preservasi Template | Membandingkan teks asli vs revisi (per kata & berdampingan) dan cek keutuhan format | `CompareView.vue` (`diffWords` LCS), `ResultView.vue` | `GET /api/documents/:id`, `GET /api/documents/:id/preservation` | `IMPLEMENTED` |
| **F-11** | Ekspor Dokumen Revisi Aman (2-Phase Token) | Mengunduh dokumen revisi (TXT/DOCX/PDF) dengan preservasi template & proteksi token | `documents.js` (`download`, `confirmDownload`, `cancelDownload`), `ResultView.vue`, `DocumentDetailView.vue` | `POST .../download/reserve`, `GET .../download/file`, `POST .../commit`, `POST .../cancel`, `GET .../download` | `IMPLEMENTED` |
| **F-12** | Ekspor Laporan Analisis (PDF, DOCX, Annotated, JSON) | Mengunduh laporan analisis lengkap & dokumen asli beranotasi warna secara gratis (0 token) | `ResultView.vue` (menu *Laporan Analisis*) | `GET /api/documents/:id/analysis-report` (`reports/*`) | `IMPLEMENTED` |
| **F-13** | Manajemen Riwayat & Detail Dokumen | Mencari, menyaring, mengganti judul, dan menghapus dokumen (tunggal/massal) | `HistoryView.vue`, `DocumentDetailView.vue` | `GET /api/documents`, `PATCH /api/documents/:id/title`, `DELETE /api/documents` | `IMPLEMENTED` |
| **F-14** | Dompet Token & Buku Besar (*Ledger*) | Melihat saldo tersedia/cadangan, total beli/pakai, dan riwayat mutasi token | `AccountView.vue`, `PremiumView.vue`, `AppHeader.vue` | `GET /api/tokens`, `GET /api/tokens/transactions`, `GET /api/tokens/downloads`, `GET /api/tokens/packages` | `IMPLEMENTED` |
| **F-15** | Pembelian Token via Midtrans & QRIS Dinamis 10 Menit | Membeli paket token via QRIS (dengan hitung mundur & *auto-renew*), VA, e-wallet, kartu, gerai | `PremiumView.vue` (QR display, *server-synced countdown*, *polling*, *invoice*) | `GET/POST /api/payments`, `GET .../qr`, `POST .../renew`, `POST .../cancel`, `DELETE .../:orderId`, `GET .../invoice`, `POST /api/payments/notify` | `IMPLEMENTED` |
| **F-16** | Pemantauan Kuota AI Admin & Kesehatan Sistem | Memantau status DB, penyimpanan, LibreOffice, dan kuota *provider* AI | Tidak ada halaman UI khusus (akses API langsung) | `GET /api/health`, `GET /api/admin/ai-usage` (`app.js`) | `IMPLEMENTED` |

### Penjelasan Rinci Fitur Utama

#### F-01 & F-02: Autentikasi Lokal (OTP) dan Google OAuth (`IMPLEMENTED`)
- **Tujuan & Masalah**: Mencegah akun palsu serta mempermudah akses pengguna melalui email/sandi atau akun Google.
- **Cara Akses & Interaksi**: Melalui `/#/daftar` (`RegisterView.vue`) dan `/#/masuk` (`LoginView.vue`). Pengguna mengisi formulir atau mengeklik tombol Google Sign-In (`GoogleSignInButton.vue`).
- **Perilaku Frontend & Backend**: Bila SMTP terkonfigurasi (`MAIL_HOST` aktif), `POST /api/auth/register` membuat akun belum terverifikasi dan mengirim OTP 6 digit (berlaku 10 menit, *cooldown* kirim ulang 60 detik, maks 5 percobaan). Bila SMTP tidak aktif, akun langsung terverifikasi. Untuk Google OAuth, `POST /api/auth/google` memverifikasi tanda tangan RS256 ID Token menggunakan JWKS resmi Google (`server/src/services/googleAuth.js`).
- **Interaksi Database & Output**: Menulis ke tabel `users` (`token_balance: 0`) dan `refresh_tokens`. Pengguna menerima `accessToken` JWT (disimpan hanya di memori JS) dan cookie `HttpOnly` `__Secure-runut_refresh`.

#### F-04 & F-05: Estimasi Biaya & Analisis Tulisan AI 6 Kategori (`IMPLEMENTED`)
- **Tujuan & Masalah**: Memberi kepastian biaya sebelum saldo terpotong, lalu mengidentifikasi pola kekakuan tulisan secara objektif.
- **Cara Akses & Interaksi**: Halaman `/#/analisis` (`AnalyzeView.vue`). Pengguna menempelkan teks atau mengunggah file, memeriksa kalkulasi jumlah kata dan biaya token, lalu mengeklik tombol analisis.
- **Perilaku Frontend & Backend**: `estimateJob()` memanggil `POST /api/analysis/estimate` (tanpa potong token). Saat analisis dimulai, `startJob()` mengirim `POST /api/analysis` dengan `idempotency_key`. Backend memvalidasi panjang teks (20 kata – 200.000 karakter), memotong token secara atomik sebelum pemanggilan AI, menjalankan statistik deterministik, validasi sitasi, analisis kemiripan, serta memecah teks per 6.000 karakter untuk diproses secara paralel (maks 3 *chunk* serentak) oleh *Free Multi-Model Registry*.
- **Interaksi Database & AI**: Menggunakan tabel `users`, `token_transactions`, `documents`, `document_files`, `analysis_results`, dan `issues`. Jika seluruh *chunk* AI gagal, sistem otomatis melakukan *refund* token ke `token_transactions`.
- **Output**: Laporan analisis lengkap (HTTP 201) yang otomatis mengarahkan pengguna ke `/#/hasil/:id`.

#### F-06: Persetujuan AI Eksplisit (*AI Consent*) (`PARTIALLY IMPLEMENTED`)
- **Temuan Investigasi**: Backend (`server/src/routes/analysis.js:270-272`) secara ketat mewajibkan `ai_consent === true` dan menolak permintaan dengan `400 AI_CONSENT_REQUIRED` jika tidak terpenuhi. Namun pada frontend (`src/views/AnalyzeView.vue`), properti `aiConsent` berawal dari nilai *default* `true` di `src/store/analysis.js` dan **tidak dirender sebagai kotak centang (*checkbox*) interaktif** di *template* HTML. Dengan demikian, gerbang persetujuan backend aktif, tetapi komponen persetujuan eksplisit di antarmuka pengguna belum lengkap.

#### F-07: Unggah Dokumen Multi-Format & OCR Hibrida (`IMPLEMENTED`)
- **Tujuan & Masalah**: Memungkinkan analisis langsung dari berkas TXT, DOC, DOCX, dan PDF (hingga 5 MB), termasuk PDF pindaian gambar.
- **Alur Teknis**: Frontend menyimpan berkas asli `.doc`/`.docx`/`.pdf` di IndexedDB (`runut_pending_files_v1`) agar tidak hilang saat berpindah halaman. Backend memverifikasi *magic bytes*, memeriksa keamanan arsip DOCX (anti ZIP-bomb, path traversal, XXE, VBA macro) dan PDF (anti `/JavaScript` & `/Launch`), mengonversi `.doc` lama via LibreOffice, serta menjalankan `tesseract.js` (`ind+eng`) khusus pada halaman PDF yang terdeteksi sebagai gambar pindaian.

#### F-08, F-09, F-10: Tinjauan Interaktif, Sitasi, Kemiripan & *Diff* (`IMPLEMENTED`)
- **Cara Akses**: Halaman `/#/hasil/:id` (`ResultView.vue`) dan `/#/bandingkan/:id` (`CompareView.vue`).
- **Interaksi**: `HighlightedText.vue` menampilkan teks dengan sorotan warna yang dapat diklik. `SuggestionCard.vue` menampilkan penjelasan, saran, dan tombol *Terapkan*/*Tolak*/*Batalkan* yang memanggil `PATCH /api/documents/:id/issues`. Jika temuan bertanda `needs_manual_review`, UI menampilkan dialog konfirmasi sebelum menerapkannya. Halaman *Bandingkan* menampilkan *diff* kata berbasis algoritma LCS (*Longest Common Subsequence*) per paragraf serta status preservasi template dari `GET /api/documents/:id/preservation`.

#### F-11 & F-12: Ekspor Dokumen Revisi (2-Phase Token) & Laporan Analisis Gratis (`IMPLEMENTED`)
- **Ekspor Dokumen Revisi (1 Token)**: Memakai protokol 2-tahap (`reserve` → `file` → `commit`/`cancel`) di `src/store/documents.js` dan `server/src/routes/documents.js`. Pada browser yang mendukung File System Access API (`showSaveFilePicker`), token baru benar-benar dipotong setelah berkas selesai ditulis ke disk pengguna. Bila dibatalkan atau gagal, reservasi dilepas tanpa memotong token.
- **Ekspor Laporan Analisis (0 Token)**: `GET /api/documents/:id/analysis-report?format=pdf|docx|annotated|json` menghasilkan laporan evaluasi warna-kode (6 warna legenda) atau salinan dokumen asli yang disorot tanpa mengubah berkas orisinal dan tanpa biaya token.

#### F-14 & F-15: Dompet Token, Pembelian Midtrans & QRIS Dinamis 10 Menit (`IMPLEMENTED`)
- **Cara Akses**: `/#/token` (`PremiumView.vue`) dan `/#/akun` (`AccountView.vue`).
- **Interaksi**: Pengguna memilih 1 dari 3 paket (`hemat` 5 token / Rp5.000, `populer` 10 token / Rp9.000, `lebih_hemat` 20 token / Rp16.000) dan 1 dari 10 metode pembayaran Midtrans. Untuk QRIS, backend menetapkan masa berlaku **10 menit (600 detik)**, frontend menampilkan kode QR lewat *proxy* aman `/api/payments/:orderId/qr`, menjalankan hitung mundur tersinkronisasi jam server, melakukan *polling* status tiap 10 detik, dan dapat memperbarui QR kedaluwarsa secara otomatis (`POST /api/payments/:orderId/renew`). Pelunasan diverifikasi oleh webhook SHA-512 (`POST /api/payments/notify`) sebelum token dikreditkan secara atomik.

---

# BAB 4. ARSITEKTUR SISTEM

## 4.1 Gambaran Umum Arsitektur

RUNUT menggunakan arsitektur **monolitik modular berpisah klien-server (*Modular Monolith Backend + SPA Frontend*)** yang fleksibel dijalankan pada berbagai topologi *deployment* (server tunggal Docker/Render/OCI, *serverless function* Vercel, maupun frontend Cloudflare Pages + backend terpisah).

Seluruh logika bisnis berada dalam satu layanan backend Express (`server/src/app.js`) yang terstruktur rapi ke dalam empat lapisan:
1. **Lapisan Presentasi (Frontend SPA)**: Vue 3 + Vite + Tailwind CSS (`src/`).
2. **Lapisan API & Middleware**: Express 4, Helmet, CORS, Rate Limiter, Multer, JWT Auth (`server/src/routes/`, `server/src/middleware/`).
3. **Lapisan Layanan Domain (*Services*)**: Analisis AI, *Prompt Engine*, Statistik/Sitasi/Kemiripan, Token, Pembayaran Midtrans, Pemrosesan & Preservasi Dokumen, OCR, dan Penyimpanan Objek (`server/src/services/`).
4. **Lapisan Persistensi (*Repositories*)**: Abstraksi 11 repositori (`server/src/repositories/`) yang mendukung PostgreSQL (`pg`) di produksi dan fallback JSON/memori lokal khusus pengembangan/pengujian.

### Diagram 4.1 Arsitektur Sistem Tingkat Tinggi RUNUT

```mermaid
flowchart TB
    User["Pengguna (Browser Web)"]
    FE["Frontend SPA\n(Vue 3 + Vite + Tailwind CSS)\nMemori JWT + IndexedDB"]

    subgraph Hosting ["Lapisan Routing / Reverse Proxy"]
        Proxy["Vercel Rewrite / Cloudflare Pages Function /\nCaddy Reverse Proxy / Express Static"]
    end

    subgraph Backend ["Backend REST API (Node.js 24 + Express 4)"]
        MW["Middleware Keamanan\n(Helmet, CORS, Rate Limiter, JWT Auth)"]
        Routes["Router API\n(/auth, /tokens, /analysis, /documents, /payments, /admin)"]
        AIOrch["Orkestrator AI & Prompt Engine\n(Free Model Registry + Quota + Chunking)"]
        DocEngine["Mesin Dokumen & Preservasi 3-Tahap\n(DOCX XML, PDF Editor, OCR, LibreOffice)"]
        PaySvc["Layanan Pembayaran & Token\n(Midtrans Core/Snap, Webhook SHA-512, 2-Phase Download)"]
        RetJob["Penjadwal Retensi\n(Interval 6 Jam, Retensi 30 Hari)"]
    end

    subgraph DataLayer ["Lapisan Data & Penyimpanan"]
        PG[("PostgreSQL 16 / Neon\n(15 Tabel, Migrasi v1-v11)")]
        ObjStore[("Penyimpanan Berkas Asli\n(OCI Object Storage / Cloudflare R2 /\nPostgreSQL BYTEA)")]
    end

    subgraph External ["Layanan Eksternal"]
        AIProv["Penyedia AI Gratis\n(OpenRouter, Gemini, Opsional Token Harbor & BeatAPI)"]
        Midtrans["Midtrans Payment Gateway\n(Core API QRIS/VA/E-Wallet + Snap Kartu)"]
        AcadAPI["API Akademik Publik\n(Crossref, OpenAlex, Unpaywall,\nSemantic Scholar, DOAJ, PMC)"]
        GoogleOAuth["Google OAuth JWKS & SMTP Mailer"]
    end

    User --> FE
    FE -->|"HTTPS /api/* (Bearer JWT + HttpOnly Cookie)"| Proxy
    Proxy --> MW
    MW --> Routes
    Routes --> AIOrch
    Routes --> DocEngine
    Routes --> PaySvc
    Routes --> PG
    RetJob --> PG

    AIOrch -->|"OpenAI-compat /chat/completions"| AIProv
    AIOrch -->|"Verifikasi DOI & Abstrak (Opsional)"| AcadAPI
    DocEngine --> ObjStore
    PaySvc -->|"Charge / Status / QR"| Midtrans
    Midtrans -->|"Webhook POST /api/payments/notify"| Proxy
    Routes --> GoogleOAuth
```

*Gambar 4.1: Arsitektur sistem tingkat tinggi RUNUT berdasarkan implementasi aktual di repositori.*

## 4.2 Arsitektur Frontend

Frontend (`src/`) dibangun sebagai *Single Page Application* menggunakan **Vue 3 (Composition API)** dengan *hash-based routing* (`createWebHashHistory()` di `src/router/index.js`) dan `base: './'` di `vite.config.js` agar kompatibel dengan berbagai lingkungan *static hosting*. Manajemen *state* menggunakan modul reaktif ringan berbasis `reactive()`/`ref()` bawaan Vue (`src/store/auth.js`, `src/store/analysis.js`, `src/store/documents.js`) tanpa ketergantungan Vuex/Pinia. Komunikasi HTTP dipusatkan di `src/utils/api.js` yang menyimpan *access token* hanya di variabel memori JavaScript dan menyertakan cookie *refresh* melalui `credentials: 'include'`.

## 4.3 Arsitektur Backend

Titik masuk server adalah `server/src/index.js` yang memanggil `start()` di `server/src/app.js` (atau diimpor sebagai *serverless handler* oleh `api/index.js` di Vercel). Setiap permintaan melewati urutan: ID permintaan (`X-Request-Id`) → *security headers* (`helmet`) → `Permissions-Policy` → `Cache-Control: no-store` untuk `/api` → validasi CORS → parser JSON (`limit: 1mb`) & cookie → pembatas laju (*rate limiter* spesifik per grup rute) → autentikasi JWT (`requireAuth`) → *handler* rute → *error handler* terpusat (`server/src/middleware/errors.js`).

## 4.4 Arsitektur API

API menganut gaya **RESTful JSON** (dengan pengecualian unggahan `multipart/form-data` via Multer dan unduhan biner `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `text/plain`, dan gambar QRIS `image/png`). Seluruh respons galat mengikuti skema seragam `{ error, code, request_id, details? }` tanpa pernah membocorkan *stack trace* pada galat 5xx. Operasi kritis (pemotongan token analisis, reservasi unduhan, pembelian/pembaruan QRIS) menerapkan kunci idempotensi (*idempotency key*).

## 4.5 Arsitektur Database

Di lingkungan produksi (`NODE_ENV=production`), RUNUT **mewajibkan PostgreSQL** (`DATABASE_URL`) dan menolak jatuh diam-diam ke penyimpanan memori (`server/src/repositories/index.js`). Skema dikelola oleh mesin migrasi transaksional `server/src/repositories/migrations.js` dengan *PostgreSQL advisory lock* (`pg_advisory_lock(728194651)`) dari versi **v1 hingga v11** (total 15 tabel). Di lingkungan pengembangan lokal tanpa `DATABASE_URL`, sistem otomatis memakai repositori memori yang dipersistensikan ke berkas JSON (`server/.data/runut-storage.json`).

## 4.6 Arsitektur Integrasi AI

Berbeda dari integrasi *single-provider* sederhana, RUNUT membangun **orkestrator AI multi-model berbiaya nol** (`aiModelRegistry.js`, `aiProvider.js`, `aiQuota.js`). Seluruh penyedia dipanggil melalui format OpenAI-compatible `/chat/completions`, dilindungi oleh kebijakan `STRICT_FREE_AI_ONLY=true` yang secara aktif memblokir penyedia/model berbayar dan model pensiun, dilengkapi *privacy gate*, *preflight* kuota, *cooldown tracker*, serta *live model discovery* untuk Gemini.

## 4.7 Arsitektur Pembayaran

Pembayaran ditangani sepenuhnya di sisi server melalui `server/src/services/payments.js` yang terintegrasi dengan **Midtrans Core API** (`/v2/charge`) untuk QRIS, Virtual Account, GoPay, ShopeePay, dan gerai ritel, serta **Midtrans Snap** (`/snap/v1/transactions`) khusus untuk kartu kredit/debit. Otoritas harga dan jumlah token 100% berasal dari konstanta `TOKEN_PACKAGES` di backend. Pengkreditan token hanya terjadi setelah verifikasi tanda tangan SHA-512 pada webhook atau konfirmasi status resmi Midtrans melalui transaksi atomik `markPaidIfPending`.

## 4.8 Arsitektur Pemrosesan Dokumen

Pemrosesan dokumen dibagi menjadi tiga jalur:
1. **Ekstraksi & Sanitasi Masuk**: Validasi *magic bytes*, pemindaian keamanan arsip DOCX/PDF, konversi `.doc` via LibreOffice, ekstraksi teks native, dan OCR hibrida (`tesseract.js`) bila PDF terdeteksi hasil pindaian.
2. **Preservasi Template 3-Tahap**: Pemetaan blok terproteksi (daftar pustaka, persamaan, kontrol konten), validasi rasio pertumbuhan teks (maks 1,15×), pengeditan XML DOCX *in-place* + *20-point structural fingerprint*, serta 5 strategi pengeditan PDF + restorasi latar belakang + validasi visual piksel.
3. **Pembuatan Laporan Analisis**: Generasi laporan terpisah (PDF/DOCX/Annotated) tanpa *watermark* RUNUT.

## 4.9 Arsitektur Penyimpanan (*Storage*)

Berkas dokumen asli yang diunggah pengguna disimpan secara tidak dapat diubah (*immutable*) untuk keperluan preservasi template saat ekspor. `server/src/services/fileStore.js` mendukung tiga penyedia produksi dengan prinsip **fail-closed (tanpa failover otomatis antarpenyedia)** dan kuota persisten di PostgreSQL:
1. **Oracle Cloud Object Storage (OCI)** (S3-compatible SigV4, kuota aplikasi 8 GB / 16 GB).
2. **Cloudflare R2** (S3-compatible SigV4, kuota aplikasi 8 GB, Class A 800K, Class B 8M + rekonsiliasi GraphQL).
3. **PostgreSQL BYTEA (`document_files`)** (default pada Vercel/Render+Neon, batas aplikasi 700 MB terkelola / 850 MB total DB).

## 4.10 Arsitektur *Deployment*

Repositori menyediakan konfigurasi siap pakai untuk **enam topologi *deployment*** (rincian lengkap pada Bab 15): Vercel Serverless + Neon, Cloudflare Pages + Functions Proxy, Render Free Docker + Neon, Docker Compose / Hugging Face Spaces, Oracle Cloud Always Free (ARM64) + Caddy, dan GitHub Codespaces.

---

# BAB 5. TUMPUKAN TEKNOLOGI (*TECHNOLOGY STACK*)

Bab ini merinci seluruh teknologi yang benar-benar terpasang dan digunakan pada repositori RUNUT, diverifikasi langsung dari `package.json`, `package-lock.json`, `server/package.json`, `server/package-lock.json`, `Dockerfile`, dan konfigurasi *deployment*.

## 5.1 Pembedaan Lapisan Teknologi

Agar tidak terjadi kerancuan konsep antara bahasa, *framework*, *runtime*, dan layanan eksternal:
- **Runtime**: Lingkungan eksekusi kode (*Node.js 24.x*).
- **Frontend Framework**: Pustaka antarmuka klien di browser (*Vue 3*).
- **Backend Framework**: Kerangka kerja HTTP/REST di server (*Express 4*).
- **Database**: Sistem manajemen basis data relasional persisten (*PostgreSQL 16*).
- **AI Provider**: Layanan eksternal penyedia inferensi LLM (*OpenRouter*, *Google Gemini AI Studio*, opsional *Token Harbor*, *BeatAPI*, *Groq*).
- **Payment Gateway**: Penyedia gerbang pembayaran dan penyelesaian transaksi (*Midtrans*).
- **Object Storage**: Penyimpanan biner berkapasitas besar (*Oracle Cloud Object Storage*, *Cloudflare R2*, atau *PostgreSQL BYTEA*).
- **Hosting Platform & Reverse Proxy**: Infrastruktur penyaji aplikasi dan penerus lalu lintas HTTPS (*Vercel*, *Cloudflare Pages*, *Render*, *Docker*, *Caddy*).
- **Queue / Concurrency Limiter**: Mekanisme pembatas antrean konversi (*in-memory semaphore* `createConversionLimiter` pada `libreOffice.js`; belum menggunakan *broker* antrean terpisah seperti Redis/RabbitMQ).

## 5.2 Tabel Lengkap Tumpukan Teknologi Terverifikasi

### Tabel 5.1 Daftar Teknologi, Versi Eksak, dan Penggunaan Aktual di RUNUT

| Teknologi | Versi Eksak | Lapisan | Tujuan Utama | Penggunaan Aktual di RUNUT (Bukti Berkas) |
|---|---|---|---|---|
| **Vue** | `3.5.43` (`^3.4.0`) | Frontend Framework | Membangun UI reaktif berbasis komponen (*Composition API*) | Seluruh tampilan di `src/views/*.vue` dan komponen `src/components/*.vue` |
| **Vue Router** | `4.6.4` (`^4.3.0`) | Frontend Routing | Navigasi SPA *hash-based* & *auth guard* | `src/router/index.js` (14 rute, *stale chunk recovery*) |
| **Vite** | `5.4.21` (`^5.2.0`) | Build Tool Frontend | *Dev server* cepat & *bundler* produksi ESM | `vite.config.js` (`base: './'`), `package.json` |
| **@vitejs/plugin-vue** | `5.2.4` (`^5.0.0`) | Build Plugin | Kompilasi Single File Component (`.vue`) | `vite.config.js` |
| **Tailwind CSS** | `3.4.19` | Styling | Utilitas CSS untuk tema *Swiss Editorial* | `tailwind.config.js`, `src/assets/main.css` |
| **PostCSS & Autoprefixer** | `8.5.28` / `10.6.1` | CSS Pipeline | Transformasi CSS & *vendor prefix* otomatis | `postcss.config.js` |
| **Font Awesome (CDN)** | `6.5.1` | Ikonografi UI | Ikon antarmuka dan kategori analisis | `index.html` (`cdnjs.cloudflare.com`) |
| **Node.js** | `24.x` (`v24.20.0` lokal) | Runtime | Menjalankan backend Express & skrip build/test | `package.json`, `Dockerfile` (`node:24-alpine`), `ci.yml` |
| **Express** | `4.22.3` (`^4.21.2`) | Backend Framework | Routing REST API, *middleware*, penyajian statis | `server/src/app.js`, `server/src/routes/*.js` |
| **pg (node-postgres)** | `8.23.1` (`^8.13.1`) | Database Driver | *Connection pooling* & transaksi SQL PostgreSQL | `server/src/repositories/postgres.js`, `migrations.js` |
| **PostgreSQL** | `16` (`postgres:16-alpine` / Neon) | Database | Penyimpanan relasional 15 tabel & transaksi atomik | `docker-compose.yml`, `ci.yml`, `migrations.js` |
| **bcryptjs** | `2.4.3` | Autentikasi / Kripto | *Hashing* kata sandi (12 *rounds* prod, 10 dev) | `server/src/routes/auth.js` |
| **jsonwebtoken** | `9.0.3` (`^9.0.2`) | Autentikasi | Penandatanganan & verifikasi *access token* JWT (`HS256`) | `server/src/middleware/auth.js` |
| **cookie-parser** | `1.4.7` (`^1.4.6`) | Middleware | Membaca cookie `HttpOnly` `__Secure-runut_refresh` | `server/src/app.js`, `server/src/middleware/auth.js` |
| **helmet** | `8.3.0` (`^8.0.0`) | Keamanan HTTP | Header CSP, HSTS, CORP, COOP, Referrer-Policy | `server/src/app.js:46-62` |
| **cors** | `2.8.6` (`^2.8.5`) | Keamanan HTTP | Validasi *origin* lintas domain dengan `credentials: true` | `server/src/app.js:71-89` |
| **express-rate-limit** | `7.5.1` (`^7.4.1`) | Keamanan API | 6 pembatas laju permintaan per grup rute | `server/src/app.js` (`auth/analysis/export/payment/webhook/admin`) |
| **multer** | `2.5.0` (`^2.0.1`) | File Upload | Parsing `multipart/form-data` di memori (maks 5 MB) | `server/src/routes/analysis.js` |
| **nodemailer** | `10.6.1` | Layanan Email | Pengiriman OTP 6 digit & tautan reset sandi via SMTP | `server/src/services/mailer.js` |
| **dotenv** | `16.6.1` (`^16.4.5`) | Konfigurasi | Memuat variabel lingkungan `.env` saat lokal | `server/src/config.js` |
| **mammoth** | `1.13.0` (`^1.9.1`) | Pemrosesan DOCX | *Fallback* ekstraksi teks DOCX bila XML *parser* gagal | `server/src/routes/analysis.js` |
| **jszip** | `3.10.2` | Pemrosesan DOCX | Membuka, memvalidasi, dan mengemas ulang arsip ZIP DOCX | `server/src/services/docxEditor.js`, `templatePreservationEngine.js` |
| **@xmldom/xmldom** | `0.9.12` | Pemrosesan XML | Manipulasi DOM `word/document.xml` *in-place* | `server/src/services/docxEditor.js`, `annotatedDocumentService.js` |
| **docx** | `9.10.0` (`^9.1.1`) | Generasi DOCX | Membuat dokumen DOCX teks polos & laporan analisis DOCX | `server/src/routes/documents.js`, `reports/reportDocxService.js` |
| **pdf-lib** | `1.17.1` | Pemrosesan PDF | Pengeditan PDF *in-place*, AcroForm, anotasi, *invoice*, laporan PDF | `pdfEditor.js`, `pdf.js`, `reports/reportPdfService.js` |
| **pdfjs-dist** | `6.5.438` | Inspeksi & Render PDF | Ekstraksi koordinat teks/font & *rendering* halaman PDF | `pdfEditor.js`, `ocr.js`, `pdfBackground.js` |
| **@napi-rs/canvas** | `1.2.0` | Grafis / Rasterisasi | *Canvas* native Node.js untuk render halaman PDF & perbandingan piksel | `ocr.js`, `pdfBackground.js`, `pdfEditor.js` |
| **tesseract.js** | `7.0.0` | OCR | Pengenalan teks pada halaman PDF pindaian (`ind.traineddata` + `eng.traineddata`) | `server/src/services/ocr.js` |
| **LibreOffice (`soffice`)** | Paket OS (`alpine`/`ubuntu`) | Konversi Dokumen | Konversi `.doc` → `.docx`, DOCX → PDF, dan opsi PDF → DOCX | `server/src/services/libreOffice.js`, `docxToPdf.js`, `Dockerfile` |
| **Midtrans (Core API + Snap)** | API v2 / Snap v1 | Payment Gateway | Pembuatan QRIS 10 menit, VA, e-wallet, kartu, webhook SHA-512 | `server/src/services/payments.js` |
| **OpenRouter / Gemini / Token Harbor / BeatAPI** | OpenAI-compat API | AI Providers | Inferensi LLM gratis multi-model untuk analisis & revisi blok | `server/src/services/aiModelRegistry.js`, `aiProvider.js` |
| **OCI Object Storage / Cloudflare R2** | S3-compatible SigV4 | Object Storage | Penyimpanan persisten berkas dokumen asli + kuota terukur | `ociObjectStorage.js`, `r2Storage.js`, `fileStore.js` |
| **node:test & supertest** | Bawaan Node 24 / `7.3.1` | Pengujian | 39 berkas uji (~221 kasus uji unit, integrasi, & keamanan) | `server/test/*.test.js` |
| **Semgrep, Gitleaks, Trivy** | CI Security Scanners | Keamanan CI/CD | SAST, pemindaian rahasia Git, dan kerentanan dependensi/Docker | `.github/workflows/ci.yml` |

## 5.3 Mengapa Teknologi-Teknologi Ini Dipilih?

- **Vue 3 + Tailwind CSS + Vite**: Ukuran bundel kecil, kurva belajar cepat, dan tanpa *overhead* pustaka *state* eksternal karena *reactivity* bawaan Vue sudah memadai untuk tiga *store* utama (`auth`, `analysis`, `documents`).
- **Node.js 24 + Express 4**: Ekosistem lengkap untuk pemrosesan dokumen (`jszip`, `@xmldom/xmldom`, `pdf-lib`, `pdfjs-dist`, `tesseract.js`), mendukung `node:test` bawaan tanpa *test runner* tambahan, dan `fetch` native untuk komunikasi API AI/Midtrans/Akademik.
- **PostgreSQL 16**: Mendukung transaksi ACID penuh, penguncian baris (`SELECT ... FOR UPDATE`), *advisory lock* migrasi, tipe `JSONB`, dan *partial unique index* yang krusial untuk idempotensi dompet token dan pembayaran.
- **Zero-Cost Ecosystem**: Seluruh pilihan penyimpanan (Neon Free / OCI Always Free / R2 Free), AI (*Free Model Registry*), dan *hosting* (Vercel / Render / Cloudflare Pages / Oracle Always Free) dirancang agar operasional dapat dimulai dengan biaya infrastruktur mendekati nol.

---

# BAB 6. PENJELASAN SISTEM FRONTEND

## 6.1 Tanggung Jawab Frontend

Frontend (`src/`) bertanggung jawab atas antarmuka interaktif, umpan balik *real-time*, pravalidasi dasar untuk pengalaman pengguna (UX), pengelolaan draf lokal sementara, tampilan sorotan warna & *diff* teks, hitung mundur QRIS tersinkronisasi jam server, serta orkestrasi protokol unduhan 2-tahap di sisi browser. **Frontend tidak pernah dipercaya sebagai sumber kebenaran (*source of truth*) untuk saldo token, harga paket, maupun status pembayaran.**

## 6.2 Titik Masuk Aplikasi (*Entry Point*)

Berkas `index.html` memuat font `Inter`, `JetBrains Mono`, dan ikon Font Awesome `6.5.1`, lalu menjalankan `src/main.js`. Pada `src/main.js`, aplikasi **memulihkan sesi lebih dulu** melalui `auth.init()` sebelum me-*mount* Vue (`auth.init().finally(() => createApp(App).use(router).mount('#app'))`) agar halaman terproteksi tidak berkedip mengarahkan ke halaman masuk saat cookie *refresh* masih valid. Komponen akar `src/App.vue` menyusun tata letak global (`AppHeader`, `<router-view />`, `AppFooter`) dan memantau perubahan status `job.status` dari `running` ke `done` untuk otomatis menavigasikan pengguna ke `/#/hasil/:documentId`.

## 6.3 Routing dan Perlindungan Rute (`src/router/index.js`)

Aplikasi menggunakan `createWebHashHistory()` dengan **14 rute**:
- **Publik**: `/` (`landing`), `/tentang` (`about`), `/:pathMatch(.*)*` (`notfound`).
- **Khusus Tamu (`meta.guest`)**: `/masuk` (`login`), `/daftar` (`register`), `/lupa-sandi` (`forgot`), `/atur-ulang` (`reset`). Jika pengguna sudah login, otomatis dialihkan ke `/analisis`.
- **Terproteksi (`meta.auth`)**: `/analisis` (`analyze`), `/hasil/:id?` (`result`), `/bandingkan/:id?` (`compare`), `/dokumen/:id` (`document-detail`), `/riwayat` (`history`), `/token` (alias `/beli-token`, `/isi-token`, `/premium`), `/akun` (`account`). Jika belum login, dialihkan ke `/masuk?redirect=<tujuan>`.
- **Pemulihan *Stale Chunk***: `router.onError` dan event `vite:preloadError` memicu `recoverStaleChunk()` dengan batas *throttle* 15 detik (`sessionStorage: runut_chunk_reload_at`) agar pengguna tidak menemui layar kosong setelah *deploy* aset baru.

## 6.4 Struktur Halaman dan Komponen

- **14 Halaman (`src/views/`)**: `LandingView`, `AboutView`, `LoginView`, `RegisterView`, `ForgotPasswordView`, `ResetPasswordView`, `AnalyzeView`, `ResultView`, `CompareView`, `DocumentDetailView`, `HistoryView`, `PremiumView`, `AccountView`, `NotFoundView`.
- **12 Komponen Reusable (`src/components/`)**: `AppHeader` (termasuk *global analysis job status bar* dan lencana saldo token), `AppFooter`, `AuthCard`, `BaseButton`, `BaseCard`, `BaseModal` (teleport ke `body`, dukung `Escape`), `FeatureCard`, `FormInput`, `GoogleSignInButton` (memuat GSI client dan membaca `google_client_id` dari env atau `/api/health`), `HighlightedText` (menggabungkan sorotan isu AI dengan penanda deterministik sitasi/kemiripan/frasa berulang), `SectionLabel`, dan `SuggestionCard`.

## 6.5 Manajemen State & Komunikasi API (`src/store/`, `src/utils/api.js`)

| Modul | Penyimpanan | Tanggung Jawab Utama |
|---|---|---|
| `src/utils/api.js` | Memori JS (`accessToken`) + Cookie `HttpOnly` | Klien HTTP terpusat; menyisipkan `Authorization: Bearer`; *deduplication* `refreshPair()` agar beberapa error `401` paralel tidak memicu *race condition* rotasi token; unduhan biner `fetchBlob()`/`saveBlob()`. |
| `src/store/auth.js` | Reactive JS | Status `auth.user` dan `auth.ready`; aksi `login`, `register`, `verifyOtp`, `loginWithGoogle`, `logout`, `refreshProfile`, `setBalance`. |
| `src/store/analysis.js` | Reactive JS + `sessionStorage` (`runut_editor_draft_v1`) + **IndexedDB** (`runut_pending_files_v1`) | Menyimpan draf teks/judul lintas navigasi, menyimpan objek `File` biner asli (DOC/DOCX/PDF) di IndexedDB agar tidak hilang saat pengguna berpindah ke `/token` lalu kembali, serta menjalankan `estimateJob()` dan `startJob()`. |
| `src/store/documents.js` | `sessionStorage` (`runut_current_v2`) | Cache dokumen aktif, operasi CRUD dokumen (`list`, `get`, `decide`, `restore`, `rename`, `removeMany`), dan orkestrasi **unduhan 2-tahap** (`download`, `confirmDownload`, `cancelDownload`). |

## 6.6–6.15 Alur Antarmuka Kunci dan Pemisahan Validasi

### Alur Aksi Analisis Tulisan di Frontend (`AnalyzeView.vue` → `src/store/analysis.js`)

```text
Pengguna mengisi teks / mengunggah berkas (.txt, .doc, .docx, .pdf <= 5 MB)
        |
        v
[Jika berkas diunggah] Frontend simpan biner asli ke IndexedDB (pending_upload)
& panggil POST /api/analysis/estimate untuk ekstraksi teks + estimasi biaya (0 token)
        |
        v
Frontend tampilkan 4 metrik: Jumlah Kata | Biaya Token | Saldo Tersedia | Sisa Saldo
        |
        v
Pengguna klik "Analisis"
        |
        v
Frontend pravalidasi dasar (>= 20 kata, <= 200.000 karakter, saldo cukup, aiConsent=true*)
        |  (*Catatan audit: aiConsent default true; belum ada checkbox eksplisit di template)
        v
Frontend buat idempotency_key unik & kirim POST /api/analysis (FormData jika ada berkas)
        |
        v
AppHeader & AnalyzeView tampilkan status "running" + penghitung detik (elapsed timer)
        |
        v
Backend validasi ulang, potong token atomik, jalankan AI, simpan DB, kembalikan HTTP 201
        |
        v
Frontend perbarui auth.setBalance(), simpan dokumen ke store, hapus pendingFile IndexedDB,
& App.vue otomatis arahkan pengguna ke /#/hasil/:documentId
```

### Antarmuka Pembayaran, QRIS & Hitung Mundur (`PremiumView.vue`)
- **Tampilan QRIS**: Mengambil gambar QRIS melalui *endpoint* terautentikasi `GET /api/payments/:orderId/qr` sebagai `Blob`, lalu menampilkannya di dalam kontainer `.qr-keep-light` (latar putih wajib agar tetap terbaca pemindai kamera meskipun browser berada dalam *dark mode*).
- **Hitung Mundur Tersinkronisasi Server**: `syncClockOffset()` menghitung selisih waktu server terhadap jam perangkat pengguna agar hitung mundur `MM:SS` tidak meleset bila jam lokal pengguna salah. Teks hitung mundur berubah warna aksen merah (`#FF3000`) saat tersisa `<= 60 detik`.
- **Auto-Polling & Auto-Renewal**: `startPoll()` memeriksa status ke `GET /api/payments/:orderId` tiap 10 detik. Saat hitungan mundur mencapai `00:00`, frontend memanggil `POST /api/payments/:orderId/renew` untuk menerbitkan QRIS baru secara idempoten (setelah backend terlebih dahulu mengecek apakah pembayaran detik terakhir sudah masuk).

### Antarmuka Unduhan 2-Tahap (`ResultView.vue`, `DocumentDetailView.vue`, `documents.js`)
- Pada browser Chromium modern (Chrome/Edge), frontend menggunakan `window.showSaveFilePicker()` sehingga setelah `POST .../download/reserve` dan pengambilan biner `GET .../download/file?tx=...`, token baru dipotong (`POST .../commit`) sesudah berkas benar-benar selesai ditulis ke disk pengguna. Jika pengguna menekan *Cancel* pada dialog penyimpanan (`AbortError`), frontend memanggil `POST .../cancel` sehingga token tidak berkurang.
- Pada browser tanpa `showSaveFilePicker` (Firefox/Safari/Mobile), frontend memicu unduhan standar (`saveBlob`) lalu menampilkan dialog konfirmasi eksplisit (*Konfirmasi Simpan (-1 Token)* atau *Batalkan*).

### Pemisahan Keamanan: Browser vs Backend

| Operasi | Dikerjakan di Browser (UX) | Wajib Divalidasi & Ditegakkan di Backend (Keamanan) |
|---|---|---|
| Hitung kata & estimasi token | Pratinjau cepat real-time | Perhitungan otoritatif `countWords()` & `calculateTokenCost()` di `tokens.js` |
| Cek kecukupan saldo | Menonaktifkan tombol & tampilkan tautan `/token` | `UPDATE users ... WHERE token_balance >= $2` atomik di PostgreSQL |
| Harga & jumlah token paket | Menampilkan katalog `TOKEN_PACKAGES` | Nilai Rupiah & jumlah token 100% diambil dari konstanta server |
| Status lunas pembayaran & QRIS *expiry* | *Countdown* visual & *polling* UI | Verifikasi webhook SHA-512 Midtrans + `expires_at` server + `markPaidIfPending` |
| Kepemilikan dokumen & riwayat | Menyaring daftar tampilan | Pemeriksaan `doc.user_id === req.user.id` (`403 Forbidden`) pada setiap rute |

---

# BAB 7. PENJELASAN SISTEM BACKEND

## 7.1 Tanggung Jawab Backend

Backend (`server/src/`) bertindak sebagai satu-satunya otoritas untuk autentikasi, manajemen sesi, otorisasi kepemilikan data, perhitungan biaya & pemotongan token atomik, orkestrasi pemanggilan AI, validasi keamanan berkas unggahan, preservasi template dokumen, pemrosesan pembayaran Midtrans, serta penjadwalan pembersihan data retensi 30 hari.

## 7.2 Titik Masuk Server & Rantai *Middleware* (`server/src/index.js`, `server/src/app.js`)

Saat `node src/index.js` dijalankan, fungsi `start()` (`server/src/app.js:260-293`) mengeksekusi urutan:
1. `validateProductionConfig()` — memblokir *startup* di `NODE_ENV=production` jika `JWT_ACCESS_SECRET` bersifat sementara (*ephemeral*) atau `DATABASE_URL` kosong.
2. `checkStartupConfig()` — mencetak peringatan konfigurasi (SMTP, Midtrans, AI, `FRONTEND_URL`).
3. `initStorage()` — menghubungkan PostgreSQL dan menjalankan migrasi skema v1–v11 (gagal keras di produksi jika DB tidak terhubung).
4. `getDocumentProcessingCapabilities()` — mendeteksi ketersediaan biner LibreOffice.
5. `createApp()` & `startRetentionJob(6 jam)` — memasang rantai *middleware* Express (`x-powered-by` dimatikan, `trust proxy: 1`, `attachRequestId`, `helmet`, `Permissions-Policy`, `Cache-Control: no-store` untuk `/api`, `cors`, `express.json({ limit: '1mb' })`, `cookieParser`, 6 *rate limiter*, seluruh grup rute API, penyajian statis `dist/` bila ada, `notFound`, dan `errorHandler`).
6. Penanganan *graceful shutdown* pada sinyal `SIGINT`/`SIGTERM` untuk menutup server HTTP dan *connection pool* PostgreSQL secara bersih.

## 7.3 Inventaris Lengkap Endpoint API Terverifikasi

Seluruh *endpoint* berikut diverifikasi langsung dari `server/src/app.js` dan `server/src/routes/*.js`:

### Tabel 7.1 Daftar Lengkap Endpoint REST API RUNUT

| Endpoint API | Metode | Auth / Limiter | Input Utama | Pemrosesan Backend | Respons |
|---|---|---|---|---|---|
| `/api/health` | `GET` | Publik | — | Ping DB, versi skema, cek LibreOffice, status AI/mail/Google | `200`/`503` JSON status sistem |
| `/api/auth/register` | `POST` | Publik, `authLimiter` (30/15m) | `{ name, email, password }` | Validasi, hash `bcryptjs`, kirim OTP (jika SMTP aktif) atau aktifkan akun (saldo awal 0 token) | `201` `{ requires_verification }` atau `{ user, accessToken }` |
| `/api/auth/verify-otp` | `POST` | Publik, `authLimiter` | `{ email, otp }` | Verifikasi HMAC-SHA256 OTP (maks 5 coba, TTL 10m), aktifkan akun | `200` `{ user, accessToken }` + cookie refresh |
| `/api/auth/resend-otp` | `POST` | Publik, `authLimiter` | `{ email }` | Cek *cooldown* 60 detik, kirim ulang OTP via SMTP | `200` respons generik (anti-enumerasi) |
| `/api/auth/login` | `POST` | Publik, `authLimiter` | `{ email, password }` | `bcrypt.compare` (dengan *dummy hash* anti-timing), blokir akun belum verifikasi/Google-only | `200` `{ user, accessToken }` + cookie refresh |
| `/api/auth/google` | `POST` | Publik, `authLimiter` | `{ credential }` | Verifikasi RS256 JWKS Google (`googleAuth.js`), *anti-pre-hijacking*, buat/tautkan akun (saldo awal 0 token) | `200` `{ user, accessToken }` + cookie refresh |
| `/api/auth/refresh` | `POST` | Cookie, `authLimiter` | Cookie `__Secure-runut_refresh` | Cek SHA-256 di `refresh_tokens`; deteksi *reuse* (cabut semua sesi + naikkan `token_version`); rotasi token | `200` `{ accessToken }` + cookie baru |
| `/api/auth/logout` | `POST` | Cookie | Cookie refresh | Cabut token di DB & hapus cookie `__Secure-runut_refresh` dan `runut_rt` | `200` `{ ok: true }` |
| `/api/auth/me` | `GET` | `requireAuth` | Header Bearer JWT | Muat profil user & ringkasan saldo token | `200` `{ user }` |
| `/api/auth/forgot-password` | `POST` | Publik, `authLimiter` | `{ email }` | Buat token tautan (30m) + OTP (10m), kirim email via SMTP | `200` respons generik |
| `/api/auth/reset-password` | `POST` | Publik, `authLimiter` | `{ token, password }` atau `{ email, otp, password }` | Verifikasi `timingSafeEqual`, perbarui `password_hash`, naikkan `token_version`, cabut semua refresh token | `200` `{ ok: true }` |
| `/api/tokens/packages` | `GET` | Publik | — | Kembalikan konstanta `TOKEN_PACKAGES` & tarif kata | `200` `{ packages, pricing }` |
| `/api/tokens` | `GET` | `requireAuth` | — | Hitung `balance`, `reserved_tokens`, `available_balance`, total beli/pakai/refund | `200` ringkasan dompet token |
| `/api/tokens/transactions` | `GET` | `requireAuth` | `?limit=&type=` | Ambil riwayat `token_transactions` & `download_transactions` milik user | `200` daftar mutasi & ringkasan |
| `/api/tokens/downloads` | `GET` | `requireAuth` | `?limit=` | Ambil riwayat transaksi unduhan 2-tahap milik user | `200` daftar transaksi unduhan |
| `/api/analysis/estimate` | `POST` | `requireAuth`, Multer 1 file | JSON `{ text }` atau `file` | Ekstrak teks (TXT/DOC/DOCX/PDF/OCR), hitung kata & estimasi token tanpa potong saldo | `200` `{ word_count, token_cost, can_analyze, ... }` |
| `/api/analysis` | `POST` | `requireAuth`, `analysisLimiter` (10/1m), Multer (1+5 file) | `text`/`file`, `ai_consent`, opsional `reference_files`, `Idempotency-Key` | Validasi, potong token atomik, statistik + sitasi + kemiripan + AI paralel, simpan DB & file asli, *auto-refund* jika gagal | `201` `{ document, analysis, issues, meta }` |
| `/api/documents` | `GET` | `requireAuth` | `?q=&status=` | Daftar dokumen milik user beserta jumlah isu aktif | `200` `{ documents }` |
| `/api/documents` | `DELETE` | `requireAuth` | `{ ids: [...] }` (1–50 ID) | Hapus massal dokumen milik user beserta berkas di storage persisten | `200` `{ deleted }` |
| `/api/documents/:id` | `GET` | `requireAuth` | Param `:id` | Ambil dokumen, analisis terakhir, daftar isu, dan `revised_text` | `200` `{ document, analysis, issues }` |
| `/api/documents/:id/issues` | `PATCH` | `requireAuth` | `{ decisions }` atau `{ accept_all: true }` | Validasi posisi (`STALE_POSITION`) & konfirmasi manual (`NEEDS_MANUAL`), perbarui isu & bangun ulang `revised_text` | `200` dokumen & isu terbaru |
| `/api/documents/:id/restore` | `POST` | `requireAuth` | Param `:id` | Reset semua isu ke `active` dan pulihkan teks asli | `200` dokumen terpulihkan |
| `/api/documents/:id/title` | `PATCH` | `requireAuth` | `{ title }` (maks 255 kar) | Perbarui judul dokumen milik user | `200` `{ document }` |
| `/api/documents/:id/preservation` | `GET` | `requireAuth` | Param `:id` | Verifikasi integritas & status preservasi template DOCX/PDF asli | `200` laporan preservasi |
| `/api/documents/:id/analysis-report` | `GET` | `requireAuth`, `exportLimiter` (30/1m) | `?format=json\|pdf\|docx\|annotated` | Bangun laporan analisis gratis (0 token) atau dokumen asli beranotasi warna | `200` JSON / PDF / DOCX biner |
| `/api/documents/:id/download/reserve` | `POST` | `requireAuth`, `exportLimiter` | `{ format }`, `Idempotency-Key` | Fase A.1: Kunci baris user (`FOR UPDATE`), reservasi 1 token (TTL 300s) | `201` `{ transaction_id, expires_at }` |
| `/api/documents/:id/download/file` | `GET` | `requireAuth`, `exportLimiter` | `?tx=<txId>` | Fase A.2: Bangun & validasi artefak ekspor (`prepareExportArtifact`), tandai `file_prepared` atau `failed` | `200` berkas biner (PDF/DOCX/TXT) |
| `/api/documents/:id/download/:txId/commit` | `POST` | `requireAuth`, `exportLimiter` | Param `:id`, `:txId` | Fase B: Potong 1 token secara atomik & catat ledger `download_commit:<txId>` | `200` `{ status: 'committed', balance }` |
| `/api/documents/:id/download/:txId/cancel` | `POST` | `requireAuth`, `exportLimiter` | Param `:id`, `:txId` | Fase B (alt): Batalkan reservasi & lepaskan 1 token tertahan | `200` `{ status: 'cancelled' }` |
| `/api/documents/:id/download` | `GET` | `requireAuth`, `exportLimiter` | `?format=txt\|docx\|pdf` | Unduhan langsung 1-langkah (internal: *reserve* → *build* → *commit* atomik) | `200` berkas biner |
| `/api/payments` | `GET` | `requireAuth` | — | Katalog paket, metode Midtrans, saldo, dan 20 pesanan terakhir | `200` data pembayaran |
| `/api/payments` | `POST` | `requireAuth`, `paymentLimiter` (30/15m) | `{ package_id, method }` | Hitung harga di server, buat order Midtrans Core/Snap, simpan status `pending` | `201` `{ payment, instructions }` |
| `/api/payments/:orderId` | `GET` | `requireAuth` | Param `:orderId` | Cek status terbaru ke Midtrans `GET /v2/:orderId/status`, selesaikan bila lunas | `200` `{ payment, token_balance }` |
| `/api/payments/:orderId/qr` | `GET` | `requireAuth` | Param `:orderId` | *Proxy* gambar QRIS asli dari Midtrans dengan validasi *whitelist* host anti-SSRF | `200` `image/png` (`no-store`) |
| `/api/payments/:orderId/renew` | `POST` | `requireAuth`, `paymentLimiter` | Param `:orderId` | Perbarui QRIS kedaluwarsa secara idempoten (cek pembayaran detik terakhir dahulu) | `200`/`201` `{ payment }` |
| `/api/payments/:orderId/cancel` | `POST` | `requireAuth`, `paymentLimiter` | Param `:orderId` | Batalkan pesanan `pending` (tolak `409` jika sudah `paid`) | `200` `{ payment }` |
| `/api/payments/:orderId` | `DELETE` | `requireAuth`, `paymentLimiter` | Param `:orderId` | Hapus catatan riwayat pembayaran milik user (tidak mengubah saldo token) | `200` `{ ok: true }` |
| `/api/payments/:orderId/invoice` | `GET` | `requireAuth` | Param `:orderId` | Bangun & unduh bukti pembayaran PDF bersih (`buildPdf`) | `200` `application/pdf` |
| `/api/payments/notify` | `POST` | Webhook Midtrans, `webhookLimiter` (120/1m) | Payload JSON Midtrans | Verifikasi SHA-512 `timingSafeEqual`, cek IDR & nominal, `markPaidIfPending`, kredit token atomik | `200` `{ ok: true }` |
| `/api/admin/ai-usage` | `GET` | `requireAuth`, `adminLimiter` (30/1m) + `ADMIN_EMAILS` | `?live=true` | Snapshot kuota AI in-memory + opsional limit akun OpenRouter (`fail-closed` jika bukan admin) | `200` laporan kuota AI |

## 7.4 Contoh Struktur Request dan Response (Tanpa Rahasia)

```json
// Contoh Request: POST /api/analysis/estimate
{
  "text": "Penelitian ini bertujuan untuk menganalisis efektivitas pembelajaran daring..."
}

// Contoh Response: 200 OK
{
  "word_count": 1240,
  "char_count": 8912,
  "token_cost": 2,
  "balance": 10,
  "balance_after": 8,
  "sufficient_balance": true,
  "too_short": false,
  "too_large": false,
  "can_analyze": true,
  "min_words": 20,
  "words_per_token": 1000,
  "max_chars": 200000
}
```

## 7.5 Logging, Penanganan Galat & Pekerjaan Latar Belakang

- **Error Handling (`server/src/middleware/errors.js`)**: Semua rute dibungkus `asyncHandler()`. Galat terkendali menggunakan kelas `HttpError(status, message, { code, retryable })`. Galat tak terduga (`5xx`) dicatat sebagai JSON terstruktur `{ event: 'api_error', request_id, status, code, path, reason }` tanpa membocorkan *stack trace* ke klien.
- **Security Logging (`server/src/services/securityLog.js`)**: Mencatat peristiwa keamanan (seperti *reuse* refresh token, tanda tangan webhook tidak valid, atau `>= 5` kegagalan login dalam 15 menit) sambil menyensor otomatis kunci yang cocok dengan pola `/secret|password|token|key|cookie/i`.
- **Pekerjaan Latar Belakang (`server/src/services/retention.js`)**: Tidak menggunakan *worker process* eksternal; menggunakan `setInterval` (`timer.unref()`) setiap **6 jam** di dalam proses Express untuk menghapus dokumen kedaluwarsa (>30 hari), mencabut `refresh_tokens` lama (>7 hari setelah dicabut/kedaluwarsa), dan melepaskan reservasi unduhan yang habis masa berlakunya.

---

# BAB 8. DATABASE DAN MANAJEMEN DATA

## 8.1 Gambaran Umum Database

RUNUT menggunakan **PostgreSQL** (`pg.Pool` dengan `max: 10`, `idleTimeoutMillis: 30000`, `statement_timeout: 15000`) sebagai basis data produksi wajib (`server/src/repositories/postgres.js`). Untuk pengembangan lokal tanpa `DATABASE_URL`, repositori secara transparan beralih ke `server/src/repositories/memory.js` yang menyimpan data ke berkas JSON `server/.data/runut-storage.json` (dan menyimpan biner `document_files` di `Map` memori). Di `NODE_ENV=production`, kegagalan koneksi PostgreSQL akan menghentikan server secara eksplisit (*fail-fast*).

## 8.2 Riwayat Migrasi Skema (`server/src/repositories/migrations.js`)

Seluruh perubahan skema dijalankan otomatis saat *startup* dengan perlindungan **PostgreSQL Session Advisory Lock (`pg_advisory_lock(728194651)`)** dan dicatat pada tabel `schema_migrations`:

| Versi | Nama Migrasi | Perubahan Utama |
|---|---|---|
| **v1** | `initial_schema` | Fungsi trigger `set_updated_at()` + 7 tabel inti (`users`, `token_transactions`, `documents`, `analysis_results`, `issues`, `payments`, `refresh_tokens`). |
| **v2** | `cleanup_legacy_columns_and_harden_constraints` | Menghapus kolom langganan lama (`is_premium`, `premium_until`, `premium_days`, `locked`), menambah trigger `updated_at`, dan memperkuat *CHECK constraint*. |
| **v3** | `download_transactions_two_phase_reservation` | Menambah tabel `download_transactions` untuk proteksi token unduhan 2-tahap. |
| **v4** | `payments_qris_dynamic_expiration_and_reconciliation` | Menambah `last_webhook_at`, `replaced_by_order_id`, `replaces_order_id`, `reconciliation_flag` pada `payments`. |
| **v5** | `document_files_persistent_storage` | Menambah tabel `document_files` (`bytea`, batas 10 MB) untuk preservasi dokumen asli. |
| **v6** | `document_files_cloudflare_r2_metadata` | Membuat `content` *nullable* serta menambah `storage_provider` (`postgres`/`r2`) dan `storage_key`. |
| **v7** | `r2_persistent_usage_quota_accounting` | Menambah tabel `r2_monthly_usage` dan `r2_quota_reservations`. |
| **v8** | `oci_object_storage_provider_and_persistent_quota` | Memperluas `storage_provider` ke `'oci'` + menambah `object_storage_monthly_usage` dan `object_storage_quota_reservations`. |
| **v9** | `ai_provider_quota_tracking` | Menambah tabel `ai_provider_quotas` untuk pelacakan kuota & *cooldown* penyedia AI. |
| **v10** | `token_transactions_bonus_type` | Memperluas `CHECK` kolom `token_transactions.type` agar menerima `'bonus'`. |
| **v11** | `object_storage_monthly_usage_postgres_provider` | Memperluas `CHECK` `object_storage_monthly_usage.provider` agar menerima `'postgres'`. |

## 8.3 Diagram Relasi Entitas (*Entity Relationship Diagram*)

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "memiliki sesi"
    users ||--o{ token_transactions : "memiliki mutasi"
    users ||--o{ payments : "membuat pesanan"
    users ||--o{ documents : "memiliki naskah"
    users ||--o{ download_transactions : "mereservasi unduhan"
    users ||--o{ document_files : "memiliki berkas asli"

    documents ||--o{ analysis_results : "menghasilkan analisis"
    documents ||--o| document_files : "menyimpan berkas asli"
    documents ||--o{ download_transactions : "diekspor melalui"

    analysis_results ||--o{ issues : "memiliki temuan"
    token_transactions ||--o| download_transactions : "mencatat potongan"

    r2_monthly_usage ||--o{ r2_quota_reservations : "mengunci kuota R2"
    object_storage_monthly_usage ||--o{ object_storage_quota_reservations : "mengunci kuota OCI/PG"

    users {
        uuid id PK
        text name
        text email UK
        text password_hash
        int token_balance
        bool email_verified
        text google_id UK
        text auth_provider
        int token_version
    }

    token_transactions {
        uuid id PK
        uuid user_id FK
        text type
        int amount
        int balance_after
        text reference_type
        text reference_id
        text idempotency_key UK
        jsonb meta
    }

    payments {
        uuid id PK
        uuid user_id FK
        text order_id UK
        text package_id
        int token_amount
        text method
        int amount
        text status
        text replaced_by_order_id
        text reconciliation_flag
        timestamptz expires_at
        timestamptz paid_at
    }

    documents {
        uuid id PK
        uuid user_id FK
        text title
        text original_text
        text revised_text
        int word_count
        int token_cost
        text file_name
        text status
        timestamptz expires_at
    }

    analysis_results {
        uuid id PK
        uuid document_id FK
        jsonb stats
        int token_cost
        text ai_provider
        text ai_model
        int ai_latency_ms
        text ai_status
    }

    issues {
        uuid id PK
        uuid analysis_id FK
        text category
        int start_pos
        int end_pos
        text snippet
        text suggestion
        bool needs_manual_review
        text decision
    }

    download_transactions {
        uuid id PK
        uuid user_id FK
        uuid document_id FK
        text export_format
        int reserved_tokens
        int committed_tokens
        text state
        text idempotency_key UK
        uuid token_transaction_id FK
        timestamptz expires_at
    }

    document_files {
        uuid document_id PK,FK
        uuid user_id FK
        text ext
        int size_bytes
        text sha256
        bytea content
        text storage_provider
        text storage_key
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }

    r2_monthly_usage {
        text month PK
        bigint managed_bytes
        bigint class_a_ops
        bigint class_b_ops
        bool quota_halted
    }

    r2_quota_reservations {
        uuid id PK
        text month FK
        text op_class
        bigint reserved_bytes
        text state
    }

    object_storage_monthly_usage {
        text provider PK
        text month PK
        bigint managed_bytes
        bigint api_requests
        bigint outbound_bytes
    }

    object_storage_quota_reservations {
        uuid id PK
        text provider FK
        text month FK
        bigint reserved_bytes
        text state
    }

    ai_provider_quotas {
        text provider_id PK
        text model_id PK
        int remaining_requests
        timestamptz cooldown_until
        bool enabled
    }

    schema_migrations {
        int version PK
        text name
        timestamptz applied_at
    }
```

*Gambar 8.1: Diagram relasi entitas (ERD) untuk seluruh 15 tabel PostgreSQL RUNUT pasca-migrasi v11.*

## 8.4–8.11 Rincian Tabel Utama, Siklus Hidup Data & Keamanan

| Kelompok Data | Tabel | Kolom Kunci & Kendala (*Constraints*) | Siklus Hidup & Catatan Keamanan |
|---|---|---|---|
| **Data Pengguna & Sesi** | `users`, `refresh_tokens` | `users.token_balance >= 0`; `UNIQUE (lower(email))`; `UNIQUE (google_id)`; `refresh_tokens.token_hash` (SHA-256 unik). | `USER_COLUMNS` memblokir pembaruan langsung `token_balance` dari input klien. `token_version` dinaikkan saat reset sandi atau deteksi *reuse* refresh token agar semua JWT lama langsung tidak berlaku. |
| **Saldo & Buku Besar Token** | `token_transactions` | `type IN ('purchase','usage','refund','bonus')`, `amount <> 0`, `balance_after >= 0`, `UNIQUE (user_id, idempotency_key)`. | *Append-only ledger* untuk jejak audit penuh. Pemotongan saldo memakai `UPDATE ... WHERE token_balance >= $2` dalam transaksi SQL sehingga saldo tidak pernah negatif. |
| **Transaksi Pembayaran** | `payments` | `UNIQUE (order_id)`, `amount > 0`, `status IN ('pending','paid','failed','expired','cancelled','refunded')`, kolom rantai pembaruan QRIS (`replaces_order_id`, `replaced_by_order_id`). | Transisi ke `paid` hanya melalui `markPaidIfPending` (`WHERE status <> 'paid'`) agar webhook duplikat tidak pernah mengkredit token dua kali. |
| **Dokumen & Hasil Analisis** | `documents`, `analysis_results`, `issues` | `documents.status IN ('analyzed','revising','completed')`; `issues.decision IN ('active','applied','rejected')`, `end_pos >= start_pos`. | `documents.expires_at` otomatis diset `now() + 30 hari`. Penghapusan dokumen memicu `ON DELETE CASCADE` ke `analysis_results`, `issues`, `document_files`, dan `download_transactions`. |
| **Berkas Unggahan & Unduhan** | `document_files`, `download_transactions` | `document_files.size_bytes <= 10 MB`, `sha256` wajib; `download_transactions.state` (10 status siklus hidup). | Setiap pembacaan berkas diverifikasi ulang *checksum* `sha256`-nya. Reservasi unduhan terkunci dengan `SELECT ... FOR UPDATE` dan kedaluwarsa otomatis setelah 300 detik. |
| **Kuota Penyimpanan & AI** | `r2_monthly_usage`, `r2_quota_reservations`, `object_storage_monthly_usage`, `object_storage_quota_reservations`, `ai_provider_quotas`, `schema_migrations` | Kunci komposit `(provider, month)` dan `(provider_id, model_id)`; reservasi kuota memakai `idempotency_key` unik. | Mencegah lonjakan tagihan *cloud* melalui penegakan batas kuota tingkat aplikasi (*zero-cost guardrails*). |

### Aliran Pergerakan Data Antar-Tabel pada Dua Transaksi Utama
1. **Saat Analisis Teks/Dokumen**: `users` (cek & kurangi `token_balance` atomik) → `token_transactions` (sisip `usage` negatif) → *(eksekusi AI)* → jika sukses: `documents` (sisip teks asli) + `document_files` (sisip biner asli + SHA-256) + `analysis_results` (sisip `stats` JSONB & metadata AI) + `issues` (sisip seluruh temuan) + `token_transactions` (tautkan `reference_id = doc.id`). Jika gagal sebelum `documents` tersimpan: `users` (kembalikan saldo) + `token_transactions` (sisip `refund` positif dengan kunci `refund:<txId>`).
2. **Saat Pembelian Token QRIS**: `payments` (sisip pesanan `pending` + `expires_at = +10 menit`) → *(pengguna membayar & webhook Midtrans tiba)* → `payments` (`markPaidIfPending` ubah ke `paid`, catat `paid_at` & `last_webhook_at`) → `users` (tambah `token_balance`) → `token_transactions` (sisip `purchase` positif dengan kunci `payment:<orderId>`).

---

# BAB 9. ALUR KERJA PENGGUNA LENGKAP

## 9.1 Perjalanan Pengguna Pertama Kali (*First-Time User*)

1. **Akses Situs**: Pengguna membuka RUNUT dan mendarat di `LandingView.vue` (`/#/`), yang menampilkan animasi 4 langkah alur kerja, 6 kategori pola penulisan, dan informasi paket token.
2. **Registrasi / Masuk**:
   - **Jalur Email Lokal (`/daftar`)**: Pengguna mengisi nama, email, dan kata sandi (minimal 8 karakter). Jika SMTP terkonfigurasi, backend mengirim kode OTP 6 digit ke email pengguna (berlaku 10 menit); pengguna memasukkannya di layar verifikasi OTP (`POST /api/auth/verify-otp`). Jika SMTP tidak aktif, akun langsung aktif.
   - **Jalur Google OAuth (`/masuk` atau `/daftar`)**: Pengguna mengeklik tombol *Google Sign-In*. Frontend mengirim ID Token ke `POST /api/auth/google`, yang memverifikasi tanda tangan RS256 lewat JWKS resmi Google.
3. **Penerbitan Sesi & Saldo Awal**: Backend menerbitkan *access token* JWT (`1h`) di memori browser, menyetel cookie `HttpOnly` `__Secure-runut_refresh` (30 hari), dan akun baru memulai dengan saldo **0 token** (pengguna dapat membeli paket token di `/#/token` sebelum menjalankan analisis).
4. **Dasbor & Informasi Akun**: Pengguna diarahkan ke `/#/analisis` (`AnalyzeView.vue`) dengan saldo token tampil langsung pada `AppHeader.vue` dan rincian penuh tersedia di `/#/akun` (`AccountView.vue`).

## 9.2 Alur Kerja Analisis Teks

```mermaid
flowchart TD
    A["1. Pengguna buka /#/analisis & tempel teks Indonesia"] --> B["2. Frontend hitung pratinjau kata & biaya token"]
    B --> C{"3. Pravalidasi Frontend\n>=20 kata, <=200.000 kar, saldo cukup?"}
    C -- "Tidak" --> D["Tampilkan peringatan / tautan ke /#/token\n(Draf aman di sessionStorage)"]
    C -- "Ya" --> E["4. Frontend kirim POST /api/analysis\n(ai_consent: true, Idempotency-Key)"]
    E --> F["5. Backend validasi ulang panjang, consent & idempotensi"]
    F --> G["6. Backend potong token atomik\n(UPDATE users WHERE token_balance >= cost)"]
    G -- "Saldo kurang" --> H["HTTP 402 INSUFFICIENT_TOKENS\n(AI tidak dipanggil)"]
    G -- "Berhasil" --> I["7. Hitung statistik deterministik, sitasi & kemiripan"]
    I --> J["8. Pecah teks per 6.000 kar & panggil AI paralel (maks 3)"]
    J --> K{"9. Minimal 1 chunk AI berhasil?"}
    K -- "Gagal total" --> L["Auto-Refund token ke ledger\n& kembalikan pesan galat ramah"]
    K -- "Berhasil" --> M["10. Validasi offset, filter daftar pustaka & rankIssues"]
    M --> N["11. Simpan documents, analysis_results & issues di PostgreSQL"]
    N --> O["12. Kembalikan HTTP 201 -> App.vue arahkan ke /#/hasil/:id"]
```

*Gambar 9.1: Alur kerja analisis teks ujung-ke-ujung antara Frontend, Backend, Database, dan Penyedia AI.*

## 9.3 Alur Kerja Unggah Dokumen (TXT, DOC, DOCX, PDF & OCR)

1. **Pemilihan & Pravalidasi di Browser**: Pada `AnalyzeView.vue`, pengguna memilih berkas `.txt`, `.doc`, `.docx`, atau `.pdf` (batas 5 MB). Frontend mengirim berkas ke `POST /api/analysis/estimate` (0 token) untuk mengekstrak teks dan menghitung estimasi token.
2. **Penyimpanan Sementara di Browser**: Untuk berkas `.doc`, `.docx`, dan `.pdf`, frontend menyimpan objek `File` biner asli ke **IndexedDB (`runut_pending_files_v1`)** agar berkas asli tidak hilang bila pengguna harus berpindah ke `/#/token` untuk membeli token terlebih dahulu.
3. **Validasi Keamanan & Ekstraksi di Backend (`extractDocument` di `server/src/routes/analysis.js`)**:
   - **TXT**: Menolak berkas biner yang mengandung *null byte* (`0x00`) dengan `415 INVALID_FILE_SIGNATURE`.
   - **DOCX**: Menolak DOCX terenkripsi/berkata sandi (`D0 CF 11 E0` → `400 ENCRYPTED_DOCUMENT`), memverifikasi *magic bytes* ZIP (`50 4B`), lalu memindai keamanan arsip (maks 500 entri, anti ZIP-bomb 25 MB, anti *path traversal*, anti XXE, anti *macro* VBA, anti *external template SSRF*). Jika `inspectDocx` gagal karena non-keamanan, sistem *fallback* ke `mammoth`.
   - **DOC (Legacy)**: Memverifikasi header OLE2, lalu mengonversi ke `.docx` menggunakan LibreOffice (`convertDocBufferToDocx`).
   - **PDF**: Memverifikasi `%PDF-`, menolak PDF yang mengandung `/JavaScript` atau `/Launch` (`400 UNSAFE_PDF_DOCUMENT`), dan membatasi maks 200 halaman. Jika terdeteksi halaman pindaian (*image-only*, `< 25` karakter & `image_count > 0`) dan OCR aktif, `processPdfWithOcr()` merasterisasi halaman terkait dan menjalankan `tesseract.js` (`ind+eng`).
4. **Normalisasi, Analisis & Penyimpanan Berkas Asli**: Baris baru dinormalisasi (`\r\n` → `\n`), teks dianalisis, dan biner asli disimpan secara *immutable* beserta *checksum* SHA-256 melalui `saveOriginalUploadPersistent()` ke OCI / R2 / PostgreSQL `document_files`.
5. **Preservasi Tata Letak**: Ekstraksi teks untuk analisis AI dipisahkan secara tegas dari berkas asli. Saat pengguna mengunduh hasil revisi, RUNUT memodifikasi salinan berkas asli tersebut (bukan membuat ulang dari teks polos) sebagaimana dirinci pada Bab 13.

## 9.4 Alur Kerja Hasil, Revisi, dan Ekspor

1. **Tinjauan Hasil (`ResultView.vue`)**: Pengguna melihat teks asli bersorotan warna (`HighlightedText.vue`), daftar kartu saran (`SuggestionCard.vue`) yang dapat disaring per kategori, serta laci *Ringkasan & Rincian Analisis* (KPI, *Similarity %*, *Penggunaan AI %*, laporan sitasi, laporan preservasi template, dan peringatan OCR).
2. **Penerapan / Penolakan Saran**: Mengeklik *Terapkan*, *Tolak*, *Batalkan*, atau *Terapkan Semua* mengirim `PATCH /api/documents/:id/issues`. Backend memverifikasi posisi teks (`assertStillValid`, menolak `409 STALE_POSITION` bila tumpang tindih), memaksa konfirmasi eksplisit jika temuan bertanda `needs_manual_review` (`409 NEEDS_MANUAL`), lalu menyusun ulang `revised_text` secara deterministik.
3. **Perbandingan & Pemulihan (`CompareView.vue`)**: Pengguna dapat beralih antara tampilan *diff* tingkat kata berbasis LCS per paragraf dan tampilan berdampingan, atau memulihkan seluruh teks asli via `POST /api/documents/:id/restore`.
4. **Ekspor**: Pengguna dapat mengunduh **Laporan Analisis** gratis (`PDF`/`DOCX`/`Annotated`) atau mengunduh **Dokumen Revisi** (`PDF`/`DOCX`/`TXT`, biaya 1 token lewat protokol 2-tahap).

---

# BAB 10. ARSITEKTUR PEMROSESAN AI

## 10.1 Arsitektur AI & Kebijakan Berbiaya Nol (*Zero-Cost Policy*)

RUNUT menerapkan arsitektur **Multi-Model Free AI Registry** (`server/src/services/aiModelRegistry.js`, `aiProvider.js`, `aiQuota.js`). Kebijakan default `STRICT_FREE_AI_ONLY=true` (`assertFreeModelPolicy`) secara aktif **memblokir** seluruh penyedia dan model berbayar:
- **Daftar Blokir Penyedia Berbayar (`PAID_PROVIDER_BLOCKLIST`)**: `openai`, `anthropic`, `claude`, `deepseek`, `deepseek-direct`, `azure`, `bedrock`.
- **Daftar Blokir Model Berbayar & Pensiun**: `deepseek-v4.1-flash`, `deepseek-v4.1-flash-1017`, `deepseek-v4-pro`, `deepseek-v4-pro-0813`, serta model pensiun `llama-3.3-70b-versatile` (pensiun Groq 2026-08-16, ditolak bahkan jika `STRICT_FREE_AI_ONLY=false`).
- **Verifikasi Katalog Dinamis OpenRouter**: `verifyOpenRouterCatalogEntry()` memeriksa cache katalog `GET /models` (TTL 10 menit) dan memblokir model dengan `AI_PRICE_CHANGED_BLOCKED` bila harga prompt atau completion berubah menjadi bukan nol.

## 10.2 Konfigurasi Penyedia & Pemilihan Model Aktual

Seluruh penyedia berkomunikasi menggunakan format OpenAI-compatible `/chat/completions`:

### Tabel 10.1 Registri Model AI Gratis Terverifikasi (`server/src/services/aiModelRegistry.js`)

| Prioritas | Penyedia | ID Model | Peran Default | Aktif Default | Boleh untuk Data Rahasia? | Catatan Operasional & Batasan |
|---|---|---|---|---|---|---|
| **1** | `openrouter` | `particle-ai/particle-1:free` | `primary_content` | Ya | Ya | Kuota akun bersama (50 RPD / 20 RPM) |
| **2** | `openrouter` | `baidu/ernie-5.5-flash-preview:free` | `fallback_content_1` | Ya | Ya | Kuota akun bersama OpenRouter |
| **3** | `openrouter` | `inclusionai/ling-3.2-flash:free` | `fallback_content_2` | Ya | Ya | Kuota akun bersama OpenRouter |
| **4** | `openrouter` | `openrouter/free` | `fallback_dynamic_router` | Ya | **Tidak** | *Router* dinamis ke penyedia hulu tak tetap |
| **5** | `openrouter` | `nvidia/nemotron-3-ultra-550b-a55b:free` | `optional_content` | Tidak (`ENABLE_NEMOTRON_FREE`) | **Tidak** | `supportsResponseFormat: false`; perlu persetujuan pelatihan data |
| **6** | `gemini` | `gemini-3.1-flash-lite` (+ *fallback* & *Live Discovery*) | `validation_and_fallback` | Ya | **Tidak** (kecuali `userConsentForFreeTier`) | Google AI Studio (`v1beta/openai`); reset tengah malam waktu Pasifik |
| **7** | `tokenharbor` | `deepseek-v4.1-flash:free` | `optional_deepseek_free` | Tidak (`ENABLE_TOKEN_HARBOR_FREE`) | **Tidak** | `https://tokenharbor.ai/v1`; wajib *preflight* `/api/cli/free-tier` (*fail-closed*) & persetujuan pihak ketiga |
| **8** | `beatapi` | `deepseek-v4.1-flash-free` | `optional_deepseek_free` | Tidak (`ENABLE_BEATAPI_FREE`) | **Tidak** | `https://direct.beatapi.io/v1`; wajib *preflight* `/v1/free-tier` + **mutex 1 req/menit** |
| **Opsional** | `groq` | `env.GROQ_MODEL` | Opsional | Tidak (`ENABLE_GROQ_FREE` + `GROQ_FREE_VERIFIED`) | Ya | `https://api.groq.com/openai/v1` |

> **Pemisahan Tanggung Jawab Model**:
> Untuk analisis & revisi konten utama (Tahap A), sistem memprioritaskan model gratis OpenRouter (`particle-1:free` dst.) dengan *failover* ke Gemini/Token Harbor/BeatAPI. Untuk **Tahap B validasi pemetaan blok dokumen** (`validateBlockReplacementsWithAi` di `aiProvider.js:1241-1335`), sistem secara eksplisit memprioritaskan **`preferredProvider: 'gemini'`** (`gemini-3.1-flash-lite`) agar validasi struktural blok berjalan terpisah dari model pembuat revisi.

## 10.3–10.6 Rekayasa Prompt (*Prompt Engineering*), Persiapan Input & Penanganan Konteks

1. **Deteksi Bahasa & Profil Penulisan (`writingProfileDetector.js`, `writingEngine.js`)**:
   - Sistem mendeteksi bahasa (`id`/`en`) berdasarkan rasio penanda *stopword* dan memilih 1 dari **7 profil domain** (`academic`, `professional`, `business`, `technical`, `marketing`, `corporate`, `general`) menggunakan aturan regex berbobot. Jika tingkat keyakinan rendah (`low`), sistem mengaktifkan `conservative_mode: true`.
2. **Komposisi System Prompt Modular (`buildWritingSystemPrompt`)**:
   - **Header Peran & Konteks**: Profil aktif, bahasa, audiens, nada, dan tingkat formalitas.
   - **Preservasi Semantik (`semanticPreservation.js`)**: Melarang perubahan angka, satuan, nama entitas, tanggal, persamaan, nilai statistik (`p-value`, `OR`, `CI`), dan sitasi; mewajibkan `needs_review: true` bila ragu.
   - **Anti-AI-Slop (`antiAiSlop.js`)**: Memindai 16 frasa klise AI bahasa Indonesia (mis. *"dalam era perkembangan teknologi saat ini"*, *"tidak dapat dipungkiri bahwa"*), 13 frasa klise Inggris, *em-dash* berlebihan, dan tumpukan transisi birokratis; hingga 6 temuan teratas disuntikkan ke *user prompt*.
   - **Humanize Text (`humanizeText.js`)**: Mewajibkan suntingan minimal efektif (*minimal effective edits*), menjaga suara asli penulis, dan mendorong variasi panjang kalimat alami.
   - **Aturan Profil Khusus (`profiles/index.js`, `academicWriter.js`)**: Misalnya, profil `technical` secara eksplisit mengizinkan pengulangan istilah teknis baku dan melindungi perintah CLI/kode.
   - **Batas Anti-Prompt-Injection**: Teks pengguna selalu dibungkus pemisah `<<< ... >>>` dan diperlakukan sebagai data tidak tepercaya (*untrusted data*).
3. **Pemecahan Konteks (*Chunking*, `server/src/services/chunk.js`)**:
   - Dokumen panjang dipecah dengan ukuran maksimum **`AI_CHUNK_CHARS = 6000` karakter** pada batas paragraf (`\n\n`) atau akhir kalimat terakhir (minimal `> 60%` ukuran *chunk*), mempertahankan `offset` karakter eksak. Seluruh *chunk* diproses dengan konkurensi terbatas **`AI_PARALLEL = 3`** via `mapLimit()`.

## 10.7–10.11 Sequence Diagram, Validasi Output, Penanganan Galat & Failover

```mermaid
sequenceDiagram
    actor User as Pengguna
    participant FE as Frontend (AnalyzeView)
    participant API as Backend (/api/analysis)
    participant DB as PostgreSQL
    participant Prep as Stats/Citations/Chunker
    participant AI as aiProvider + aiQuota
    participant Ext as Penyedia AI (OpenRouter / Gemini / dll.)

    User->>FE: Klik Analisis
    FE->>API: POST /api/analysis (text/file, ai_consent, Idempotency-Key)
    API->>DB: Deduct token atomik (UPDATE users WHERE balance >= cost)
    API->>Prep: computeStats + computeScores + validateCitations + analyzeSimilarity
    API->>Prep: splitForAi (chunk 6.000 kar)
    loop Maks 3 chunk paralel (mapLimit)
        API->>AI: analyzeWithProvider(chunk, prompt)
        AI->>AI: Cek Policy Gratis, Privacy Gate, Preflight & Cooldown
        AI->>Ext: POST /chat/completions (temp 0.2, json_object, timeout 90s)
        alt Gagal (429 / 5xx / Timeout / JSON rusak)
            AI->>AI: Catat cooldown & pindah ke kandidat failover berikutnya
            Note over AI,Ext: Jika Gemini gagal pertama kali -> Live Discovery GET /models
            AI->>Ext: Coba model/penyedia cadangan (maks 5 percobaan)
        end
        Ext-->>AI: JSON terstruktur daftar temuan
        AI->>AI: extractJson() + calibrateIssues(±60 kar)
        AI-->>API: Hasil terkalibrasi per chunk
    end
    API->>API: validateAiIssues + filter daftar pustaka + riskScore + rankIssues (maks 120)
    alt Semua chunk gagal
        API->>DB: Auto-Refund token (idempotency_key: refund:txId)
        API-->>FE: HTTP 503/504 (pesan ramah, token aman)
    else Minimal 1 chunk berhasil
        API->>DB: Simpan documents, document_files, analysis_results, issues
        API-->>FE: HTTP 201 (laporan lengkap + saldo baru)
    end
```

*Gambar 10.1: Sequence diagram eksekusi pipeline AI RUNUT dari validasi hingga penyimpanan atau auto-refund.*

### Validasi Output & Perankingan Deterministik (`server/src/services/aiValidate.js`)
- **`extractJson()` & `calibrateIssues()`**: Menghapus blok `<think>...</think>`, mengekstrak objek JSON, lalu mencocokkan `issue.text` dalam jendela `±60` karakter jika *offset* model sedikit meleset.
- **`validateAiIssues()`**: Memastikan `type` termasuk 6 kategori kanonik, `originalText.slice(start, end) === text`, panjang penjelasan maks 1.000 karakter, saran maks 2.000 karakter, serta menghapus duplikat dan temuan di dalam daftar pustaka (`start >= bibliography_start`).
- **`riskScore()`**: Memberi penanda `needs_manual_review = true` otomatis jika skor `>= 2` (`+2` bila angka hilang, `+2` bila kata benda kapital hilang, `+1` bila saran > 3× lebih panjang atau < 1/4 panjang asli).
- **`rankIssues()`**: Mengurutkan temuan secara deterministik dengan rumus:
  $$\text{rank\_score} = 3 \times \max(\text{kemunculan} - 1, 0) + 2 \times (\text{paragraf} - 1) + (\text{kata\_segmen} \ge 4 ? 1 : 0)$$

### Metrik Deterministik: Similarity %, Penggunaan AI %, & Verifikasi Sitasi Eksternal
- **Internal Similarity % (`stats.js:144-193`)**: 100% deterministik tanpa ML:
  $$\text{Similarity} = \text{round}\big((0{,}50 \cdot s_{\text{repeat\_content}} + 0{,}30 \cdot s_{\text{repeat\_phrase}} + 0{,}20 \cdot s_{\text{repeat\_opening}}) \times 100\big)$$
  *Batasan*: Hanya mengukur pengulangan internal teks, bukan plagiarisme global; `top_phrases` hanya menjumlahkan 10 teratas.
- **Estimated AI Usage % (`stats.js:144-193`)**: 100% heuristik ritme stilometri:
  $$\text{AI Usage} = \text{round}\big((0{,}35 \cdot a_{\text{sentence\_uniformity}} + 0{,}25 \cdot s_{\text{repeat\_opening}} + 0{,}20 \cdot s_{\text{repeat\_phrase}} + 0{,}20 \cdot a_{\text{no\_short\_sentence}}) \times 100\big)$$
  *Batasan*: **Bukan** detektor AI berbasis *machine learning* dan tidak boleh dijadikan bukti objektif penulisan AI. Naskah akademik formal yang rapi dengan panjang kalimat seragam dapat memperoleh skor tinggi secara alami. Selain itu, pemisah kalimat sederhana pada titik (`.`) dapat terpecah pada singkatan seperti `Dr.` atau `et al.`.
- **Kemiripan Multi-Sumber (`similarity.js`) & Verifikasi DOI (`citations.js`, `academicSources.js`)**: Saat `verify_citations=true` atau `ENABLE_EXTERNAL_VERIFICATION=true`, sistem memverifikasi DOI secara berurutan ke **Crossref → OpenAlex → Unpaywall → Semantic Scholar → DOAJ → PubMed Central** (memisahkan *metadata status* vs *accessibility status*, tanpa pernah menembus *paywall*) serta mengambil URL publik melalui `sourceFetcher.js` yang dilindungi anti-SSRF berlapis (blokir IP privat/loopback/metadata pada setiap *redirect* DNS, maks 2 MB, timeout 6 detik).

---

# BAB 11. SISTEM TOKEN DAN PENAGIHAN

## 11.1 Aturan Perhitungan Token (`server/src/services/tokens.js`, `stats.js`)

- **Penghitungan Kata**: Menggunakan regex Unicode `WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu` (`countWords`).
- **Rumus Biaya Analisis**:
  $$\text{token\_cost} = \left\lceil \frac{\text{wordCount}}{1000} \right\rceil \quad (\text{untuk } \text{wordCount} \ge 20)$$
- **Batas Sistem**: Minimal `MIN_ANALYSIS_WORDS = 20` kata; maksimal `AI_MAX_CHARS = 200.000` karakter; ukuran unggahan maksimal `5 MB`.
- **Biaya Unduh Dokumen Revisi**: `DOWNLOAD_TOKEN_COST = 1` token per ekspor dokumen revisi (`TXT`/`DOCX`/`PDF`).
- **Biaya Laporan Analisis & Estimasi**: `0` token (gratis).
- **Saldo Awal Akun Baru**: `0` token (fitur bonus pendaftaran telah dihapus; pengguna membeli paket token sebelum menjalankan analisis).

### Tabel 11.1 Contoh Numerik Perhitungan Biaya Token Analisis

| Jumlah Kata | Biaya Token | Penjelasan Perhitungan |
|---|---|---|
| 0 – 19 kata | 0 (Ditolak `400 TOO_SHORT`) | Di bawah ambang minimum 20 kata; saldo tidak dipotong |
| 20 – 1.000 kata | **1 token** | `Math.ceil(1000 / 1000) = 1` |
| 1.001 – 2.000 kata | **2 token** | `Math.ceil(1001 / 1000) = 2` |
| 2.001 – 3.000 kata | **3 token** | `Math.ceil(2500 / 1000) = 3` |
| 7.200 kata | **8 token** | `Math.ceil(7200 / 1000) = 8` |

### Tabel 11.2 Paket Pembelian Token Resmi (`TOKEN_PACKAGES` di `server/src/services/tokens.js`)

| ID Paket | Nama Paket | Jumlah Token | Harga Total (IDR) | Harga per Token | Status Populer |
|---|---|---|---|---|---|
| `hemat` | Hemat | 5 Token | Rp5.000 | Rp1.000 / token | Tidak |
| `populer` | Populer | 10 Token | Rp9.000 | Rp900 / token | **Ya** |
| `lebih_hemat` | Lebih Hemat | 20 Token | Rp16.000 | Rp800 / token | Tidak |

## 11.2 Manajemen Saldo, Konkurensi & Pencegahan Pemotongan Ganda

1. **Otoritas Backend Penuh**: Kolom `token_balance` pada tabel `users` dikeluarkan dari daftar putih `USER_COLUMNS` sehingga mustahil dimodifikasi melalui permintaan pembaruan profil.
2. **Saldo Tersedia vs Saldo Cadangan (*Reserved*)**: `summaryByUser()` menghitung `available_balance = max(0, balance - reserved_tokens)`, di mana `reserved_tokens` adalah jumlah token yang sedang ditahan oleh transaksi unduhan 2-tahap aktif (`download_transactions`).
3. **Atomisitas & Idempotensi**:
   - **Analisis**: `tokenTransactions.deduct()` menjalankan `BEGIN`, mengecek *partial unique index* `(user_id, idempotency_key)`, lalu mengeksekusi `UPDATE users SET token_balance = token_balance - $2 WHERE id = $1 AND token_balance >= $2 RETURNING *`. Jika permintaan ganda masuk bersamaan, kunci memori `inFlightIdempotency` mengembalikan `409 DUPLICATE_IN_FLIGHT`, dan pengulangan setelah selesai mengembalikan *replay* `200` tanpa memotong ulang.
   - **Unduhan Revisi 2-Tahap**: `downloadTransactions.reserve()` menggunakan `SELECT ... FROM users WHERE id = $1 FOR UPDATE` agar dua klik unduh serentak tidak pernah menembus saldo tersedia.

## 11.3 Alur Penggunaan Token (Analisis & Unduhan 2-Tahap)

```mermaid
flowchart TD
    Start["Pengguna mengajukan POST /api/analysis"] --> Val["Backend validasi teks, batas 200K kar, & ai_consent"]
    Val --> Calc["Hitung biaya: ceil(wordCount / 1000)"]
    Calc --> Deduct{"Potong token atomik SEBELUM AI\n(WHERE token_balance >= cost)"}
    Deduct -- "Saldo tidak cukup" --> PayPrompt["HTTP 402 INSUFFICIENT_TOKENS\nArahkan ke /#/token (draf tersimpan)"]
    Deduct -- "Berhasil (ledger: usage)" --> RunAI["Jalankan statistik, sitasi, kemiripan & AI"]
    RunAI --> Ok{"Analisis berhasil &\ndokumen tersimpan?"}
    Ok -- "Tidak (gagal total)" --> Refund["Auto-Refund atomik\n(ledger: refund, key: refund:txId)"]
    Ok -- "Ya" --> Link["Tautkan reference_id = doc.id\n& kembalikan hasil HTTP 201"]
    Refund --> ErrOut["Kembalikan galat ramah (token utuh)"]
```

*Gambar 11.1: Alur pemotongan token atomik sebelum pemanggilan AI dan mekanisme auto-refund otomatis saat kegagalan.*

**Ringkasan Kebijakan Waktu Pemotongan**:
- Pada **Analisis (`POST /api/analysis`)**: Token dipotong **sebelum** pemanggilan AI agar tidak terjadi penyalahgunaan inferensi gratis oleh permintaan paralel, dan **dikembalikan otomatis (*auto-refund*)** jika seluruh pemrosesan gagal sebelum dokumen tersimpan.
- Pada **Unduh Dokumen Revisi (`POST .../download/reserve`)**: Token hanya **direservasi** terlebih dahulu (TTL 300 detik) dan baru **dipotong permanen (`commit`)** setelah berkas selesai dibangun, lolos validasi integritas, dan dikonfirmasi tersimpan di sisi pengguna.

---

# BAB 12. SISTEM PEMBAYARAN DAN INTEGRASI QRIS

## 12.1 Arsitektur Pembayaran Midtrans

RUNUT mengintegrasikan satu *payment gateway* resmi, yaitu **Midtrans** (`server/src/services/payments.js`), yang mendukung **10 metode pembayaran**:
- **Core API (`/v2/charge`)**: **QRIS Dinamis** (`qris`, *acquirer* default `gopay`), Virtual Account (`va_bca`, `va_bni`, `va_bri`, `va_permata`), E-Wallet (`gopay`, `shopeepay`), dan Gerai Ritel (`alfamart`, `indomaret`).
- **Snap API (`/snap/v1/transactions`)**: Kartu Kredit/Debit (`card`, dengan `credit_card.secure: true`).

> **Catatan Konfigurasi Produksi Saat Ini**: Pada konfigurasi *zero-cost deployment* aktif (`vercel.json`/`api/index.js`, `render.yaml`, `docker-compose.oci.yml`), `MIDTRANS_IS_PRODUCTION` secara eksplisit dikunci ke **`false` (Sandbox)** untuk tahap pengujian publik/zero-cost. Peralihan ke produksi uang asli dilakukan melalui konfigurasi variabel lingkungan `MIDTRANS_IS_PRODUCTION=true` dan kunci server produksi Midtrans.

```mermaid
flowchart LR
    U["Pengguna\n(App Bank / E-Wallet)"]
    FE["Frontend\n(PremiumView.vue)"]
    BE["Backend Payment API\n(/api/payments/*)"]
    DB[("PostgreSQL\npayments, users,\ntoken_transactions")]
    MT["Midtrans Gateway\n(Core API /v2/charge\n& Snap)"]

    FE -->|"1. POST /api/payments (package_id, method)"| BE
    BE -->|"2. Hitung harga dari TOKEN_PACKAGES\n& buat order RUNUT-*"| MT
    MT -->|"3. Respons URL QRIS / VA / Snap"| BE
    BE -->|"4. Simpan order status=pending"| DB
    BE -->|"5. Instruksi & expires_at (+10 mnt)"| FE
    FE -->|"6. GET /api/payments/:id/qr (Proxy anti-SSRF)"| BE
    BE -->|"Ambil PNG QR asli"| MT
    U -->|"7. Pindai QRIS & Bayar"| MT
    MT -->|"8. Webhook POST /api/payments/notify\n(SHA-512 Signature)"| BE
    BE -->|"9. Verifikasi SHA-512, IDR, Nominal\n& markPaidIfPending + Credit Token"| DB
    FE -->|"10. Poll GET /api/payments/:id (tiap 10 dtk)"| BE
```

*Gambar 12.1: Arsitektur pembayaran Midtrans dan alur verifikasi QRIS RUNUT.*

## 12.2–12.3 Alur Pembelian, Masa Berlaku QRIS 10 Menit & Auto-Renewal

1. **Pembuatan Pesanan (`POST /api/payments`)**: Frontend hanya mengirim `{ package_id, method }`. Backend mengambil harga Rupiah & jumlah token secara otoritatif dari `TOKEN_PACKAGES`, membuat `order_id` unik berformat `RUNUT-<TIMESTAMP36>-<8HEX>`, dan memanggil Midtrans Core API `/v2/charge` (timeout 20 detik).
2. **Aturan Kedaluwarsa QRIS 10 Menit (`QRIS_VALIDITY_SECONDS = 600`)**:
   - Khusus metode `qris`, backend mengirim `custom_expiry: { expiry_duration: 10, unit: 'minute' }` ke Midtrans dan membatasi `expires_at` maksimal `now + 600 detik + 5 detik` (`computeExpiryIso`).
   - Untuk metode non-QRIS (VA, gerai, dll.), masa berlaku mengikuti `PAYMENT_EXPIRY_HOURS` (default **24 jam**).
3. **Hitung Mundur & Pembaruan Otomatis (`renewQrisPayment`)**:
   - Frontend menyinkronkan selisih jam server (`syncClockOffset`) sehingga tampilan `MM:SS` akurat, namun **hitung mundur browser tidak pernah dianggap otoritatif**.
   - Ketika timer mencapai `00:00`, `POST /api/payments/:orderId/renew` mengunci order dengan `renewInFlight`, mengecek status terakhir ke Midtrans (`refreshPayment`) untuk menangkap pembayaran detik terakhir, dan jika benar-benar kedaluwarsa baru menerbitkan QRIS 10 menit baru dengan menautkan `replaces_order_id` ↔ `replaced_by_order_id`.

## 12.4–12.5 Verifikasi Pembayaran, Webhook SHA-512 & Alur Kredit Token

```mermaid
sequenceDiagram
    participant FE as Frontend (PremiumView)
    participant BE as Backend (/api/payments)
    participant MT as Midtrans
    participant DB as PostgreSQL

    FE->>BE: POST /api/payments { package_id: "populer", method: "qris" }
    BE->>MT: POST /v2/charge (gross_amount: 9000, custom_expiry: 10m)
    MT-->>BE: transaction_id, actions[generate-qr-code], expiry_time
    BE->>DB: INSERT payments (status: pending, expires_at: +10m)
    BE-->>FE: 201 { payment, instructions }
    FE->>BE: GET /api/payments/:orderId/qr (Proxy)
    BE->>MT: GET QR PNG (whitelist host *.midtrans.com)
    MT-->>FE: image/png (Cache-Control: no-store)
    Note over FE,MT: Pengguna memindai QRIS & menyelesaikan pembayaran Rp9.000
    MT->>BE: POST /api/payments/notify (order_id, status_code, gross_amount, signature_key)
    BE->>BE: Verifikasi SHA512(order_id+status_code+gross_amount+serverKey) via timingSafeEqual
    BE->>BE: Validasi currency === "IDR" & Number(gross_amount) === row.amount
    BE->>DB: UPDATE payments SET status='paid', paid_at=now() WHERE id=$1 AND status<>'paid'
    alt Klaim transisi pertama berhasil
        BE->>DB: tokenTransactions.credit (+10 token, idempotency_key: "payment:"+order_id)
    else Webhook duplikat / sudah lunas
        Note over BE: Diabaikan secara idempoten (0 kredit ganda)
    end
    BE-->>MT: 200 { ok: true }
    FE->>BE: Poll GET /api/payments/:orderId
    BE-->>FE: 200 { payment: paid, token_balance: terbaru }
```

*Gambar 12.2: Sequence diagram pembayaran QRIS, verifikasi webhook SHA-512, dan pengkreditan token atomik.*

**Mengapa Redirect Frontend Tidak Pernah Dipercaya?**
Parameter URL atau status UI browser dapat dimanipulasi oleh pengguna. Oleh karena itu, RUNUT hanya mengkreditkan token melalui jalur otoritatif server-ke-server (`POST /api/payments/notify` terverifikasi SHA-512 atau pemeriksaan aktif server ke Midtrans `GET /v2/:orderId/status`) yang dilindungi dua lapis idempotensi: `markPaidIfPending` pada tabel `payments` dan `idempotency_key: payment:<orderId>` pada `token_transactions`.

## 12.6–12.7 Skenario Kegagalan & Kontrol Keamanan Pembayaran

| Skenario Kegagalan | Perilaku Terverifikasi di Kode (`payments.js`, `PremiumView.vue`) |
|---|---|
| **Pembuatan QRIS gagal / Midtrans timeout (20s)** | Pesanan tidak tersimpan sebagai `paid`; backend mengembalikan galat HTTP dan pengguna dapat mencoba ulang. |
| **Pengguna tidak membayar hingga 10 menit** | Backend menandai `expired` setelah verifikasi status Midtrans; frontend memicu `POST .../renew` untuk QR baru. |
| **Pembayaran terlambat (*late payment*) setelah QR baru dibuat** | Jika QR pengganti (`replaced_by_order_id`) sudah `paid`, backend menandai `reconciliation_flag = 'late_payment_after_replacement_paid'` dan **tidak mengkredit token ganda**. Jika pengganti masih `pending`, pengganti dibatalkan dan pesanan lama diselesaikan. |
| **Webhook duplikat dari Midtrans** | `markPaidIfPending` mengembalikan 0 baris; transaksi diabaikan dengan respons `200 OK` tanpa kredit ganda. |
| **Tanda tangan webhook palsu / nominal atau mata uang tidak cocok** | Ditolak dengan `403 INVALID_SIGNATURE` atau `409 AMOUNT_MISMATCH` / `409 CURRENCY_MISMATCH` dan dicatat ke `securityLog` (`severity: 'high'`). |
| **Pengguna me-refresh halaman saat QRIS aktif** | `PremiumView.vue` memuat ulang daftar pesanan dan otomatis memulihkan tampilan QRIS `pending` beserta sisa hitung mundur tersinkronisasi server. |
| **QR Proxy diserang SSRF** | `isAllowedMidtransQrUrl()` hanya mengizinkan HTTPS ke `*.midtrans.com`, `*.veritrans.co.id`, atau origin `MIDTRANS_API_BASE` dengan `redirect: 'error'`. |

---

# BAB 13. PEMROSESAN DOKUMEN DAN PRESERVASI OUTPUT

## 13.1 Format yang Didukung, Validasi & Sanitasi Keamanan

RUNUT mendukung unggahan dokumen hingga **5 MB** dan **200.000 karakter** dalam empat format: **TXT**, **DOCX**, **PDF**, dan **DOC (legacy)** (dikonversi ke DOCX lewat LibreOffice).

| Format | Validasi *Magic Bytes* & Keamanan (`analysis.js`, `docxEditor.js`, `pdfEditor.js`) | Perilaku pada Berkas Rusak / Terenkripsi / Tidak Didukung |
|---|---|---|
| **TXT** | Menolak berkas mengandung *null byte* `0x00` (`415 INVALID_FILE_SIGNATURE`). | Teks kosong ditolak (`400 NO_TEXT`). |
| **DOCX** | Menolak header OLE2 (`D0 CF 11 E0` → `400 ENCRYPTED_DOCUMENT`), wajib ZIP (`PK`), maks 500 entri, `document.xml` <= 10 MB, total ekstrak <= 25 MB, rasio kompresi <= 100:1, blokir *path traversal*, XXE (`<!DOCTYPE`/`<!ENTITY`), makro VBA (`vbaProject.bin`), dan relasi eksternal SSRF (`attachedTemplate`/`oleObject`). | Pelanggaran keamanan → `400 UNSAFE_DOCX_ARCHIVE`. Kegagalan *parsing* non-keamanan *fallback* ke `mammoth`. |
| **DOC (Legacy)** | Wajib OLE2 (`D0 CF 11 E0`), dikonversi LibreOffice ke `.docx` lalu divalidasi OOXML-nya. | Jika LibreOffice tidak tersedia → galat konversi (`503`). |
| **PDF** | Wajib `%PDF-` (`415`), pemindaian keamanan menolak `/JavaScript` dan `/Launch` (`400 UNSAFE_PDF_DOCUMENT`), batas maks 200 halaman (`MAX_PDF_PAGES`). | PDF rusak/tanpa teks → `400 NO_TEXT`. PDF pindaian otomatis masuk jalur OCR hibrida. |

## 13.2 Ekstraksi Teks, OCR Hibrida & Pemisahan dari Berkas Asli

- **Pemisahan Ekstraksi vs Preservasi**: Teks yang diekstrak dan dinormalisasi (`\r\n` → `\n`) hanya dipakai untuk statistik, sitasi, kemiripan, dan inferensi AI. Berkas biner asli (DOCX/PDF) **tidak pernah dimodifikasi langsung**; berkas asli disimpan terpisah secara *immutable* beserta *hash* SHA-256 (`saveOriginalUploadPersistent`) di OCI Object Storage, Cloudflare R2, atau PostgreSQL `document_files`.
- **OCR Hibrida (`server/src/services/ocr.js`)**: Saat halaman PDF terdeteksi sebagai gambar pindaian (`charCount < 25` dan `image_count > 0`) dan `OCR_ENABLED !== 'false'`, sistem merasterisasi halaman terkait via `@napi-rs/canvas` + `pdfjs-dist` (skala `2.0`) lalu menjalankan **`tesseract.js`** dengan model terpaket `server/ind.traineddata` dan `server/eng.traineddata` (`ind+eng`). Halaman yang sudah memiliki teks native tetap mempertahankan teks aslinya (`confidence: 100`). Baris dengan kepercayaan `< 75%` atau karakter rusak ditandai pada `ocr_report`.

## 13.3 Mesin Preservasi Template 3-Tahap (`templatePreservationEngine.js`)

Dengan konfigurasi default `STRICT_TEMPLATE_PRESERVATION=true`, `PRESERVE_ORIGINAL_DOCUMENT=true`, `ALLOW_TEMPLATE_REGENERATION=false`, dan `ALLOW_SILENT_FORMAT_CONVERSION=false`, RUNUT menjalankan alur 3 tahap:

1. **Tahap A — Revisi Konten Blok (`reviseDocumentBlocksWithAi`)**: AI hanya merevisi teks pada blok yang diizinkan tanpa menambah, menghapus, atau mengganti ID blok, menjaga angka/sitasi/`{{PLACEHOLDER}}`, dan menahan pertumbuhan panjang teks maksimal `1,15×` (`MAX_DOCUMENT_TEXT_GROWTH_RATIO`).
2. **Tahap B — Validasi Manifest & Pengaman Overflow (`extractDocumentTemplateManifest`, `validateReplacementMap`, `validateBlockReplacementsWithAi`)**: Mengidentifikasi blok terproteksi (daftar pustaka, `<w:sdt>`, persamaan matematika `m:oMath`, kode *field* `fldChar`, *header* tabel `tblHeader`, label tetap seperti `Nama:`, `NIM:`). Jika pertumbuhan teks melampaui rasio `1,15×` (dan selisih > 25 karakter), sistem memicu 1 kali upaya pemadatan ulang (`MAX_TEMPLATE_REPAIR_ATTEMPTS = 1`).
3. **Tahap C — Pengeditan Salinan Kerja & Verifikasi Struktural (`executeTemplatePreservation`)**: Menggandakan `originalBuffer` menjadi `workingCopy` (memverifikasi `original_immutable_verified` via SHA-256) lalu memeriksa **20 titik *structural fingerprint* DOCX** (jumlah *section*/paragraf/tabel, `gridSpan`/`vMerge`, hash `pPr` & `rPr`, struktur XML dengan `<w:t>` dimasking, `sectPr`, `[Content_Types].xml`, `styles.xml`, `numbering.xml`, `settings.xml`, tema, `word/media/*`, *header*/*footer*, *footnote*/*endnote*/komentar, `.rels`, *hyperlink*, *bookmark*).

## 13.4 Perbedaan Teknis: DOCX vs PDF dalam Pengeditan & Preservasi

### Pemrosesan DOCX (`server/src/services/docxEditor.js`)
- **Membaca vs Mengedit *In-Place***: `applyDocxEdits()` membuka berkas ZIP asli dengan `JSZip`, mem-parsing `word/document.xml` dengan `@xmldom/xmldom`, lalu menjalankan `replaceTextInParagraph()` menggunakan *common prefix/suffix diffing*. Dengan cara ini, node `<w:r>` yang tidak berubah mempertahankan properti `<w:rPr>` (font, tebal/miring, warna), `<w:pPr>` (perataan, spasi, *heading*), tabel, gambar, *header*/*footer*, dan catatan kaki secara utuh.
- **Konversi DOCX → PDF (`docxToPdf.js`, `libreOffice.js`)**: Menggunakan biner LibreOffice (`soffice.com` di Windows, `soffice` di Linux/macOS) dengan `shell: false`, profil sementara terisolasi (`UserInstallation`), timeout 120 detik, pembatas konkurensi (`MAX_CONCURRENT_CONVERSIONS = 1`, antrean maks 4), dan batas memori RSS (`380 MB` di Render). Keluaran PDF divalidasi ulang lewat `%PDF-` dan `pdf-lib`.

### Pemrosesan PDF (`pdfEditor.js`, `pdfBackground.js`, `pdfToDocxWorkflow.js`)
Berbeda dari DOCX yang terstruktur dalam XML paragraf, PDF adalah format tata letak koordinat tetap (*fixed-layout*). RUNUT membedakan empat operasi: (1) mengekstrak teks (`pdfjs-dist`), (2) mengedit teks di dalam PDF (`pdf-lib`), (3) membuat PDF baru (`pdf.js` untuk teks polos & *invoice*), dan (4) mempertahankan PDF asli.

`selectPdfEditingStrategy()` memilih salah satu dari **5 strategi**:
- **Strategi A (`native_pdf_text_edit`)**: PDF dengan teks standar & font lengkap — mendukung suntingan baris tunggal, multi-baris (menjaga perataan & spasi baris), dan *cross-page reflow* terkendali.
- **Strategi B (`fillable_acroform_edit`)**: PDF formulir interaktif — memperbarui *field* AcroForm secara native melalui `pdf-lib`.
- **Strategi C (`placeholder_region_edit`)**: Wilayah `{{PLACEHOLDER}}`.
- **Strategi D (`optional_pdf_to_docx`)**: Alur *roundtrip* opt-in 9 langkah (`LibreOffice writer_pdf_import` → validasi retensi kata F1 >= 85% → edit DOCX → konversi PDF → validasi visual piksel >= 85%). Ditolak otomatis bila struktur menyimpang.
- **Strategi E (`ocr_extract_only_preserve_original`)**: PDF hasil pindaian, *subset font* tanpa *ToUnicode CMap* lengkap, atau berlatar fotografis/kompleks — **PDF asli dipertahankan utuh tanpa dimodifikasi** demi mencegah kerusakan visual.

Untuk restorasi latar belakang saat teks diganti, `pdfBackground.js` mengklasifikasikan piksel tepi ke dalam 8 tipe (`uniform_white`, `uniform_colored`, `simple_gradient`, `textured`, `photographic`, `illustrated_or_graphical`, `scanned_document`, `mixed_text_and_image`), merestorasi warna solid/gradien sederhana, dan menolak latar kompleks. Setelah pengeditan, `comparePdfVisually()` merender halaman sebelum vs sesudah via `@napi-rs/canvas` (syarat kemiripan piksel >= 85%, pergeseran warna tepi <= 25, jumlah halaman identik). Jika gagal, RUNUT mempertahankan PDF asli secara aman.

## 13.5 Ekspor Laporan Analisis, Pengiriman Unduhan & Pembersihan Berkas

- **Laporan Analisis (`reports/*`)**: Tersedia gratis (0 token) dalam format `json`, `pdf`, `docx`, dan `annotated` (salinan dokumen asli DOCX/PDF diberi sorotan 6 warna legenda tanpa mengubah berkas asli dan **tanpa *watermark* RUNUT**).
- **Penolakan Keras Preservasi**: Sistem menolak konversi diam-diam PDF unggahan ke DOCX (`422 FORMAT_MISMATCH_USE_PDF`), menolak merekonstruksi teks polos bila berkas asli hilang (`409 ORIGINAL_TEMPLATE_MISSING`), dan menolak keluaran DOCX yang gagal verifikasi struktural (`422 TEMPLATE_PRESERVATION_VALIDATION_FAILED`).
- **Pembersihan Berkas**: Penghapusan manual (`DELETE /api/documents`) memanggil `deleteOriginalUploadPersistent()` yang menghapus berkas di PostgreSQL, disk lokal, dan objek jarak jauh OCI/R2 serta mengurangi penghitung kuota. Retensi otomatis setiap 6 jam (`retention.js`) menghapus dokumen > 30 hari dari DB dan disk lokal *(lihat rekomendasi perbaikan pada Bab 16 untuk objek jarak jauh OCI/R2)*.

---

# BAB 14. AUTENTIKASI, PRIVASI, DAN KEAMANAN

## 14.1 Kontrol Keamanan Terimplementasi (`IMPLEMENTED`)

| Domain Keamanan | Mekanisme Terverifikasi di Kode Sumber | Lokasi Bukti |
|---|---|---|
| **Hashing Kata Sandi** | `bcryptjs` (`12 rounds` produksi, `10 rounds` dev) + *dummy hash* saat login email tak terdaftar untuk mencegah *timing attack*. | `server/src/routes/auth.js` |
| **Verifikasi Email & Reset Sandi** | OTP 6 digit (`crypto.randomInt`) & token tautan 32-byte di-hash HMAC-SHA256, dibandingkan via `crypto.timingSafeEqual`, TTL 10m/30m, maks 5 coba, *cooldown* 60 detik. | `server/src/routes/auth.js` |
| **Google OAuth** | Verifikasi kriptografis RS256 terhadap JWKS resmi Google (`googleapis.com/oauth2/v3/certs`), validasi `aud`/`iss`/`exp`/`email_verified`, dan proteksi *anti-pre-hijacking* (menghapus `password_hash` akun lokal belum terverifikasi). | `server/src/services/googleAuth.js`, `routes/auth.js` |
| **Manajemen Sesi & JWT** | *Access token* JWT (`HS256`, TTL 1 jam, `iss: runut-api`, `aud: runut-web`) **hanya disimpan di memori JS browser** (tahan pencurian XSS `localStorage`). *Refresh token* 48-byte disimpan sebagai SHA-256 di DB dan dikirim via cookie `HttpOnly` `__Secure-runut_refresh` (`SameSite=Lax`, `Secure`, `Path=/api/auth`). | `server/src/middleware/auth.js`, `src/utils/api.js` |
| **Rotasi & Deteksi Reuse (ASVS V3)** | Setiap `/api/auth/refresh` mencabut token lama dan menerbitkan token baru. Jika token yang sudah dicabut dipakai lagi (*reuse*), sistem **mencabut seluruh sesi user**, menaikkan `users.token_version` (mematikan semua JWT aktif), dan mencatat log keamanan `severity: high`. | `server/src/routes/auth.js:354-384` |
| **Otorisasi & Isolasi Data** | `requireAuth` memverifikasi JWT & `token_version`. Setiap rute dokumen, token, dan pembayaran mengecek `user_id === req.user.id` (`403 Forbidden`). Rute `/api/admin/ai-usage` menerapkan daftar putih `ADMIN_EMAILS` secara *fail-closed*. | `middleware/auth.js`, `routes/*.js`, `app.js` |
| **Header Keamanan & CORS** | `helmet` (CSP ketat, HSTS 1 tahun di prod, CORP, COOP, Referrer-Policy), `Permissions-Policy`, `Cache-Control: no-store` untuk `/api`, serta CORS berbasis daftar putih *origin* dengan `credentials: true`. | `server/src/app.js:40-89` |
| **Rate Limiting (6 Grup)** | `auth` (30/15m), `analysis` (10/1m), `export` (30/1m), `payment` (30/15m), `webhook` (120/1m), `admin` (30/1m). | `server/src/app.js` |
| **Anti-SSRF & Keamanan Berkas** | `sourceFetcher.js` memvalidasi DNS dan menolak IP privat/loopback/metadata di setiap *redirect*; QR proxy hanya mengizinkan domain resmi Midtrans; sanitasi ZIP-bomb/XXE/VBA pada DOCX & anti-JS/Launch pada PDF. | `sourceFetcher.js`, `payments.js`, `docxEditor.js`, `pdfEditor.js` |
| **Keamanan Pembayaran & Token** | Harga otoritatif server, verifikasi webhook SHA-512 `timingSafeEqual`, validasi IDR & nominal, `markPaidIfPending` atomik, dan proteksi `token_balance` dari input klien. | `payments.js`, `postgres.js` |

## 14.2 Privasi Data & Pengiriman ke Penyedia AI Eksternal

- **Data yang Dikirim ke Penyedia AI**: Potongan teks naskah (*chunk* maks 6.000 karakter) beserta instruksi profil penulisan dan ringkasan statistik dikirim ke penyedia AI aktif (OpenRouter / Gemini / opsional Token Harbor & BeatAPI). Data kredensial akun (email, sandi, data pembayaran) **tidak pernah** dikirim ke penyedia AI.
- **Privacy Gate (`aiModelRegistry.js:428-482`)**: Jika dokumen ditandai rahasia (`confidential=true`), sistem otomatis memblokir `openrouter/free`, `nemotron`, `tokenharbor`, `beatapi`, dan `gemini` (kecuali ada persetujuan eksplisit). Kebijakan privasi masing-masing penyedia pihak ketiga mengikuti ketentuan layanan resmi penyedia tersebut (tidak diasumsikan *zero-retention* tanpa verifikasi kontrak penyedia).
- **Retensi & Penyimpanan**: Dokumen dan berkas asli disimpan terisolasi per `user_id` dengan kunci objek `users/<userId>/documents/<docId>/original.<ext>` dan masa retensi default **30 hari**.

## 14.3 Rekomendasi Penguatan Keamanan (Belum Sepenuhnya Terimplementasi)

1. **Antarmuka *AI Consent* Eksplisit**: Menambahkan kotak centang persetujuan AI yang harus dicentang pengguna pada `src/views/AnalyzeView.vue` (saat ini `aiConsent` *default* `true` di frontend meski backend sudah mewajibkannya).
2. **Proteksi CSRF Berlapis**: Saat ini cookie `HttpOnly` mengandalkan `SameSite=Lax` + CORS *origin check* + `Authorization: Bearer` (untuk rute terautentikasi). Penambahan *custom header* wajib (mis. `X-Requested-With`) pada `/api/auth/refresh` dapat semakin memperkuat pertahanan lintas-situs.
3. **Pembersihan Objek Jarak Jauh pada Retensi Otomatis**: Memperbarui `retention.js` agar memanggil `deleteOriginalUploadPersistent` saat dokumen 30 hari kedaluwarsa.

---

# BAB 15. DEPLOYMENT DAN INFRASTRUKTUR

## 15.1 Enam Topologi *Deployment* dalam Repositori

Repositori RUNUT dirancang agar portabel lintas platform *zero-cost* maupun VPS mandiri:

| Topologi | Berkas Konfigurasi | Frontend | Backend API | Database | Penyimpanan Berkas | Dukungan LibreOffice |
|---|---|---|---|---|---|---|
| **1. Vercel Serverless + Neon** | `vercel.json`, `api/index.js` | Vercel CDN (`dist/`) | Vercel Function (`sin1`, 1024 MB, 60s) | Neon Free PostgreSQL | PostgreSQL BYTEA | **Tidak** (batasan serverless) |
| **2. Cloudflare Pages + Proxy** | `functions/api/[[path]].js`, `public/_redirects` | Cloudflare Pages (`*.pages.dev`) | Backend eksternal via `BACKEND_ORIGIN` | PostgreSQL eksternal | Tergantung backend | Tergantung backend |
| **3. Render Free + Neon** | `render.yaml`, `Dockerfile` | Disajikan Express (`dist/`) | Render Docker (512 MB RAM, port 8080) | Neon Free PostgreSQL | PostgreSQL BYTEA | **Ya** (dibatasi RSS 380 MB) |
| **4. Docker / HF Spaces** | `Dockerfile`, `docker-compose.yml`, `README.md` | Disajikan Express (`dist/`) | Kontainer `node:24-alpine` non-root (`USER node`) | `postgres:16-alpine` / eksternal | Volume lokal / PG / OCI / R2 | **Ya** (terpasang di image) |
| **5. Oracle Always Free + Caddy** | `deploy/oracle-always-free/docker-compose.oci.yml`, `Caddyfile` | Cloudflare Pages / Express | ARM64 Docker (1.5 vCPU, 9 GB RAM) + Caddy TLS | PostgreSQL / Neon | **OCI Object Storage** (8–16 GB) | **Ya** (optimal, RAM lega) |
| **6. GitHub Codespaces** | `.devcontainer/devcontainer.json`, `scripts/start-codespaces-backend.sh` | Vite / Express | Node 24 Bookworm (port 8080) | Neon PostgreSQL | PostgreSQL / OCI / R2 | **Ya** (terpasang di devcontainer) |

### Diagram 15.1 Arsitektur Infrastruktur Produksi (Contoh Pola Cloudflare Pages / Vercel + Backend Docker + Neon + OCI/R2)

```mermaid
flowchart TB
    Browser["Browser Pengguna (HTTPS)"]

    subgraph Edge ["Edge / CDN / Reverse Proxy"]
        CF["Vercel CDN atau\nCloudflare Pages + Functions Proxy\n(Same-Origin /api/*, Cookie Host-Only)"]
        Caddy["Caddy 2 Reverse Proxy\n(Auto Let's Encrypt TLS, Zstd/Gzip)"]
    end

    subgraph AppTier ["Lapisan Aplikasi (Node.js 24)"]
        App["Kontainer RUNUT API\n(Express 4 + LibreOffice + Tesseract OCR)\nNon-root USER node, Port 8080"]
    end

    subgraph DataTier ["Lapisan Data Terkelola"]
        Neon[("PostgreSQL 16 (Neon / Managed PG)\n15 Tabel, SSL Wajib")]
        Storage[("Object Storage\n(OCI Object Storage / Cloudflare R2 /\nPostgreSQL BYTEA)")]
    end

    subgraph ExtTier ["Layanan Pihak Ketiga (HTTPS)"]
        AI["OpenRouter / Google Gemini /\nOpsional Token Harbor & BeatAPI"]
        MT["Midtrans Payment Gateway"]
        Google["Google OAuth JWKS & SMTP"]
    end

    Browser -->|"HTTPS"| CF
    CF -->|"Proxy /api/* (115s timeout)"| Caddy
    Caddy -->|"HTTP Internal :8080"| App
    App -->|"TLS/SSL Pool"| Neon
    App -->|"AWS SigV4 / BYTEA"| Storage
    App -->|"OpenAI-compat JSON"| AI
    App -->|"Core API / Snap"| MT
    MT -->|"Webhook /api/payments/notify"| Caddy
    App -->|"JWKS / SMTP"| Google
```

*Gambar 15.1: Diagram infrastruktur deployment RUNUT dengan pemisahan tanggung jawab CDN, reverse proxy, kontainer aplikasi, database, dan layanan eksternal.*

## 15.2 Perbedaan Lingkungan & Variabel Lingkungan Utama (Tanpa Nilai Rahasia)

- **Lokal (`NODE_ENV=development`)**: Vite pada `:5173`, Express pada `:3000`, `CORS` mengizinkan `localhost`/`127.0.0.1`, *fallback* otomatis ke `server/.data/runut-storage.json` bila `DATABASE_URL` kosong, `bcrypt` 10 *rounds*.
- **Produksi (`NODE_ENV=production`)**: Wajib `DATABASE_URL` PostgreSQL dan `JWT_ACCESS_SECRET` permanen (`>= 32` karakter), HSTS aktif, `COOKIE_SECURE=true`, `bcrypt` 12 *rounds*, disk lokal tidak pernah dijadikan penyimpanan otoritatif.
- **Nama Variabel Lingkungan Kunci** (nilai rahasia tidak pernah dicantumkan):
  - *Inti & Keamanan*: `NODE_ENV`, `PORT`, `HOST`, `FRONTEND_URL`, `CORS_ORIGINS`, `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL`, `REFRESH_TOKEN_DAYS`, `BCRYPT_ROUNDS`, `OTP_SECRET`, `COOKIE_SAME_SITE`, `COOKIE_SECURE`, `ADMIN_EMAILS`.
  - *Database & Storage*: `DATABASE_URL`, `DATABASE_SSL`, `PG_POOL_MAX`, `OBJECT_STORAGE_PROVIDER`, `STRICT_STORAGE_QUOTA_MODE`, `OCI_OS_NAMESPACE`, `OCI_OS_REGION`, `OCI_OS_BUCKET`, `OCI_OS_ACCESS_KEY_ID`, `OCI_OS_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
  - *AI*: `STRICT_FREE_AI_ONLY`, `AI_PROVIDER`, `AI_FAILOVER_ENABLED`, `OPENROUTER_API_KEY`, `OPENROUTER_PRIMARY_MODEL`, `GEMINI_API_KEY`, `GEMINI_CONTENT_MODEL`, `ENABLE_TOKEN_HARBOR_FREE`, `TOKEN_HARBOR_API_KEY`, `ENABLE_BEATAPI_FREE`, `BEATAPI_API_KEY`, `AI_TIMEOUT_MS`.
  - *Pembayaran, Email & OAuth*: `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`, `MIDTRANS_QRIS_ACQUIRER`, `PAYMENT_EXPIRY_HOURS`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `GOOGLE_CLIENT_ID`.
  - *Dokumen & Frontend*: `STRICT_TEMPLATE_PRESERVATION`, `LIBREOFFICE_PATH`, `DOCX_PDF_TIMEOUT_MS`, `OCR_ENABLED`, `OCR_LANGUAGES`, `VITE_API_BASE_URL` (kosongkan saat memakai *same-origin proxy*), `BACKEND_ORIGIN`.

## 15.3 Pipeline CI/CD (`.github/workflows/ci.yml`)

Setiap `push`/`pull_request` ke `main`/`master` menjalankan **11 *job* otomatis**: (1) `frontend-build` (`npm audit` + `vite build`), (2) `backend-unit-tests` (penjaga anti-`.env` ter-track + `server/test`), (3) `postgres-integration-tests` (PG16 nyata), (4) `libreoffice-conversion-tests` (Ubuntu + LibreOffice), (5) `windows-native-tests` (`windows-latest`), (6) `production-smoke-e2e` (cek `/api/health`, HSTS, skema >= v8), (7) `docker-build`, (8) `security-sast-semgrep`, (9) `security-secrets-gitleaks`, (10) `security-trivy-scan`, dan (11) `security-regression-tests`. Total terdapat **39 berkas pengujian** (~221 kasus uji).

---

# BAB 16. KEANDALAN SISTEM DAN PENANGANAN KESALAHAN

### Tabel 16.1 Matriks Skenario Kegagalan, Pemulihan Terimplementasi & Rekomendasi

| Skenario Kegagalan | Perilaku Aktual di Kode Sumber (`IMPLEMENTED`) | Rekomendasi Peningkatan (`PLANNED` / Usulan) |
|---|---|---|
| **Timeout / 429 / 5xx Penyedia AI** | Mencatat *cooldown* di `aiQuota.js`, otomatis *failover* hingga 5 percobaan (termasuk *Live Discovery* Gemini). Jika seluruh *chunk* gagal, token otomatis di-*refund* (`refund:<txId>`) dan UI menampilkan pesan ramah (`friendlyAnalysisError`). | Persistensikan status *cooldown* ke tabel `ai_provider_quotas` di seluruh *worker* agar bertahan saat *restart* *serverless*. |
| **Kegagalan Koneksi Database** | Di produksi, server menolak *startup* (*fail-fast*) dan `/api/health` mengembalikan `503`. Pada kuota R2/OCI, sistem *fail-closed* `503`. | Tambahkan *circuit breaker* dan peringatan pemantauan eksternal (*uptime monitor*). |
| **Kegagalan Gateway Midtrans** | Timeout 20 detik (`AbortController`); pesanan gagal tidak pernah berstatus `paid`. Webhook gagal terkirim tetap tertangkap oleh *polling* aktif `GET /api/payments/:orderId`. | Tambahkan *dead-letter log* khusus webhook yang mengalami galat internal. |
| **Sesi Kedaluwarsa / *Access Token* 401** | `api.js` menjalankan `refreshPair()` (terdeduplikasi untuk panggilan paralel) ke `/api/auth/refresh` dan mengulang permintaan secara transparan. Jika *refresh* juga gagal, pengguna diarahkan ke `/#/masuk`. | Sudah solid; tambahkan notifikasi singkat bila sesi diputus karena *reuse detection*. |
| **Gagal Ekstraksi / Konversi Dokumen** | DOCX bermasalah non-keamanan *fallback* ke `mammoth`. PDF pindaian masuk OCR. Jika ekspor revisi gagal atau validasi visual/struktural gagal, reservasi unduhan 2-tahap dibatalkan (0 token terpotong) atau PDF asli dipertahankan. | Sediakan *worker* LibreOffice terpisah agar Vercel *serverless* tetap mendukung konversi DOCX ↔ PDF. |
| **Permintaan Ganda / Jaringan Terputus** | Dilindungi `Idempotency-Key` + kunci memori `inFlightIdempotency` (`409 DUPLICATE_IN_FLIGHT`) pada analisis, reservasi unduhan, pembaruan QRIS, dan `markPaidIfPending` pada pembayaran. | Pindahkan *in-flight lock* ke PostgreSQL *advisory lock* jika suatu saat dijalankan *multi-instance*. |
| **Pembersihan Retensi 30 Hari pada OCI/R2** | `retention.js` menghapus baris DB dan berkas lokal (`deleteOriginalUpload`), namun **belum memanggil `deleteOriginalUploadPersistent`** untuk menghapus objek jarak jauh di OCI/R2. | **Rekomendasi Prioritas**: Perbarui `retention.js` agar memanggil `deleteOriginalUploadPersistent(doc.id)` sehingga kuota OCI/R2 ikut terbebaskan otomatis. |

---

# BAB 17. PENGALAMAN PENGGUNA DAN MANFAAT PRODUK

## Skenario A: Mahasiswa Menyempurnakan Bab Skripsi
1. Mahasiswa mendaftar di `/#/daftar`, memverifikasi OTP email (saldo awal **0 token**), lalu membeli paket **Populer (10 token — Rp9.000)** via QRIS di `/#/token`.
2. Di `/#/analisis`, ia menempelkan draf Bab II sepanjang 1.850 kata. Pratinjau menunjukkan biaya **2 token** (sisa 8 token).
3. Setelah klik analisis, `writingProfileDetector.js` otomatis mengenali profil **`academic`**. Dalam beberapa detik, halaman `/#/hasil/:id` menampilkan skor kemiripan internal, skor pola AI heuristik, 24 temuan (termasuk frasa klise AI dan pengulangan pembukaan kalimat), serta laporan ketidakcocokan sitasi terhadap daftar pustaka.
4. Mahasiswa menerapkan 18 saran aman, menolak 4 saran, dan meninjau ulang 2 saran bertanda `Cek manual` karena menyentuh angka persentase riset. Ia mengunduh **Laporan Analisis PDF gratis (0 token)** untuk bimbingan dosen.

## Skenario B: Karyawan Merevisi Laporan Bisnis Bulanan
1. Karyawan mengunggah laporan `.docx` (1.100 kata, biaya 2 token). Sistem mendeteksi profil **`business`/`professional`** dengan nada eksekutif.
2. Ia mengeklik *Terapkan Semua* untuk saran aman, lalu membuka `/#/bandingkan/:id` untuk memverifikasi *diff* kata per paragraf dan memastikan status preservasi template menunjukkan `preserved`.

## Skenario C: Pengguna Mengunggah DOCX Bertemplate Resmi & Mengharapkan Format Utuh
1. Saat berkas `.docx` dipilih, frontend menyimpannya di IndexedDB dan mengirimkannya saat analisis; backend menyimpan biner aslinya secara *immutable* beserta SHA-256.
2. Ketika pengguna mengunduh hasil revisi `.docx` (biaya 1 token melalui protokol 2-tahap), `docxEditor.js` mengedit `<w:t>` secara *in-place* di salinan XML dan memverifikasi 20 titik *structural fingerprint*.
3. Tabel, kop surat (*header*/*footer*), nomor halaman, gaya *heading*, dan gambar tetap utuh. Token baru dipotong setelah dialog *Save As* selesai menyimpan berkas.

## Skenario D: Pengguna Kekurangan Token & Membeli Paket via QRIS
1. Pengguna ingin menganalisis naskah 3.500 kata (biaya 4 token), tetapi saldo tinggal 1 token. Frontend menonaktifkan tombol analisis, menjaga draf teks & berkas di `sessionStorage`/IndexedDB, dan menampilkan tombol **Isi Token**.
2. Di `/#/token`, pengguna memilih paket **Populer (10 Token — Rp9.000)** dan metode **QRIS**.
3. QRIS muncul dengan hitung mundur **10:00** tersinkronisasi jam server. Pengguna memindai dengan aplikasi bank/e-wallet. Midtrans mengirim webhook SHA-512; dalam hitungan detik *polling* mendeteksi status `paid`, saldo bertambah menjadi **11 token**, dan pengguna kembali ke `/#/analisis` dengan draf naskah masih utuh.

---

# BAB 18. MODEL BISNIS DAN NILAI PRODUK

## 18.1 Struktur Akses Gratis vs Berbasis Token

| Layanan | Biaya Token | Keterangan Bisnis |
|---|---|---|
| Registrasi Akun Baru | **0 Token** (Gratis Daftar) | Akun langsung aktif; pengguna dapat mengecek estimasi gratis dan mengisi token sesuai kebutuhan. |
| Estimasi Kata & Ekstraksi File | **0 Token** | Transparansi penuh sebelum pengguna berkomitmen membayar. |
| Analisis Tulisan (AI + Statistik + Sitasi + Kemiripan) | **1 Token / 1.000 kata** (pembulatan ke atas) | Pendapatan inti berbasis volume pemakaian aktual. |
| Unduh Laporan Analisis (PDF / DOCX / Annotated) | **0 Token** | Memberikan nilai tambah evaluasi gratis pada setiap analisis. |
| Unduh Dokumen Revisi (TXT / DOCX / PDF) | **1 Token / unduhan** | Menutup beban komputasi pemrosesan dokumen (LibreOffice, preservasi XML/PDF, *bandwidth*). |

## 18.2 Struktur Paket Harga & Ilustrasi *Unit Economics*

Harga resmi pada kode (`server/src/services/tokens.js`): **Hemat** (5 token = Rp5.000), **Populer** (10 token = Rp9.000), dan **Lebih Hemat** (20 token = Rp16.000).

> **Catatan Transparansi**: Angka biaya operasional di bawah ini adalah **contoh model finansial ilustratif (asumsi)** karena repositori tidak menyimpan laporan keuangan riil dan konfigurasi produksi saat ini menggunakan infrastruktur *zero-cost* + Midtrans Sandbox.

### Tabel 18.1 Contoh Ilustratif *Unit Economics* per Pembelian Paket Populer (10 Token = Rp9.000)

| Komponen | Mode *Zero-Cost* Saat Ini (Asumsi) | Mode Skala Komersial Berbayar (Asumsi) | Keterangan Asumsi |
|---|---|---|---|
| **Pendapatan Bruto** | Rp9.000 | Rp9.000 | Harga aktual paket `populer` di `TOKEN_PACKAGES` |
| **Biaya Payment Gateway (QRIS ~0,7%)** | -Rp63 *(ilustrasi)* | -Rp63 *(ilustrasi)* | Asumsi tarif standar QRIS Midtrans ~0,7% per transaksi |
| **Biaya Inferensi AI (10 token ≈ 10K kata)** | Rp0 | -Rp400 s.d. -Rp1.200 *(ilustrasi)* | Nol pada *Free Model Registry*; berbayar bila bermigrasi ke API berbayar |
| **Biaya Storage & Infrastruktur Amortisasi** | Rp0 | -Rp300 *(ilustrasi)* | Free tier (Neon/OCI/R2/Vercel/Render) vs VPS/Managed DB berbayar |
| **Estimasi Margin Kontribusi** | **~Rp8.937 (~99,3%)** | **~Rp7.437 – Rp8.237 (~82%–91%)** | *Angka ilustratif; bukan kinerja finansial aktual* |

## 18.3 Risiko Bisnis & Mitigasi Teknis

1. **Penyalahgunaan Akun / Spam Estimasi & Registrasi**: Mitigasi dengan wajib verifikasi email OTP SMTP (`MAIL_HOST`), *rate limiting* registrasi (`30/15m`), dan saldo awal **0 token** sehingga akun palsu tidak dapat mengonsumsi kuota inferensi AI gratis tanpa pembelian token.
2. **Kehabisan Kuota AI Gratis saat Trafik Naik**: Mitigasi melalui *multi-model failover* (OpenRouter → Gemini → Token Harbor/BeatAPI) dan kesiapan arsitektur beralih ke model berbayar bila pendapatan token sudah menopang biaya inferensi.
3. **Ketergantungan Payment Gateway Tunggal (Midtrans)**: Saat ini hanya Midtrans yang diintegrasikan; *interface* layanan `payments.js` sudah terisolasi sehingga penambahan *gateway* cadangan (mis. Xendit) di masa depan tidak merombak tabel `token_transactions`.
4. **Pertumbuhan Storage Berkas Asli**: Dimigasi dengan retensi otomatis 30 hari dan batas kuota aplikasi persisten (`r2_monthly_usage`, `object_storage_monthly_usage`).

---

# BAB 19. DIAGRAM ALUR SISTEM LENGKAP

Bab ini menyajikan kompilasi lengkap **13 alur kerja inti RUNUT** beserta penjelasan dalam bahasa Indonesia. Lima diagram telah ditampilkan pada bab relevan sebelumnya (**Gambar 4.1** Arsitektur Sistem Keseluruhan, **Gambar 8.1** ERD 15 Tabel, **Gambar 9.1** Analisis Teks, **Gambar 10.1** Pemrosesan AI, **Gambar 11.1** Perhitungan & Pemotongan Token, **Gambar 12.1** Arsitektur Pembelian Token & QRIS, **Gambar 12.2** Verifikasi Webhook & Kredit Token, serta **Gambar 15.1** Infrastruktur Deployment). Berikut adalah enam diagram pelengkap agar seluruh 13 alur kritis tervisualisasi secara utuh.

## 19.1 Komunikasi Frontend–Backend & Rotasi Token Sesi (`api.js` ↔ `auth.js`)

```mermaid
sequenceDiagram
    participant FE as Frontend (src/utils/api.js)
    participant API as Backend (Express + requireAuth)
    participant DB as PostgreSQL (refresh_tokens, users)

    FE->>API: Permintaan API + Header Authorization Bearer JWT
    alt JWT masih valid & token_version cocok
        API-->>FE: 200 OK (Data JSON)
    else JWT kedaluwarsa (HTTP 401)
        Note over FE: Deduplikasi panggilan paralel via refreshPair()
        FE->>API: POST /api/auth/refresh (Cookie HttpOnly __Secure-runut_refresh)
        API->>DB: Cek SHA-256 refresh token
        alt Token valid & belum dicabut
            API->>DB: Cabut token lama & simpan token baru (rotasi)
            API-->>FE: 200 { accessToken baru } + Set-Cookie baru
            FE->>API: Ulangi permintaan API awal dengan JWT baru
            API-->>FE: 200 OK
        else Token sudah pernah dicabut (Reuse Detected!)
            API->>DB: Cabut SEMUA refresh_tokens user & naikkan users.token_version
            API-->>FE: 401 REFRESH_REUSE_DETECTED (hapus cookie)
            FE->>FE: Hapus sesi & arahkan ke /#/masuk
        end
    end
```

*Gambar 19.1: Alur komunikasi terautentikasi Frontend–Backend, deduplikasi refresh 401, dan deteksi penggunaan ulang (reuse detection) ASVS V3.*

**Penjelasan**: *Access token* JWT hanya hidup di memori JavaScript browser selama 1 jam. Jika kedaluwarsa, klien HTTP (`src/utils/api.js`) secara otomatis menukar cookie `HttpOnly` `__Secure-runut_refresh` di `POST /api/auth/refresh`. Jika beberapa permintaan gagal 401 bersamaan, hanya satu panggilan *refresh* yang dikirim agar tidak memicu deteksi *reuse* palsu. Bila token lama yang sudah dicabut dicoba dipakai lagi (indikasi pencurian cookie), backend langsung mematikan seluruh sesi akun tersebut.

## 19.2 Registrasi Pengguna, Verifikasi OTP & Login Google OAuth

```mermaid
flowchart TD
    Start["Pengguna buka /#/daftar atau /#/masuk"] --> Choice{"Pilih Metode Masuk"}
    Choice -- "Email & Sandi" --> Reg["POST /api/auth/register\n(bcryptjs 10/12 rounds)"]
    Reg --> Smtp{"SMTP terkonfigurasi?"}
    Smtp -- "Ya" --> SendOtp["Kirim OTP 6 digit HMAC-SHA256\n(TTL 10 mnt, maks 5 coba)"]
    SendOtp --> Verify["POST /api/auth/verify-otp\nAktifkan email_verified=true"]
    Smtp -- "Tidak" --> Active["Akun langsung aktif (saldo 0 token)"]
    Verify --> Session["Terbitkan JWT 1 jam + Cookie Refresh 30 hari\n-> Arahkan ke /#/analisis"]
    Active --> Session

    Choice -- "Google Sign-In" --> GSI["Google GSI kembalikan ID Token"]
    GSI --> GApi["POST /api/auth/google\nVerifikasi RS256 JWKS Google"]
    GApi --> PreHijack{"Ada akun lokal belum\nterverifikasi dgn email sama?"}
    PreHijack -- "Ya" --> Clean["Hapus password_hash lama\n(Anti-Pre-Hijacking) & tautkan Google"]
    PreHijack -- "Tidak" --> LinkG["Buat / temukan user Google (saldo 0 token)"]
    Clean --> Session
    LinkG --> Session
```

*Gambar 19.2: Alur registrasi email+OTP, login Google OAuth JWKS RS256, dan proteksi anti-pre-hijacking.*

**Penjelasan**: Baik registrasi lokal maupun Google OAuth memulai akun baru dengan saldo **0 token**. Mekanisme *anti-pre-hijacking* melindungi pengguna Google apabila sebelumnya ada pihak lain yang mendaftarkan email mereka secara lokal tanpa verifikasi.

## 19.3 Unggah Dokumen, OCR Hibrida & Preservasi Template 3-Tahap

```mermaid
flowchart TD
    Up["Pengguna unggah TXT / DOC / DOCX / PDF (<= 5 MB)"] --> Sig["Validasi Magic Bytes & Keamanan\n(Anti ZIP-Bomb/XXE/VBA, Anti PDF JS/Launch)"]
    Sig --> Kind{"Jenis Berkas"}
    Kind -- "DOC Legacy" --> LO["LibreOffice konversi .doc -> .docx"]
    Kind -- "DOCX" --> ParseDocx["inspectDocx() / fallback mammoth"]
    Kind -- "PDF" --> ParsePdf["inspectPdf() via pdfjs-dist"]
    Kind -- "TXT" --> ParseTxt["Validasi non-biner & normalisasi UTF-8"]

    LO --> ParseDocx
    ParsePdf --> Scanned{"Halaman pindaian\n(gambar tanpa teks)?"}
    Scanned -- "Ya & OCR aktif" --> OCR["tesseract.js (ind+eng)\nHibrida per halaman + skor kepercayaan"]
    Scanned -- "Tidak" --> KeepOrig
    OCR --> KeepOrig["Simpan biner asli IMMUTABLE + SHA-256\n(OCI / R2 / PostgreSQL document_files)"]
    ParseDocx --> KeepOrig
    ParseTxt --> AIReady["Teks ternormalisasi siap dianalisis AI"]
    KeepOrig --> AIReady
```

*Gambar 19.3: Alur validasi keamanan unggahan, ekstraksi multi-format, OCR hibrida, dan penyimpanan berkas asli immutable.*

**Penjelasan**: Seluruh berkas unggahan diperiksa struktur biner dan risikonya sebelum diekstrak. Untuk DOCX dan PDF, berkas asli disimpan terpisah secara tidak dapat diubah (*immutable*) bersama *checksum* SHA-256 agar nantinya dapat digunakan oleh mesin preservasi template 3-tahap saat ekspor dokumen revisi.

## 19.4 Unduhan Dokumen Revisi Aman (Protokol 2-Tahap)

```mermaid
sequenceDiagram
    participant FE as Frontend (documents.js)
    participant API as Backend (/api/documents/:id/download/*)
    participant Doc as Mesin Preservasi (DOCX/PDF/LibreOffice)
    participant DB as PostgreSQL (users, download_transactions)

    FE->>API: 1. POST .../download/reserve { format, Idempotency-Key }
    API->>DB: SELECT users FOR UPDATE -> Cek available_balance >= 1
    API->>DB: INSERT download_transactions (state='reserved', TTL 300s)
    API-->>FE: 201 { transaction_id }

    Note over FE: Browser Chromium buka showSaveFilePicker()
    FE->>API: 2. GET .../download/file?tx=transaction_id
    API->>Doc: prepareExportArtifact() + Verifikasi 20-pt DOCX / Visual PDF
    alt Artefak valid
        API->>DB: UPDATE download_transactions SET state='file_prepared'
        API-->>FE: 200 Berkas Biner (DOCX / PDF / TXT)
        FE->>FE: Tulis berkas ke disk pengguna
        alt Simpan berhasil
            FE->>API: 3a. POST .../download/:txId/commit
            API->>DB: Potong 1 token atomik + ledger (key: download_commit:txId)
            API-->>FE: 200 { status: 'committed', balance baru }
        else Pengguna klik Cancel pada Save As
            FE->>API: 3b. POST .../download/:txId/cancel
            API->>DB: UPDATE state='cancelled' (0 token terpotong)
            API-->>FE: 200 { status: 'cancelled' }
        end
    else Pembuatan / verifikasi gagal
        API->>DB: UPDATE state='failed' (reservasi dilepas, 0 token terpotong)
        API-->>FE: 422 / 503 Pesan Galat
    end
```

*Gambar 19.4: Sequence diagram protokol unduhan 2-tahap yang melindungi saldo token pengguna dari kegagalan ekspor atau pembatalan Save As.*

**Penjelasan**: Berbeda dari unduhan biasa yang memotong token di awal, RUNUT memisahkan tahap reservasi (`reserve`), pembuatan berkas (`file`), dan pemotongan final (`commit`). Apabila LibreOffice tidak tersedia, verifikasi preservasi gagal, atau pengguna membatalkan dialog *Save As*, reservasi langsung dilepas (`cancel`/`failed`) dan saldo pengguna tetap utuh.

## 19.5 Alur Penanganan Kesalahan & Pemulihan Sistem

```mermaid
flowchart TD
    Err["Terjadi Kegagalan Sistem"] --> Cat{"Kategori Kegagalan"}
    Cat -- "AI Timeout / 429 / 5xx" --> AiRec["Catat cooldown -> Failover kandidat berikut\n(Maks 5 percobaan + Gemini Live Discovery)"]
    AiRec -- "Semua gagal" --> Refund["Auto-Refund token atomik\n& pesan ramah tanpa detail mentah"]

    Cat -- "Pembayaran QRIS Habis / Telat" --> PayRec["Cek status Midtrans dulu\nJika benar expired -> renewQrisPayment()"]
    PayRec -- "Telat bayar setelah QR baru lunas" --> Reconcile["Tandai reconciliation_flag\n(Cegah kredit ganda)"]

    Cat -- "Ekspor / Preservasi Gagal" --> DocRec["Batalkan reservasi unduhan (0 token)\natau pertahankan PDF asli utuh"]

    Cat -- "JWT 401 di Browser" --> AuthRec["refreshPair() terdeduplikasi\nRotasi cookie & ulangi request"]
    AuthRec -- "Reuse terdeteksi" --> Revoke["Cabut semua sesi + naikkan token_version"]
```

*Gambar 19.5: Peta mekanisme pemulihan otomatis (self-healing & fail-safe) lintas subsistem RUNUT.*

**Penjelasan**: Setiap subsistem kritis RUNUT dirancang dengan prinsip *fail-safe* finansial dan data: kegagalan AI memicu *auto-refund*, kegagalan ekspor membatalkan reservasi token, keterlambatan pembayaran QRIS direkonsiliasi tanpa kredit ganda, dan penyalahgunaan *refresh token* langsung mencabut seluruh sesi aktif.

---

# BAB 20. GLOSARIUM DAN PENJELASAN TEKNIS

| Istilah | Penjelasan Sederhana dalam Konteks RUNUT |
|---|---|
| **Frontend** | Bagian aplikasi web yang berjalan di browser pengguna (Vue 3, Tailwind CSS) untuk menampilkan antarmuka, sorotan teks, dan formulir. |
| **Backend** | Program server (Node.js + Express) yang memproses logika bisnis, validasi keamanan, pemanggilan AI, pembayaran, dan akses database. |
| **REST API** | Antarmuka komunikasi standar berbasis HTTP (`GET`, `POST`, `PATCH`, `DELETE`) dengan format data JSON antara frontend dan backend. |
| **Database (PostgreSQL)** | Sistem penyimpanan data terstruktur jangka panjang berisi 15 tabel untuk akun, saldo token, dokumen, hasil analisis, pembayaran, dan kuota. |
| **SQL** | Bahasa kueri terstruktur untuk membaca, menulis, mengunci baris (`FOR UPDATE`), dan menjaga transaksi atomik di PostgreSQL. |
| **Autentikasi (*Authentication*)** | Proses membuktikan identitas pengguna (melalui email+sandi, OTP 6 digit, atau Google OAuth). |
| **Otorisasi (*Authorization*)** | Proses memastikan pengguna yang sudah login hanya boleh mengakses data miliknya sendiri (`user_id === req.user.id`) atau rute admin (`ADMIN_EMAILS`). |
| **JWT (*JSON Web Token*)** | Token akses bertanda tangan kriptografis (`HS256`) berdurasi 1 jam yang disimpan hanya di memori JS browser untuk mengautentikasi permintaan API. |
| **Cookie `HttpOnly`** | Keping data sesi (`__Secure-runut_refresh`) yang dikirim otomatis oleh browser namun tidak dapat dibaca oleh skrip JavaScript sehingga aman dari pencurian XSS. |
| **Dompet & Buku Besar Token (*Token Wallet & Ledger*)** | Saldo berjalan pada `users.token_balance` yang setiap perubahannya (`purchase`, `usage`, `refund`, `bonus`) dicatat permanen pada `token_transactions`. |
| **Payment Gateway (Midtrans)** | Layanan pihak ketiga resmi yang menerbitkan kode QRIS/VA/e-wallet, memproses dana pelanggan, dan mengirim notifikasi pelunasan ke server RUNUT. |
| **QRIS** | *Quick Response Code Indonesian Standard*; kode QR pembayaran nasional Indonesia yang di RUNUT dikonfigurasi dinamis berlaku **10 menit**. |
| **Webhook / Callback** | Permintaan HTTP otomatis dari server Midtrans ke `POST /api/payments/notify` saat status pembayaran berubah, diverifikasi dengan tanda tangan SHA-512. |
| **Idempotensi (*Idempotency*)** | Sifat operasi yang aman diulang berkali-kali tanpa efek ganda (misalnya mencegah pemotongan token dua kali atau pengkreditan webhook ganda). |
| **LLM (*Large Language Model*)** | Model bahasa kecerdasan buatan (seperti Particle-1, Ernie 5.5 Flash, Ling 3.2 Flash, Gemini 3.1 Flash Lite, DeepSeek V4.1 Flash) yang menganalisis pola tulisan. |
| **Prompt Engineering** | Penyusunan instruksi sistem terstruktur (7 profil penulisan, preservasi semantik, *Anti-AI-Slop*, *Humanize*) agar keluaran AI akurat dan berformat JSON valid. |
| **Chunking & Context Window** | Pemecahan dokumen panjang menjadi potongan maks 6.000 karakter agar tidak melampaui kapasitas konteks model AI dan dapat diproses paralel. |
| **OCR (*Optical Character Recognition*)** | Teknologi pembacaan teks dari gambar pindaian PDF menggunakan `tesseract.js` (`ind+eng`). |
| **Preservasi Template (*Template Preservation*)** | Teknik menyunting teks di dalam salinan berkas DOCX/PDF asli sambil mempertahankan tata letak, font, tabel, gambar, dan struktur aslinya. |
| **Object Storage** | Layanan penyimpanan berkas biner berskala besar (Oracle Cloud Object Storage / Cloudflare R2) sebagai alternatif penyimpanan di database. |
| **Reverse Proxy** | Server perantara (Caddy / Cloudflare Pages Functions / Vercel Rewrite) yang menangani HTTPS dan meneruskan `/api/*` ke backend. |
| **CORS** | Mekanisme keamanan browser yang membatasi domain mana saja yang diizinkan memanggil API backend dengan kredensial cookie. |
| **Rate Limiting** | Pembatasan jumlah permintaan per jendela waktu (mis. 10 analisis/menit) untuk mencegah penyalahgunaan dan serangan *brute-force*. |
| **SSRF (*Server-Side Request Forgery*)** | Serangan yang memaksa server mengakses alamat jaringan internal; dicegah di RUNUT lewat validasi DNS/IP publik pada `sourceFetcher.js` dan *whitelist* domain Midtrans pada QR proxy. |

---

# BAB 21. PANDUAN PERSIAPAN PRESENTASI

## 21.1 Urutan Presentasi yang Direkomendasikan (19 Bagian)

1. Pembukaan & Pengenalan RUNUT (1 mnt)
2. Latar Belakang Masalah Penulisan Bahasa Indonesia (2 mnt)
3. Tujuan & Ruang Lingkup Produk (1 mnt)
4. Segmen Pengguna Target (7 Profil Penulisan) (1 mnt)
5. Katalog Fitur Utama (2 mnt)
6. Proposisi Nilai & Diferensiasi (2 mnt)
7. Arsitektur Sistem Keseluruhan (Gambar 4.1) (2 mnt)
8. Tumpukan Teknologi (*Tech Stack* Node 24, Vue 3, PG 16) (1 mnt)
9. Cara Kerja Frontend & Manajemen Draf/IndexedDB (2 mnt)
10. Cara Kerja Backend & 40+ Endpoint REST API (2 mnt)
11. Arsitektur AI Multi-Model Gratis & Heuristik vs ML (3 mnt)
12. Sistem Token, Saldo Awal 0 Token & Unduhan 2-Tahap (2 mnt)
13. Pembayaran Midtrans & QRIS Dinamis 10 Menit (Gambar 12.2) (3 mnt)
14. Pemrosesan Dokumen, OCR & Preservasi 3-Tahap (2 mnt)
15. Keamanan, Privasi & Deteksi Reuse ASVS V3 (2 mnt)
16. Arsitektur *Deployment* Multi-Platform & CI/CD (2 mnt)
17. Keunggulan, Keterbatasan & Temuan Audit Jujur (2 mnt)
18. Peta Jalan Pengembangan Masa Depan (1 mnt)
19. Penutup & Sesi Tanya Jawab (Q&A)

## 21.2 Catatan Pembicara (*Speaker Notes*) per Topik Kunci

| Topik | Poin Teknis Utama untuk Disampaikan | Analogi Sederhana | Diagram Rujukan |
|---|---|---|---|
| **Pengenalan & Masalah (1–4)** | Tekankan RUNUT bukan *spell checker*, melainkan penganalisis 6 kebiasaan menulis kaku + pelindung fakta/format untuk 7 domain (bukan hanya akademik). | Seperti *editor* bahasa pribadi yang menandai kalimat berulang tanpa mengubah angka data Anda. | Tabel 1.1 |
| **Arsitektur & Tech Stack (7–10)** | *Modular Monolith* Express 4 + SPA Vue 3 + PostgreSQL 16 (15 tabel, migrasi v1–v11). JWT hanya di memori JS, refresh di cookie `HttpOnly`. | Frontend adalah ruang resepsionis cepat; Backend adalah ruang brankas dan dapur yang memegang semua aturan harga dan keamanan. | Gambar 4.1, 8.1, 19.1 |
| **Arsitektur AI (11)** | *Strict Free AI Policy* (OpenRouter → Gemini → opsional Token Harbor/BeatAPI DeepSeek V4.1 Flash), *chunking* 6.000 kar, *Anti-AI-Slop*, dan jujur bahwa skor AI % adalah heuristik ritme, bukan detektor ML. | Seperti tim editor cadangan: jika editor pertama antre penuh (429), naskah otomatis dialihkan ke editor kedua tanpa memotong token tambahan. | Gambar 10.1 |
| **Token & Pembayaran QRIS (12–13)** | Analisis `ceil(kata/1000)`, saldo awal 0 token, unduh revisi 1 token (2-tahap), laporan analisis gratis. QRIS berlaku 10 menit, *auto-renew*, verifikasi webhook SHA-512 + `markPaidIfPending`. | Seperti kasir digital dengan struk resmi bank: barang baru diserahkan setelah bank mengirim konfirmasi bertanda tangan, bukan hanya dari tangkapan layar pembeli. | Gambar 11.1, 12.1, 12.2, 19.4 |
| **Preservasi Dokumen (14)** | Berkas asli disimpan *immutable* + SHA-256. DOCX diedit *in-place* di XML + verifikasi 20 titik; PDF memakai 5 strategi + validasi visual piksel >= 85%; PDF pindaian masuk OCR `tesseract.js` (`ind+eng`). | Seperti mengganti tulisan di papan nama tanpa membongkar bingkai dan warna cat dindingnya. | Gambar 19.3 |
| **Keamanan & Deployment (15–16)** | ASVS V3 *refresh reuse detection*, anti-SSRF DNS, sanitasi ZIP-bomb/XXE/VBA, 6 topologi *zero-cost* (Vercel/CF Pages/Render/Docker/OCI/Codespaces), dan 11 *job* CI/CD termasuk Semgrep, Gitleaks, Trivy. | Seperti gedung berlapis kunci: kartu akses (JWT) kadaluarsa tiap jam, dan bila kartu cadangan digandakan, semua pintu langsung terkunci otomatis. | Gambar 15.1, 19.5 |

## 21.3 Pertanyaan & Jawaban Potensial (22 Q&A Berbasis Bukti Kode)

1. **Apa sebenarnya RUNUT itu?**
   RUNUT adalah aplikasi web (Vue 3 + Node.js/Express + PostgreSQL) untuk menganalisis dan memperbaiki 6 kategori pola kekakuan tulisan berbahasa Indonesia (dan Inggris), dilengkapi validasi sitasi, analisis kemiripan, preservasi format DOCX/PDF asli, dan sistem token berbasis Midtrans/QRIS.
2. **Apa yang membedakan RUNUT dari chatbot AI umum seperti ChatGPT?**
   RUNUT tidak sekadar menulis ulang teks secara bebas: ia menghasilkan temuan berkoordinat karakter eksak (`start_pos`–`end_pos`), menjaga angka/sitasi lewat `riskScore` & proteksi daftar pustaka, menyediakan tombol *Terapkan/Tolak* per temuan + *diff* kata, serta menyunting langsung salinan berkas DOCX/PDF asli agar tata letaknya tidak rusak.
3. **Bagaimana RUNUT menganalisis tulisan bahasa Indonesia?**
   Menggabungkan analisis statistik deterministik (`stats.js`: *top words*, 2/3-gram, pembukaan kalimat berulang, variasi panjang kalimat), deteksi 16 frasa *AI-slop* Indonesia (`antiAiSlop.js`), validasi sitasi & kemiripan, serta pemrosesan AI modular per *chunk* 6.000 karakter menggunakan 7 profil domain penulisan.
4. **Apakah skor "Penggunaan AI %" di RUNUT merupakan detektor AI berbasis machine learning?**
   **Tidak.** Berdasarkan `server/src/services/stats.js:144-193`, skor tersebut adalah heuristik stilometri deterministik yang menghitung keseragaman panjang kalimat (*coefficient of variation*), ketiadaan kalimat pendek (<6 kata), dan pengulangan frasa/pembukaan. Skor ini adalah indikator pola ritme, bukan bukti objektif penulisan AI.
5. **Mengapa RUNUT menggunakan beberapa penyedia AI sekaligus?**
   Karena kebijakan `STRICT_FREE_AI_ONLY=true` memakai penyedia gratis yang masing-masing memiliki batas kuota (RPD/RPM). Dengan *Free Model Registry* (OpenRouter `particle-1:free`, `ernie-5.5-flash-preview:free`, `ling-3.2-flash:free`, `openrouter/free`, Gemini `gemini-3.1-flash-lite` + *Live Discovery*, serta opsional Token Harbor & BeatAPI DeepSeek V4.1 Flash), sistem tetap andal melalui *failover* otomatis dan dapat memisahkan model pembuat revisi (Tahap A) dari model validator blok (Tahap B, prioritas Gemini).
6. **Bagaimana frontend berkomunikasi dengan backend secara aman?**
   Melalui `src/utils/api.js` menggunakan *access token* JWT di memori JavaScript (`Authorization: Bearer`) dan cookie `HttpOnly` `__Secure-runut_refresh` (`credentials: 'include'`). Pada *deployment* Cloudflare Pages/Vercel, `/api/*` di-proxy *same-origin* sehingga cookie tetap bersifat *host-only*.
7. **Bagaimana rumus perhitungan biaya token RUNUT?**
   Biaya analisis dihitung di backend (`server/src/services/tokens.js`) dengan rumus `Math.ceil(wordCount / 1000)` untuk teks minimal 20 kata (maks 200.000 karakter). Estimasi dan unduh laporan analisis gratis (0 token), sedangkan unduh dokumen revisi dikenakan 1 token melalui transaksi 2-tahap. Akun baru dimulai dengan saldo 0 token.
8. **Mengapa perhitungan harga dan pembayaran wajib dilakukan di backend?**
   Karena kode browser dapat dimodifikasi pengguna. Di RUNUT, frontend hanya mengirim `{ package_id, method }`; nominal Rupiah dan jumlah token 100% dibaca dari konstanta `TOKEN_PACKAGES` di server, dan kolom `token_balance` diblokir dari pembaruan profil biasa.
9. **Bagaimana cara kerja verifikasi pembayaran QRIS Midtrans?**
   Midtrans mengirim webhook ke `POST /api/payments/notify`. Backend memverifikasi tanda tangan `SHA512(order_id + status_code + gross_amount + serverKey)` menggunakan `crypto.timingSafeEqual`, memastikan mata uang `IDR` dan nominal cocok persis dengan tabel `payments`, lalu mengklaim pelunasan lewat `markPaidIfPending`.
10. **Bagaimana sistem mencegah pengkreditan token ganda dari webhook duplikat atau pembayaran terlambat?**
    Melalui tiga lapis perlindungan: (1) `UPDATE payments SET status='paid' WHERE id=$1 AND status<>'paid'` (`markPaidIfPending`), (2) `UNIQUE (user_id, idempotency_key)` dengan kunci `payment:<orderId>` di `token_transactions`, dan (3) rekonsiliasi *late payment* yang memeriksa apakah QRIS pengganti (`replaced_by_order_id`) sudah `paid` agar tidak mengkredit dua kali.
11. **Berapa lama masa berlaku QRIS di RUNUT dan apa yang terjadi saat habis?**
    Tepat **10 menit (`QRIS_VALIDITY_SECONDS = 600`)**. Saat hitung mundur tersinkronisasi server mencapai `00:00`, backend terlebih dahulu mengecek status terakhir ke Midtrans (menangkap pembayaran detik terakhir), lalu menerbitkan QRIS 10 menit baru secara idempoten lewat `POST /api/payments/:orderId/renew`.
12. **Bagaimana RUNUT memproses dokumen unggahan dan PDF pindaian?**
    Unggahan (maks 5 MB) divalidasi *magic bytes* dan keamanan arsipnya (anti ZIP-bomb, XXE, VBA, PDF `/JavaScript`). Berkas `.doc` dikonversi LibreOffice; PDF dengan halaman gambar pindaian diproses OCR hibrida menggunakan `tesseract.js` (`ind.traineddata` + `eng.traineddata`).
13. **Bagaimana RUNUT menjaga format dokumen DOCX dan PDF tetap utuh?**
    Berkas asli disimpan *immutable* bersama SHA-256. Untuk DOCX, `docxEditor.js` menyunting XML `<w:t>` *in-place* pada salinan kerja lalu memverifikasi **20 titik *structural fingerprint***. Untuk PDF, `pdfEditor.js` memilih dari 5 strategi (A–E), merestorasi latar belakang solid/gradien, dan memvalidasi kemiripan visual piksel `>= 85%`; jika PDF terlalu kompleks/pindaian, PDF asli dipertahankan utuh.
14. **Apa yang terjadi jika penyedia AI gagal atau habis kuota saat analisis berlangsung?**
    Sistem otomatis mencoba kandidat *failover* berikutnya hingga 5 percobaan. Jika seluruh *chunk* tetap gagal sebelum dokumen tersimpan, backend otomatis mengembalikan seluruh token yang telah dipotong (*auto-refund* dengan kunci `refund:<txId>`) dan menampilkan pesan galat ramah.
15. **Bagaimana RUNUT melindungi token pengguna saat mengunduh dokumen revisi?**
    Menggunakan protokol 2-tahap (`download_transactions`): `reserve` menahan 1 token (TTL 300 detik), `file` membangun & memvalidasi berkas, lalu `commit` baru memotong token permanen setelah berkas berhasil disimpan (atau `cancel` melepaskannya tanpa biaya jika pengguna membatalkan *Save As* atau ekspor gagal).
16. **Di mana data pengguna dan dokumen disimpan?**
    Data terstruktur disimpan pada **15 tabel PostgreSQL** (`pg` / Neon). Berkas dokumen asli disimpan secara persisten di **Oracle Cloud Object Storage (OCI)**, **Cloudflare R2**, atau **PostgreSQL BYTEA (`document_files`)** dengan masa retensi default 30 hari.
17. **Bagaimana keamanan akun dan dokumen dilindungi?**
    *Password* di-hash `bcryptjs` (12 *rounds* prod), Google OAuth diverifikasi RS256 JWKS, *refresh token* dirotasi dengan deteksi *reuse* ASVS V3 + `token_version`, isolasi kepemilikan `user_id` di setiap *query*, 6 *rate limiter*, Helmet CSP/HSTS, serta proteksi anti-SSRF pada *fetcher* URL dan QR proxy.
18. **Bagaimana RUNUT menangani pertumbuhan jumlah pengguna (*scalability*)?**
    Lapisan backend bersifat *stateless* untuk autentikasi (JWT + DB *refresh_tokens*) dan mendukung pemisahan *tier* (CDN frontend + kontainer API + Managed PostgreSQL + OCI/R2 Object Storage). Untuk skala tinggi, *in-flight lock* dan antrean konversi LibreOffice dapat ditingkatkan ke Redis/worker terpisah.
19. **Apa keterbatasan utama RUNUT saat ini?**
    Skor kemiripan/AI bersifat heuristik (bukan pengganti Turnitin), Vercel *serverless* tidak memiliki biner LibreOffice untuk konversi DOCX↔PDF, ketergantungan kuota AI gratis pada mode *zero-cost*, UI *checkbox* `ai_consent` belum dirender di `AnalyzeView.vue`, dan retensi otomatis 6 jam (`retention.js`) belum menghapus objek jarak jauh di OCI/R2.
20. **Bagaimana struktur biaya operasional RUNUT?**
    Pada arsitektur *zero-cost* saat ini (Free AI Registry + Neon/OCI/R2/Render/Vercel Free), biaya infrastruktur mendekati Rp0. Saat beralih ke skala komersial dengan API AI berbayar dan Midtrans produksi (~0,7% QRIS), model token Rp800–Rp1.000/token tetap menyisakan margin kontribusi estimasi >80% (berdasarkan model ilustratif pada Bab 18).
21. **Bagaimana RUNUT di-*deploy* dan diuji sebelum rilis?**
    Tersedia 6 konfigurasi *deployment* siap pakai (Vercel, Cloudflare Pages, Render, Docker/HF Spaces, Oracle Always Free + Caddy, Codespaces) yang diverifikasi oleh **11 *job* CI/CD GitHub Actions** mencakup ~221 tes otomatis, uji integrasi PostgreSQL 16 & LibreOffice, serta pemindaian keamanan Semgrep, Gitleaks, dan Trivy.
22. **Apa bukti teknis yang mendukung seluruh klaim dalam modul ini?**
    Seluruh klaim ditelusuri langsung ke berkas sumber aktual repositori `RUNUT_WEB` (`commit a8e6cb7`), meliputi `package-lock.json`, `server/package-lock.json`, `server/src/app.js`, `server/src/routes/*.js`, `server/src/services/*.js`, `server/src/repositories/migrations.js` (v1–v11), `src/views/*.vue`, `src/store/*.js`, `.github/workflows/ci.yml`, serta 39 berkas uji di `server/test/`.

---

# DAFTAR REFERENSI

## Referensi Dokumentasi Teknologi Resmi

1. **Vue.js 3 Official Documentation** — Vue.js Team. URL: `https://vuejs.org/guide/introduction.html` (Diakses: 30 November 2026).
2. **Vue Router 4 Documentation** — Vue.js Team. URL: `https://router.vuejs.org/` (Diakses: 30 November 2026).
3. **Vite 5 Documentation** — Evan You & Vite Contributors. URL: `https://v5.vite.dev/` (Diakses: 30 November 2026).
4. **Tailwind CSS v3 Documentation** — Tailwind Labs. URL: `https://v3.tailwindcss.com/docs` (Diakses: 30 November 2026).
5. **Express 4.x API Reference** — OpenJS Foundation / Express. URL: `https://expressjs.com/en/4x/api.html` (Diakses: 30 November 2026).
6. **Node.js v24 Documentation & Built-in Test Runner (`node:test`)** — OpenJS Foundation. URL: `https://nodejs.org/docs/latest-v24.x/api/` (Diakses: 30 November 2026).
7. **PostgreSQL 16 Documentation (Transactions, Explicit Locking & Advisory Locks)** — The PostgreSQL Global Development Group. URL: `https://www.postgresql.org/docs/16/` (Diakses: 30 November 2026).
8. **Midtrans Documentation — Core API, Snap & HTTP Notification (Webhook SHA-512)** — PT Midtrans. URL: `https://docs.midtrans.com/` (Diakses: 30 November 2026).
9. **OpenRouter API Documentation (Models, Free Tier & OpenAI Compatibility)** — OpenRouter. URL: `https://openrouter.ai/docs` (Diakses: 30 November 2026).
10. **Google Gemini API Documentation (OpenAI Compatibility)** — Google AI for Developers. URL: `https://ai.google.dev/gemini-api/docs/openai` (Diakses: 30 November 2026).
11. **Google Identity — Verify the Google ID Token (JWKS RS256)** — Google Developers. URL: `https://developers.google.com/identity/gsi/web/guides/verify-google-id-token` (Diakses: 30 November 2026).
12. **OWASP Application Security Verification Standard (ASVS) — V3 Session Management** — OWASP Foundation. URL: `https://owasp.org/www-project-application-security-verification-standard/` (Diakses: 30 November 2026).
13. **Crossref REST API, OpenAlex API & Unpaywall API Documentation** — Crossref / OurResearch. URL: `https://api.crossref.org/`, `https://docs.openalex.org/`, `https://unpaywall.org/products/api` (Diakses: 30 November 2026).
14. **pdf-lib, PDF.js (`pdfjs-dist`) & Tesseract.js Documentation** — Open Source Contributors. URL: `https://pdf-lib.js.org/`, `https://mozilla.github.io/pdf.js/`, `https://tesseract.projectnaptha.com/` (Diakses: 30 November 2026).
15. **LibreOffice Headless Conversion Documentation** — The Document Foundation. URL: `https://www.libreoffice.org/` (Diakses: 30 November 2026).
16. **Cloudflare R2 & Oracle Cloud Infrastructure Object Storage (S3 Compatibility)** — Cloudflare / Oracle. URL: `https://developers.cloudflare.com/r2/`, `https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/s3compatibleapi.htm` (Diakses: 30 November 2026).

## Referensi Kode Sumber Primer Repositori `RUNUT_WEB`

- **Frontend**: `package.json`, `package-lock.json`, `vite.config.js`, `tailwind.config.js`, `src/main.js`, `src/App.vue`, `src/router/index.js`, `src/utils/api.js`, `src/utils/categories.js`, `src/store/auth.js`, `src/store/analysis.js`, `src/store/documents.js`, `src/components/*.vue`, `src/views/*.vue`.
- **Backend Inti & Database**: `server/package.json`, `server/package-lock.json`, `server/src/index.js`, `server/src/app.js`, `server/src/config.js`, `server/src/middleware/auth.js`, `server/src/middleware/errors.js`, `server/src/repositories/index.js`, `server/src/repositories/postgres.js`, `server/src/repositories/migrations.js`, `server/src/repositories/memory.js`.
- **Rute & Layanan Domain**: `server/src/routes/{auth,tokens,analysis,documents,payments}.js`, `server/src/services/{aiModelRegistry,aiProvider,aiQuota,aiValidate,chunk,stats,similarity,citations,academicSources,sourceFetcher,tokens,payments,googleAuth,mailer,securityLog,retention}.js`, `server/src/services/prompts/*`.
- **Dokumen, OCR & Storage**: `server/src/services/{documentProcessor,docxEditor,docxToPdf,pdf,pdfEditor,pdfBackground,pdfToDocxWorkflow,libreOffice,ocr,templatePreservationEngine,fileStore,ociObjectStorage,r2Storage,r2Quota}.js`, `server/src/services/reports/*`.
- **Deployment & CI/CD**: `vercel.json`, `api/index.js`, `functions/api/[[path]].js`, `render.yaml`, `Dockerfile`, `docker-compose.yml`, `deploy/oracle-always-free/*`, `.devcontainer/devcontainer.json`, `.github/workflows/ci.yml`, `server/test/*.test.js`.
