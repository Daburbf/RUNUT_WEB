// Originality and Multi-Source Text Similarity Engine
// Compares document body against:
//   1. User-uploaded / provided reference documents
//   2. Accessible URLs extracted anywhere in the document (HTML, TXT, PDF)
//   3. Cited academic sources (Crossref, OpenAlex, Unpaywall, Semantic Scholar, DOAJ, PMC)
//   4. Independently discovered public academic sources (not limited to bibliography)
// Separates lexical similarity from semantic similarity, protects bibliography & direct
// quotations, and never fabricates similarity scores or claims Turnitin equivalence.
import { extractDocumentUrls, fetchAndExtractSource } from './sourceFetcher.js';
import { isStructuralLine } from './stats.js';
import { extractDirectQuotations } from './citations.js';

const WORD_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

const COMMON_ACADEMIC_EXPRESSIONS = new Set([
  'penelitian ini bertujuan untuk',
  'berdasarkan hasil penelitian',
  'hasil penelitian menunjukkan bahwa',
  'metode penelitian yang digunakan',
  'dapat disimpulkan bahwa',
  'dalam penelitian ini',
  'this study aims to',
  'based on the results',
  'the results show that',
  'in this study',
  'significant difference between',
  'statistically significant difference between',
  'data were analyzed using',
]);

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(str) {
  return (String(str || '').toLowerCase().match(WORD_RE) || []);
}

function buildNgrams(words, n) {
  const grams = [];
  for (let i = 0; i + n <= words.length; i++) {
    grams.push(words.slice(i, i + n).join(' '));
  }
  return grams;
}

function jaccard(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union ? intersection / union : 0;
}

function containment(targetSet, refSet) {
  if (!targetSet.size || !refSet.size) return 0;
  let hits = 0;
  for (const item of targetSet) {
    if (refSet.has(item)) hits += 1;
  }
  return hits / targetSet.size;
}

function cosineOverlap(wordsA, wordsB) {
  if (!wordsA.length || !wordsB.length) return 0;
  const freqA = new Map();
  const freqB = new Map();
  for (const w of wordsA) freqA.set(w, (freqA.get(w) || 0) + 1);
  for (const w of wordsB) freqB.set(w, (freqB.get(w) || 0) + 1);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [w, a] of freqA) {
    magA += a * a;
    if (freqB.has(w)) dot += a * freqB.get(w);
  }
  for (const [, b] of freqB) magB += b * b;
  return magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;
}

function isInsideQuotes(text, startIdx, endIdx) {
  const snippet = text.slice(startIdx, endIdx).trim();
  if (/^["“«].*["”»]$/.test(snippet)) return true;
  const quotedMatch = snippet.match(/["“«]([^"”»]+)["”»]/);
  if (quotedMatch && quotedMatch[1].length >= snippet.length * 0.55) return true;

  // Scope quote pairing strictly within the enclosing paragraph so an unclosed quote
  // or curly quote pair earlier in the document never flips subsequent paragraphs.
  const paraStart = Math.max(0, text.lastIndexOf('\n\n', Math.max(0, startIdx - 1)));
  const paraEndRaw = text.indexOf('\n\n', endIdx);
  const paraEnd = paraEndRaw === -1 ? text.length : paraEndRaw;
  const before = text.slice(paraStart, startIdx);
  const after = text.slice(endIdx, paraEnd);

  // Curly double quotes “...” (open vs close balance)
  const openCurly = (before.match(/“/g) || []).length - (before.match(/”/g) || []).length;
  if (openCurly > 0 && after.includes('”')) return true;

  // Guillemets «...»
  const openGuill = (before.match(/«/g) || []).length - (before.match(/»/g) || []).length;
  if (openGuill > 0 && after.includes('»')) return true;

  // Straight double quotes "..."
  const straightBefore = (before.match(/"/g) || []).length;
  if (straightBefore % 2 === 1 && after.includes('"')) return true;

  return false;
}

function hasNearbyCitation(text, startIdx, endIdx) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, startIdx - 1)) + 1;
  const lineEndRaw = text.indexOf('\n', endIdx);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  const beforeLead = text.slice(Math.max(lineStart, startIdx - 130), startIdx);
  const afterTail = text.slice(endIdx, Math.min(lineEnd, endIdx + 90));
  const window = `${beforeLead} ${text.slice(startIdx, endIdx)} ${afterTail}`;
  return /\([A-ZÀ-Þ][\p{L}\s.&,'’-]+(?:,|\s+)(?:(?:18|19|20)\d{2}[a-z]?|t\.?\s*t\.?|n\.?\s*d\.?)/iu.test(window)
    || /\b[A-ZÀ-Þ][\p{L}'’-]+(?:\s+(?:&|and|dan)\s+[A-ZÀ-Þ][\p{L}'’-]+|\s*,?\s*(?:et\.?\s*al\.?|dkk\.?))?\s+\((?:(?:18|19|20)\d{2}[a-z]?|t\.?\s*t\.?|n\.?\s*d\.?)/iu.test(window)
    || /\[\d+(?:[\s,;-]+\d+)*(?:\s*(?:,\s*(?:p\.?|pp\.?|hlm\.?|hal\.?)\s*\d+|:\s*\d+))?\]/i.test(window)
    || /\b(?:menurut|according to|et\.?\s*al\.?|dkk\.?)\b/i.test(window);
}

function splitSentencesWithOffsets(text) {
  const out = [];
  const re = /[^.!?\n…]+[.!?…]*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed.length >= 20) {
      out.push({
        text: trimmed,
        start: m.index + lead,
        end: m.index + lead + trimmed.length,
        normalized: normalizeText(trimmed),
        words: tokenize(trimmed),
      });
    }
  }
  return out;
}

function splitParagraphsWithOffsets(text) {
  const out = [];
  let pos = 0;
  let paragraphIndex = 0;
  for (const part of String(text || '').split(/\n\s*\n/)) {
    const at = text.indexOf(part, pos);
    const lead = part.length - part.trimStart().length;
    const trimmed = part.trim();
    if (trimmed.length >= 30) {
      paragraphIndex += 1;
      out.push({
        paragraph_index: paragraphIndex,
        text: trimmed,
        start: at + lead,
        end: at + lead + trimmed.length,
        normalized: normalizeText(trimmed),
        words: tokenize(trimmed),
      });
    }
    pos = at + part.length;
  }
  return out;
}

const QUERY_STOPWORDS = new Set([
  'yang', 'dengan', 'untuk', 'dalam', 'adalah', 'tidak', 'karena', 'bahwa', 'sebagai',
  'dapat', 'melalui', 'terhadap', 'berdasarkan', 'menjadi', 'sangat', 'tersebut', 'secara',
  'antara', 'namun', 'tetapi', 'sehingga', 'merupakan', 'memiliki', 'menggunakan', 'dilakukan',
  'digunakan', 'menunjukkan', 'penelitian', 'hasil', 'metode', 'sudah', 'lebih', 'hanya',
  'setiap', 'beberapa', 'yaitu', 'yakni', 'maupun', 'serta', 'belum', 'sendiri', 'seluruh',
  'semua', 'seperti', 'ketika', 'kembali', 'lainnya', 'sebuah', 'banyak', 'masih', 'dapat',
  'about', 'above', 'after', 'again', 'against', 'their', 'there', 'where', 'which', 'while',
  'these', 'those', 'using', 'between', 'through', 'during', 'before', 'because', 'however',
  'therefore', 'study', 'research', 'results', 'method', 'methods', 'paper', 'analysis',
  'based', 'could', 'would', 'should', 'other', 'under', 'within', 'without', 'among',
]);

function buildParagraphQueries(text, maxQueries = 5) {
  const paras = splitParagraphsWithOffsets(text);
  const candidates = [];
  const pickDistinctive = (wordList) => {
    const seen = new Set();
    const out = [];
    for (const w of wordList) {
      if (w.length <= 4 || /^\d+$/.test(w) || QUERY_STOPWORDS.has(w) || seen.has(w)) continue;
      seen.add(w);
      out.push(w);
      if (out.length >= 8) break;
    }
    return out;
  };

  if (paras.length > 0) {
    // Sample evenly across the document so beginning, middle, and ending paragraphs are all checked
    const step = paras.length <= maxQueries ? 1 : Math.max(1, Math.floor(paras.length / maxQueries));
    for (let i = 0; i < paras.length && candidates.length < maxQueries; i += step) {
      let words = pickDistinctive(paras[i].words);
      if (words.length < 3) {
        words = paras[i].words.filter((w) => w.length > 4 && !/^\d+$/.test(w)).slice(0, 8);
      }
      if (words.length >= 3) candidates.push(words.join(' '));
    }
  }
  if (candidates.length === 0) {
    let words = pickDistinctive(tokenize(text));
    if (words.length < 3) {
      words = tokenize(text).filter((w) => w.length > 4 && !/^\d+$/.test(w)).slice(0, 8);
    }
    if (words.length >= 3) candidates.push(words.join(' '));
  }
  return Array.from(new Set(candidates)).slice(0, maxQueries);
}

function reconstructInvertedAbstract(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const arr = [];
  for (const [w, positions] of Object.entries(inv)) {
    if (!Array.isArray(positions)) continue;
    for (const p of positions) arr[p] = w;
  }
  return arr.filter(Boolean).join(' ').trim();
}

function findLongestCommonPhrase(wordsA, wordsB) {
  if (!wordsA.length || !wordsB.length) return '';
  let bestLen = 0;
  let bestEnd = 0;
  const dp = new Array(wordsB.length + 1).fill(0);
  for (let i = 1; i <= wordsA.length; i++) {
    for (let j = wordsB.length; j >= 1; j--) {
      if (wordsA[i - 1] === wordsB[j - 1]) {
        dp[j] = dp[j - 1] + 1;
        if (dp[j] > bestLen) {
          bestLen = dp[j];
          bestEnd = i;
        }
      } else {
        dp[j] = 0;
      }
    }
  }
  return bestLen >= 4 ? wordsA.slice(bestEnd - bestLen, bestEnd).join(' ') : '';
}

function classifyFindingLabel({ category, similarityMethod, score, quoted }) {
  if (quoted) return 'Properly Cited Quotation';
  if (category === 'repeated_phrase') return 'Repeated Text';
  if (similarityMethod === 'semantic_similarity') return 'Semantic Similarity';
  if (score >= 0.92 || similarityMethod === 'normalized_text_comparison') return 'Exact Match';
  if (category === 'close_paraphrase') return 'Possible Patchwriting';
  if (score >= 0.5) return 'Close Textual Match';
  return 'Semantic Similarity';
}

// Discover and fetch multi-source comparison corpus in parallel with a hard time budget
// (never discards already-fetched sources when one slow external API times out):
// 1. All accessible URLs present anywhere in the document (SSRF-protected)
// 2. Cited academic abstracts from citation verification
// 3. Independently discovered public academic sources (OpenAlex + Semantic Scholar + Crossref) using distinctive body phrases
export async function discoverMultiSources(text, {
  citationSources = [],
  fetchImpl = fetch,
  timeoutMs = 3500,
  maxBudgetMs = 6000,
  maxDocumentUrls = 5,
  maxOpenAlexWorks = 3,
} = {}) {
  const sources = [];
  const seenKeys = new Set();
  const urlLog = [];
  let documentUrlCount = 0;
  let independentCount = 0;
  let paywalledCount = 0;
  const deadline = Date.now() + Math.max(1000, Number(maxBudgetMs) || 6000);

  const remainingMs = () => Math.max(200, Math.min(timeoutMs, deadline - Date.now()));

  const addSource = (item) => {
    const key = item.doi || item.url || item.title;
    if (!key || seenKeys.has(key)) return false;
    seenKeys.add(key);
    sources.push(item);
    return true;
  };

  // 1. Add cited academic sources already verified
  for (const s of (Array.isArray(citationSources) ? citationSources : [])) {
    if (s && s.text && s.text.length > 25) {
      addSource({
        title: s.title || s.doi || 'Cited Academic Source',
        author: s.author || null,
        year: s.year || null,
        url: s.url || (s.doi ? `https://doi.org/${s.doi}` : null),
        doi: s.doi || null,
        source_type: s.source_type || 'cited_source_abstract',
        accessibility_status: s.accessibility_status || 'Open Access',
        text: s.text,
      });
    }
  }

  const tasks = [];

  // 2. Extract and safely fetch all URLs present anywhere in the document (parallel)
  const docUrls = extractDocumentUrls(text).slice(0, maxDocumentUrls);
  for (const entry of docUrls) {
    if (entry.doi && seenKeys.has(entry.doi)) continue;
    tasks.push((async () => {
      const fetched = await fetchAndExtractSource(entry.url, { fetchImpl, timeoutMs: remainingMs() });
      urlLog.push({
        url: entry.url,
        ok: fetched.ok,
        accessibility_status: fetched.accessibility_status,
        code: fetched.code || null,
      });
      if (fetched.accessibility_status === 'Paywalled') {
        paywalledCount += 1;
        return;
      }
      if (fetched.ok && fetched.text && fetched.text.length >= 40) {
        if (addSource({
          title: fetched.title || entry.url,
          author: fetched.author || null,
          year: fetched.year || null,
          url: fetched.url || entry.url,
          doi: entry.doi || null,
          source_type: 'document_url',
          accessibility_status: fetched.accessibility_status,
          text: fetched.text,
        })) {
          documentUrlCount += 1;
        }
      }
    })());
  }

  // 3. Independent public source discovery via OpenAlex, Semantic Scholar, & Crossref in parallel
  const queries = buildParagraphQueries(text, 5);
  for (const query of queries) {
    // OpenAlex (huge free open-access corpus including Indonesian SINTA/Garuda journals)
    tasks.push((async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), remainingMs());
      try {
        const res = await fetchImpl(
          `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${maxOpenAlexWorks}&filter=has_abstract:true`,
          {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'Runut/1.0 (mailto:support@runut.local)' },
            signal: ctrl.signal,
          },
        );
        if (res.ok) {
          const data = await res.json().catch(() => null);
          for (const work of (data?.results || [])) {
            const abstract = reconstructInvertedAbstract(work.abstract_inverted_index);
            if (!abstract || abstract.length < 40) continue;
            const doi = work.doi ? String(work.doi).replace(/^https?:\/\/doi\.org\//i, '') : null;
            const url = work?.open_access?.oa_url || work?.primary_location?.landing_page_url || work.doi || null;
            const authors = (work.authorships || []).map((a) => a?.author?.display_name).filter(Boolean).join(', ') || null;
            if (addSource({
              title: work.title || 'OpenAlex Open-Access Publication',
              author: authors,
              year: work.publication_year || null,
              url,
              doi,
              source_type: 'independently_discovered',
              accessibility_status: work?.open_access?.is_oa ? 'Open Access' : 'Metadata Only',
              text: abstract,
            })) {
              independentCount += 1;
            }
          }
        }
      } catch {
        // Network unavailable — gracefully continue
      } finally {
        clearTimeout(timer);
      }
    })());

    // Semantic Scholar
    tasks.push((async () => {
      const s2Ctrl = new AbortController();
      const s2Timer = setTimeout(() => s2Ctrl.abort(), remainingMs());
      try {
        const s2Res = await fetchImpl(
          `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=2&fields=title,authors,year,abstract,url,externalIds,isOpenAccess,openAccessPdf`,
          {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'Runut/1.0 (mailto:support@runut.local)' },
            signal: s2Ctrl.signal,
          },
        );
        if (s2Res.ok) {
          const s2Data = await s2Res.json().catch(() => null);
          for (const p of (s2Data?.data || [])) {
            if (!p?.abstract || p.abstract.length < 40) continue;
            const doi = p.externalIds?.DOI || null;
            const url = p.openAccessPdf?.url || p.url || (doi ? `https://doi.org/${doi}` : null);
            const authors = (p.authors || []).map((a) => a.name).filter(Boolean).join(', ') || null;
            if (addSource({
              title: p.title || 'Semantic Scholar Paper',
              author: authors,
              year: p.year || null,
              url,
              doi,
              source_type: 'independently_discovered',
              accessibility_status: p.isOpenAccess ? 'Open Access' : 'Metadata Only',
              text: p.abstract,
            })) {
              independentCount += 1;
            }
          }
        }
      } catch {
        // Graceful fallback
      } finally {
        clearTimeout(s2Timer);
      }
    })());
  }

  // Crossref public works search for top 2 distinctive queries (covers Indonesian & international DOI abstracts)
  for (const query of queries.slice(0, 2)) {
    tasks.push((async () => {
      const crCtrl = new AbortController();
      const crTimer = setTimeout(() => crCtrl.abort(), remainingMs());
      try {
        const crRes = await fetchImpl(
          `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=3&filter=has-abstract:true`,
          {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'Runut/1.0 (mailto:support@runut.local)' },
            signal: crCtrl.signal,
          },
        );
        if (crRes.ok) {
          const crData = await crRes.json().catch(() => null);
          for (const item of (crData?.message?.items || [])) {
            const rawAbstract = String(item?.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (rawAbstract.length < 40) continue;
            const doi = item.DOI || null;
            const title = Array.isArray(item.title) ? item.title[0] : (item.title || 'Crossref Publication');
            const authors = (item.author || [])
              .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
              .filter(Boolean)
              .slice(0, 5)
              .join(', ') || null;
            const year = item.issued?.['date-parts']?.[0]?.[0] || item.created?.['date-parts']?.[0]?.[0] || null;
            const url = item.URL || (doi ? `https://doi.org/${doi}` : null);
            if (addSource({
              title,
              author: authors,
              year,
              url,
              doi,
              source_type: 'independently_discovered',
              accessibility_status: 'Open Access',
              text: rawAbstract,
            })) {
              independentCount += 1;
            }
          }
        }
      } catch {
        // Graceful fallback
      } finally {
        clearTimeout(crTimer);
      }
    })());
  }

  await Promise.race([
    Promise.allSettled(tasks),
    new Promise((resolve) => {
      const t = setTimeout(resolve, Math.max(1000, Number(maxBudgetMs) || 6000));
      t.unref?.();
    }),
  ]);

  return {
    sources,
    url_fetch_log: urlLog,
    document_url_count: documentUrlCount,
    independent_count: independentCount,
    paywalled_count: paywalledCount,
  };
}

// Backward-compatible wrapper
export async function fetchAccessibleExternalSources(text, opts = {}) {
  const out = await discoverMultiSources(text, opts);
  return out.sources;
}

function isStructuralPassage(str) {
  const lines = String(str || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return false;
  return lines.every((line) => isStructuralLine(line));
}

function collectStructuralNormalized(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (isStructuralLine(line)) {
      const norm = normalizeText(line);
      if (norm.length >= 6) out.push(norm);
    }
  }
  return out;
}

function isPhraseFromStructuralTitle(phrase, structuralNorms) {
  if (!phrase || !structuralNorms.length) return false;
  for (const s of structuralNorms) {
    if (s.includes(phrase) || (s.length >= 12 && phrase.includes(s))) return true;
  }
  return false;
}

export function analyzeSimilarity(text, {
  referenceTexts = [],
  externalSources = [],
  bibliographyStart = -1,
} = {}) {
  const sourceText = String(text || '');
  const bodyText = bibliographyStart > 0 ? sourceText.slice(0, bibliographyStart) : sourceText;
  const structuralNorms = collectStructuralNormalized(bodyText);
  const sentences = splitSentencesWithOffsets(bodyText).filter((s) => !isStructuralPassage(s.text));
  const paragraphs = splitParagraphsWithOffsets(bodyText).filter((p) => !isStructuralPassage(p.text));
  const findings = [];
  const seenKeys = new Set();

  const pushFinding = (item) => {
    const key = `${item.category}:${item.similarity_method}:${normalizeText(item.original_passage).slice(0, 60)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    findings.push(item);
  };

  const paragraphOfOffset = (offset) => {
    const found = paragraphs.find((p) => offset >= p.start && offset < p.end);
    return found ? found.paragraph_index : null;
  };

  // Run paragraph-level duplication before sentence/phrase checks so full-paragraph
  // duplicates are reported as coherent Turnitin-style blocks instead of fragmented hits.
  const paraMap = new Map();
  const exactDupParaIndices = new Set();
  const flaggedFullTexts = [];
  for (const p of paragraphs) {
    if (p.words.length < 12) continue;
    const prev = paraMap.get(p.normalized);
    if (prev) {
      exactDupParaIndices.add(p.paragraph_index);
      flaggedFullTexts.push(p.normalized);
      pushFinding({
        start_pos: p.start,
        end_pos: p.end,
        paragraph_index: p.paragraph_index,
        original_passage: p.text,
        matching_passage: prev.text,
        source_title: `Internal document repetition (Paragraf ${prev.paragraph_index})`,
        source_info: `Internal document repetition (Paragraf ${prev.paragraph_index})`,
        source_url: null,
        source_doi: null,
        matching_phrase: p.text,
        similarity_method: 'repeated_paragraph',
        category: 'repeated_phrase',
        citation_status: 'internal_repetition',
        similarity_ratio: 1,
        explanation: `Paragraf ${p.paragraph_index} terduplikasi secara identik dengan Paragraf ${prev.paragraph_index}.`,
        suggested_correction: 'Hapus duplikasi atau tulis ulang seluruh paragraf ini dengan fokus pembahasan yang berbeda.',
        recommended_correction: 'Hapus duplikasi atau tulis ulang seluruh paragraf ini dengan fokus pembahasan yang berbeda.',
      });
    } else {
      paraMap.set(p.normalized, p);
    }
  }

  // Near-duplicate / high-overlap internal paragraphs
  const paraGrams = paragraphs.map((p) => ({
    p,
    grams3: new Set(buildNgrams(p.words, 3)),
    grams4: new Set(buildNgrams(p.words, 4)),
  }));
  for (let i = 1; i < paraGrams.length; i++) {
    const curr = paraGrams[i];
    if (curr.p.words.length < 15 || exactDupParaIndices.has(curr.p.paragraph_index)) continue;
    let bestPrev = null;
    let bestScore = 0;
    let bestDim = 'lexical';
    for (let j = 0; j < i; j++) {
      const prev = paraGrams[j];
      if (prev.p.words.length < 15) continue;
      const ov4 = containment(curr.grams4, prev.grams4);
      const ov3 = containment(curr.grams3, prev.grams3);
      const cos = cosineOverlap(curr.p.words, prev.p.words);
      const isLex = ov4 >= 0.3 || ov3 >= 0.42;
      const isSem = !isLex && cos >= 0.72;
      if (isLex || isSem) {
        const sc = isLex ? Math.max(ov4, ov3) : cos;
        if (sc > bestScore) {
          bestScore = sc;
          bestPrev = prev.p;
          bestDim = isLex ? 'lexical' : 'semantic';
        }
      }
    }
    if (bestPrev) {
      flaggedFullTexts.push(curr.p.normalized);
      pushFinding({
        start_pos: curr.p.start,
        end_pos: curr.p.end,
        paragraph_index: curr.p.paragraph_index,
        original_passage: curr.p.text,
        matching_passage: bestPrev.text,
        source_title: `Internal paragraph overlap (Paragraf ${bestPrev.paragraph_index})`,
        source_info: `Internal paragraph overlap (Paragraf ${bestPrev.paragraph_index})`,
        source_url: null,
        source_doi: null,
        matching_phrase: curr.p.text,
        similarity_method: 'paragraph_overlap',
        similarity_dimension: bestDim,
        category: bestDim === 'lexical' ? 'close_paraphrase' : 'semantic_similarity',
        citation_status: 'internal_repetition',
        similarity_ratio: Math.round(bestScore * 100) / 100,
        explanation: `Paragraf ${curr.p.paragraph_index} memiliki kemiripan tinggi (${Math.round(bestScore * 100)}%) dengan Paragraf ${bestPrev.paragraph_index}.`,
        suggested_correction: 'Gabungkan gagasan yang sama atau susun ulang seluruh paragraf ini agar membawa informasi baru yang tidak mengulang paragraf sebelumnya.',
        recommended_correction: 'Gabungkan gagasan yang sama atau susun ulang seluruh paragraf ini agar membawa informasi baru yang tidak mengulang paragraf sebelumnya.',
      });
    }
  }

  // Internal repeated sentences (skip those already inside a flagged duplicate paragraph)
  const sentenceMap = new Map();
  for (const s of sentences) {
    if (s.words.length < 6) continue;
    if (isPhraseFromStructuralTitle(s.normalized, structuralNorms)) continue;
    const pIdx = paragraphOfOffset(s.start);
    if (pIdx && exactDupParaIndices.has(pIdx)) continue;
    const prev = sentenceMap.get(s.normalized);
    if (prev) {
      flaggedFullTexts.push(s.normalized);
      pushFinding({
        start_pos: s.start,
        end_pos: s.end,
        paragraph_index: pIdx,
        original_passage: s.text,
        matching_passage: prev.text,
        source_title: 'Internal document repetition',
        source_info: 'Internal document repetition',
        source_url: null,
        source_doi: null,
        matching_phrase: s.text,
        similarity_method: 'repeated_sentence',
        category: 'repeated_phrase',
        citation_status: isInsideQuotes(bodyText, s.start, s.end) ? 'direct_quotation' : 'internal_repetition',
        explanation: 'Kalimat ini muncul berulang secara identik di bagian lain dokumen.',
        suggested_correction: 'Pertahankan hanya di satu bagian atau rangkum secara berbeda bila konteksnya berbeda.',
        recommended_correction: 'Pertahankan hanya di satu bagian atau rangkum secara berbeda bila konteksnya berbeda.',
      });
    } else {
      sentenceMap.set(s.normalized, s);
    }
  }

  // Internal repeated 5-gram phrases on body prose only, excluding structural titles/captions
  // and passages already covered by paragraph/sentence findings.
  const proseOnlyBody = bodyText.split('\n').filter((line) => !isStructuralLine(line)).join('\n');
  const docWords = tokenize(proseOnlyBody);
  const fiveGrams = buildNgrams(docWords, 5);
  const gramCounts = new Map();
  for (const g of fiveGrams) {
    gramCounts.set(g, (gramCounts.get(g) || 0) + 1);
  }
  for (const [phrase, count] of gramCounts) {
    if (count < 2) continue;
    if (COMMON_ACADEMIC_EXPRESSIONS.has(phrase)) continue;
    if (isPhraseFromStructuralTitle(phrase, structuralNorms)) continue;
    if (flaggedFullTexts.some((t) => t.includes(phrase))) continue;
    pushFinding({
      original_passage: phrase,
      matching_passage: phrase,
      source_title: `Internal document (${count}x)`,
      source_info: `Internal document (${count}x)`,
      source_url: null,
      source_doi: null,
      matching_phrase: phrase,
      similarity_method: 'exact_phrase_matching',
      category: 'repeated_phrase',
      citation_status: 'internal_repetition',
      explanation: `Frasa 5 kata "${phrase}" berulang ${count} kali di dalam tubuh teks.`,
      suggested_correction: 'Variasikan pengungkapan frasa ini bila bukan istilah teknis baku.',
      recommended_correction: 'Variasikan pengungkapan frasa ini bila bukan istilah teknis baku.',
    });
    if (findings.length >= 25) break;
  }

  // 4. Compare against combined corpus: user-provided references + accessible external sources
  const combinedSources = [
    ...(Array.isArray(referenceTexts) ? referenceTexts.map((r) => ({ ...r, source_type: r.source_type || 'user_reference' })) : []),
    ...(Array.isArray(externalSources) ? externalSources.map((r) => ({ ...r, source_type: r.source_type || 'external_source' })) : []),
  ];

  const normalizedRefs = combinedSources
    .filter((r) => r && typeof r.text === 'string' && r.text.trim().length > 20)
    .map((r, idx) => {
      const refSentences = splitSentencesWithOffsets(r.text);
      const refWords = tokenize(r.text);
      const ref3Grams = new Set(buildNgrams(refWords, 3));
      const ref5Grams = new Set(buildNgrams(refWords, 5));
      return {
        label: r.title || r.source || `Reference #${idx + 1}`,
        author: r.author || null,
        year: r.year || null,
        url: r.url || null,
        doi: r.doi || null,
        source_type: r.source_type,
        accessibility_status: r.accessibility_status || (r.source_type === 'user_reference' ? 'User-Provided Source' : 'Open Access'),
        text: r.text,
        normalized: normalizeText(r.text),
        words: refWords,
        sentences: refSentences,
        grams3: ref3Grams,
        grams5: ref5Grams,
      };
    });

  let matchedSentenceCount = 0;

  if (normalizedRefs.length > 0) {
    const sentenceHits = [];
    for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
      const s = sentences[sIdx];
      if (s.words.length < 5) continue;
      if (COMMON_ACADEMIC_EXPRESSIONS.has(s.normalized)) continue;

      const quoted = isInsideQuotes(bodyText, s.start, s.end);
      const cited = hasNearbyCitation(bodyText, s.start, s.end);
      const s3Grams = new Set(buildNgrams(s.words, 3));
      const s5Grams = new Set(buildNgrams(s.words, 5));

      let bestMatch = null;
      for (const ref of normalizedRefs) {
        if (ref.normalized.includes(s.normalized) && s.normalized.length >= 25) {
          bestMatch = {
            ref,
            method: 'normalized_text_comparison',
            isSemanticOnly: false,
            score: 1,
            matchingPassage: s.text,
          };
          break;
        }

        const overlap5 = containment(s5Grams, ref.grams5);
        const overlap3 = containment(s3Grams, ref.grams3);
        const jacc3 = jaccard(s3Grams, ref.grams3);
        const lcp = findLongestCommonPhrase(s.words, ref.words);

        let bestRefSent = null;
        let bestCosine = 0;
        for (const rs of ref.sentences) {
          const cos = cosineOverlap(s.words, rs.words);
          if (cos > bestCosine) {
            bestCosine = cos;
            bestRefSent = rs.text;
          }
        }

        const isLexical = overlap5 >= 0.35 || overlap3 >= 0.5 || lcp.split(' ').filter(Boolean).length >= 6;
        const isSemanticOnly = !isLexical && bestCosine >= 0.58;

        if (isLexical || isSemanticOnly) {
          const method = isLexical
            ? (lcp.split(' ').filter(Boolean).length >= 6 && overlap5 < 0.35 ? 'longest_common_phrase' : 'ngram_similarity')
            : 'semantic_similarity';
          const score = isLexical ? Math.max(overlap5, overlap3, jacc3) : bestCosine;
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = {
              ref,
              method,
              isSemanticOnly,
              longestCommonPhrase: lcp || s.text.slice(0, 140),
              score,
              matchingPassage: bestRefSent || ref.text.slice(0, 240),
            };
          }
        }
      }

      if (bestMatch) {
        if (!bestMatch.isSemanticOnly) {
          matchedSentenceCount += 1;
        }
        let category = bestMatch.isSemanticOnly ? 'semantic_similarity' : 'unattributed_overlap';
        let citationStatus = bestMatch.isSemanticOnly
          ? (cited ? 'properly_cited' : 'review_attribution')
          : 'missing_citation';
        let suggestion = bestMatch.isSemanticOnly
          ? 'Konsep serupa dengan sumber ini tanpa penyalinan kata persis; pastikan atribusi sitasi bila gagasan berasal dari sumber tersebut.'
          : 'Pahami gagasan inti sumber, susun ulang dengan struktur kalimat sendiri tanpa mengubah fakta/istilah teknis, dan tambahkan sitasi ke sumber asli.';

        if (quoted) {
          category = 'direct_quotation';
          citationStatus = cited ? 'properly_cited' : 'quote_missing_citation';
          suggestion = cited
            ? 'Kutipan langsung sudah bertanda kutip dan bersitasi; pertahankan apa adanya tanpa diubah.'
            : 'Kutipan langsung terdeteksi; pastikan sitasi sumber dan nomor halaman dicantumkan.';
        } else if (cited && !bestMatch.isSemanticOnly) {
          category = bestMatch.score >= 0.75 ? 'close_paraphrase' : 'properly_cited';
          citationStatus = 'properly_cited';
          suggestion = bestMatch.score >= 0.75
            ? 'Susunan kata masih terlalu dekat dengan sumber (indikasi patchwriting). Susun ulang dengan struktur kalimat sendiri sambil mempertahankan sitasi asli.'
            : 'Parafrase bersitasi memadai; pertahankan sitasi.';
        }

        sentenceHits.push({
          sIdx,
          s,
          paragraph_index: paragraphOfOffset(s.start),
          quoted,
          cited,
          bestMatch,
          category,
          citationStatus,
          suggestion,
        });
      }
    }

    // Merge consecutive matched sentences within the same paragraph from the same source
    // into coherent multi-sentence or full-paragraph Turnitin-style blocks.
    const coveredParagraphs = new Set();
    const paragraphSentenceCounts = new Map();
    for (const s of sentences) {
      const pIdx = paragraphOfOffset(s.start);
      if (pIdx) paragraphSentenceCounts.set(pIdx, (paragraphSentenceCounts.get(pIdx) || 0) + 1);
    }

    let idx = 0;
    while (idx < sentenceHits.length) {
      const group = [sentenceHits[idx]];
      while (idx + 1 < sentenceHits.length) {
        const prev = group[group.length - 1];
        const next = sentenceHits[idx + 1];
        const sameParagraph = prev.paragraph_index && prev.paragraph_index === next.paragraph_index;
        const gap = next.sIdx - prev.sIdx;
        const shortBridge = gap === 2 && sentences[prev.sIdx + 1]?.words?.length <= 10;
        const consecutive = gap === 1 || shortBridge;
        const sameSource = prev.bestMatch.ref.label === next.bestMatch.ref.label;
        const sameCategory = prev.category === next.category;
        if (sameParagraph && consecutive && sameSource && sameCategory) {
          group.push(next);
          idx += 1;
        } else {
          break;
        }
      }
      idx += 1;

      const first = group[0];
      const last = group[group.length - 1];
      const paraObj = first.paragraph_index ? paragraphs.find((p) => p.paragraph_index === first.paragraph_index) : null;
      const totalParaSents = first.paragraph_index ? (paragraphSentenceCounts.get(first.paragraph_index) || 1) : 1;
      const matchedWordsInPara = group.reduce((sum, g) => sum + (g.s.words?.length || 0), 0);
      const paraWordShare = paraObj?.words?.length ? matchedWordsInPara / paraObj.words.length : 0;
      const promoteWholeParagraph = Boolean(
        paraObj && (
          (group.length >= 2 && (group.length / totalParaSents) >= 0.6)
          || paraWordShare >= 0.55
        ),
      );
      const isMergedBlock = group.length > 1 || promoteWholeParagraph;
      const passageStart = promoteWholeParagraph ? paraObj.start : first.s.start;
      const passageEnd = promoteWholeParagraph ? paraObj.end : last.s.end;
      const fullPassage = bodyText.slice(passageStart, passageEnd);
      const avgScore = group.reduce((sum, g) => sum + g.bestMatch.score, 0) / group.length;
      const isSemanticOnly = group.every((g) => g.bestMatch.isSemanticOnly);
      const method = isMergedBlock ? 'paragraph_block_similarity' : first.bestMatch.method;
      const findingClass = classifyFindingLabel({
        category: first.category,
        similarityMethod: method,
        score: avgScore,
        quoted: first.quoted,
      });
      if (first.paragraph_index) coveredParagraphs.add(`${first.paragraph_index}:${first.bestMatch.ref.label}`);

      pushFinding({
        start_pos: passageStart,
        end_pos: passageEnd,
        paragraph_index: first.paragraph_index,
        matched_sentence_count: group.length,
        original_passage: fullPassage,
        matching_passage: group.map((g) => g.bestMatch.matchingPassage).join(' ').slice(0, 600),
        source_title: first.bestMatch.ref.label,
        source_author: first.bestMatch.ref.author,
        source_year: first.bestMatch.ref.year,
        source_info: first.bestMatch.ref.label,
        source_url: first.bestMatch.ref.url,
        source_doi: first.bestMatch.ref.doi,
        source_type: first.bestMatch.ref.source_type,
        source_accessibility_status: first.bestMatch.ref.accessibility_status,
        matching_phrase: isMergedBlock ? fullPassage : (first.bestMatch.longestCommonPhrase || first.s.text.slice(0, 140)),
        similarity_method: method,
        similarity_dimension: isSemanticOnly ? 'semantic' : 'lexical',
        classification: findingClass,
        category: first.category,
        citation_status: first.citationStatus,
        similarity_ratio: Math.round(avgScore * 100) / 100,
        explanation: isMergedBlock
          ? `Terdeteksi ${findingClass} pada ${group.length} kalimat berurutan di Paragraf ${first.paragraph_index} (rasio rata-rata ${Math.round(avgScore * 100)}%) terhadap "${first.bestMatch.ref.label}" (${first.bestMatch.ref.accessibility_status}).`
          : `Terdeteksi ${findingClass} (${first.bestMatch.method}, rasio ${Math.round(first.bestMatch.score * 100)}%) terhadap "${first.bestMatch.ref.label}" (${first.bestMatch.ref.accessibility_status}).`,
        suggested_correction: first.suggestion,
        recommended_correction: first.suggestion,
      });
    }

    // Paragraph-level check against external/reference sources for whole-paragraph patchwriting not already caught above
    for (const p of paragraphs) {
      if (p.words.length < 18) continue;
      const p3Grams = new Set(buildNgrams(p.words, 3));
      const quoted = isInsideQuotes(bodyText, p.start, p.end);
      const cited = hasNearbyCitation(bodyText, p.start, p.end);

      let bestParaMatch = null;
      for (const ref of normalizedRefs) {
        if (coveredParagraphs.has(`${p.paragraph_index}:${ref.label}`)) continue;
        const ov3 = containment(p3Grams, ref.grams3);
        const cos = cosineOverlap(p.words, ref.words);
        const isLex = ov3 >= 0.35;
        const isSem = !isLex && cos >= 0.62;
        if (isLex || isSem) {
          const score = isLex ? ov3 : cos;
          if (!bestParaMatch || score > bestParaMatch.score) {
            bestParaMatch = { ref, score, isSemanticOnly: isSem };
          }
        }
      }

      if (bestParaMatch) {
        const category = quoted
          ? 'direct_quotation'
          : (bestParaMatch.isSemanticOnly ? 'semantic_similarity' : (cited ? 'close_paraphrase' : 'unattributed_overlap'));
        const citationStatus = quoted
          ? (cited ? 'properly_cited' : 'quote_missing_citation')
          : (cited ? 'properly_cited' : (bestParaMatch.isSemanticOnly ? 'review_attribution' : 'missing_citation'));
        const findingClass = classifyFindingLabel({
          category,
          similarityMethod: bestParaMatch.isSemanticOnly ? 'semantic_similarity' : 'paragraph_similarity',
          score: bestParaMatch.score,
          quoted,
        });
        const suggestion = bestParaMatch.isSemanticOnly
          ? 'Seluruh paragraf ini membahas gagasan yang sangat dekat dengan sumber; pastikan sitasi dicantumkan dan tambahkan analisis asli Anda.'
          : 'Susun ulang seluruh paragraf ini dengan struktur kalimat sendiri (parafrase menyeluruh) tanpa mengubah fakta/istilah teknis, serta cantumkan sitasi sumber asli.';
        pushFinding({
          start_pos: p.start,
          end_pos: p.end,
          paragraph_index: p.paragraph_index,
          original_passage: p.text,
          matching_passage: bestParaMatch.ref.text.slice(0, 500),
          source_title: bestParaMatch.ref.label,
          source_author: bestParaMatch.ref.author,
          source_year: bestParaMatch.ref.year,
          source_info: bestParaMatch.ref.label,
          source_url: bestParaMatch.ref.url,
          source_doi: bestParaMatch.ref.doi,
          source_type: bestParaMatch.ref.source_type,
          source_accessibility_status: bestParaMatch.ref.accessibility_status,
          matching_phrase: p.text,
          similarity_method: bestParaMatch.isSemanticOnly ? 'semantic_similarity' : 'paragraph_similarity',
          similarity_dimension: bestParaMatch.isSemanticOnly ? 'semantic' : 'lexical',
          classification: findingClass,
          category,
          citation_status: citationStatus,
          similarity_ratio: Math.round(bestParaMatch.score * 100) / 100,
          explanation: `Terdeteksi ${findingClass} pada tingkat paragraf penuh (Paragraf ${p.paragraph_index}, rasio ${Math.round(bestParaMatch.score * 100)}%) terhadap "${bestParaMatch.ref.label}" (${bestParaMatch.ref.accessibility_status}).`,
          suggested_correction: suggestion,
          recommended_correction: suggestion,
        });
      }
    }
  }

  const userRefCount = normalizedRefs.filter((r) => r.source_type === 'user_reference').length;
  const documentUrlCount = normalizedRefs.filter((r) => r.source_type === 'document_url').length;
  const independentCount = normalizedRefs.filter((r) => r.source_type === 'independently_discovered').length;
  const externalCount = normalizedRefs.filter((r) => r.source_type !== 'user_reference').length;
  const fullTextAccessibleCount = normalizedRefs.filter((r) =>
    r.accessibility_status === 'Full Text Accessible' || r.accessibility_status === 'User-Provided Source',
  ).length;
  const metadataOnlyCount = normalizedRefs.filter((r) => r.accessibility_status === 'Metadata Only').length;

  const corpusCompared = externalCount > 0 && userRefCount > 0
    ? 'user_references_and_external_sources'
    : (externalCount > 0 ? 'accessible_external_sources' : (userRefCount > 0 ? 'user_references' : 'internal_only'));

  const corpusSimilarityPercent = normalizedRefs.length > 0 && sentences.length > 0
    ? Math.round((matchedSentenceCount / sentences.length) * 100)
    : null;

  const lexicalFindings = findings.filter((f) => f.similarity_dimension !== 'semantic');
  const semanticFindings = findings.filter((f) => f.similarity_dimension === 'semantic');
  const flaggedParagraphSet = new Set(
    findings.map((f) => f.paragraph_index).filter((idx) => Number.isInteger(idx) && idx > 0),
  );

  const detectedDirectQuotes = extractDirectQuotations(bodyText);
  const directQuotationFindingsCount = findings.filter((f) => f.category === 'direct_quotation').length;
  const totalDirectQuotations = Math.max(detectedDirectQuotes.length, directQuotationFindingsCount);

  return {
    corpus_compared: corpusCompared,
    reference_count: userRefCount,
    external_source_count: externalCount,
    total_sources_compared: normalizedRefs.length,
    corpus_similarity_percent: corpusSimilarityPercent,
    paragraphs_checked: paragraphs.length,
    flagged_paragraphs: flaggedParagraphSet.size,
    corpus_coverage: {
      sources_checked: normalizedRefs.length,
      full_text_accessible_sources: fullTextAccessibleCount,
      metadata_only_sources: metadataOnlyCount,
      user_provided_references: userRefCount,
      document_url_sources: documentUrlCount,
      independently_discovered_sources: independentCount,
      comparison_methods: [
        'exact_phrase_matching',
        'normalized_text_comparison',
        'ngram_similarity',
        'longest_common_phrase',
        'repeated_sentence',
        'repeated_paragraph',
        'paragraph_overlap',
        'paragraph_block_similarity',
        'paragraph_similarity',
        'semantic_similarity',
      ],
      checked_at: new Date().toISOString(),
    },
    calculation_method: normalizedRefs.length > 0
      ? `Persentase kalimat tubuh teks (di luar daftar pustaka) dengan kecocokan leksikal terhadap ${normalizedRefs.length} sumber pembanding (${matchedSentenceCount}/${sentences.length} kalimat). Kemiripan semantik dilaporkan terpisah.`
      : 'Tidak ada korpus eksternal yang tersedia; persentase kemiripan eksternal tidak dihitung.',
    scope_note: normalizedRefs.length > 0
      ? `Perbandingan dilakukan terhadap ${userRefCount} referensi pengguna, ${documentUrlCount} URL dokumen yang dapat diakses, dan ${independentCount} sumber publik yang ditemukan independen (OpenAlex/Crossref/Semantic Scholar). Tidak mencakup seluruh internet maupun basis data berbayar seperti Turnitin atau iThenticate.`
      : 'Tidak ada sumber referensi eksternal yang dapat diakses; analisis kemiripan terbatas pada pengulangan internal dokumen dan tidak mengklaim skor Turnitin/iThenticate.',
    summary: {
      total_findings: findings.length,
      lexical_matches: lexicalFindings.length,
      semantic_matches: semanticFindings.length,
      direct_quotations: totalDirectQuotations,
      cited_direct_quotations: detectedDirectQuotes.filter((q) => q.has_citation).length,
      uncited_direct_quotations: detectedDirectQuotes.filter((q) => !q.has_citation).length,
      properly_cited: findings.filter((f) => f.category === 'properly_cited').length,
      close_paraphrases: findings.filter((f) => f.category === 'close_paraphrase').length,
      unattributed_overlaps: findings.filter((f) => f.category === 'unattributed_overlap').length,
      repeated_phrases: findings.filter((f) => f.category === 'repeated_phrase').length,
    },
    direct_quotations: detectedDirectQuotes.slice(0, 100),
    lexical_findings: lexicalFindings,
    semantic_findings: semanticFindings,
    findings,
  };
}
