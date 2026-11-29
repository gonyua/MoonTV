import {
  getBeijingDateString,
  getBoxOfficeCacheKey,
  getHotSectionCacheKey,
  HOT_SECTION_CONFIGS,
  MOVIESQUARE_YEARS,
  MovieSquareDisplayResult,
} from '@/lib/moviesquare.types';
import {
  ALL_MOVIESQUARE_CACHE_KEYS,
  getMoviesquareDataByKey,
  isValidMoviesquareCacheKey,
  MOVIESQUARE_REFRESH_GROUPS,
  readMoviesquareCache,
  refreshMoviesquareKey,
  writeMoviesquareCache,
} from '@/lib/server/moviesquare.server';

interface MockRow {
  cache_key: string;
  data: string;
  data_date: string;
  updated_at: number;
}

function createMockD1() {
  const store = new Map<string, MockRow>();

  const db = {
    prepare(sql: string) {
      let bindings: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          bindings = values;
          return stmt;
        },
        async run() {
          if (sql.includes('INSERT OR REPLACE INTO moviesquare_cache')) {
            const [cacheKey, data, dataDate, updatedAt] = bindings as [
              string,
              string,
              string,
              number
            ];
            store.set(cacheKey, {
              cache_key: cacheKey,
              data,
              data_date: dataDate,
              updated_at: updatedAt,
            });
          }
          return { results: [], success: true };
        },
        async first<T>() {
          if (sql.includes('WHERE cache_key = ?')) {
            const key = String(bindings[0]);
            return (store.get(key) ?? null) as T | null;
          }
          return null;
        },
        async all<T>() {
          if (sql.includes('WHERE cache_key IN')) {
            const rows: MockRow[] = [];
            for (const b of bindings) {
              const row = store.get(String(b));
              if (row) rows.push(row);
            }
            return { results: rows as unknown as T[], success: true };
          }
          return { results: [] as T[], success: true };
        },
      };
      return stmt;
    },
  };

  return { db, store };
}

describe('moviesquare D1 cache service', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  const setMockD1 = (db: unknown) => {
    Object.defineProperty(process, 'env', {
      value: { ...originalEnv, DB: db },
      writable: true,
      configurable: true,
    });
  };

  beforeEach(() => {
    Object.defineProperty(process, 'env', {
      value: { ...originalEnv },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(process, 'env', {
      value: originalEnv,
      writable: true,
      configurable: true,
    });
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('computes Beijing date accurately across UTC midnight boundary', () => {
    // 2026-11-28 22:00:00 UTC === 2026-11-29 06:00:00 Beijing
    const utcMs = Date.UTC(2026, 10, 28, 22, 0, 0);
    expect(getBeijingDateString(utcMs)).toBe('2026-11-29');
  });

  it('covers every box office year/source and hot section across refresh groups', () => {
    const expectedKeys = [
      ...MOVIESQUARE_YEARS.map((year) => getBoxOfficeCacheKey(year)),
      ...HOT_SECTION_CONFIGS.map((section) =>
        getHotSectionCacheKey(section.key)
      ),
    ];

    expect(ALL_MOVIESQUARE_CACHE_KEYS).toHaveLength(expectedKeys.length);
    for (const key of expectedKeys) {
      expect(isValidMoviesquareCacheKey(key)).toBe(true);
    }

    const groupedCount = Object.values(MOVIESQUARE_REFRESH_GROUPS).reduce(
      (sum, keys) => sum + keys.length,
      0
    );
    expect(groupedCount).toBe(expectedKeys.length);
  });

  it('reads cached data from D1 without calling upstream fetch', async () => {
    const { db } = createMockD1();
    setMockD1(db);

    const sample: MovieSquareDisplayResult = {
      code: 200,
      message: '获取成功',
      selectedYear: '2026',
      yearLabel: '2026年电影票房总榜',
      updateTime: '11.29',
      totalGrossText: '总票房 100亿',
      list: [
        {
          rank: 1,
          title: '测试电影',
          releaseDate: '2026-01-29',
          grossWan: 100000,
          grossText: '10.00亿',
          movieId: '1',
          detailUrl: 'https://piaofang.maoyan.com/movie/1',
          year: '2026',
        },
      ],
    };

    await writeMoviesquareCache('boxoffice:2026', sample, '2026-11-29');

    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const resolved = await getMoviesquareDataByKey<MovieSquareDisplayResult>(
      'boxoffice:2026'
    );
    expect(resolved.source).toBe('d1');
    expect(resolved.entry?.dataDate).toBe('2026-11-29');
    expect(resolved.entry?.data.list[0].title).toBe('测试电影');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('preserves existing D1 cache when upstream returns empty list', async () => {
    const { db } = createMockD1();
    setMockD1(db);

    const existing: MovieSquareDisplayResult = {
      code: 200,
      message: '获取成功',
      selectedYear: '2026',
      yearLabel: '2026年电影票房总榜',
      updateTime: '11.28',
      totalGrossText: '总票房 99亿',
      list: [
        {
          rank: 1,
          title: '保留的旧数据',
          releaseDate: '2026-01-29',
          grossWan: 99000,
          grossText: '9.90亿',
          movieId: '2',
          detailUrl: 'https://piaofang.maoyan.com/movie/2',
          year: '2026',
        },
      ],
    };

    await writeMoviesquareCache('boxoffice:2026', existing, '2026-11-28');

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '<html><body>empty page</body></html>',
    }) as unknown as typeof fetch;

    const outcome = await refreshMoviesquareKey('boxoffice:2026', '2026-11-29');
    expect(outcome.ok).toBe(false);

    const stillCached = await readMoviesquareCache<MovieSquareDisplayResult>(
      'boxoffice:2026'
    );
    expect(stillCached?.dataDate).toBe('2026-11-28');
    expect(stillCached?.data.list[0].title).toBe('保留的旧数据');
  });
});
