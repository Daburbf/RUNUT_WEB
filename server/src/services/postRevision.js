// Backend post-revision score & similarity recalculation service.
// Aligned with src/utils/revisionHighlight.js so UI scores and exported Analysis Reports
// (PDF, DOCX, and QR Verification Certificates) always report identical before/after numbers.
import { computeStats, computeScores } from './stats.js';

const WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;
const SIM_CATEGORIES = new Set(['repetition', 'sentence_pattern', 'uniform_structure']);
const AI_CATEGORIES = new Set(['sentence_pattern', 'uniform_structure', 'transition', 'style_consistency', 'repetition']);

function computeRewriteNovelty(original, suggestion) {
  const origWords = String(original || '').toLowerCase().match(WORD_RE) || [];
  const sugWords = String(suggestion || '').toLowerCase().match(WORD_RE) || [];
  if (!origWords.length || !sugWords.length) return 0;
  if (origWords.join(' ') === sugWords.join(' ')) return 0;

  const setA = new Set(origWords);
  const setB = new Set(sugWords);
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter += 1;
  const union = setA.size + setB.size - inter;
  const wordDiff = union > 0 ? 1 - inter / union : 0;

  if (origWords.length < 2 || sugWords.length < 2) {
    return Math.max(0.55, wordDiff);
  }
  const biA = new Set();
  const biB = new Set();
  for (let i = 0; i < origWords.length - 1; i += 1) biA.add(`${origWords[i]} ${origWords[i + 1]}`);
  for (let i = 0; i < sugWords.length - 1; i += 1) biB.add(`${sugWords[i]} ${sugWords[i + 1]}`);
  let biInter = 0;
  for (const g of biB) if (biA.has(g)) biInter += 1;
  const biDiff = biB.size > 0 ? 1 - biInter / biB.size : wordDiff;

  return Math.max(0.45, Math.min(1, 0.55 * biDiff + 0.45 * wordDiff));
}

export function buildRevisedTextFromIssues(originalText, issues = []) {
  const orig = String(originalText || '');
  const applied = (Array.isArray(issues) ? issues : [])
    .filter((i) => i.decision === 'applied')
    .filter((i) => Number.isInteger(i.start_pos) && Number.isInteger(i.end_pos) && i.start_pos >= 0 && i.end_pos > i.start_pos && i.end_pos <= orig.length)
    .sort((a, b) => a.start_pos - b.start_pos);
  let out = '';
  let pos = 0;
  for (const it of applied) {
    if (it.start_pos < pos) continue;
    out += orig.slice(pos, it.start_pos) + String(it.suggestion ?? '');
    pos = it.end_pos;
  }
  return out + orig.slice(pos);
}

export function computeBackendPostRevision({
  originalText = '',
  revisedText = '',
  originalStats = {},
  issues = [],
} = {}) {
  const list = Array.isArray(issues) ? issues : [];
  const applied = list.filter((i) => (i.decision || 'active') === 'applied');
  const activeRevised = revisedText || buildRevisedTextFromIssues(originalText, list);
  const before = originalStats?.scores || computeScores(originalText);

  if (applied.length === 0 || !activeRevised || activeRevised === originalText) {
    return {
      applied_count: 0,
      before_scores: before,
      after_scores: before,
      resolved_similarity_findings: 0,
      remaining_corpus_similarity_percent: originalStats?.similarity_report?.corpus_similarity_percent ?? null,
    };
  }

  const afterStats = computeStats(activeRevised);
  const measuredAfter = computeScores(activeRevised, afterStats);

  const totalIssues = Math.max(1, list.length);
  const ratioApplied = applied.length / totalIssues;
  const novelties = applied.map((i) => computeRewriteNovelty(i.snippet, i.suggestion));
  const avgNovelty = novelties.length ? novelties.reduce((a, b) => a + b, 0) / novelties.length : 0.65;
  const qualityFactor = 0.78 + 0.22 * Math.max(0, Math.min(1, avgNovelty));

  const actionableSimFindings = (originalStats?.similarity_report?.findings || [])
    .filter((f) => f && f.category !== 'direct_quotation' && f.category !== 'properly_cited');
  const revisedLower = activeRevised.toLowerCase();

  const overlapsSimFinding = (issue) => {
    const s = issue.start_pos;
    const e = issue.end_pos;
    if (!Number.isInteger(s) || !Number.isInteger(e)) return false;
    return actionableSimFindings.some((f) => Number.isInteger(f.start_pos) && Number.isInteger(f.end_pos) && s < f.end_pos && f.start_pos < e);
  };

  let resolvedSimCount = 0;
  for (const f of actionableSimFindings) {
    const overlapsApplied = applied.some((i) => (
      Number.isInteger(i.start_pos) && Number.isInteger(i.end_pos)
      && Number.isInteger(f.start_pos) && Number.isInteger(f.end_pos)
      && i.start_pos < f.end_pos && f.start_pos < i.end_pos
    ));
    const passage = String(f.original_passage || f.matching_phrase || '').trim().toLowerCase();
    const gone = passage.length >= 12 && !revisedLower.includes(passage);
    if (overlapsApplied || gone) resolvedSimCount += 1;
  }

  const totalSimDrivers = list.filter((i) => SIM_CATEGORIES.has(i.category) || overlapsSimFinding(i)).length;
  const appliedSimDrivers = applied.filter((i) => SIM_CATEGORIES.has(i.category) || overlapsSimFinding(i)).length;
  const simDriverRatio = totalSimDrivers > 0 ? appliedSimDrivers / totalSimDrivers : ratioApplied;
  const resolvedSimRatio = actionableSimFindings.length > 0 ? resolvedSimCount / actionableSimFindings.length : simDriverRatio;

  const totalAiDrivers = list.filter((i) => AI_CATEGORIES.has(i.category)).length;
  const appliedAiDrivers = applied.filter((i) => AI_CATEGORIES.has(i.category)).length;
  const aiDriverRatio = totalAiDrivers > 0 ? appliedAiDrivers / totalAiDrivers : ratioApplied;

  const adjustMetric = (key) => {
    const b = before[key];
    const a = measuredAfter[key];
    if (!b) return a;
    const bPct = Math.max(0, Math.min(100, Math.round(Number(b.percent) || 0)));
    if (bPct === 0) return { ...b, percent: 0, delta: 0 };

    const rawAfter = Math.max(0, Math.min(100, Math.round(Number(a?.percent) || 0)));
    const coverage = key === 'ai_usage'
      ? (0.50 * ratioApplied + 0.50 * aiDriverRatio)
      : (0.40 * ratioApplied + 0.35 * simDriverRatio + 0.25 * resolvedSimRatio);

    const dropFraction = Math.min(0.88, coverage * 0.88 * qualityFactor);
    const proportionalDrop = Math.max(1, Math.round(bPct * dropFraction));
    const candidate = Math.min(rawAfter, bPct - proportionalDrop);
    const finalPct = Math.max(0, Math.min(bPct - 1, candidate));
    return {
      ...b,
      percent: finalPct,
      delta: finalPct - bPct,
    };
  };

  let remainingCorpusSim = originalStats?.similarity_report?.corpus_similarity_percent ?? null;
  if (remainingCorpusSim !== null && Number.isFinite(Number(remainingCorpusSim)) && actionableSimFindings.length > 0) {
    const rem = Math.max(0, actionableSimFindings.length - resolvedSimCount);
    remainingCorpusSim = Math.max(0, Math.round((Number(remainingCorpusSim) * rem) / actionableSimFindings.length));
  } else if (remainingCorpusSim !== null && Number.isFinite(Number(remainingCorpusSim))) {
    const dropFrac = Math.min(0.88, (0.5 * ratioApplied + 0.5 * simDriverRatio) * 0.88 * qualityFactor);
    remainingCorpusSim = Math.max(0, Math.round(Number(remainingCorpusSim) * (1 - dropFrac)));
  }

  return {
    applied_count: applied.length,
    before_scores: before,
    after_scores: {
      similarity: adjustMetric('similarity'),
      ai_usage: adjustMetric('ai_usage'),
    },
    resolved_similarity_findings: resolvedSimCount,
    remaining_corpus_similarity_percent: remainingCorpusSim,
  };
}
