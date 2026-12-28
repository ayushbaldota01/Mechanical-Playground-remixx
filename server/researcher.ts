import type { GoogleGenAI } from '@google/genai';
import { DEFAULT_MODEL } from './constants.ts';
import { categorizeError, emitRedactedTelemetry, extractUsageTokens } from './llmClient.ts';

export interface CandidateSource {
  candidateId: string;
  title: string;
  authors: string[];
  year: number | null;
  type:
    | 'paper'
    | 'report'
    | 'preprint'
    | 'standard'
    | 'product'
    | 'book'
    | 'course'
    | 'patent'
    | 'patent_search';
  provider:
    | 'openalex'
    | 'crossref'
    | 'nasa_ntrs'
    | 'arxiv'
    | 'semantic_scholar'
    | 'patentsview'
    | 'google_search'
    | 'patent_links';
  link: string;
  doi: string;
  pdfUrl: string;
  readDepth: 'full_text' | 'abstract' | 'snippet';
  abstractText: string;
  venue?: string;
  publicationType?: string;
  peerReviewEvidence?: 'unknown' | 'preprint_not_peer_reviewed' | 'venue_reported';
}

export interface FailedProvider {
  provider: string;
  reason: string;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes
const searchCache = new Map<string, CacheEntry<CandidateSource[]>>();

function getCached(key: string): CandidateSource[] | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key: string, data: CandidateSource[]): void {
  searchCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

// Per-provider rate-limit queues
let lastArxivCall = 0;
let lastSemanticCall = 0;

async function waitForSlot(lastTime: number, minIntervalMs: number): Promise<number> {
  const elapsed = Date.now() - lastTime;
  if (elapsed < minIntervalMs) {
    await new Promise((resolve) => setTimeout(resolve, minIntervalMs - elapsed));
  }
  return Date.now();
}

function normalizeDoi(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .toLowerCase();
}

function reconstructOpenAlexAbstract(inverted: unknown): string {
  if (!inverted || typeof inverted !== 'object') return '';
  const map = inverted as Record<string, number[]>;
  const words: Array<{ idx: number; word: string }> = [];
  for (const [word, positions] of Object.entries(map)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 600) {
        words.push({ idx: pos, word });
      }
    }
  }
  words.sort((a, b) => a.idx - b.idx);
  return words.map((w) => w.word).join(' ').slice(0, 1400);
}

function safeDecodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function searchOpenAlex(query: string): Promise<CandidateSource[]> {
  const cacheKey = `openalex:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const apiKey = process.env.OPENALEX_API_KEY?.trim();
  const params = new URLSearchParams({
    search: query,
    'per-page': '6',
    select: 'id,title,publication_year,doi,authorships,abstract_inverted_index,primary_location,open_access,type',
  });
  if (apiKey) params.set('api_key', apiKey);

  const res = await fetchJsonWithTimeout(
    `https://api.openalex.org/works?${params.toString()}`,
    {
      Accept: 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    }
  );
  if (!res.ok) {
    throw new Error(`OpenAlex HTTP ${res.status}`);
  }
  const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const results = Array.isArray(data.results) ? data.results : [];

  const mapped: CandidateSource[] = [];
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;
    const doi = normalizeDoi(typeof item.doi === 'string' ? item.doi : '');
    const primaryLoc = (item.primary_location ?? {}) as Record<string, unknown>;
    const openAccess = (item.open_access ?? {}) as Record<string, unknown>;
    const oaUrl = typeof openAccess.oa_url === 'string' ? openAccess.oa_url : '';
    const landingUrl =
      typeof primaryLoc.landing_page_url === 'string' ? primaryLoc.landing_page_url : '';
    const idUrl = typeof item.id === 'string' ? item.id : '';
    const link = landingUrl || (doi ? `https://doi.org/${doi}` : oaUrl || idUrl);
    if (!link) continue;

    const authorships = Array.isArray(item.authorships) ? item.authorships : [];
    const authors = authorships
      .slice(0, 4)
      .map((a) => {
        const author = (a && typeof a === 'object' ? (a as Record<string, unknown>).author : null) as
          | Record<string, unknown>
          | null;
        return typeof author?.display_name === 'string' ? author.display_name : '';
      })
      .filter(Boolean);

    const abstractText = reconstructOpenAlexAbstract(item.abstract_inverted_index);
    const sourceMeta = (primaryLoc.source ?? {}) as Record<string, unknown>;
    const venue = typeof sourceMeta.display_name === 'string' ? sourceMeta.display_name.trim() : '';
    const pubType = typeof item.type === 'string' ? item.type.trim() : '';
    const isPreprint = /preprint|posted-content/i.test(pubType);

    mapped.push({
      candidateId: `oa_${i}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      authors,
      year: typeof item.publication_year === 'number' ? item.publication_year : null,
      type: isPreprint ? 'preprint' : 'paper',
      provider: 'openalex',
      link,
      doi,
      pdfUrl: oaUrl.endsWith('.pdf') ? oaUrl : '',
      readDepth: abstractText ? 'abstract' : 'snippet',
      abstractText: abstractText || 'No abstract returned by OpenAlex.',
      venue: venue || undefined,
      publicationType: pubType || undefined,
      peerReviewEvidence: isPreprint
        ? 'preprint_not_peer_reviewed'
        : venue
          ? 'venue_reported'
          : 'unknown',
    });
  }

  setCached(cacheKey, mapped);
  return mapped;
}

export async function searchNasaNtrs(query: string): Promise<CandidateSource[]> {
  const cacheKey = `ntrs:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    q: query,
    distribution: 'PUBLIC',
  });
  const res = await fetchJsonWithTimeout(
    `https://ntrs.nasa.gov/api/citations/search?${params.toString()}`,
    { Accept: 'application/json' }
  );
  if (!res.ok) {
    throw new Error(`NASA NTRS HTTP ${res.status}`);
  }
  const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const results = Array.isArray(data.results) ? data.results : [];

  const mapped: CandidateSource[] = [];
  for (let i = 0; i < Math.min(results.length, 5); i++) {
    const item = results[i];
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const id = item.id !== undefined ? String(item.id) : '';
    if (!title || !id) continue;

    const abstractText =
      typeof item.abstract === 'string' ? item.abstract.trim().slice(0, 1400) : '';
    const authorAffiliations = Array.isArray(item.authorAffiliations)
      ? item.authorAffiliations
      : [];
    const authors = authorAffiliations
      .slice(0, 4)
      .map((entry) => {
        const meta = (entry && typeof entry === 'object'
          ? (entry as Record<string, unknown>).meta
          : null) as Record<string, unknown> | null;
        const author = (meta?.author ?? {}) as Record<string, unknown>;
        return typeof author.name === 'string' ? author.name : '';
      })
      .filter(Boolean);

    const downloads = Array.isArray(item.downloads) ? item.downloads : [];
    let pdfUrl = '';
    for (const dl of downloads) {
      const links = (dl && typeof dl === 'object'
        ? (dl as Record<string, unknown>).links
        : null) as Record<string, unknown> | null;
      if (typeof links?.pdf === 'string' && links.pdf) {
        pdfUrl = links.pdf.startsWith('http') ? links.pdf : `https://ntrs.nasa.gov${links.pdf}`;
        break;
      }
    }

    const doiRaw =
      typeof item.stiType === 'string' && Array.isArray(item.publications)
        ? (item.publications[0] as Record<string, unknown> | undefined)?.doi
        : undefined;
    const pubDate =
      typeof item.distributionDate === 'string'
        ? item.distributionDate
        : typeof item.created === 'string'
          ? item.created
          : '';
    const yearMatch = pubDate.match(/\d{4}/);

    const stiType = typeof item.stiType === 'string' ? item.stiType.trim() : '';
    mapped.push({
      candidateId: `ntrs_${i}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      authors,
      year: yearMatch ? Number(yearMatch[0]) : null,
      type: 'report',
      provider: 'nasa_ntrs',
      link: `https://ntrs.nasa.gov/citations/${id}`,
      doi: normalizeDoi(typeof doiRaw === 'string' ? doiRaw : ''),
      pdfUrl,
      readDepth: abstractText ? 'abstract' : 'snippet',
      abstractText: abstractText || 'No abstract returned by NASA NTRS.',
      venue: 'NASA Technical Reports Server',
      publicationType: stiType || 'technical_report',
      peerReviewEvidence: 'unknown',
    });
  }

  setCached(cacheKey, mapped);
  return mapped;
}

export async function searchArxiv(query: string): Promise<CandidateSource[]> {
  const cacheKey = `arxiv:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // Enforce arXiv polite limit: max 1 request every 3 seconds
  lastArxivCall = await waitForSlot(lastArxivCall, 3050);

  const params = new URLSearchParams({
    search_query: `all:${query}`,
    start: '0',
    max_results: '4',
  });
  const res = await fetchJsonWithTimeout(`https://export.arxiv.org/api/query?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`arXiv HTTP ${res.status}`);
  }
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];

  const mapped: CandidateSource[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
    const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/);
    const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
    const pubMatch = entry.match(/<published>(\d{4})/);
    const doiMatch = entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/);
    const pdfMatch = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/);

    const authorMatches = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)];
    const authors = authorMatches.slice(0, 4).map((m) => safeDecodeXml(m[1]));

    const title = titleMatch ? safeDecodeXml(titleMatch[1]) : '';
    const link = idMatch ? safeDecodeXml(idMatch[1]) : '';
    if (!title || !link) continue;

    const abstractText = summaryMatch ? safeDecodeXml(summaryMatch[1]).slice(0, 1400) : '';
    mapped.push({
      candidateId: `ax_${i}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      authors,
      year: pubMatch ? Number(pubMatch[1]) : null,
      type: 'preprint',
      provider: 'arxiv',
      link,
      doi: doiMatch ? normalizeDoi(safeDecodeXml(doiMatch[1])) : '',
      pdfUrl: pdfMatch ? safeDecodeXml(pdfMatch[1]) : '',
      readDepth: abstractText ? 'abstract' : 'snippet',
      abstractText: abstractText || 'No abstract returned by arXiv.',
      venue: 'arXiv',
      publicationType: 'preprint',
      peerReviewEvidence: 'preprint_not_peer_reviewed',
    });
  }

  setCached(cacheKey, mapped);
  return mapped;
}

export async function searchSemanticScholar(query: string): Promise<CandidateSource[]> {
  const apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY?.trim();
  if (!apiKey) return [];

  const cacheKey = `s2:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // Enforce Semantic Scholar polite limit: max 1 request/second
  lastSemanticCall = await waitForSlot(lastSemanticCall, 1050);
  const params = new URLSearchParams({
    query,
    limit: '4',
    fields: 'title,authors,year,abstract,url,externalIds,openAccessPdf,venue,publicationTypes',
  });
  const res = await fetchJsonWithTimeout(
    `https://api.semanticscholar.org/graph/v1/paper/search?${params.toString()}`,
    {
      Accept: 'application/json',
      ...(apiKey ? { 'x-api-key': apiKey } : {}),
    }
  );
  if (!res.ok) {
    throw new Error(`Semantic Scholar HTTP ${res.status}`);
  }
  const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
  const rows = Array.isArray(data.data) ? data.data : [];

  const mapped: CandidateSource[] = [];
  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const link = typeof item.url === 'string' ? item.url : '';
    if (!title || !link) continue;
    const ext = (item.externalIds ?? {}) as Record<string, unknown>;
    const doi = normalizeDoi(typeof ext.DOI === 'string' ? ext.DOI : '');
    const oaPdf = (item.openAccessPdf ?? {}) as Record<string, unknown>;
    const pdfUrl = typeof oaPdf.url === 'string' ? oaPdf.url : '';
    const authorsRaw = Array.isArray(item.authors) ? item.authors : [];
    const authors = authorsRaw
      .slice(0, 4)
      .map((a) => (a && typeof a === 'object' ? String((a as Record<string, unknown>).name ?? '') : ''))
      .filter(Boolean);
    const abstractText = typeof item.abstract === 'string' ? item.abstract.trim().slice(0, 1400) : '';
    const venue = typeof item.venue === 'string' ? item.venue.trim() : '';
    const pubTypes = Array.isArray(item.publicationTypes)
      ? item.publicationTypes.filter((p): p is string => typeof p === 'string')
      : [];
    const pubType = pubTypes[0] ?? '';

    mapped.push({
      candidateId: `s2_${i}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      authors,
      year: typeof item.year === 'number' ? item.year : null,
      type: /preprint/i.test(pubType) ? 'preprint' : 'paper',
      provider: 'semantic_scholar',
      link,
      doi,
      pdfUrl,
      readDepth: abstractText ? 'abstract' : 'snippet',
      abstractText: abstractText || 'No abstract returned by Semantic Scholar.',
      venue: venue || undefined,
      publicationType: pubType || undefined,
      peerReviewEvidence: /preprint/i.test(pubType)
        ? 'preprint_not_peer_reviewed'
        : venue
          ? 'venue_reported'
          : 'unknown',
    });
  }

  setCached(cacheKey, mapped);
  return mapped;
}

export async function searchCrossref(query: string): Promise<CandidateSource[]> {
  const cacheKey = `crossref:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    query,
    rows: '4',
    select: 'DOI,title,author,published-print,published-online,issued,URL,abstract,container-title,type',
  });
  const mailto = process.env.UNPAYWALL_EMAIL?.trim();
  if (mailto) params.set('mailto', mailto);

  const res = await fetchJsonWithTimeout(
    `https://api.crossref.org/works?${params.toString()}`,
    {
      Accept: 'application/json',
      'User-Agent': mailto
        ? `MechanicalPlayground/1.0 (mailto:${mailto})`
        : 'MechanicalPlayground/1.0',
    },
    12000
  );
  if (!res.ok) {
    throw new Error(`Crossref HTTP ${res.status}`);
  }
  const data = (await res.json()) as { message?: { items?: Array<Record<string, unknown>> } };
  const items = Array.isArray(data.message?.items) ? data.message.items : [];

  const mapped: CandidateSource[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const titleArr = Array.isArray(item.title) ? item.title : [];
    const title = typeof titleArr[0] === 'string' ? titleArr[0].trim() : '';
    const doi = normalizeDoi(typeof item.DOI === 'string' ? item.DOI : '');
    const link =
      typeof item.URL === 'string' && item.URL
        ? item.URL
        : doi
          ? `https://doi.org/${doi}`
          : '';
    if (!title || !link) continue;

    const authorsRaw = Array.isArray(item.author) ? item.author : [];
    const authors = authorsRaw
      .slice(0, 4)
      .map((a) => {
        const obj = (a && typeof a === 'object' ? a : {}) as Record<string, unknown>;
        return [obj.given, obj.family].filter((p) => typeof p === 'string' && p).join(' ');
      })
      .filter(Boolean);

    const issued = (item.issued ?? item['published-print'] ?? item['published-online']) as
      | { 'date-parts'?: number[][] }
      | undefined;
    const yearRaw = issued?.['date-parts']?.[0]?.[0];
    const rawAbstract = typeof item.abstract === 'string' ? item.abstract : '';
    const abstractText = rawAbstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1400);
    const containerArr = Array.isArray(item['container-title']) ? item['container-title'] : [];
    const venue = typeof containerArr[0] === 'string' ? containerArr[0].trim() : '';
    const pubType = typeof item.type === 'string' ? item.type.trim() : '';
    const isPreprint = /posted-content|preprint/i.test(pubType);
    const isBook = /book|monograph|reference-book/i.test(pubType);
    const isStandard = /standard/i.test(pubType);
    const mappedType: CandidateSource['type'] = isPreprint
      ? 'preprint'
      : isStandard
        ? 'standard'
        : isBook
          ? 'book'
          : 'paper';

    mapped.push({
      candidateId: `cr_${i}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      authors,
      year: typeof yearRaw === 'number' ? yearRaw : null,
      type: mappedType,
      provider: 'crossref',
      link,
      doi,
      pdfUrl: '',
      readDepth: abstractText ? 'abstract' : 'snippet',
      abstractText: abstractText || 'Metadata & DOI verified via Crossref REST API.',
      venue: venue || undefined,
      publicationType: pubType || undefined,
      peerReviewEvidence: isPreprint
        ? 'preprint_not_peer_reviewed'
        : mappedType === 'book' || mappedType === 'standard'
          ? 'unknown'
          : venue
            ? 'venue_reported'
            : 'unknown',
    });
  }

  setCached(cacheKey, mapped);
  return mapped;
}

export async function searchPatentsView(query: string): Promise<CandidateSource[]> {
  const cacheKey = `patentsview:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const qObj = { _text_any: { patent_title: query.split(/\s+/).slice(0, 4).join(' ') } };
  const params = new URLSearchParams({
    q: JSON.stringify(qObj),
    f: JSON.stringify(['patent_number', 'patent_title', 'patent_date', 'patent_abstract']),
    o: JSON.stringify({ per_page: 4 }),
  });

  const res = await fetchJsonWithTimeout(
    `https://api.patentsview.org/patents/query?${params.toString()}`,
    { Accept: 'application/json' },
    9000
  );
  if (!res.ok) {
    throw new Error(`PatentsView HTTP ${res.status}`);
  }
  const data = (await res.json()) as { patents?: Array<Record<string, unknown>> | null };
  const rows = Array.isArray(data.patents) ? data.patents : [];

  const mapped: CandidateSource[] = [];
  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    const num = typeof item.patent_number === 'string' ? item.patent_number.trim() : '';
    const title = typeof item.patent_title === 'string' ? item.patent_title.trim() : '';
    if (!num || !title) continue;

    const dateStr = typeof item.patent_date === 'string' ? item.patent_date : '';
    const yearMatch = dateStr.match(/\d{4}/);
    const abstractText =
      typeof item.patent_abstract === 'string'
        ? item.patent_abstract.trim().slice(0, 1400)
        : '';

    mapped.push({
      candidateId: `pv_${num}_${Math.random().toString(36).slice(2, 5)}`,
      title: `US${num}: ${title}`,
      authors: ['USPTO PatentsView'],
      year: yearMatch ? Number(yearMatch[0]) : null,
      type: 'patent',
      provider: 'patentsview',
      link: `https://patents.google.com/patent/US${num}/en`,
      doi: '',
      pdfUrl: '',
      readDepth: abstractText ? 'abstract' : 'snippet',
      abstractText: abstractText || `US Patent ${num} retrieved from USPTO PatentsView.`,
    });
  }

  setCached(cacheKey, mapped);
  return mapped;
}

export async function lookupUnpaywallPdf(doi: string): Promise<string> {
  const email = process.env.UNPAYWALL_EMAIL?.trim();
  const normalized = normalizeDoi(doi);
  if (!email || !normalized) return '';
  try {
    const res = await fetchJsonWithTimeout(
      `https://api.unpaywall.org/v2/${encodeURIComponent(normalized)}?email=${encodeURIComponent(email)}`,
      { Accept: 'application/json' },
      6000
    );
    if (!res.ok) return '';
    const data = (await res.json()) as {
      best_oa_location?: { url_for_pdf?: string | null; url?: string | null } | null;
    };
    return data.best_oa_location?.url_for_pdf || data.best_oa_location?.url || '';
  } catch {
    return '';
  }
}

export function buildPatentSearchLinks(queries: string[]): CandidateSource[] {
  const primaryQuery = queries[0]?.trim();
  if (!primaryQuery) return [];
  const encoded = encodeURIComponent(primaryQuery);
  return [
    {
      candidateId: 'patent_google',
      title: `Google Patents Search: ${primaryQuery}`,
      authors: ['Search link only (no scraping)'],
      year: null,
      type: 'patent_search',
      provider: 'patent_links',
      link: `https://patents.google.com/?q=${encoded}`,
      doi: '',
      pdfUrl: '',
      readDepth: 'snippet',
      abstractText: `Direct patent search query for "${primaryQuery}" on Google Patents. Open in browser to inspect prior art and claims.`,
    },
    {
      candidateId: 'patent_espacenet',
      title: `Espacenet Patent Search: ${primaryQuery}`,
      authors: ['Search link only (no scraping)'],
      year: null,
      type: 'patent_search',
      provider: 'patent_links',
      link: `https://worldwide.espacenet.com/patent/search?q=${encoded}`,
      doi: '',
      pdfUrl: '',
      readDepth: 'snippet',
      abstractText: `Direct patent search query for "${primaryQuery}" on EPO Espacenet. Open in browser to review global filings.`,
    },
  ];
}

export async function searchViaGeminiGoogleSearch(
  ai: GoogleGenAI,
  query: string
): Promise<CandidateSource[]> {
  const cacheKey = `gsearch:${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const startMs = performance.now();
  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: DEFAULT_MODEL,
      system_instruction:
        'You are a mechanical engineering literature search assistant. Return concise factual summaries of real standards, textbooks, engineering courses, or commercial baseline products matching the query. Do not invent URLs or claims.',
      input: `Search for reliable mechanical engineering standards, textbooks, NPTEL courses, MIT OCW lectures, or off-the-shelf commercial baseline products for: "${query}". Briefly summarize what exists and cite real pages only.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });
    const usage = extractUsageTokens((interaction as unknown as Record<string, unknown>).usage);
    emitRedactedTelemetry({
      event: 'llm_call',
      model: DEFAULT_MODEL,
      role: 'researcher_google_search',
      endpoint: '/api/research',
      attempt: 1,
      maxAttempts: 1,
      durationMs: performance.now() - startMs,
      status: 200,
      ok: true,
      ...usage,
    });
  } catch (err) {
    const statusCode =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    emitRedactedTelemetry({
      event: 'llm_call',
      model: DEFAULT_MODEL,
      role: 'researcher_google_search',
      endpoint: '/api/research',
      attempt: 1,
      maxAttempts: 1,
      durationMs: performance.now() - startMs,
      status: statusCode,
      ok: false,
      errorCategory: categorizeError(err),
    });
    throw err;
  }

  const summaryText = (interaction.output_text ?? '').trim().slice(0, 700);
  const byUrl = new Map<string, { url: string; title: string }>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !byUrl.has(ann.url)) {
              byUrl.set(ann.url, {
                url: ann.url,
                title: ann.title?.trim() || ann.url,
              });
            }
          }
        }
      }
    }
  }

  const mapped: CandidateSource[] = Array.from(byUrl.values())
    .slice(0, 4)
    .map((src, i) => {
      const lower = `${src.title} ${src.url}`.toLowerCase();
      const type: CandidateSource['type'] = lower.includes('nptel') || lower.includes('ocw.mit.edu')
        ? 'course'
        : lower.includes('iso.org') || lower.includes('astm') || lower.includes('asme')
          ? 'standard'
          : lower.includes('book') || lower.includes('press')
            ? 'book'
            : 'product';
      return {
        candidateId: `gs_${i}_${Math.random().toString(36).slice(2, 6)}`,
        title: src.title,
        authors: ['Google Search grounding'],
        year: null,
        type,
        provider: 'google_search',
        link: src.url,
        doi: '',
        pdfUrl: '',
        readDepth: 'snippet',
        abstractText: summaryText || `Grounded web result for "${query}".`,
      };
    });

  setCached(cacheKey, mapped);
  return mapped;
}

function normalizeTitleOnly(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function candidateRichnessScore(item: CandidateSource): number {
  let score = 0;
  if (item.doi?.trim()) score += 4;
  if (item.pdfUrl?.trim()) score += 3;
  if (item.readDepth === 'full_text') score += 4;
  else if (item.readDepth === 'abstract') score += 2;
  if (item.abstractText && !item.abstractText.startsWith('No abstract') && !item.abstractText.startsWith('Metadata & DOI')) {
    score += Math.min(3, item.abstractText.length / 300);
  }
  return score;
}

function titleTokenSimilarity(a: string, b: string): number {
  const wordsA = new Set(a.split(' ').filter((w) => w.length >= 3));
  const wordsB = new Set(b.split(' ').filter((w) => w.length >= 3));
  if (wordsA.size < 4 || wordsB.size < 4) return 0;
  let intersect = 0;
  for (const w of wordsA) if (wordsB.has(w)) intersect++;
  const union = wordsA.size + wordsB.size - intersect;
  return union > 0 ? intersect / union : 0;
}

export function deduplicateCandidates(candidates: CandidateSource[]): CandidateSource[] {
  const out: CandidateSource[] = [];
  const normTitles: string[] = [];
  const doiIndex = new Map<string, number>();
  const exactTitleIndex = new Map<string, number>();

  for (const item of candidates) {
    const doiKey = normalizeDoi(item.doi);
    const titleNorm = normalizeTitleOnly(item.title);
    const newScore = candidateRichnessScore(item);

    let matchIdx = -1;
    if (doiKey && doiIndex.has(doiKey)) {
      matchIdx = doiIndex.get(doiKey)!;
    } else if (titleNorm && exactTitleIndex.has(titleNorm)) {
      matchIdx = exactTitleIndex.get(titleNorm)!;
    } else if (titleNorm) {
      for (let i = 0; i < normTitles.length; i++) {
        if (titleTokenSimilarity(titleNorm, normTitles[i]) >= 0.85) {
          matchIdx = i;
          break;
        }
      }
    }

    if (matchIdx >= 0) {
      const existing = out[matchIdx];
      // Keep richer record, while backfilling missing DOI/PDF link from the duplicate
      if (newScore > candidateRichnessScore(existing)) {
        out[matchIdx] = {
          ...item,
          doi: item.doi || existing.doi,
          pdfUrl: item.pdfUrl || existing.pdfUrl,
        };
        normTitles[matchIdx] = titleNorm;
      } else {
        if (!existing.doi && item.doi) existing.doi = item.doi;
        if (!existing.pdfUrl && item.pdfUrl) existing.pdfUrl = item.pdfUrl;
      }
      if (doiKey) doiIndex.set(doiKey, matchIdx);
      if (titleNorm) exactTitleIndex.set(titleNorm, matchIdx);
      continue;
    }

    const idx = out.length;
    out.push({ ...item });
    normTitles.push(titleNorm);
    if (doiKey) doiIndex.set(doiKey, idx);
    if (titleNorm) exactTitleIndex.set(titleNorm, idx);
  }
  return out;
}

const RESEARCH_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'using', 'based', 'study',
  'analysis', 'design', 'model', 'system', 'systems', 'method', 'methods', 'results',
  'review', 'effect', 'effects', 'approach', 'novel', 'performance', 'new', 'high', 'low',
  'into', 'about', 'under', 'over', 'between', 'through', 'during', 'without', 'within',
]);

const OFF_DOMAIN_SIGNALS_RE =
  /\b(dark energy|cosmology|galaxy|galaxies|supernova|telescope|lsst|redshift|quasar|black hole|exoplanet|astrophysic|polymerase chain reaction|genom(e|ic)|dna|rna|chromosome|oncology|carcinoma|neuroimaging|schizophrenia|psychiatry|macroeconom|stock market|monetary policy)\b/i;

const COMMERCIAL_OR_STANDARD_QUERY_RE =
  /\b(standard|standards|iso\b|astm\b|asme\b|ieee\b|textbook|handbook|nptel|ocw|course|commercial|off[- ]the[- ]shelf|product|datasheet|catalog)\b/i;

const PLACEHOLDER_ABSTRACT_RE =
  /^(no abstract returned|metadata & doi verified via crossref|direct patent search query)/i;

function tokenizeResearchTerms(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !RESEARCH_STOPWORDS.has(t))
  );
}

function hasSubstantiveAbstract(c: CandidateSource): boolean {
  const txt = (c.abstractText ?? '').trim();
  if (c.readDepth === 'snippet') return false;
  if (txt.length < 80) return false;
  if (PLACEHOLDER_ABSTRACT_RE.test(txt)) return false;
  return true;
}

export interface EvidenceQualityAssessment {
  sufficient: boolean;
  reason: string;
  relevantCandidates: CandidateSource[];
  droppedOffDomain: number;
  relevantCount: number;
  abstractCompleteNonPreprintCount: number;
  venueReportedPaperCount: number;
  confirmedPeerReviewedCount: number;
  strongEvidenceCount: number;
  needsProductOrStandardSearch: boolean;
}

/**
 * Evaluates deduplicated research candidates on publication type, venue metadata,
 * abstract completeness, domain alignment, and objective relevance.
 * Explicitly NEVER treats DOI presence, database indexing, or provider count
 * as proof of peer review.
 */
export function assessResearchEvidenceQuality(
  candidates: CandidateSource[],
  queries: string[],
  objective = ''
): EvidenceQualityAssessment {
  const deduped = deduplicateCandidates(candidates).filter((c) => c.type !== 'patent_search');
  const combinedQuery = `${queries.join(' ')} ${objective}`.trim();
  const queryTerms = tokenizeResearchTerms(combinedQuery);
  const objectiveTerms = tokenizeResearchTerms(objective);
  const queryIsOffDomain = OFF_DOMAIN_SIGNALS_RE.test(combinedQuery);
  const needsProductOrStandardSearch = COMMERCIAL_OR_STANDARD_QUERY_RE.test(combinedQuery);

  const relevantCandidates: CandidateSource[] = [];
  let droppedOffDomain = 0;
  let abstractCompleteNonPreprintCount = 0;
  let venueReportedPaperCount = 0;
  // Local metadata providers do NOT confirm independent peer review; never infer it from DOI or indexing.
  const confirmedPeerReviewedCount = 0;

  for (const c of deduped) {
    const titleText = c.title ?? '';
    const absText = PLACEHOLDER_ABSTRACT_RE.test(c.abstractText ?? '') ? '' : c.abstractText ?? '';
    const fullText = `${titleText} ${absText}`;

    // Off-domain rejection unless the engineering query itself mentions that domain
    if (!queryIsOffDomain && OFF_DOMAIN_SIGNALS_RE.test(fullText)) {
      droppedOffDomain += 1;
      continue;
    }

    const titleTerms = tokenizeResearchTerms(titleText);
    const bodyTerms = tokenizeResearchTerms(absText);

    let titleHits = 0;
    let bodyHits = 0;
    let objectiveHits = 0;
    for (const term of queryTerms) {
      if (titleTerms.has(term)) titleHits += 1;
      else if (bodyTerms.has(term)) bodyHits += 1;
    }
    for (const term of objectiveTerms) {
      if (titleTerms.has(term) || bodyTerms.has(term)) objectiveHits += 1;
    }

    // Require meaningful title+abstract alignment (never single coincidental word like "energy")
    const relevanceScore = titleHits * 2 + bodyHits + objectiveHits * 1.5;
    const meetsRelevance =
      (titleHits >= 1 && titleHits + bodyHits >= 2 && relevanceScore >= 4) ||
      (titleHits >= 2) ||
      (bodyHits >= 3 && objectiveHits >= 1);

    if (!meetsRelevance) {
      if (c.provider === 'arxiv') droppedOffDomain += 1;
      continue;
    }

    relevantCandidates.push(c);

    // Separate substantive non-preprint evidence from venue metadata and confirmed peer review.
    // Book chapters and monographs do NOT count as journal/conference papers.
    const substantiveAbs = hasSubstantiveAbstract(c);
    const isPreprint =
      c.type === 'preprint' ||
      c.peerReviewEvidence === 'preprint_not_peer_reviewed' ||
      /preprint|posted-content/i.test(c.publicationType ?? '');
    const isBookOrChapter =
      c.type === 'book' || /book|monograph|reference-book/i.test(c.publicationType ?? '');
    const isReportOrStandard = c.type === 'report' || c.type === 'standard';
    const hasVenue = Boolean(c.venue && c.venue.trim().length > 2 && c.venue.toLowerCase() !== 'arxiv');
    const isJournalOrConf =
      !isBookOrChapter &&
      (/journal-article|proceedings-article|conference|journal|transaction/i.test(c.publicationType ?? '') ||
        (c.type === 'paper' && hasVenue));

    if (!isPreprint && !isBookOrChapter && substantiveAbs && (isJournalOrConf || isReportOrStandard)) {
      abstractCompleteNonPreprintCount += 1;
      if (isJournalOrConf && hasVenue) {
        venueReportedPaperCount += 1;
      }
    }
  }

  const hasStandardOrProduct = relevantCandidates.some(
    (c) => c.type === 'standard' || c.type === 'product' || c.type === 'course' || c.type === 'book'
  );
  if (needsProductOrStandardSearch && !hasStandardOrProduct) {
    return {
      sufficient: false,
      reason: 'Query requests standards, courses, textbooks, or commercial baselines not yet present.',
      relevantCandidates,
      droppedOffDomain,
      relevantCount: relevantCandidates.length,
      abstractCompleteNonPreprintCount,
      venueReportedPaperCount,
      confirmedPeerReviewedCount,
      strongEvidenceCount: abstractCompleteNonPreprintCount,
      needsProductOrStandardSearch,
    };
  }

  const sufficient = abstractCompleteNonPreprintCount >= 4;
  return {
    sufficient,
    reason: sufficient
      ? `Adequate retrieval coverage (${abstractCompleteNonPreprintCount} relevant non-preprint records with substantive abstracts and venue/report type; peer review not independently confirmed by metadata APIs).`
      : `Insufficient non-preprint engineering evidence (${abstractCompleteNonPreprintCount}/4 relevant records with substantive abstracts and venue/report metadata; peer review not independently confirmed).`,
    relevantCandidates,
    droppedOffDomain,
    relevantCount: relevantCandidates.length,
    abstractCompleteNonPreprintCount,
    venueReportedPaperCount,
    confirmedPeerReviewedCount,
    strongEvidenceCount: abstractCompleteNonPreprintCount,
    needsProductOrStandardSearch,
  };
}

export async function gatherResearchCandidates(
  ai: GoogleGenAI,
  queries: string[],
  onProgress?: (step: string) => void,
  objective = ''
): Promise<{
  candidates: CandidateSource[];
  failedProviders: FailedProvider[];
  usedModelCalls: number;
  qualityAssessment?: EvidenceQualityAssessment;
}> {
  const failedProviders: FailedProvider[] = [];
  const allCandidates: CandidateSource[] = [];
  const activeQueries = queries.slice(0, 4);
  let usedModelCalls = 0;

  const hasSemanticScholarKey = Boolean(process.env.SEMANTIC_SCHOLAR_API_KEY?.trim());
  onProgress?.(
    hasSemanticScholarKey
      ? 'Searching OpenAlex, Crossref, NASA NTRS, arXiv, USPTO & Semantic Scholar...'
      : 'Searching OpenAlex, Crossref, NASA NTRS, arXiv & USPTO patents...'
  );
  await Promise.all([
    (async () => {
      for (const q of activeQueries.slice(0, 3)) {
        try {
          const items = await searchOpenAlex(q);
          allCandidates.push(...items);
        } catch (err) {
          failedProviders.push({
            provider: 'OpenAlex',
            reason: err instanceof Error ? err.message : 'Request failed',
          });
          break;
        }
      }
    })(),
    (async () => {
      try {
        const items = await searchCrossref(activeQueries[0]);
        allCandidates.push(...items);
      } catch (err) {
        failedProviders.push({
          provider: 'Crossref',
          reason: err instanceof Error ? err.message : 'Request failed',
        });
      }
    })(),
    (async () => {
      for (const q of activeQueries.slice(0, 2)) {
        try {
          const items = await searchNasaNtrs(q);
          allCandidates.push(...items);
        } catch (err) {
          failedProviders.push({
            provider: 'NASA NTRS',
            reason: err instanceof Error ? err.message : 'Request failed',
          });
          break;
        }
      }
    })(),
    (async () => {
      for (const q of activeQueries.slice(0, 2)) {
        try {
          const items = await searchArxiv(q);
          allCandidates.push(...items);
        } catch (err) {
          failedProviders.push({
            provider: 'arXiv',
            reason: err instanceof Error ? err.message : 'Request failed',
          });
          break;
        }
      }
    })(),
    (async () => {
      try {
        const items = await searchPatentsView(activeQueries[0]);
        allCandidates.push(...items);
      } catch {
        // PatentsView legacy endpoint can occasionally rate-limit or redirect;
        // Google Patents & Espacenet search links still run cleanly below.
      }
    })(),
    ...(hasSemanticScholarKey
      ? [
          (async () => {
            try {
              const items = await searchSemanticScholar(activeQueries[0]);
              allCandidates.push(...items);
            } catch (err) {
              failedProviders.push({
                provider: 'Semantic Scholar',
                reason: err instanceof Error ? err.message : 'Optional provider unavailable',
              });
            }
          })(),
        ]
      : []),
  ]);

  // Deduplicate & assess academic evidence quality BEFORE making any Gemini Google Search calls
  const prePatentCandidates = deduplicateCandidates(allCandidates);
  let assessment = assessResearchEvidenceQuality(prePatentCandidates, activeQueries, objective);

  // Drop clearly off-domain / irrelevant noise while keeping patent/non-noise candidates
  const keptIds = new Set(assessment.relevantCandidates.map((c) => c.candidateId));
  const filteredCandidates = prePatentCandidates.filter(
    (c) => keptIds.has(c.candidateId) || c.type === 'patent'
  );

  // Conditional Gemini Google Search: 0 calls if evidence is adequate; max 1 call first,
  // 2nd call ONLY if evidence remains inadequate after the 1st call.
  if (!assessment.sufficient) {
    onProgress?.('Academic evidence incomplete — searching standards, courses, books & baseline products...');
    for (const gq of activeQueries.slice(0, 2)) {
      try {
        usedModelCalls += 1;
        const grounded = await searchViaGeminiGoogleSearch(ai, gq);
        filteredCandidates.push(...grounded);
        assessment = assessResearchEvidenceQuality(filteredCandidates, activeQueries, objective);
        if (assessment.sufficient) break;
      } catch (err) {
        failedProviders.push({
          provider: 'Gemini Google Search',
          reason: err instanceof Error ? err.message : 'Search grounding failed',
        });
        break;
      }
    }
  } else {
    onProgress?.('Academic evidence sufficient — skipping redundant web search grounding.');
  }

  // Deterministic patent search links for top 2 queries (no scraping)
  for (const pq of activeQueries.slice(0, 2)) {
    const pLinks = buildPatentSearchLinks([pq]).map((p) => ({
      ...p,
      candidateId: `${p.candidateId}_${pq.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 14)}`,
    }));
    filteredCandidates.push(...pLinks);
  }

  const deduped = deduplicateCandidates(filteredCandidates);

  // Enrich top DOI candidates with Unpaywall legal OA PDF links
  if (process.env.UNPAYWALL_EMAIL?.trim()) {
    onProgress?.('Checking Unpaywall for legal free PDF links...');
    const withDoi = deduped.filter((c) => c.doi && !c.pdfUrl).slice(0, 6);
    await Promise.all(
      withDoi.map(async (c) => {
        const oaPdf = await lookupUnpaywallPdf(c.doi);
        if (oaPdf) {
          c.pdfUrl = oaPdf;
        }
      })
    );
  } else {
    failedProviders.push({
      provider: 'Unpaywall',
      reason: 'UNPAYWALL_EMAIL not set in server secrets (skipped legal OA PDF lookup).',
    });
  }

  return { candidates: deduped, failedProviders, usedModelCalls, qualityAssessment: assessment };
}
