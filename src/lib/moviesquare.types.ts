import type {
  BoxOfficeResult,
  DoubanItem,
  DoubanResult,
  MovieSquareItem,
  MovieSquareResult,
} from './types';

export const MOVIESQUARE_MIN_YEAR = 2011;
export const MOVIESQUARE_MAX_YEAR = 2026;

export const BOX_OFFICE_SOURCE_KEYS = ['douban', 'global'] as const;
export type BoxOfficeSourceKey = (typeof BOX_OFFICE_SOURCE_KEYS)[number];

export const MOVIESQUARE_YEARS: string[] = [
  ...BOX_OFFICE_SOURCE_KEYS,
  'all',
  ...Array.from(
    { length: MOVIESQUARE_MAX_YEAR - MOVIESQUARE_MIN_YEAR + 1 },
    (_, index) => String(MOVIESQUARE_MAX_YEAR - index)
  ),
];

export const HOT_SECTION_CONFIGS = [
  {
    key: 'nowplaying',
    title: '影院热映',
    type: 'movie',
    typeLabel: '电影',
  },
  {
    key: 'hotMovies',
    title: '豆瓣热门',
    type: 'movie',
    typeLabel: '电影',
  },
  {
    key: 'hotTvShows',
    title: '热播新剧',
    type: 'tv',
    typeLabel: '剧集',
  },
  {
    key: 'hotVarietyShows',
    title: '热播综艺',
    type: 'tv',
    typeLabel: '综艺',
  },
] as const;

export type HotSectionKey = (typeof HOT_SECTION_CONFIGS)[number]['key'];
export type MoviesquareTab = 'boxoffice' | 'hot' | 'records';

export type MovieSquareCacheKey =
  | `boxoffice:${string}`
  | `hot:${HotSectionKey}`;

export interface MovieSquareDisplayItem extends MovieSquareItem {
  doubanId?: string;
  genre?: string;
  originalTitle?: string;
  rate?: string;
  sourceLabel?: string;
  typeLabel?: string;
}

export interface MovieSquareDisplayResult
  extends Omit<MovieSquareResult, 'list'> {
  list: MovieSquareDisplayItem[];
}

export interface MovieSquareCachedRecord<T = unknown> {
  cacheKey: MovieSquareCacheKey;
  data: T;
  dataDate: string; // 北京时间 YYYY-MM-DD
  updatedAt: number; // Unix timestamp (ms)
}

export interface MovieSquareInitialData {
  today: string;
  initialTab: MoviesquareTab;
  initialYear: string;
  initialHotSection: HotSectionKey;
  boxOfficeEntry: MovieSquareCachedRecord<MovieSquareDisplayResult> | null;
  hotEntries: Partial<
    Record<HotSectionKey, MovieSquareCachedRecord<DoubanItem[]>>
  >;
}

export function getBoxOfficeCacheKey(year: string): MovieSquareCacheKey {
  return `boxoffice:${year}`;
}

export function getHotSectionCacheKey(key: HotSectionKey): MovieSquareCacheKey {
  return `hot:${key}`;
}

/**
 * 获取当前北京时间日期字符串（YYYY-MM-DD），避免 Edge/Safari 时区差异
 */
export function getBeijingDateString(nowMs = Date.now()): string {
  const beijing = new Date(nowMs + 8 * 60 * 60 * 1000);
  const year = beijing.getUTCFullYear();
  const month = String(beijing.getUTCMonth() + 1).padStart(2, '0');
  const day = String(beijing.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatGrossWanToYi(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  if (value >= 10000) {
    return `${(value / 10000).toFixed(2)}亿`;
  }

  return `${value.toFixed(2)}万`;
}

export function normalizeDoubanTop250ToDisplay(
  result: DoubanResult
): MovieSquareDisplayResult {
  return {
    code: 200,
    message: '获取成功',
    selectedYear: 'douban',
    yearLabel: '豆瓣电影 Top250',
    updateTime: '',
    totalGrossText: '',
    list: (result.list || []).map((item, index) => ({
      rank: index + 1,
      title: item.title,
      year: item.year || '',
      releaseDate: '',
      grossWan: 0,
      grossText: item.rate || '-',
      movieId: item.id || '',
      detailUrl: item.id
        ? `https://movie.douban.com/subject/${encodeURIComponent(item.id)}/`
        : '',
      doubanId: item.id || undefined,
      rate: item.rate || undefined,
      sourceLabel: '豆瓣',
      typeLabel: '电影',
    })),
  };
}

export function normalizeGlobalBoxOfficeToDisplay(
  result: BoxOfficeResult
): MovieSquareDisplayResult {
  return {
    code: 200,
    message: '获取成功',
    selectedYear: 'global',
    yearLabel: result.yearLabel || '全球电影票房排行榜',
    updateTime: result.updateTime || '',
    totalGrossText: '',
    list: (result.list || []).map((item) => ({
      rank: item.rank,
      title: item.title,
      originalTitle: item.originalTitle,
      year: item.year || '',
      releaseDate: item.year || '',
      grossWan: item.grossWan,
      grossText: formatGrossWanToYi(item.grossWan),
      movieId: item.movieId || item.detailUrl || item.title,
      detailUrl: item.detailUrl || '',
      genre: item.genre,
      sourceLabel: '全球票房',
      typeLabel: item.genre || '-',
    })),
  };
}

export function normalizeMaoyanToDisplay(
  result: MovieSquareResult,
  selectedYear: string
): MovieSquareDisplayResult {
  return {
    ...result,
    selectedYear,
    yearLabel: selectedYear === 'all' ? '中国电影票房总榜' : result.yearLabel,
  };
}
