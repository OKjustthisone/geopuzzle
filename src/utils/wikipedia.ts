import type { PuzzlePieceData } from '../types/puzzle';

export interface CountryWikiInfo {
  pieceId: string;
  title: string;
  description?: string;
  paragraphs: string[];
  thumbnailUrl?: string;
  pageUrl: string;
  sourceLang: 'zh' | 'en';
}

/**
 * Curated Chinese Wikipedia article titles for countries whose short Chinese name
 * maps to a disambiguation page or broad historical/cultural article instead of the country.
 */
const WIKI_TITLE_OVERRIDES: Record<string, string> = {
  中国: '中华人民共和国',
  朝鲜: '朝鲜民主主义人民共和国',
  巴勒斯坦: '巴勒斯坦国',
  中非: '中非共和国',
};

const CACHE_PREFIX = 'geo-puzzle-wiki-v1:';
const memoryCache = new Map<string, CountryWikiInfo>();

function readCached(pieceId: string): CountryWikiInfo | null {
  const mem = memoryCache.get(pieceId);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + pieceId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CountryWikiInfo;
    if (parsed && Array.isArray(parsed.paragraphs) && parsed.paragraphs.length > 0) {
      memoryCache.set(pieceId, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeCached(info: CountryWikiInfo): void {
  memoryCache.set(info.pieceId, info);
  try {
    sessionStorage.setItem(CACHE_PREFIX + info.pieceId, JSON.stringify(info));
  } catch {
    // Ignore storage quota errors
  }
}

interface MediaWikiQueryPage {
  pageid?: number;
  missing?: string;
  title?: string;
  extract?: string;
  description?: string;
  fullurl?: string;
  thumbnail?: {
    source?: string;
  };
}

interface MediaWikiQueryResponse {
  query?: {
    pages?: Record<string, MediaWikiQueryPage>;
  };
}

interface RestSummaryResponse {
  title?: string;
  description?: string;
  extract?: string;
  thumbnail?: {
    source?: string;
  };
  content_urls?: {
    desktop?: {
      page?: string;
    };
  };
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

async function fetchViaActionApi(
  lang: 'zh' | 'en',
  title: string,
  pieceId: string,
  signal?: AbortSignal,
): Promise<CountryWikiInfo | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    redirects: '1',
    converttitles: '1',
    prop: 'extracts|pageimages|info|description',
    exintro: '1',
    explaintext: '1',
    pithumbsize: '640',
    inprop: 'url',
    titles: title,
  });
  if (lang === 'zh') {
    params.set('variant', 'zh-cn');
  }

  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error('Wikipedia API rate-limited or non-JSON response');
  }

  const data = (await res.json()) as MediaWikiQueryResponse;
  const pages = data.query?.pages ? Object.values(data.query.pages) : [];
  const page = pages[0];
  if (!page || page.missing !== undefined || !page.extract) {
    return null;
  }

  const paragraphs = splitParagraphs(page.extract);
  if (paragraphs.length === 0) return null;

  return {
    pieceId,
    title: page.title ?? title,
    description: page.description,
    paragraphs,
    thumbnailUrl: page.thumbnail?.source,
    pageUrl:
      page.fullurl ??
      `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title ?? title)}`,
    sourceLang: lang,
  };
}

async function fetchViaRestSummary(
  lang: 'zh' | 'en',
  title: string,
  pieceId: string,
  signal?: AbortSignal,
): Promise<CountryWikiInfo | null> {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return null;

  const data = (await res.json()) as RestSummaryResponse;
  if (!data.extract) return null;

  const paragraphs = splitParagraphs(data.extract);
  if (paragraphs.length === 0) return null;

  return {
    pieceId,
    title: data.title ?? title,
    description: data.description,
    paragraphs,
    thumbnailUrl: data.thumbnail?.source,
    pageUrl:
      data.content_urls?.desktop?.page ??
      `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(data.title ?? title)}`,
    sourceLang: lang,
  };
}

export function getWikipediaFallbackUrl(piece: PuzzlePieceData): string {
  const title = WIKI_TITLE_OVERRIDES[piece.nameZh] ?? piece.nameZh;
  return `https://zh.wikipedia.org/wiki/${encodeURIComponent(title)}`;
}

export async function fetchCountryWikipedia(
  piece: PuzzlePieceData,
  signal?: AbortSignal,
): Promise<CountryWikiInfo> {
  const cached = readCached(piece.id);
  if (cached) return cached;

  const zhTitle = WIKI_TITLE_OVERRIDES[piece.nameZh] ?? piece.nameZh;

  // 1. Primary: Chinese Wikipedia MediaWiki Action API (Simplified Chinese via variant=zh-cn)
  try {
    const zhInfo = await fetchViaActionApi('zh', zhTitle, piece.id, signal);
    if (zhInfo) {
      writeCached(zhInfo);
      return zhInfo;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  // 2. Fallback: Chinese Wikipedia Edge-Cached REST Summary API
  try {
    const restZh = await fetchViaRestSummary('zh', zhTitle, piece.id, signal);
    if (restZh) {
      writeCached(restZh);
      return restZh;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  // 3. Final fallback: English Wikipedia REST Summary API
  const restEn = await fetchViaRestSummary('en', piece.nameEn, piece.id, signal);
  if (restEn) {
    writeCached(restEn);
    return restEn;
  }

  throw new Error('暂时无法从维基百科获取该地区的介绍内容，请检查网络或稍后重试。');
}
