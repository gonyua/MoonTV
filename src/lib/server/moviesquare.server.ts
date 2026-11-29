import {
  getBeijingDateString,
  getBoxOfficeCacheKey,
  getHotSectionCacheKey,
  HOT_SECTION_CONFIGS,
  HotSectionKey,
  MOVIESQUARE_MAX_YEAR,
  MOVIESQUARE_MIN_YEAR,
  MOVIESQUARE_YEARS,
  MovieSquareCachedRecord,
  MovieSquareCacheKey,
  MovieSquareDisplayResult,
  normalizeDoubanTop250ToDisplay,
  normalizeGlobalBoxOfficeToDisplay,
  normalizeMaoyanToDisplay,
} from '@/lib/moviesquare.types';
import type {
  BoxOfficeItem,
  BoxOfficeResult,
  DoubanItem,
  DoubanResult,
  MovieSquareItem,
  MovieSquareResult,
} from '@/lib/types';

interface D1Database {
  prepare(sql: string): D1PreparedStatement;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  error?: string;
}

interface CacheRow {
  cache_key: string;
  data: string;
  data_date: string;
  updated_at: number;
}

const MOVIE_SQUARE_URL = 'https://piaofang.maoyan.com/rankings/year';
const GLOBAL_BOX_OFFICE_URL = 'http://www.piaofang.biz/';
const USD_TO_CNY_RATE = 7;
const NOW_PLAYING_URL = 'https://movie.douban.com/cinema/nowplaying/hangzhou/';
const FETCH_TIMEOUT_MS = 10000;

export const MOVIESQUARE_REFRESH_GROUPS = {
  core: [
    'boxoffice:2026',
    'boxoffice:all',
    'boxoffice:global',
    'boxoffice:douban',
  ] as MovieSquareCacheKey[],
  hot: [
    'hot:nowplaying',
    'hot:hotMovies',
    'hot:hotTvShows',
    'hot:hotVarietyShows',
  ] as MovieSquareCacheKey[],
  years_recent: [
    'boxoffice:2025',
    'boxoffice:2024',
    'boxoffice:2023',
    'boxoffice:2022',
    'boxoffice:2021',
  ] as MovieSquareCacheKey[],
  years_mid: [
    'boxoffice:2020',
    'boxoffice:2019',
    'boxoffice:2018',
    'boxoffice:2017',
    'boxoffice:2016',
  ] as MovieSquareCacheKey[],
  years_old: [
    'boxoffice:2015',
    'boxoffice:2014',
    'boxoffice:2013',
    'boxoffice:2012',
    'boxoffice:2011',
  ] as MovieSquareCacheKey[],
} as const;

export type MoviesquareRefreshGroup = keyof typeof MOVIESQUARE_REFRESH_GROUPS;

export const ALL_MOVIESQUARE_CACHE_KEYS: MovieSquareCacheKey[] = [
  ...MOVIESQUARE_REFRESH_GROUPS.core,
  ...MOVIESQUARE_REFRESH_GROUPS.hot,
  ...MOVIESQUARE_REFRESH_GROUPS.years_recent,
  ...MOVIESQUARE_REFRESH_GROUPS.years_mid,
  ...MOVIESQUARE_REFRESH_GROUPS.years_old,
];

const VALID_CACHE_KEY_SET = new Set<string>(ALL_MOVIESQUARE_CACHE_KEYS);

export function isValidMoviesquareCacheKey(
  value: string
): value is MovieSquareCacheKey {
  return VALID_CACHE_KEY_SET.has(value);
}

let tableReady = false;

function getD1DatabaseOrNull(): D1Database | null {
  const env = process.env as Record<string, unknown>;
  const db = env.DB as D1Database | undefined;
  return db && typeof db.prepare === 'function' ? db : null;
}

async function ensureCacheTable(db: D1Database): Promise<void> {
  if (tableReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS moviesquare_cache (
        cache_key TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        data_date TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    )
    .run();
  tableReady = true;
}

function parseCacheRow<T>(row: CacheRow | null): MovieSquareCachedRecord<T> | null {
  if (!row || !row.data) return null;
  if (!isValidMoviesquareCacheKey(row.cache_key)) return null;
  try {
    const parsed = JSON.parse(row.data) as T;
    return {
      cacheKey: row.cache_key,
      data: parsed,
      dataDate: row.data_date,
      updatedAt: Number(row.updated_at) || 0,
    };
  } catch {
    return null;
  }
}

export async function readMoviesquareCache<T = unknown>(
  cacheKey: MovieSquareCacheKey
): Promise<MovieSquareCachedRecord<T> | null> {
  const db = getD1DatabaseOrNull();
  if (!db) return null;

  try {
    await ensureCacheTable(db);
    const row = await db
      .prepare(
        'SELECT cache_key, data, data_date, updated_at FROM moviesquare_cache WHERE cache_key = ?'
      )
      .bind(cacheKey)
      .first<CacheRow>();
    return parseCacheRow<T>(row);
  } catch {
    tableReady = false;
    return null;
  }
}

export async function readMoviesquareCaches<T = unknown>(
  cacheKeys: MovieSquareCacheKey[]
): Promise<Map<MovieSquareCacheKey, MovieSquareCachedRecord<T>>> {
  const result = new Map<MovieSquareCacheKey, MovieSquareCachedRecord<T>>();
  if (!cacheKeys.length) return result;

  const db = getD1DatabaseOrNull();
  if (!db) return result;

  try {
    await ensureCacheTable(db);
    const placeholders = cacheKeys.map(() => '?').join(', ');
    const query = await db
      .prepare(
        `SELECT cache_key, data, data_date, updated_at FROM moviesquare_cache WHERE cache_key IN (${placeholders})`
      )
      .bind(...cacheKeys)
      .all<CacheRow>();

    for (const row of query.results || []) {
      const parsed = parseCacheRow<T>(row);
      if (parsed) {
        result.set(parsed.cacheKey, parsed);
      }
    }
  } catch {
    tableReady = false;
  }

  return result;
}

export async function writeMoviesquareCache<T>(
  cacheKey: MovieSquareCacheKey,
  data: T,
  dataDate = getBeijingDateString()
): Promise<MovieSquareCachedRecord<T>> {
  const updatedAt = Date.now();
  const record: MovieSquareCachedRecord<T> = {
    cacheKey,
    data,
    dataDate,
    updatedAt,
  };

  const db = getD1DatabaseOrNull();
  if (!db) return record;

  try {
    await ensureCacheTable(db);
    await db
      .prepare(
        `INSERT OR REPLACE INTO moviesquare_cache (cache_key, data, data_date, updated_at)
         VALUES (?, ?, ?, ?)`
      )
      .bind(cacheKey, JSON.stringify(data), dataDate, updatedAt)
      .run();
  } catch {
    tableReady = false;
  }

  return record;
}

// ============================================================================
// Upstream Fetchers & Parsers
// ============================================================================

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, ''));
}

function formatGrossText(grossWan: number): string {
  if (!Number.isFinite(grossWan) || grossWan <= 0) {
    return '-';
  }

  if (grossWan >= 10000) {
    return `${(grossWan / 10000).toFixed(2)}亿`;
  }

  return `${grossWan.toFixed(2)}万`;
}

function formatTotalGrossText(totalGrossWan: number): string {
  if (!Number.isFinite(totalGrossWan) || totalGrossWan <= 0) {
    return '';
  }

  if (totalGrossWan >= 10000) {
    return `总票房${Math.round(totalGrossWan / 10000)}亿`;
  }

  return `总票房${Math.round(totalGrossWan)}万`;
}

function parseUpdateSummary(rawUpdateTime: string) {
  const normalized = rawUpdateTime.replace(/[()（）]/g, '').trim();
  const dateMatch = normalized.match(/截至\s*(\d{1,2})月(\d{1,2})日/);
  const grossMatch = normalized.match(/总票房\s*([\d.]+)\s*亿/);

  return {
    updateTime: dateMatch
      ? `${dateMatch[1].padStart(2, '0')}.${dateMatch[2].padStart(2, '0')}`
      : '',
    totalGrossText: grossMatch ? `总票房 ${grossMatch[1]}亿` : '',
  };
}

export function getValidMaoyanYear(year: string | null): string | null | undefined {
  if (!year) return null;

  if (!/^\d{4}$/.test(year)) {
    return undefined;
  }

  const numericYear = Number.parseInt(year, 10);
  if (numericYear < MOVIESQUARE_MIN_YEAR || numericYear > MOVIESQUARE_MAX_YEAR) {
    return undefined;
  }

  return year;
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers,
    });
    clearTimeout(timeoutId);
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

export async function fetchMaoyanBoxOffice(
  year: string | null
): Promise<MovieSquareResult> {
  let target = MOVIE_SQUARE_URL;
  if (year) {
    const url = new URL(MOVIE_SQUARE_URL);
    url.searchParams.set('year', year);
    target = url.toString();
  }

  const response = await fetchWithTimeout(target, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    Referer: 'https://piaofang.maoyan.com/',
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  });
  const html = await response.text();
  const selectedYear = year ?? 'all';

  const list: MovieSquareItem[] = [];
  const yearBoxMatch = html.match(/<span id="year-box">([^<]*)<\/span>/);
  const rawYearLabel = yearBoxMatch ? stripTags(yearBoxMatch[1]) : '';

  const updateTimeMatch = html.match(/<span id="update-time">([^<]*)<\/span>/);
  const rawUpdateTime = updateTimeMatch ? stripTags(updateTimeMatch[1]) : '';
  const updateSummary = parseUpdateSummary(rawUpdateTime);

  const rowPattern = /<ul class="row"([^>]*)>([\s\S]*?)<\/ul>/g;
  let match: RegExpExecArray | null;

  while ((match = rowPattern.exec(html)) !== null) {
    const attrs = match[1] || '';
    const content = match[2] || '';

    const rankMatch = content.match(/<li class="col0">([\s\S]*?)<\/li>/);
    const titleBlockMatch = content.match(
      /<li class="col1">\s*([\s\S]*?)<\/li>/
    );
    const grossWanMatch = content.match(/<li class="col2 tr">([\s\S]*?)<\/li>/);
    const avgPriceMatch = content.match(/<li class="col3 tr">([\s\S]*?)<\/li>/);
    const avgPeopleMatch = content.match(
      /<li class="col4 tr">([\s\S]*?)<\/li>/
    );

    if (!rankMatch || !titleBlockMatch || !grossWanMatch) {
      continue;
    }

    const titleBlock = titleBlockMatch[1];
    const titleMatch = titleBlock.match(
      /<p class="first-line">([\s\S]*?)<\/p>/
    );
    const secondMatch = titleBlock.match(
      /<p class="second-line">([\s\S]*?)<\/p>/
    );

    if (!titleMatch || !secondMatch) {
      continue;
    }

    const rank = Number.parseInt(stripTags(rankMatch[1]), 10);
    const title = stripTags(titleMatch[1]);
    const secondText = stripTags(secondMatch[1]);
    const dateMatch = secondText.match(/(\d{4}-\d{2}-\d{2})/);
    const releaseDate = dateMatch ? dateMatch[1] : secondText;

    if (!Number.isFinite(rank) || !title) {
      continue;
    }

    const grossWanStr = stripTags(grossWanMatch[1]).replace(/,/g, '').trim();
    const grossWan = grossWanStr ? Number.parseFloat(grossWanStr) : 0;

    const avgPriceStr = avgPriceMatch ? stripTags(avgPriceMatch[1]) : '';
    const avgPrice = avgPriceStr ? Number.parseFloat(avgPriceStr) : undefined;

    const avgPeopleStr = avgPeopleMatch ? stripTags(avgPeopleMatch[1]) : '';
    const avgPeoplePerShow = avgPeopleStr
      ? Number.parseFloat(avgPeopleStr)
      : undefined;

    const hrefMatch = attrs.match(/href:'([^']+)'/);
    const moviePath = hrefMatch ? hrefMatch[1] : '';
    const detailUrl = moviePath
      ? `https://piaofang.maoyan.com${moviePath}`
      : '';

    const idMatch = moviePath.match(/\/movie\/(\d+)/);
    const movieId = idMatch ? idMatch[1] : '';
    const parsedYear =
      releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(releaseDate)
        ? releaseDate.slice(0, 4)
        : undefined;

    list.push({
      rank,
      title,
      releaseDate,
      grossWan,
      grossText: formatGrossText(grossWan),
      avgPrice,
      avgPeoplePerShow,
      movieId,
      detailUrl,
      year: parsedYear,
    });
  }

  const totalGrossWan = list.reduce((sum, item) => sum + item.grossWan, 0);
  const fallbackYearLabel =
    selectedYear === 'all' ? '电影票房总榜' : `${selectedYear}年电影票房总榜`;

  return {
    code: 200,
    message: '获取成功',
    selectedYear,
    yearLabel: rawYearLabel || fallbackYearLabel,
    updateTime: updateSummary.updateTime,
    totalGrossText:
      updateSummary.totalGrossText || formatTotalGrossText(totalGrossWan),
    list,
  };
}

async function fetchGlobalBoxOffice(): Promise<BoxOfficeResult> {
  const response = await fetchWithTimeout(GLOBAL_BOX_OFFICE_URL, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    Referer: 'http://www.piaofang.biz/',
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  });

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const headLength = Math.min(bytes.length, 4096);
  let head = '';
  for (let i = 0; i < headLength; i++) {
    head += String.fromCharCode(bytes[i]);
  }

  let charset = '';
  const metaMatch = head.match(/charset\s*=\s*([a-zA-Z0-9_-]+)/i);
  if (metaMatch && metaMatch[1]) {
    charset = metaMatch[1].toLowerCase();
  } else {
    const contentType = response.headers.get('content-type') || '';
    const headerMatch = contentType.match(/charset\s*=\s*([a-zA-Z0-9_-]+)/i);
    if (headerMatch && headerMatch[1]) {
      charset = headerMatch[1].toLowerCase();
    }
  }

  let encoding = 'utf-8';
  if (charset.startsWith('gb')) {
    encoding = 'gbk';
  }

  let html: string;
  try {
    html = new TextDecoder(encoding).decode(buffer);
  } catch {
    html = new TextDecoder().decode(buffer);
  }

  const results: BoxOfficeItem[] = [];
  const rowPattern =
    /<td class="num">([\s\S]*?)<\/td>\s*<td class="title">([\s\S]*?)<\/td>\s*<td class="year">([\s\S]*?)<\/td>\s*<td class="type">([\s\S]*?)<\/td>\s*<td class="daoyan">([\s\S]*?)<\/td>\s*<td class="piaofang">([\s\S]*?)<\/td>/g;

  let match: RegExpExecArray | null;
  while ((match = rowPattern.exec(html)) !== null) {
    const numCell = match[1];
    const titleCell = match[2];
    const yearCell = match[3];
    const typeCell = match[4];
    const directorCell = match[5];
    const grossCell = match[6];

    const rankMatch = numCell.match(/(\d+)/);
    if (!rankMatch) continue;
    const rank = Number.parseInt(rankMatch[1], 10);

    const linkMatch = titleCell.match(
      /<a[^>]+href="([^"]+)"[^>]*>([^<]+)<\/a>/
    );
    if (!linkMatch) continue;

    const detailPath = linkMatch[1];
    const titleCn = linkMatch[2].trim();
    const enMatch = titleCell.match(/<span>([^<]*)<\/span>/);
    const titleEn = enMatch ? enMatch[1].trim() : '';

    const year = yearCell.replace(/<[^>]+>/g, '').trim();
    const genre = typeCell.replace(/<[^>]+>/g, '').trim();
    const director = directorCell.replace(/<[^>]+>/g, '').trim();

    const grossMatch = grossCell.match(/<span>([^<]*)<\/span>\s*\$/);
    const grossNumberString = grossMatch
      ? grossMatch[1].replace(/,/g, '').trim()
      : '';
    const grossUsd = grossNumberString
      ? Number.parseInt(grossNumberString, 10)
      : 0;

    const grossWanRaw = grossUsd ? (grossUsd * USD_TO_CNY_RATE) / 10000 : 0;
    const grossWan = Number.isFinite(grossWanRaw)
      ? Number.parseFloat(grossWanRaw.toFixed(2))
      : 0;
    const detailUrl = detailPath.startsWith('http')
      ? detailPath
      : `http://www.piaofang.biz${detailPath}`;

    results.push({
      rank,
      title: titleCn,
      originalTitle: titleEn || undefined,
      year,
      genre,
      director,
      region: 'global',
      grossWan,
      grossWanText: `${grossWan.toFixed(2)}万元`,
      detailUrl,
      currency: 'CNY',
    });
  }

  return {
    code: 200,
    message: '获取成功',
    yearLabel: '全球电影票房排行榜',
    updateTime: '',
    list: results,
  };
}

async function fetchDoubanTop250(): Promise<DoubanResult> {
  const response = await fetchWithTimeout(
    'https://movie.douban.com/top250?start=0&filter=',
    {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
      Referer: 'https://movie.douban.com/',
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    }
  );
  const html = await response.text();
  const moviePattern =
    /<div class="item">[\s\S]*?<a[^>]+href="https?:\/\/movie\.douban\.com\/subject\/(\d+)\/"[\s\S]*?<img[^>]+alt="([^"]+)"[^>]*src="([^"]+)"[\s\S]*?<span class="rating_num"[^>]*>([^<]*)<\/span>[\s\S]*?<\/div>/g;
  const movies: DoubanItem[] = [];
  let match: RegExpExecArray | null;

  while ((match = moviePattern.exec(html)) !== null) {
    movies.push({
      id: match[1],
      title: match[2],
      poster: match[3].replace(/^http:/, 'https:'),
      rate: match[4] || '',
      year: '',
    });
  }

  return {
    code: 200,
    message: '获取成功',
    list: movies,
  };
}

async function fetchDoubanNowPlaying(): Promise<DoubanItem[]> {
  const response = await fetchWithTimeout(NOW_PLAYING_URL, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    Referer: 'https://movie.douban.com/',
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  });
  const html = await response.text();
  const list: DoubanItem[] = [];
  const itemPattern =
    /<li([^>]*class="[^"]*\blist-item\b[^"]*"[^>]*)>([\s\S]*?)<\/li>/gi;

  const getAttr = (attrs: string, name: string): string => {
    const regex = new RegExp(`${name}="([^"]*)"`, 'i');
    const found = attrs.match(regex);
    return found ? found[1] : '';
  };

  let match: RegExpExecArray | null;
  while ((match = itemPattern.exec(html)) !== null) {
    const attrs = match[1] || '';
    const inner = match[2] || '';
    if (getAttr(attrs, 'data-category').toLowerCase() !== 'nowplaying') {
      continue;
    }

    const id = getAttr(attrs, 'data-subject') || getAttr(attrs, 'id');
    const title = getAttr(attrs, 'data-title') || '';
    const rate = getAttr(attrs, 'data-score') || '';
    const year = getAttr(attrs, 'data-release') || '';

    const imgMatch = inner.match(/<img[^>]+(?:data-src|src)="([^"]+)"[^>]*>/i);
    let poster = imgMatch ? imgMatch[1] : '';
    if (poster.startsWith('//')) {
      poster = `https:${poster}`;
    }
    poster = poster.replace(/^http:/, 'https:');

    if (!id || !title || !poster) continue;

    list.push({ id, title, poster, rate, year });
  }

  return list;
}

interface DoubanCategoryApiResponse {
  items: Array<{
    id: string;
    title: string;
    card_subtitle: string;
    pic: {
      large: string;
      normal: string;
    };
    rating: {
      value: number;
    };
  }>;
}

async function fetchDoubanHotCategory(
  kind: 'movie' | 'tv',
  category: string,
  type: string
): Promise<DoubanItem[]> {
  const target = `https://m.douban.com/rexxar/api/v2/subject/recent_hot/${kind}?start=0&limit=100&category=${encodeURIComponent(
    category
  )}&type=${encodeURIComponent(type)}`;

  const response = await fetchWithTimeout(target, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    Referer: 'https://movie.douban.com/',
    Accept: 'application/json, text/plain, */*',
    Origin: 'https://movie.douban.com',
  });

  const payload = (await response.json()) as DoubanCategoryApiResponse;
  return (payload.items || []).map((item) => ({
    id: item.id,
    title: item.title,
    poster: item.pic?.normal || item.pic?.large || '',
    rate: item.rating?.value ? item.rating.value.toFixed(1) : '',
    year: item.card_subtitle?.match(/(\d{4})/)?.[1] || '',
  }));
}

// ============================================================================
// Unified Key Fetch + D1 Read/Refresh Orchestration
// ============================================================================

export async function fetchUpstreamByCacheKey(
  cacheKey: MovieSquareCacheKey
): Promise<MovieSquareDisplayResult | DoubanItem[]> {
  if (cacheKey.startsWith('boxoffice:')) {
    const year = cacheKey.slice('boxoffice:'.length);
    if (year === 'douban') {
      const top250 = await fetchDoubanTop250();
      return normalizeDoubanTop250ToDisplay(top250);
    }
    if (year === 'global') {
      const globalResult = await fetchGlobalBoxOffice();
      return normalizeGlobalBoxOfficeToDisplay(globalResult);
    }
    if (year === 'all') {
      const maoyanAll = await fetchMaoyanBoxOffice(null);
      return normalizeMaoyanToDisplay(maoyanAll, 'all');
    }
    const validYear = getValidMaoyanYear(year);
    if (!validYear) {
      throw new Error(`Invalid boxoffice year: ${year}`);
    }
    const maoyanYear = await fetchMaoyanBoxOffice(validYear);
    return normalizeMaoyanToDisplay(maoyanYear, validYear);
  }

  switch (cacheKey) {
    case 'hot:nowplaying':
      return fetchDoubanNowPlaying();
    case 'hot:hotMovies':
      return fetchDoubanHotCategory('movie', '热门', '全部');
    case 'hot:hotTvShows':
      return fetchDoubanHotCategory('tv', 'tv', 'tv');
    case 'hot:hotVarietyShows':
      return fetchDoubanHotCategory('tv', 'show', 'show');
    default:
      throw new Error(`Unsupported cache key: ${cacheKey}`);
  }
}

function getItemCount(payload: MovieSquareDisplayResult | DoubanItem[]): number {
  return Array.isArray(payload) ? payload.length : payload.list.length;
}

export interface RefreshKeyOutcome {
  key: MovieSquareCacheKey;
  ok: boolean;
  count: number;
  dataDate?: string;
  error?: string;
}

export async function refreshMoviesquareKey(
  cacheKey: MovieSquareCacheKey,
  dataDate = getBeijingDateString()
): Promise<RefreshKeyOutcome> {
  try {
    const data = await fetchUpstreamByCacheKey(cacheKey);
    const count = getItemCount(data);
    if (count === 0) {
      return {
        key: cacheKey,
        ok: false,
        count: 0,
        error: '上游返回空列表，已保留旧缓存',
      };
    }

    await writeMoviesquareCache(cacheKey, data, dataDate);
    return {
      key: cacheKey,
      ok: true,
      count,
      dataDate,
    };
  } catch (error) {
    return {
      key: cacheKey,
      ok: false,
      count: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function refreshMoviesquareKeys(
  cacheKeys: MovieSquareCacheKey[],
  concurrency = 4
): Promise<RefreshKeyOutcome[]> {
  const dataDate = getBeijingDateString();
  const outcomes: RefreshKeyOutcome[] = [];

  for (let i = 0; i < cacheKeys.length; i += concurrency) {
    const batch = cacheKeys.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map((key) => refreshMoviesquareKey(key, dataDate))
    );
    outcomes.push(...batchResults);
  }

  return outcomes;
}

export interface ResolvedCacheEntry<T> {
  entry: MovieSquareCachedRecord<T> | null;
  source: 'd1' | 'live' | 'empty';
}

/**
 * 读取指定 key 的数据：
 * - 默认优先直接返回 D1 缓存（即使非今日也先秒出，由前端决定是否静默刷新）
 * - 若 forceRefresh=true 或 D1 无记录，则实时抓取并回填 D1（抓取失败时保留旧缓存）
 */
export async function getMoviesquareDataByKey<
  T = MovieSquareDisplayResult | DoubanItem[]
>(
  cacheKey: MovieSquareCacheKey,
  options?: { forceRefresh?: boolean; fallbackLiveIfMissing?: boolean }
): Promise<ResolvedCacheEntry<T>> {
  const forceRefresh = options?.forceRefresh ?? false;
  const fallbackLiveIfMissing = options?.fallbackLiveIfMissing ?? true;

  const cached = await readMoviesquareCache<T>(cacheKey);
  if (cached && !forceRefresh) {
    return { entry: cached, source: 'd1' };
  }

  if (!fallbackLiveIfMissing && !forceRefresh) {
    return { entry: cached, source: cached ? 'd1' : 'empty' };
  }

  try {
    const freshData = (await fetchUpstreamByCacheKey(cacheKey)) as T;
    const count = getItemCount(
      freshData as MovieSquareDisplayResult | DoubanItem[]
    );
    if (count > 0) {
      const written = await writeMoviesquareCache<T>(cacheKey, freshData);
      return { entry: written, source: 'live' };
    }
  } catch {
    // 抓取失败时回退旧缓存
  }

  return { entry: cached, source: cached ? 'd1' : 'empty' };
}

/**
 * 供 /moviesquare SSR 首屏一次性读取初始数据
 */
export async function loadInitialMoviesquareData(params: {
  tab: 'boxoffice' | 'hot' | 'records';
  year: string;
}): Promise<{
  today: string;
  boxOfficeEntry: MovieSquareCachedRecord<MovieSquareDisplayResult> | null;
  hotEntries: Partial<
    Record<HotSectionKey, MovieSquareCachedRecord<DoubanItem[]>>
  >;
}> {
  const today = getBeijingDateString();
  const safeYear = MOVIESQUARE_YEARS.includes(params.year)
    ? params.year
    : '2026';

  if (params.tab === 'hot') {
    const hotKeys = HOT_SECTION_CONFIGS.map((section) =>
      getHotSectionCacheKey(section.key)
    );
    const cachedMap = await readMoviesquareCaches<DoubanItem[]>(hotKeys);
    const hotEntries: Partial<
      Record<HotSectionKey, MovieSquareCachedRecord<DoubanItem[]>>
    > = {};

    for (const section of HOT_SECTION_CONFIGS) {
      const cacheKey = getHotSectionCacheKey(section.key);
      const entry = cachedMap.get(cacheKey);
      if (entry) {
        hotEntries[section.key] = entry;
      }
    }

    // D1 完全无热映缓存时，并发回退实时抓取一次并写库
    if (Object.keys(hotEntries).length === 0) {
      const liveResults = await Promise.all(
        HOT_SECTION_CONFIGS.map(async (section) => {
          const resolved = await getMoviesquareDataByKey<DoubanItem[]>(
            getHotSectionCacheKey(section.key),
            { fallbackLiveIfMissing: true }
          );
          return { key: section.key, entry: resolved.entry };
        })
      );
      for (const item of liveResults) {
        if (item.entry) {
          hotEntries[item.key] = item.entry;
        }
      }
    }

    return { today, boxOfficeEntry: null, hotEntries };
  }

  if (params.tab === 'records') {
    const boxKey = getBoxOfficeCacheKey(safeYear);
    const cached = await readMoviesquareCache<MovieSquareDisplayResult>(boxKey);
    return { today, boxOfficeEntry: cached, hotEntries: {} };
  }

  // 默认 boxoffice Tab：优先读 D1（极快），D1 彻底为空时才实时抓取一次并写库
  const boxKey = getBoxOfficeCacheKey(safeYear);
  const resolved = await getMoviesquareDataByKey<MovieSquareDisplayResult>(
    boxKey,
    { fallbackLiveIfMissing: true }
  );

  return {
    today,
    boxOfficeEntry: resolved.entry,
    hotEntries: {},
  };
}
