# Modul Belajar Fitur Analisis RUNUT

Modul ini menjelaskan **konsep, alur kerja, algoritma, dan seluruh tools gratis** yang dipakai pada fitur **Analisis RUNUT** secara rapi, runtut, dan mudah dipahami — mulai dari unggah dokumen, pemeriksaan deterministik & AI, sorotan pada teks maupun template PDF/DOCX, penerapan revisi, hingga ekspor dokumen dan sertifikat QR.

---

## 1. Gambaran Besar: Pendekatan Hybrid (Deterministik + AI)

RUNUT tidak menyerahkan seluruh pemeriksaan hanya kepada AI, karena AI dapat salah menghitung kata, meleset menentukan posisi teks, atau mengarang skor. Oleh karena itu, RUNUT menggabungkan dua mesin secara berurutan:

- **Mesin Deterministik (JavaScript Murni, Regex, Algoritma Teks, Kamus Lokal, & API Publik Gratis):** Menangani semua pemeriksaan yang harus pasti dan terukur — seperti hitung kata, cek bahasa, deteksi pengulangan, validasi sitasi/DOI, cek kemiripan (*similarity*), ejaan baku KBBI/EYD V, serta perhitungan skor sebelum dan sesudah revisi.
- **Mesin AI (Model Gratis dengan Failover Otomatis):** Menangani bagian yang membutuhkan pemahaman konteks bahasa manusia — seperti memperbaiki kalimat kaku, menghapus klise khas AI, memperbaiki transisi, dan menyusun parafrase struktural mendalam agar makna tetap utuh.

### Alur Ringkas dari Awal Sampai Akhir

```
1. Input & Pratinjau Asli (Browser: pdfjs-dist / docx-preview)
        │
        ▼
2. Validasi Berkas, Kebijakan Bahasa 3-Zona, & Potong Token Atomik
        │
        ▼
3. Mesin Deterministik (Statistik, 7 Profil, Sitasi/DOI, Similarity Multi-Sumber)
        │
        ▼
4. Mesin AI (Chunking, Prompt Modular, Failover Gratis) + Kalibrasi & KBBI Lokal
        │
        ▼
5. Tampilan Hasil (Sorotan Teks & Template PDF/DOCX Bersorotan 7 Warna)
        │
        ▼
6. Terapkan Revisi (Terapkan Semua + Peringatan) → Skor Similarity Turun Maksimal
        │
        ▼
7. Ekspor: Dokumen Revisi (Template Utuh, 0% Watermark) & Laporan Analisis (Logo + QR)
```

---

## 2. Tahap 1 — Input & Pratinjau Dokumen (`/analisis`)

Di halaman **Periksa Tulisan**, pengguna dapat menempel teks langsung atau mengunggah berkas `.TXT`, `.DOC`, `.DOCX`, dan `.PDF` dengan ukuran maksimal **5 MB**. Berkas berupa foto atau tangkapan layar (`.jpg`, `.png`, `.webp`, dan sejenisnya) otomatis ditolak.

- **Pratinjau Template Asli di Browser:** Begitu berkas `.PDF` atau `.DOCX` dipilih, browser langsung menampilkan tampilan kertas asli (halaman sampul, logo, margin, font, dan tabel) menggunakan `pdfjs-dist` untuk PDF dan `docx-preview` + `jszip` untuk DOCX. Kertas pratinjau dilindungi agar tetap putih bersih meski mode gelap aktif, lengkap dengan tombol zoom dan pilihan beralih ke **Mode Teks**.
- **Estimasi Pra-Analisis Gratis:** Sebelum analisis dijalankan, browser mengirim berkas ke server (`POST /api/analysis/estimate`) untuk mengekstrak teks, menghitung jumlah kata, memperkirakan biaya token, dan memeriksa bahasa **tanpa memotong saldo token**.
- **Persistensi Draf & File:** Teks draf disimpan di `sessionStorage` dan berkas biner `.PDF`/`.DOCX` disimpan di `IndexedDB`. Jika saldo kurang lalu pengguna berpindah ke halaman pembelian token dan kembali lagi, berkas dan teks tidak hilang.

---

## 3. Tahap 2 — Validasi Berkas, Bahasa 3-Zona, & Keamanan Token

Saat pengguna mencentang persetujuan pengiriman teks ke AI dan menekan **Mulai Analisis**, server menjalankan lapisan keamanan dan validasi sebelum memproses naskah.

- **Ekstraksi & Cek Keamanan (*Magic Bytes*):** Berkas diterima di memori lewat `multer`, lalu diperiksa tanda tangan berkasnya untuk menolak file palsu, gambar, DOCX terenkripsi, ZIP bomb, path traversal, XXE, makro VBA, serta PDF berisi skrip `/JavaScript` atau lebih dari 200 halaman.
- **Pembacaan per Format:** `.TXT` dibaca sebagai UTF-8; `.DOCX` dibaca lewat `JSZip` + `@xmldom/xmldom` (cadangan `mammoth`); `.DOC` lama dikonversi dulu lewat LibreOffice; `.PDF` diekstrak lewat `pdfjs-dist` + `pdf-lib`. Khusus PDF hasil pindai/scan gambar, sistem otomatis menjalankan **OCR (`tesseract.js` `ind+eng`)**.
- **Batas Teks & Kebijakan Bahasa Indonesia 3-Zona:** Naskah harus berjumlah **20 kata hingga 200.000 karakter**.
  - *Zona Hijau (Dominan Indonesia):* Dianalisis penuh.
  - *Zona Kuning (Indonesia + Sebagian Inggris):* Diperbolehkan; paragraf Inggris utuh (seperti *Abstract*) otomatis dicatat dan dilindungi agar tidak disunting.
  - *Zona Merah (Penuh/Dominan Inggris atau Non-Latin):* Ditolak (`422`) sebelum token dipotong.
- **Pemotongan Token Atomik & *Auto-Refund*:** Biaya analisis adalah **`1 token per 1.000 kata`** (`Math.ceil(kata / 1000)`). Setiap permintaan membawa `idempotency-key` agar klik ganda tidak memotong dua kali. Jika proses gagal atau melewati batas waktu server (*hard deadline* 265 detik di Vercel), token dikembalikan penuh secara otomatis.

---

## 4. Tahap 3 — Mesin Analisis Deterministik (Tanpa AI)

Seluruh pemeriksaan pada tahap ini berjalan deterministik (konsisten dan dapat dibuktikan) tanpa memanggil model AI.

### A. Statistik Teks & Skor Awal
Sistem menyaring baris struktural seperti judul bab (`BAB I`), subbab bernomor, daftar isi (`.... 12`), caption tabel/gambar, metadata sampul (`Kode Mata Kuliah`, `Disusun oleh`, `Dosen Pengampu`), serta URL agar tidak dihitung sebagai pengulangan palsu.

- **Metrik yang Dihitung:** Jumlah kata, kata unik, kalimat, paragraf, variasi panjang kalimat, kata isi berulang, frasa 2–3 kata berulang, serta pembuka kalimat 3 kata berulang.
- **Dua Skor Awal (0–100%):**
  - *Skor Similarity Internal:* Gabungan `50%` pengulangan kata isi + `30%` pengulangan frasa + `20%` pengulangan pembuka kalimat.
  - *Skor Indikator Gaya AI:* Gabungan `35%` keseragaman panjang kalimat + `25%` pembuka berulang + `20%` frasa berulang + `20%` ketiadaan kalimat pendek *(indikator gaya tulisan, bukan bukti pasti penulisan AI)*.

### B. Deteksi 7 Profil Penulisan Otomatis
Tanpa perlu pilihan manual dari pengguna, sistem menganalisis kata kunci dan struktur naskah untuk menentukan 1 dari 7 profil: `academic`, `professional`, `business`, `technical`, `marketing`, `corporate`, atau `general`, lengkap dengan nada (*tone*), audiens, dan tujuan tulisan.

### C. Validasi Sitasi, Kutipan Langsung, & Daftar Pustaka
Sistem mendeteksi lokasi **Daftar Pustaka** (dan melindunginya dari pengubahan AI maupun hitungan similarity) serta mengenali gaya **APA 7th, Harvard, dan IEEE**.

- **Pemeriksaan Integritas:** Mencari sitasi yang belum ada di Daftar Pustaka (*missing references*), entri Daftar Pustaka yang tidak pernah dikutip (*unused references*), entri duplikat, dan ketidaksesuaian metadata (misalnya tahun berbeda dengan DOI resmi).
- **Proteksi Kutipan Langsung:** Teks di dalam tanda petik (`"..."` / `“...”`) dideteksi otomatis, dicek apakah sudah bersitasi dan bernomor halaman, lalu dilindungi dari parafrase otomatis.
- **Verifikasi Daring via 10 REST API Publik Gratis:** Cek keaslian DOI dan referensi dilakukan secara legal dan gratis tanpa menembus *paywall* (jurnal berbayar ditandai jujur sebagai `Paywalled` / `Metadata Only`).

| API Publik Gratis | Jenis Basis Data | Peran di RUNUT |
| --- | --- | --- |
| **OpenAlex** (`api.openalex.org`) | Indeks karya ilmiah terbuka dunia (termasuk banyak jurnal Indonesia SINTA/Garuda) | Sumber pembanding similarity paralel + cek referensi & abstrak |
| **Crossref** (`api.crossref.org`) | Lembaga resmi pendaftaran DOI internasional | Validasi DOI resmi, cek metadata judul-penulis-tahun, & abstrak pembanding |
| **Semantic Scholar** (`api.semanticscholar.org`) | Basis data paper riset (Allen Institute for AI) | Pencarian paper & abstrak ilmiah yang topiknya mirip |
| **Unpaywall** (`api.unpaywall.org`) | Pencari salinan legal *Open Access* dari DOI | Mengecek apakah artikel ber-DOI bebas diakses atau terkunci *paywall* |
| **DOAJ** (`doaj.org`) | Direktori jurnal *Open Access* resmi | Verifikasi jurnal *open access* di Daftar Pustaka |
| **PubMed Central / Europe PMC** | Basis data jurnal sains & kesehatan terbuka | Verifikasi referensi ilmiah dan pengambilan teks terbuka |
| **DataCite / arXiv / Open Library** | Repositori dataset, preprint sains/informatika, & buku | Verifikasi tambahan untuk DOI dataset, preprint (XML), dan buku |

### D. Pembagian Tegas: Korpus/Kamus Lokal vs Sumber Eksternal
Agar jelas mana yang berjalan lokal di server dan mana yang memanggil API internet:

- **Korpus Dokumen Plagiarisme Lokal Bawaan: `0 dokumen`.** RUNUT tidak menyimpan database jutaan paper lokal agar tetap ringan, legal, dan 100% gratis di Vercel.
- **Kamus & Daftar Pola Lokal (Bukan API — jalan langsung di memori server):**
  - **243 kata tidak baku KBBI / EYD V** beserta aturan kata depan *di/ke*, awalan pasif, dan pleonasme.
  - **40 frasa klise AI** (27 Bahasa Indonesia + 13 Bahasa Inggris).
  - **13 frasa akademik umum** yang dikecualikan dari similarity.
- **Korpus Pembanding Dinamis per Sesi (Bukan API):**
  - Pengulangan internal dokumen pengguna sendiri.
  - File referensi opsional yang ikut diunggah pengguna (maksimal 5 file).
  - Maksimal 4 URL publik yang tertulis di dalam dokumen (diambil langsung sebagai HTML/TXT/PDF dengan proteksi **SSRF** yang memblokir `localhost`, IP privat, dan metadata cloud).
- **Sumber Eksternal Internet (Semuanya REST API Publik Gratis via `fetch()`):** **OpenAlex, Semantic Scholar, dan Crossref** untuk pencarian similarity paralel; serta 10 API pada tabel di atas untuk verifikasi sitasi/DOI.

### E. Algoritma Pencocokan Similarity Multi-Sumber
RUNUT mengambil hingga 5 kueri kata kunci distingtif dari paragraf awal, tengah, dan akhir (bebas *stopwords* seperti *yang, dengan, untuk, adalah*), lalu menembakkannya serentak ke **OpenAlex + Semantic Scholar + Crossref** dengan batas waktu internal agar hasil dari API yang cepat tetap dipakai walau API lain lambat.

- **Normalized Exact Match:** Memeriksa apakah kalimat muncul persis setelah huruf dikecilkan dan tanda baca dinormalisasi.
- **N-gram (3-gram & 5-gram) & Containment:** Memecah kalimat menjadi potongan 3 atau 5 kata berurutan lalu menghitung persentase potongan yang cocok dengan sumber pembanding.
- **Jaccard & Longest Common Phrase (LCP):** Mengukur rasio irisan terhadap gabungan n-gram serta mencari rangkaian kata berurutan terpanjang yang sama persis (>= 6 kata langsung ditandai).
- **Cosine Overlap:** Mengukur kedekatan kosakata meski urutan kata diubah untuk memisahkan kemiripan leksikal dari kemiripan semantik.
- **Blok *Turnitin-Style* & Integrasi Skor:** Kalimat berurutan dalam satu paragraf dari sumber sama digabung menjadi satu blok utuh, lalu kecocokan eksternal digabungkan ke skor Similarity utama lewat sinyal `external_corpus_match`.

---

## 5. Tahap 4 — Mesin AI, Kalibrasi, Anti-Halusinasi, & KBBI

Setelah seluruh bukti deterministik terkumpul, teks dikirim ke model AI gratis untuk penyuntingan mendalam dan parafrase.

- **Pemecahan Teks (*Chunking*) & Prompt Modular:** Teks panjang dipecah di batas paragraf sambil menyimpan `offset` karakter asli. Server menyertakan ringkasan bukti pengulangan serta hingga 14 temuan similarity (`WAJIB-PARAFRASE-SIMILARITY`) bersama aturan preservasi makna, kaidah EYD V, anti-klise AI, profil aktif, dan instruksi **parafrase struktural mendalam** (mengubah susunan klausa, aktif/pasif, dan diksi — bukan sekadar menukar 1–2 kata). Seluruh teks pengguna dibungkus `<<< ... >>>` untuk mencegah *prompt injection*.
- **Eksekusi Paralel & Failover 100% Gratis:** Hingga 3 bagian teks dikirim paralel dengan kebijakan ketat hanya model gratis (`STRICT_FREE_AI_ONLY=true`). Jika model utama sibuk atau habis kuota, sistem otomatis berpindah antar model gratis OpenRouter (`:free`) hingga cadangan Google Gemini Free.
- **Kalibrasi Posisi & Validasi Anti-Halusinasi:** AI cukup menyalin kutipan persis (*verbatim*), lalu server menghitung posisi `start`–`end` secara otomatis. Setiap saran wajib masuk salah satu dari **6 kategori resmi** (`repetition`, `sentence_pattern`, `uniform_structure`, `transition`, `formality`, `style_consistency`) dan cocok 100% pada naskah asli — meleset 1 huruf langsung dibuang.
- **Proteksi Area, Peringatan Risiko, & KBBI Lokal:** Saran yang menyentuh Daftar Pustaka, kutipan langsung, paragraf Inggris utuh, atau judul/caption otomatis disaring (kecuali perbaikan ejaan). Saran yang menyentuh angka, nama proper di tengah kalimat, atau panjang ekstrem diberi penanda peringatan. Selanjutnya, temuan dari kamus lokal **243 kata KBBI/EYD V** digabung tanpa tumpang tindih, lalu maksimal **200 temuan** diurutkan berdasarkan kekuatan bukti.

---

## 6. Tahap 5 — Tampilan Hasil: Mode Sorotan Teks vs Mode Template PDF/DOCX

Hasil analisis disimpan di PostgreSQL (Neon), sedangkan berkas `.PDF`/`.DOCX` asli disimpan utuh (*immutable*) agar template asli selalu tersedia. Di halaman **Hasil Analisis**, tersedia 3 tab utama (**Teks Asli**, **Perbaikan**, dan **Ringkasan**) serta **7 Warna Laporan Analisis**:

| Warna | Kategori Sorotan | Arti |
| --- | --- | --- |
| **Biru** | Indikator Gaya AI | Pola kalimat, struktur seragam, transisi, & konsistensi gaya |
| **Ungu** | Ejaan & Formalitas (KBBI) | Kata tidak baku, kata depan, & pleonasme |
| **Kuning / Okre** | Kemiripan Umum & Pengulangan | Pengulangan kata/frasa & parafrase terlalu dekat |
| **Merah** | Kecocokan Kuat Tanpa Sitasi | Bagian yang sangat cocok dengan sumber tanpa atribusi sitasi |
| **Oranye** | Masalah Sitasi & Pustaka | Sitasi hilang dari Daftar Pustaka atau kutipan langsung tanpa sitasi |
| **Hijau** | Aman / Kutipan Bersitasi Benar | Sitasi/kutipan valid, serta saran yang sudah diterapkan pada tab Perbaikan |
| **Abu-abu** | Ungkapan Umum / Dikecualikan | Bagian Daftar Pustaka yang dikecualikan dari perhitungan similarity |

### A. Konsep Mode Sorotan Teks
Mode ini menampilkan isi naskah sebagai teks HTML biasa yang ringan dan otomatis menyesuaikan mode terang maupun mode gelap.

- **Pemecahan Teks Berbasis Indeks:** Modul bersama `highlightMarks.js` menggabungkan saran AI/KBBI dan temuan deterministik, menyaring tumpang tindih berdasarkan prioritas, lalu memecah teks memakai indeks karakter (`slice`) menjadi teks biasa (`<span>`) dan teks bersorotan (`<mark>`).
- **Pergeseran Koordinat Real-Time:** Saat revisi diterapkan dan panjang kalimat berubah, `revisionHighlight.js` menghitung selisih panjang (*cumulative delta*) lalu menggeser otomatis posisi semua sorotan, sitasi, dan Daftar Pustaka agar tidak pernah meleset. Bagian yang sudah diterapkan berubah warna menjadi **Hijau (Aman)**, sementara temuan similarity yang sudah diparafrase otomatis hilang.

### B. Konsep Mode Template PDF & Template DOCX
Mode ini menampilkan dokumen persis seperti bentuk kertas aslinya (sampul, logo, margin, tabel, font) dengan mengambil berkas asli/revisi gratis lewat `GET /api/documents/:id/preview`.

- **Cara Kerja di Template PDF:** `pdfjs-dist` merender setiap halaman PDF ke `<canvas>` di atas kertas putih, sekaligus mengambil koordinat bounding box `(x, y, lebar, tinggi)` setiap potongan teks lewat `page.getTextContent()`. Pencocok teks ternormalisasi (tahan *line-wrap*, spasi ganda, *smart quotes*, dan *ligature*) memetakan tiap temuan ke koordinat tersebut, lalu menempelkan `<mark>` transparan berbasis **koordinat persen (`%`)** di atas `<canvas>` agar tetap presisi pada segala ukuran layar dan zoom.
- **Cara Kerja di Template DOCX:** `docx-preview` merender struktur Word ke halaman kertas HTML di browser, lalu sistem memetakan seluruh *text node*, mencocokkan temuan dengan indeks ternormalisasi yang sama, dan membungkus teks dengan `<mark>` reversibel tanpa merusak tabel, gambar, atau format Word.
- **Navigasi Interaktif 2 Arah:** Baik di Sorotan Teks maupun Template PDF/DOCX, setiap `<mark>` memiliki `id="m-<id>"` dan `data-hl-group="<warna>"`. Klik **7 tombol Warna Laporan** langsung melompat ke sorotan warnanya, klik **kartu Temuan** langsung menggulir ke posisi di dokumen/halaman PDF/DOCX dengan ring aktif `#FF3000`, dan klik sorotan di halaman langsung membuka kartu sarannya.

---

## 7. Tahap 6 — Penerapan Revisi & Penurunan Skor Similarity Maksimal

Di bagian atas panel **Temuan** (tab **Perbaikan**), tersedia satu tombol utama **Terapkan Semua (N)** yang langsung menerapkan seluruh saran aktif sekaligus — tanpa tombol terpisah maupun popup pemblokir.

- **Peringatan Non-Blokir:** Jika ada saran yang menyentuh angka, nama, atau istilah penting, sistem menampilkan **banner peringatan kuning** di bawah tombol **Terapkan Semua** dan pada masing-masing kartu sarannya agar pengguna tetap memeriksa maknanya setelah diterapkan.
- **Perhitungan Ulang Skor Pasca-Revisi:** Baik di frontend (`revisionHighlight.js`) maupun backend (`postRevision.js`), skor Similarity dan Indikator AI dihitung ulang berdasarkan teks revisi baru, jumlah temuan similarity yang terselesaikan, serta tingkat kebaruan diksi dan susunan kata (*rewrite novelty*). Ketika seluruh saran diterapkan dengan parafrase yang kuat, skor Similarity turun nyata hingga zona **Aman (<20%)**, dan perubahan ini langsung terlihat di tab **Ringkasan (Sebelum vs Sesudah Revisi)** maupun di Laporan Analisis.

---

## 8. Tahap 7 — Ekspor Dokumen Revisi vs Laporan Analisis + QR Sertifikat

RUNUT memisahkan unduhan naskah hasil perbaikan dari laporan bukti pemeriksaan (masing-masing **1 token per unduhan**).

- **Dokumen Revisi (`.DOCX`, `.PDF`, `.TXT`):** Memakai transaksi unduhan **2-Fase (*Reserve → Save → Commit/Cancel*)** sehingga jika pengguna membatalkan penyimpanan, token tidak terpotong.
  - *Template `.DOCX`:* Diedit hanya pada node teks `<w:t>` yang disetujui lalu diverifikasi strukturnya sehingga logo, halaman sampul, header/footer, tabel, dan Daftar Pustaka tetap 100% utuh.
  - *Template `.PDF`:* Diedit *in-place* menggunakan `pdf-lib` di koordinat teks asli lalu divalidasi kemiripan visualnya memakai `@napi-rs/canvas`; jika berisiko merusak layout (*overflow*/scan), halaman asli dipertahankan dengan aman.
  - *Bersih Tanpa Watermark:* Dokumen revisi milik pengguna **100% bebas watermark, logo, maupun metadata pembuat RUNUT**.
- **Laporan Analisis (`.PDF` / `.DOCX` + Logo & QR Sertifikat):** Berfungsi sebagai bukti resmi pemeriksaan dokumen.
  - Memuat **Logo Resmi RUNUT**, **ID Sertifikat (`RNT-YYYY-...`)**, sidik jari dokumen **SHA-256**, ringkasan skor sebelum→sesudah revisi, rincian seluruh temuan berwarna, serta **QR Code** offline (`qrcode`) bertanda tangan digital **HMAC-SHA256**.
  - Saat QR dipindai dari ponsel, browser langsung membuka halaman publik **`/verifikasi`** (tanpa perlu login) yang memvalidasi tanda tangan digitalnya lewat `GET /api/verify` dan menampilkan status **`TERVERIFIKASI ASLI`** (atau menolak otomatis jika kode diubah).

---

## 9. Ringkasan Seluruh Tools & Library Gratis yang Dipakai

| Komponen | Tools / Library / API | Lisensi / Biaya | Fungsi Utama |
| --- | --- | --- | --- |
| **Antarmuka & Sorotan Teks** | Vue 3, Vite 5, Tailwind CSS, JavaScript Murni | MIT (Gratis) | Editor analisis, sorotan teks 7 warna, proyeksi koordinat revisi, & halaman `/verifikasi` |
| **Template PDF & Sorotan PDF** | `pdfjs-dist`, `pdf-lib`, `@napi-rs/canvas` | Apache 2.0 / MIT (Gratis) | Render PDF ke `<canvas>`, koordinat sorotan 7 warna, edit *in-place*, validasi visual, & buat Laporan PDF |
| **Template DOCX & Edit Word** | `docx-preview`, `jszip`, `@xmldom/xmldom`, `mammoth`, `docx` | MIT / BSD (Gratis) | Pratinjau kertas Word + sorotan DOM 7 warna, edit XML jaga template, & buat Laporan DOCX |
| **OCR & Konversi `.DOC`** | `tesseract.js`, LibreOffice (headless) | Apache 2.0 / MPL 2.0 (Gratis) | Membaca teks PDF scan (`ind+eng`) & konversi `.doc` lama |
| **Sitasi & Similarity Eksternal** | OpenAlex, Crossref, Semantic Scholar, Unpaywall, DOAJ, PubMed Central, Europe PMC, DataCite, arXiv, Open Library | REST API Publik Gratis | Verifikasi DOI/Daftar Pustaka & pencarian korpus pembanding similarity paralel |
| **Penyuntingan AI** | OpenRouter (`:free`) & Google Gemini Free | Free Tier (Gratis) | Audit per paragraf, anti-klise AI, & parafrase struktural mendalam |
| **Sertifikat & QR Code** | `qrcode` + Node `crypto` (HMAC-SHA256) | MIT / Built-in (Gratis) | Membuat QR verifikasi offline & tanda tangan kriptografi anti-pemalsuan |
| **Database & Keamanan** | PostgreSQL (Neon Free), `pg`, `multer`, `helmet`, `express-rate-limit` | Free Tier / MIT (Gratis) | Simpan dokumen, temuan, token atomik, file template asli, & proteksi API |

---

## 10. Contoh Simulasi Nyata 1 Dokumen (End-to-End)

Sebagai gambaran konkret, berikut proses yang terjadi saat pengguna mengunggah `LAPORAN_PROYEK_AKHIR_IMK.docx` berisi **1.500 kata** (memiliki halaman sampul berlogo, 5 bab, *Abstract* Inggris, dan Daftar Pustaka):

1. **Unggah & Pratinjau:** Browser langsung menampilkan sampul berlogo dan seluruh halaman Word lewat `docx-preview`, sementara estimasi gratis menampilkan biaya `2 token` dan status bahasa valid.
2. **Validasi & Token:** Server memverifikasi keamanan ZIP/XML, mengekstrak teks, melindungi paragraf *Abstract* Inggris secara otomatis, lalu memotong `2 token` secara atomik.
3. **Mesin Deterministik:** Statistik mengabaikan sampul/judul bab/caption; profil terdeteksi `academic`; sitasi & DOI diverifikasi ke Crossref/OpenAlex/Unpaywall; dan similarity dicari paralel ke OpenAlex, Semantic Scholar, serta Crossref.
4. **Mesin AI & Penyaringan:** Teks dikirim per potongan ber-offset ke model AI gratis beserta bukti similarity untuk parafrase mendalam, lalu disaring anti-halusinasi dan digabung dengan kamus lokal KBBI/EYD V.
5. **Tinjau & Terapkan:** Di halaman hasil, pengguna melihat sorotan 7 warna pada **Sorotan Teks** maupun langsung di atas **Template DOCX**, lalu menekan **Terapkan Semua** di panel **Temuan** hingga skor Similarity turun drastis ke zona **Aman (<20%)**.
6. **Unduh:** Pengguna mengunduh **Dokumen Revisi (.DOCX)** yang logo sampul, tabel, dan formatnya 100% utuh tanpa watermark, serta **Laporan Analisis (.PDF)** yang dilengkapi **Logo RUNUT** dan **QR Sertifikat Verifikasi**.
