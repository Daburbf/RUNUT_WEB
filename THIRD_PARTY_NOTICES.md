# Third-Party Notices and Attributions

RUNUT integrates writing quality guidelines and editorial standards adapted from the following open-source projects. Their respective licenses, copyright notices, and scopes of integration are preserved below. These notices apply to project documentation and are never inserted as watermarks or promotional text into user-downloaded documents.

---

## 1. Anti-AI-Slop (`dharmawan-id/anti-ai-slop`)
- **Repository:** https://github.com/dharmawan-id/anti-ai-slop
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 Dharmawan
- **Scope in RUNUT:** Universal across all 7 writing profiles (`academic`, `professional`, `business`, `technical`, `marketing`, `corporate`, `general`), adapted contextually to each document's purpose in `server/src/services/prompts/antiAiSlop.js` and `server/src/services/prompts/writingEngine.js`.

## 2. Humanize Text (`rijans/agent-skills`)
- **Repository:** https://github.com/rijans/agent-skills (`skills/humanize-text`)
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 Jaber Al Nahian
- **Scope in RUNUT:** Universal across all 7 writing profiles for author voice preservation, minimal-change editing discipline, natural sentence rhythm, and anti-fabrication principles in `server/src/services/prompts/humanizeText.js`.

## 3. Academic Writer & Research Writer (`drarunmitra/research-skills`)
- **Repository:** https://github.com/drarunmitra/research-skills (`academic-writer`, `research-writer`)
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/
- **Modifications:** Adapted into concise bilingual (Indonesian & English) prompt rules and strictly scoped to the `academic` writing profile only (`server/src/services/prompts/academicWriter.js` via `server/src/services/prompts/profiles/index.js`). Not applied to non-academic workplace, business, technical, marketing, corporate, or general documents.

## 4. Plain Writing Skill (`docwriter-org/plain-writing-skill`)
- **Repository:** https://github.com/docwriter-org/plain-writing-skill
- **License:** MIT License
- **Scope in RUNUT:** Adapted into bilingual (Indonesian & English) executive-clarity and workplace-report principles (BLUF / lead with key point, remove bureaucratic filler, explicit next steps) for the `professional`, `business`, and `corporate` profiles in `server/src/services/prompts/profiles/index.js`.

## 5. Microsoft Writing Style Guide (`MicrosoftDocs/microsoft-style-guide`)
- **Repository:** https://github.com/MicrosoftDocs/microsoft-style-guide
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/
- **Modifications:** Core principles (clear, concise active voice, audience-centered clarity, and consistent brand voice) adapted into bilingual prompt rules for the `professional`, `business`, and `marketing` profiles in `server/src/services/prompts/profiles/index.js`.

## 6. Google Developer Documentation Style Guide (`developers.google.com/style`)
- **Source:** https://developers.google.com/style
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/
- **Modifications:** Core technical-writing guidelines (present-tense active instructional phrasing, unambiguous step sequences, and exact preservation of standardized technical terms, code, CLI commands, and identifiers) adapted into bilingual prompt rules strictly for the `technical` profile in `server/src/services/prompts/profiles/index.js`.

## 7. Federal Plain Language Guidelines (`GSA/plainlanguage.gov`)
- **Repository:** https://github.com/GSA/plainlanguage.gov
- **License:** Public Domain (CC0 1.0 Universal / U.S. Government Work)
- **Scope in RUNUT:** Plain-language readability principles for institutional announcements, HR/company policies, meeting minutes, and everyday writing adapted into bilingual prompt rules for the `corporate` and `general` profiles in `server/src/services/prompts/profiles/index.js`.

---

*Note: RUNUT's multi-domain profile detector, semantic preservation rules, KBBI/EYD V spelling checker, document template preservation engine, similarity/citation engines, and two-phase token transaction system are original RUNUT implementations.*
