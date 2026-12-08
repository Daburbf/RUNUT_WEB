// Multi-Domain Writing Profile Modules (7 profiles)
// Each profile loads ONLY the editorial rules appropriate for its actual document purpose.
import { buildAcademicWriterRules } from '../academicWriter.js';

export function buildProfileRules(profile, language = 'id') {
  const isEn = language === 'en';
  switch (profile) {
    case 'academic':
      return buildAcademicWriterRules(language);

    case 'professional':
      return isEn
        ? [
            'PROFESSIONAL WRITING RULES (Work Emails, Internal Reports, Executive Summaries — adapted from Plain Writing & Microsoft Writing Style Guide):',
            '- Lead with the main point, decision, or status first (BLUF / executive clarity) before supporting details.',
            '- Use active voice, short scannable paragraphs, and direct workplace wording; strip bureaucratic filler and wordy preambles.',
            '- Avoid unnecessarily academic or scholarly jargon; never turn a workplace report or email into a research paper.',
            '- Make requests, ownership (PIC), blockers, and next steps explicit without inventing tasks, metrics, or deadlines.',
            '- Keep workplace terminology, project names, colleague/department names, and dates exact.',
          ].join('\n')
        : [
            'ATURAN PENULISAN PROFESIONAL (Email Kerja, Laporan Internal, Ringkasan Eksekutif — diadaptasi dari Plain Writing & Microsoft Writing Style Guide):',
            '- Dahulukan inti pesan, status utama, atau kesimpulan di awal paragraf (prinsip BLUF) sebelum rincian pendukung.',
            '- Gunakan kalimat aktif, ringkas, dan mudah dipindai; buang basa-basi birokratis dan kata pengisi yang bertele-tele.',
            '- Hindari bahasa akademik yang berbelit; jangan ubah laporan kerja atau email kantor menjadi seperti jurnal ilmiah.',
            '- Perjelas permintaan, penanggung jawab (PIC), kendala, dan tindak lanjut tanpa mengarang tugas, angka, atau tenggat waktu.',
            '- Pertahankan istilah kantor, nama proyek, staf/divisi, dan tanggal secara persis.',
          ].join('\n');

    case 'business':
      return isEn
        ? [
            'BUSINESS WRITING RULES (Proposals, Business Plans, Financial & Management Reports — adapted from Plain Writing & Microsoft Writing Style Guide):',
            '- State business objectives, value propositions, risks, trade-offs, and actionable recommendations clearly for decision-makers.',
            '- Prefer concrete, outcome-oriented phrasing over vague corporate buzzwords.',
            '- NEVER invent financial figures, revenue, growth rates, ROI, market statistics, or company achievements.',
            '- Preserve all business assumptions, budgets, KPIs, timelines, and numerical data verbatim.',
            '- Maintain consistent commercial terminology and executive clarity.',
          ].join('\n')
        : [
            'ATURAN PENULISAN BISNIS (Proposal, Rencana Bisnis, Laporan Manajemen & Keuangan — diadaptasi dari Plain Writing & Microsoft Writing Style Guide):',
            '- Sampaikan tujuan bisnis, nilai utama, risiko, dan rekomendasi yang dapat langsung ditindaklanjuti oleh pengambil keputusan.',
            '- Utamakan kalimat konkret berbasis dampak daripada jargon korporat yang kabur.',
            '- JANGAN PERNAH mengarang angka keuangan, pendapatan, tingkat pertumbuhan, statistik pasar, atau pencapaian bisnis.',
            '- Pertahankan seluruh asumsi bisnis, anggaran, KPI, jadwal, dan angka secara persis.',
            '- Gunakan terminologi bisnis yang konsisten dan profesional.',
          ].join('\n');

    case 'technical':
      return isEn
        ? [
            'TECHNICAL WRITING RULES (SOPs, Software Docs, Specs, Manuals, Engineering Reports — adapted from Google Developer Documentation Style Guide):',
            '- Prioritize technical precision, unambiguous wording, present-tense active instructions, and clear step-by-step sequence.',
            '- Intentional repetition of exact technical terms is GOOD for precision — do NOT replace standardized terms with vague synonyms.',
            '- Preserve all code blocks, CLI commands, API paths, formulas, measurements, version numbers, config keys, and identifiers verbatim.',
            '- Never oversimplify a technical statement or omit preconditions/warnings if doing so alters technical accuracy or safety.',
          ].join('\n')
        : [
            'ATURAN PENULISAN TEKNIS (SOP, Dokumentasi Software, Spesifikasi Sistem, Manual — diadaptasi dari Google Developer Documentation Style Guide):',
            '- Utamakan ketepatan teknis, kalimat instruksional aktif yang tidak ambigu, dan urutan langkah yang jelas.',
            '- Pengulangan istilah teknis baku adalah hal yang TEPAT demi presisi — jangan menggantinya dengan sinonim longgar.',
            '- Pertahankan kode, perintah CLI, jalur API, rumus, satuan ukuran, nomor versi, kunci konfigurasi, dan identifier secara persis.',
            '- Jangan menyederhanakan pernyataan teknis atau menghapus prasyarat/peringatan bila dapat mengubah akurasi teknis.',
          ].join('\n');

    case 'marketing':
      return isEn
        ? [
            'MARKETING & CONTENT WRITING RULES (Blogs, Web Copy, Product Descriptions, Campaigns — adapted from Microsoft Writing Style Guide):',
            '- Match the intended audience, address readers directly, and preserve the original brand voice.',
            '- Eliminate generic hype/cliches and repetitive filler while respecting intentional persuasive rhythm and clear calls to action (CTA).',
            '- NEVER invent product features, testimonials, customer counts, guarantees, discounts, or promotional claims.',
            '- Keep brand names, product SKUs, prices, and factual specifications intact.',
          ].join('\n')
        : [
            'ATURAN PENULISAN MARKETING & KONTEN (Blog, Copy Website, Deskripsi Produk, Kampanye — diadaptasi dari Microsoft Writing Style Guide):',
            '- Sesuaikan dengan audiens sasaran, sapa pembaca secara langsung, dan pertahankan suara merek (brand voice) asli.',
            '- Kurangi kalimat promosi generik/klise tanpa merusak ritme persuasif yang disengaja maupun ajakan bertindak (CTA).',
            '- JANGAN PERNAH mengarang fitur produk, testimoni, jumlah pelanggan, jaminan, atau klaim promosi baru.',
            '- Pertahankan nama merek, harga, dan spesifikasi produk secara akurat.',
          ].join('\n');

    case 'corporate':
      return isEn
        ? [
            'CORPORATE COMMUNICATION RULES (Official Letters, Announcements, Meeting Minutes, HR Policies — adapted from PlainLanguage.gov & Plain Writing):',
            '- Maintain institutional tone with plain, unambiguous wording so employees and stakeholders immediately understand policies and obligations.',
            '- Keep accountability, ownership, and action items explicit without adding unstated rules.',
            '- Preserve all dates, names, titles, policy clauses, decisions, and meeting outcomes verbatim.',
            '- NEVER invent meeting decisions, commitments, deadlines, or employee responsibilities.',
            '- Respect standardized legal/corporate phrasing where required.',
          ].join('\n')
        : [
            'ATURAN KOMUNIKASI KORPORAT (Surat Resmi, Pengumuman Internal, Notulensi Rapat, Kebijakan HR — diadaptasi dari PlainLanguage.gov & Plain Writing):',
            '- Jaga nada kelembagaan dengan bahasa lugas dan tidak ambigu agar karyawan serta pemangku kepentingan langsung memahami kebijakan dan kewajiban.',
            '- Tegaskan pembagian tanggung jawab dan butir tindak lanjut tanpa menambahkan aturan baru.',
            '- Pertahankan seluruh tanggal, nama, jabatan, klausul kebijakan, keputusan, dan hasil rapat secara persis.',
            '- JANGAN PERNAH mengarang keputusan rapat, komitmen, tenggat waktu, atau tanggung jawab karyawan.',
            '- Hormati redaksi baku hukum/perusahaan bila memang disengaja.',
          ].join('\n');

    case 'general':
    default:
      return isEn
        ? [
            'GENERAL WRITING RULES (Everyday Writing, Personal Essays, General Articles — adapted from PlainLanguage.gov):',
            '- Keep language natural, clear, plain, and faithful to the author\'s original voice and tone.',
            '- Do NOT force academic or corporate formality onto casual or personal writing.',
            '- Focus on clarity, grammar, readability, and removing unintended repetition.',
          ].join('\n')
        : [
            'ATURAN PENULISAN UMUM (Tulisan Sehari-hari, Artikel Umum, Esai Non-Akademik — diadaptasi dari PlainLanguage.gov):',
            '- Jaga bahasa tetap alami, jernih, lugas, dan setia pada gaya serta nada asli penulis.',
            '- JANGAN memaksakan formalitas akademik atau korporat pada tulisan santai/personal.',
            '- Fokus pada kejelasan, tata bahasa, keterbacaan, dan pengurangan pengulangan yang tidak disengaja.',
          ].join('\n');
  }
}
