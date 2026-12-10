// Indonesian EYD V (Ejaan Yang Disempurnakan Edisi Kelima - Badan Bahasa Kemendikbudristek),
// Tata Bahasa Baku Bahasa Indonesia, and Academic Quotation & Citation Integrity Skill.
// Free, open Indonesian national language standard integrated into RUNUT's prompt architecture.

export function buildIndonesianEydSkillRules(language = 'id') {
  if (language === 'en') {
    return [
      'QUOTATION & CITATION INTEGRITY SKILL:',
      '- NEVER alter, paraphrase, or "correct" text inside direct quotations ("...", “...”, «...»).',
      '- Preserve all in-text citations verbatim: author names, years, page numbers (e.g., p. 12, : 45), et al., and numeric markers [1].',
      '- Never modify bibliography / reference list entries.',
    ].join('\n');
  }

  return [
    'ATURAN EYD V, KBBI & INTEGRITAS KUTIPAN/SITASI (Standar Bahasa Indonesia Baku - Badan Bahasa):',
    '- Terapkan kaidah EYD V & KBBI secara konsisten: bedakan kata depan penunjuk tempat (di dalam, di atas, di bawah, di antara, di sekitar, ke luar, dari mana) dari imbuhan awalan (ditulis, dilakukan, dikaji).',
    '- Terapkan kaidah peluluhan fonem K-T-S-P berimbuhan meN- (memengaruhi, memesona, mengonsumsi, mengomunikasikan, mengonfirmasi, menyukseskan, menerjemahkan, mengoordinasikan).',
    '- Perbaiki bentuk tidak baku KBBI (analisa -> analisis, praktek -> praktik, efektifitas -> efektivitas, kwalitas -> kualitas, sistim -> sistem, resiko -> risiko, tehnik -> teknik, kuisioner -> kuesioner, handal -> andal, sekedar -> sekadar, silahkan -> silakan, ijin -> izin, dirubah -> diubah, merubah -> mengubah).',
    '- Hilangkan pleonasme dan kalimat rancu: hindari "agar supaya", "demi untuk", "adalah merupakan", "disebabkan karena", "seperti misalnya", "naik ke atas", "turun ke bawah", serta pasangan konjungsi ganda rancu ("meskipun ... tetapi ...", "walaupun ... namun ...", "karena ... sehingga ...").',
    '- Penanganan teks bahasa Inggris dalam naskah Indonesia (3 aturan tegas): (1) Paragraf berbahasa Inggris utuh seperti bagian "Abstract" atau kutipan asing panjang WAJIB dilewati dan dipertahankan apa adanya tanpa diterjemahkan/disunting; (2) Istilah teknis baku lintas bidang (mis. machine learning, framework, dataset, API, random forest, precision) tetap dipertahankan tanpa diterjemahkan paksa; (3) Campur kode informal di tengah kalimat Indonesia (mis. "penelitian ini basically dipakai untuk improve hasil") WAJIB ditandai sebagai masalah formalitas/konsistensi gaya dan disarankan padanan bahasa Indonesia bakunya.',
    '- INTEGRITAS KUTIPAN & SITASI (WAJIB): JANGAN PERNAH mengubah, memparafrase, atau menyunting teks di dalam kutipan langsung ("...", “...”, «...»). Pertahankan seluruh sitasi dalam teks secara persis termasuk nama penulis, tahun, halaman (mis. (Sugiyono, 2019: 45), (Santoso, dkk., 2021), [1]), serta jangan menyunting entri Daftar Pustaka.',
  ].join('\n');
}
