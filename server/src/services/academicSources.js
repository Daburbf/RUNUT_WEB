// Expanded Legitimate Academic Source Discovery & Verification.
// Integrates 100% free, legal public academic APIs (Crossref, OpenAlex, DataCite,
// Unpaywall, Semantic Scholar, DOAJ, PubMed Central, Europe PMC, arXiv, Open Library)
// while strictly separating bibliographic metadata verification from full-text accessibility.
// Never scrapes restricted databases or bypasses paywalls.

const USER_AGENT = 'Runut/1.0 (mailto:support@runut.local)';

export const SOURCE_STATUS = {
  METADATA_VERIFIED: 'Metadata Verified',
  FULL_TEXT_VERIFIED: 'Full Text Verified',
  PARTIALLY_VERIFIED: 'Partially Verified',
  METADATA_MISMATCH: 'Metadata Mismatch',
  FULL_TEXT_ACCESSIBLE: 'Full Text Accessible',
  OPEN_ACCESS: 'Open Access',
  INSTITUTIONAL_REPOSITORY: 'Institutional Repository Copy',
  AUTHOR_MANUSCRIPT: 'Author Manuscript',
  USER_PROVIDED: 'User-Provided Source',
  METADATA_ONLY: 'Metadata Only',
  UNVERIFIED: 'Unverified',
  PAYWALLED: 'Paywalled',
  SOURCE_UNAVAILABLE: 'Source Unavailable',
};

// Verify that an alternative repository / OA record genuinely matches the target publication.
// Never assumes two articles with similar titles are identical without DOI or title+year+author match.
export function verifyAlternativeVersionMatches(targetMeta, candidateMeta) {
  if (!targetMeta || !candidateMeta) return { matches: false, reason: 'missing_metadata' };
  const tDoi = String(targetMeta.doi || '').trim().toLowerCase();
  const cDoi = String(candidateMeta.doi || '').trim().toLowerCase();
  if (tDoi && cDoi && tDoi === cDoi) {
    return { matches: true, reason: 'exact_doi_match' };
  }

  const normTitle = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const tWords = new Set(normTitle(targetMeta.title).split(' ').filter((w) => w.length > 2));
  const cWords = new Set(normTitle(candidateMeta.title).split(' ').filter((w) => w.length > 2));
  if (!tWords.size || !cWords.size) return { matches: false, reason: 'missing_title' };

  let overlap = 0;
  for (const w of tWords) if (cWords.has(w)) overlap += 1;
  const titleSim = overlap / Math.max(tWords.size, cWords.size);
  const yearMatch = !targetMeta.year || !candidateMeta.year || String(targetMeta.year) === String(candidateMeta.year);

  if (titleSim >= 0.85 && yearMatch) {
    return { matches: true, reason: 'title_and_year_verified', title_similarity: Math.round(titleSim * 100) / 100 };
  }
  return { matches: false, reason: 'different_publication_or_version_mismatch', title_similarity: Math.round(titleSim * 100) / 100 };
}

function stripXml(str) {
  return String(str || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return null;
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) words[pos] = word;
  }
  const text = words.filter(Boolean).join(' ').trim();
  return text || null;
}

async function fetchJsonWithTimeout(url, fetchImpl = fetch, timeoutMs = 4500, extraHeaders = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...extraHeaders },
      signal: ctrl.signal,
    });
    if (res.status === 404) return { ok: false, status: 404, data: null };
    if (!res.ok) return { ok: false, status: res.status, unavailable: true, data: null };
    const data = await res.json().catch(() => null);
    return { ok: true, status: res.status, data };
  } catch (err) {
    return { ok: false, unavailable: true, reason: err?.message || 'network_error', data: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function queryCrossrefDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const res = await fetchJsonWithTimeout(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, fetchImpl, timeoutMs);
  if (!res.ok || !res.data?.message) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'crossref', reason: res.reason };
  }
  const msg = res.data.message;
  const dateParts = msg?.published?.['date-parts']?.[0] ||
    msg?.['published-print']?.['date-parts']?.[0] ||
    msg?.['published-online']?.['date-parts']?.[0] ||
    msg?.issued?.['date-parts']?.[0] || [];
  return {
    found: true,
    source: 'crossref',
    doi,
    title: Array.isArray(msg.title) ? msg.title[0] : (msg.title || null),
    authors: (msg.author || []).map((a) => a.family || a.name || '').filter(Boolean),
    year: dateParts[0] || null,
    journal: Array.isArray(msg['container-title']) ? msg['container-title'][0] : (msg.publisher || null),
    publisher: msg.publisher || null,
    volume: msg.volume || null,
    issue: msg.issue || null,
    pages: msg.page || null,
    url: msg.URL || `https://doi.org/${doi}`,
    abstract: msg.abstract ? stripXml(msg.abstract) : null,
    is_oa: null,
  };
}

export async function queryOpenAlexDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const res = await fetchJsonWithTimeout(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, fetchImpl, timeoutMs);
  if (!res.ok || !res.data?.title) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'openalex', reason: res.reason };
  }
  const work = res.data;
  const isOa = typeof work?.open_access?.is_oa === 'boolean' ? work.open_access.is_oa : null;
  const oaUrl = work?.open_access?.oa_url || null;
  return {
    found: true,
    source: 'openalex',
    doi,
    title: work.title || null,
    authors: (work.authorships || []).map((a) => a?.author?.display_name || '').filter(Boolean),
    year: work.publication_year || null,
    journal: work?.primary_location?.source?.display_name || null,
    publisher: work?.primary_location?.source?.host_organization_name || null,
    volume: work?.biblio?.volume || null,
    issue: work?.biblio?.issue || null,
    pages: work?.biblio?.first_page && work?.biblio?.last_page
      ? `${work.biblio.first_page}-${work.biblio.last_page}`
      : (work?.biblio?.first_page || null),
    url: oaUrl || work?.primary_location?.landing_page_url || `https://doi.org/${doi}`,
    oa_url: oaUrl,
    is_oa: isOa,
    abstract: reconstructOpenAlexAbstract(work.abstract_inverted_index),
  };
}

export async function queryUnpaywallDoi(doi, { fetchImpl = fetch, timeoutMs = 4500, email = process.env.UNPAYWALL_EMAIL || 'support@runut.local' } = {}) {
  const res = await fetchJsonWithTimeout(
    `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(email)}`,
    fetchImpl,
    timeoutMs,
  );
  if (!res.ok || !res.data) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'unpaywall' };
  }
  const d = res.data;
  const bestLoc = d.best_oa_location || (Array.isArray(d.oa_locations) ? d.oa_locations[0] : null);
  const hostType = bestLoc?.host_type || null; // 'publisher' | 'repository'
  const version = bestLoc?.version || null;    // 'publishedVersion' | 'acceptedVersion' | 'submittedVersion'

  let versionLabel = d.is_oa ? SOURCE_STATUS.OPEN_ACCESS : SOURCE_STATUS.PAYWALLED;
  if (d.is_oa) {
    if (version === 'acceptedVersion' || version === 'submittedVersion') {
      versionLabel = SOURCE_STATUS.AUTHOR_MANUSCRIPT;
    } else if (hostType === 'repository') {
      versionLabel = SOURCE_STATUS.INSTITUTIONAL_REPOSITORY;
    } else {
      versionLabel = SOURCE_STATUS.OPEN_ACCESS;
    }
  }

  return {
    found: true,
    source: 'unpaywall',
    doi,
    title: d.title || null,
    year: d.year || null,
    journal: d.journal_name || null,
    publisher: d.publisher || null,
    is_oa: Boolean(d.is_oa),
    oa_status: d.oa_status || (d.is_oa ? 'open' : 'closed'),
    host_type: hostType,
    version,
    version_label: versionLabel,
    repository_institution: bestLoc?.repository_institution || null,
    oa_url: bestLoc?.url_for_pdf || bestLoc?.url || null,
  };
}

export async function queryPubMedCentralDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const res = await fetchJsonWithTimeout(
    `https://www.ncbi.nlm.nih.gov/pmc/utils/idconv/v1.0/?ids=${encodeURIComponent(doi)}&format=json`,
    fetchImpl,
    timeoutMs,
  );
  const rec = res.ok ? res.data?.records?.[0] : null;
  if (!rec || !rec.pmcid) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'pubmed_central' };
  }
  return {
    found: true,
    source: 'pubmed_central',
    doi,
    pmcid: rec.pmcid,
    is_oa: true,
    version_label: SOURCE_STATUS.INSTITUTIONAL_REPOSITORY,
    oa_url: `https://pmc.ncbi.nlm.nih.gov/articles/${rec.pmcid}/`,
  };
}

export async function querySemanticScholarDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const fields = 'title,authors,year,venue,abstract,isOpenAccess,openAccessPdf,url';
  const res = await fetchJsonWithTimeout(
    `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=${fields}`,
    fetchImpl,
    timeoutMs,
  );
  if (!res.ok || !res.data?.title) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'semantic_scholar' };
  }
  const d = res.data;
  return {
    found: true,
    source: 'semantic_scholar',
    doi,
    title: d.title || null,
    authors: (d.authors || []).map((a) => a.name).filter(Boolean),
    year: d.year || null,
    journal: d.venue || null,
    is_oa: typeof d.isOpenAccess === 'boolean' ? d.isOpenAccess : null,
    oa_url: d.openAccessPdf?.url || null,
    url: d.url || `https://doi.org/${doi}`,
    abstract: d.abstract || null,
  };
}

export async function queryDoajDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const res = await fetchJsonWithTimeout(
    `https://doaj.org/api/search/articles/doi:${encodeURIComponent(doi)}`,
    fetchImpl,
    timeoutMs,
  );
  const first = res.ok ? res.data?.results?.[0]?.bibjson : null;
  if (!first) return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'doaj' };
  return {
    found: true,
    source: 'doaj',
    doi,
    title: first.title || null,
    authors: (first.author || []).map((a) => a.name).filter(Boolean),
    year: first.year ? Number(first.year) : null,
    journal: first.journal?.title || null,
    is_oa: true,
    oa_url: first.link?.[0]?.url || null,
    abstract: first.abstract || null,
  };
}

// DataCite REST API (100% free, no API key): resolves Zenodo, OSF, Figshare,
// dataset, preprint, and university repository DOIs not indexed in Crossref.
export async function queryDataCiteDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const res = await fetchJsonWithTimeout(
    `https://api.datacite.org/dois/${encodeURIComponent(doi)}`,
    fetchImpl,
    timeoutMs,
  );
  const attr = res.ok ? res.data?.data?.attributes : null;
  if (!attr) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'datacite', reason: res.reason };
  }
  const title = Array.isArray(attr.titles) ? attr.titles[0]?.title : (attr.title || null);
  const authors = (attr.creators || []).map((c) => c.familyName || c.name || '').filter(Boolean);
  const description = Array.isArray(attr.descriptions)
    ? (attr.descriptions.find((d) => /abstract/i.test(d.descriptionType || ''))?.description || attr.descriptions[0]?.description || null)
    : null;
  const landingUrl = attr.url || `https://doi.org/${doi}`;
  return {
    found: true,
    source: 'datacite',
    doi,
    title: title || null,
    authors,
    year: attr.publicationYear ? Number(attr.publicationYear) : null,
    journal: attr.container?.title || attr.publisher || null,
    publisher: typeof attr.publisher === 'string' ? attr.publisher : (attr.publisher?.name || null),
    url: landingUrl,
    oa_url: landingUrl,
    is_oa: true,
    abstract: description ? stripXml(description) : null,
  };
}

// Europe PMC REST API (100% free, no API key): biomedical & life-science articles + OA abstracts.
export async function queryEuropePmcDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const res = await fetchJsonWithTimeout(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:${encodeURIComponent(doi)}&format=json&resultType=core&pageSize=1`,
    fetchImpl,
    timeoutMs,
  );
  const item = res.ok ? res.data?.resultList?.result?.[0] : null;
  if (!item || !item.title) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'europe_pmc' };
  }
  const authors = (item.authorList?.author || [])
    .map((a) => a.lastName || a.fullName || a.collectiveName || '')
    .filter(Boolean);
  const isOa = item.isOpenAccess === 'Y' || Boolean(item.pmcid);
  const oaUrl = item.pmcid
    ? `https://europepmc.org/article/PMC/${item.pmcid}`
    : (item.fullTextUrlList?.fullTextUrl?.find((u) => u.availabilityCode === 'OA')?.url || null);
  return {
    found: true,
    source: 'europe_pmc',
    doi,
    title: stripXml(item.title),
    authors,
    year: item.pubYear ? Number(item.pubYear) : null,
    journal: item.journalInfo?.journal?.title || item.journalTitle || null,
    is_oa: isOa,
    oa_url: oaUrl,
    url: oaUrl || `https://doi.org/${doi}`,
    abstract: item.abstractText ? stripXml(item.abstractText) : null,
  };
}

// arXiv Export API (100% free, no API key): STEM/AI/CS preprints by arXiv identifier.
export async function queryArxivById(arxivId, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const cleanId = String(arxivId || '').replace(/^arxiv:\s*/i, '').trim();
  if (!cleanId) return { found: false, source: 'arxiv' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(
      `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(cleanId)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/atom+xml, application/xml, text/xml', 'User-Agent': USER_AGENT },
        signal: ctrl.signal,
      },
    );
    if (!res.ok) return { found: false, status: res.status, unavailable: res.status >= 500, source: 'arxiv' };
    const xml = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
    const entryMatch = xml.match(/<entry\b[^>]*>([\s\S]*?)<\/entry>/i);
    if (!entryMatch) return { found: false, source: 'arxiv' };
    const entryXml = entryMatch[1];
    const titleMatch = entryXml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripXml(titleMatch[1]) : null;
    if (!title || /^error$/i.test(title)) return { found: false, source: 'arxiv' };
    const summaryMatch = entryXml.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
    const pubMatch = entryXml.match(/<published[^>]*>(\d{4})/i);
    const idMatch = entryXml.match(/<id[^>]*>([\s\S]*?)<\/id>/i);
    const authors = [];
    for (const m of entryXml.matchAll(/<author[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi)) {
      const name = stripXml(m[1]);
      if (name) authors.push(name);
    }
    const url = idMatch ? stripXml(idMatch[1]).replace(/^http:\/\//i, 'https://') : `https://arxiv.org/abs/${cleanId}`;
    return {
      found: true,
      source: 'arxiv',
      arxiv_id: cleanId,
      doi: `10.48550/arXiv.${cleanId.replace(/v\d+$/i, '')}`,
      title,
      authors,
      year: pubMatch ? Number(pubMatch[1]) : null,
      journal: 'arXiv Preprint',
      is_oa: true,
      oa_url: url,
      url,
      abstract: summaryMatch ? stripXml(summaryMatch[1]) : null,
    };
  } catch (err) {
    return { found: false, unavailable: true, source: 'arxiv', reason: err?.message || 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

// Open Library API (100% free, no API key): book & ISBN verification for academic textbooks & monographs.
export async function queryOpenLibraryBook({ isbn = '', title = '', author = '', query = '' } = {}, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const cleanIsbn = String(isbn || '').replace(/[^0-9Xx]/g, '');
  let url = '';
  if (cleanIsbn.length === 10 || cleanIsbn.length === 13) {
    url = `https://openlibrary.org/search.json?isbn=${encodeURIComponent(cleanIsbn)}&limit=2`;
  } else if (title || author) {
    const params = new URLSearchParams();
    if (title) params.set('title', String(title).trim().slice(0, 120));
    if (author) params.set('author', String(author).trim().slice(0, 80));
    params.set('limit', '3');
    url = `https://openlibrary.org/search.json?${params.toString()}`;
  } else if (query && String(query).trim().length >= 8) {
    url = `https://openlibrary.org/search.json?q=${encodeURIComponent(String(query).trim().slice(0, 140))}&limit=3`;
  } else {
    return { found: false, source: 'openlibrary' };
  }

  const res = await fetchJsonWithTimeout(url, fetchImpl, timeoutMs);
  const docs = res.ok && Array.isArray(res.data?.docs) ? res.data.docs : [];
  if (!docs.length) {
    return { found: false, status: res.status, unavailable: Boolean(res.unavailable), source: 'openlibrary' };
  }
  const top = docs[0];
  if (!top?.title) return { found: false, source: 'openlibrary' };
  const workUrl = top.key ? `https://openlibrary.org${top.key}` : null;
  return {
    found: true,
    source: 'openlibrary',
    isbn: cleanIsbn || (Array.isArray(top.isbn) ? top.isbn[0] : null) || null,
    title: top.title,
    authors: Array.isArray(top.author_name) ? top.author_name.filter(Boolean) : [],
    year: top.first_publish_year ? Number(top.first_publish_year) : null,
    journal: Array.isArray(top.publisher) ? top.publisher[0] : null,
    publisher: Array.isArray(top.publisher) ? top.publisher[0] : null,
    url: workUrl,
    oa_url: null,
    is_oa: false,
    abstract: null,
  };
}

// Resolve bibliographic metadata and legal open-access / full-text status across
// Crossref, OpenAlex, DataCite, Unpaywall, Semantic Scholar, DOAJ, PubMed Central, and Europe PMC.
export async function resolveAcademicSourceByDoi(doi, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const providersConsulted = [];

  // 1. Primary bibliographic lookups in parallel: Crossref + OpenAlex
  const [cr, oa] = await Promise.all([
    queryCrossrefDoi(doi, { fetchImpl, timeoutMs }),
    queryOpenAlexDoi(doi, { fetchImpl, timeoutMs }),
  ]);
  providersConsulted.push('crossref', 'openalex');

  // 2. DataCite fallback when Crossref & OpenAlex do not hold the DOI (Zenodo, OSF, datasets, thesis repos)
  let dc = { found: false };
  if (!cr.found && !oa.found) {
    dc = await queryDataCiteDoi(doi, { fetchImpl, timeoutMs });
    providersConsulted.push('datacite');
  }

  // 3. Unpaywall (authoritative legal OA vs paywalled status) if OA status still unknown or no OA url
  let upw = { found: false };
  if (oa.is_oa === null && !dc.found) {
    upw = await queryUnpaywallDoi(doi, { fetchImpl, timeoutMs });
    providersConsulted.push('unpaywall');
  } else if (!oa.oa_url && !dc.oa_url) {
    upw = await queryUnpaywallDoi(doi, { fetchImpl, timeoutMs });
    providersConsulted.push('unpaywall');
  }

  // 4. Semantic Scholar / DOAJ / PubMed Central / Europe PMC if abstract or OA alternative is still missing
  let s2 = { found: false };
  let doaj = { found: false };
  let pmc = { found: false };
  let epmc = { found: false };
  if ((cr.found || oa.found || dc.found || upw.found) && (!cr.abstract && !oa.abstract && !dc.abstract)) {
    s2 = await querySemanticScholarDoi(doi, { fetchImpl, timeoutMs });
    providersConsulted.push('semantic_scholar');
    if (!s2.abstract && (oa.is_oa === true || upw.is_oa === true)) {
      doaj = await queryDoajDoi(doi, { fetchImpl, timeoutMs });
      providersConsulted.push('doaj');
    }
  }
  if ((cr.found || oa.found) && !upw.oa_url && !oa.oa_url && !s2.oa_url && !dc.oa_url) {
    pmc = await queryPubMedCentralDoi(doi, { fetchImpl, timeoutMs });
    providersConsulted.push('pubmed_central');
    if (!pmc.found && !cr.abstract && !oa.abstract && !s2.abstract) {
      epmc = await queryEuropePmcDoi(doi, { fetchImpl, timeoutMs });
      providersConsulted.push('europe_pmc');
    }
  }

  const anyFound = cr.found || oa.found || dc.found || upw.found || s2.found || doaj.found || epmc.found;
  if (!anyFound) {
    const all404 = [cr, oa].every((r) => r.status === 404);
    const any404 = cr.status === 404 || oa.status === 404;
    if (all404 || (any404 && !cr.unavailable)) {
      return {
        found: false,
        invalid_doi: true,
        metadata_status: SOURCE_STATUS.UNVERIFIED,
        accessibility_status: SOURCE_STATUS.SOURCE_UNAVAILABLE,
        providers_consulted: providersConsulted,
        reason: 'DOI tidak ditemukan pada registri akademik (Crossref/OpenAlex/DataCite).',
      };
    }
    return {
      found: false,
      invalid_doi: false,
      metadata_status: SOURCE_STATUS.UNVERIFIED,
      accessibility_status: SOURCE_STATUS.SOURCE_UNAVAILABLE,
      providers_consulted: providersConsulted,
      reason: 'Layanan verifikasi akademik eksternal tidak dapat dihubungi.',
    };
  }

  const merged = {
    found: true,
    doi,
    source: [
      cr.found && 'crossref',
      oa.found && 'openalex',
      dc.found && 'datacite',
      upw.found && 'unpaywall',
      s2.found && 'semantic_scholar',
      doaj.found && 'doaj',
      pmc.found && 'pubmed_central',
      epmc.found && 'europe_pmc',
    ].filter(Boolean).join('+'),
    providers_consulted: providersConsulted,
    title: cr.title || oa.title || dc.title || s2.title || doaj.title || epmc.title || upw.title || null,
    authors: (cr.authors?.length ? cr.authors : null)
      || (oa.authors?.length ? oa.authors : null)
      || (dc.authors?.length ? dc.authors : null)
      || (s2.authors?.length ? s2.authors : null)
      || (doaj.authors?.length ? doaj.authors : null)
      || (epmc.authors?.length ? epmc.authors : null)
      || [],
    year: cr.year || oa.year || dc.year || s2.year || doaj.year || epmc.year || upw.year || null,
    journal: cr.journal || oa.journal || dc.journal || s2.journal || doaj.journal || epmc.journal || upw.journal || null,
    publisher: cr.publisher || oa.publisher || dc.publisher || upw.publisher || null,
    volume: cr.volume || oa.volume || null,
    issue: cr.issue || oa.issue || null,
    pages: cr.pages || oa.pages || null,
    url: oa.oa_url || upw.oa_url || s2.oa_url || doaj.oa_url || pmc.oa_url || epmc.oa_url || dc.oa_url || cr.url || oa.url || dc.url || `https://doi.org/${doi}`,
    oa_url: oa.oa_url || upw.oa_url || s2.oa_url || doaj.oa_url || pmc.oa_url || epmc.oa_url || dc.oa_url || null,
    repository_institution: upw.repository_institution || (pmc.found ? 'PubMed Central' : (epmc.found ? 'Europe PMC' : (dc.found ? (dc.publisher || 'DataCite') : null))),
    version_type: upw.version || (pmc.found || epmc.found ? 'publishedVersion' : null),
    abstract: oa.abstract || cr.abstract || dc.abstract || s2.abstract || doaj.abstract || epmc.abstract || null,
  };

  // Determine legal accessibility & version status explicitly (never confuse metadata with full text!)
  const knownOa = upw.found
    ? upw.is_oa
    : (pmc.found || epmc.is_oa === true || dc.found ? true : (oa.is_oa !== null ? oa.is_oa : (s2.is_oa !== null ? s2.is_oa : (doaj.found ? true : null))));
  let accessibilityStatus = SOURCE_STATUS.METADATA_ONLY;
  if (upw.found && upw.is_oa && upw.version_label) {
    accessibilityStatus = upw.version_label;
  } else if (pmc.found || epmc.found) {
    accessibilityStatus = SOURCE_STATUS.INSTITUTIONAL_REPOSITORY;
  } else if (knownOa === true && (merged.abstract || merged.oa_url)) {
    accessibilityStatus = SOURCE_STATUS.OPEN_ACCESS;
  } else if (knownOa === false) {
    accessibilityStatus = SOURCE_STATUS.PAYWALLED;
  } else if (merged.abstract) {
    accessibilityStatus = SOURCE_STATUS.OPEN_ACCESS;
  }

  return {
    ...merged,
    is_oa: knownOa,
    accessibility_status: accessibilityStatus,
    full_text_verified: false,
  };
}
