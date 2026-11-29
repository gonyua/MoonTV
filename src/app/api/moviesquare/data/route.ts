import { NextResponse } from 'next/server';

import {
  getBeijingDateString,
  MovieSquareCachedRecord,
  MovieSquareCacheKey,
} from '@/lib/moviesquare.types';
import {
  getMoviesquareDataByKey,
  isValidMoviesquareCacheKey,
  readMoviesquareCaches,
} from '@/lib/server/moviesquare.server';

export const runtime = 'edge';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const singleKey = searchParams.get('key')?.trim();
  const multiKeysParam = searchParams.get('keys')?.trim();
  const forceRefresh = searchParams.get('refresh') === '1';
  const today = getBeijingDateString();

  if (singleKey) {
    if (!isValidMoviesquareCacheKey(singleKey)) {
      return NextResponse.json(
        { code: 400, message: `无效的缓存键: ${singleKey}` },
        { status: 400 }
      );
    }

    const resolved = await getMoviesquareDataByKey(singleKey, {
      forceRefresh,
      fallbackLiveIfMissing: true,
    });

    if (!resolved.entry) {
      return NextResponse.json(
        {
          code: 500,
          message: '获取数据失败，且无可用缓存',
          today,
          entry: null,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        code: 200,
        message: '获取成功',
        today,
        source: resolved.source,
        entry: resolved.entry,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  if (multiKeysParam) {
    const rawKeys = multiKeysParam
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const validKeys: MovieSquareCacheKey[] = [];
    for (const key of rawKeys) {
      if (!isValidMoviesquareCacheKey(key)) {
        return NextResponse.json(
          { code: 400, message: `无效的缓存键: ${key}` },
          { status: 400 }
        );
      }
      if (!validKeys.includes(key)) {
        validKeys.push(key);
      }
    }

    if (validKeys.length === 0) {
      return NextResponse.json(
        { code: 400, message: 'keys 不能为空' },
        { status: 400 }
      );
    }

    const entries: Record<string, MovieSquareCachedRecord | null> = {};

    if (!forceRefresh) {
      const cachedMap = await readMoviesquareCaches(validKeys);
      const missingKeys: MovieSquareCacheKey[] = [];

      for (const key of validKeys) {
        const found = cachedMap.get(key);
        if (found) {
          entries[key] = found;
        } else {
          missingKeys.push(key);
        }
      }

      if (missingKeys.length > 0) {
        const fetched = await Promise.all(
          missingKeys.map(async (key) => {
            const resolved = await getMoviesquareDataByKey(key, {
              fallbackLiveIfMissing: true,
            });
            return { key, entry: resolved.entry };
          })
        );
        for (const item of fetched) {
          entries[item.key] = item.entry;
        }
      }
    } else {
      const fetched = await Promise.all(
        validKeys.map(async (key) => {
          const resolved = await getMoviesquareDataByKey(key, {
            forceRefresh: true,
            fallbackLiveIfMissing: true,
          });
          return { key, entry: resolved.entry };
        })
      );
      for (const item of fetched) {
        entries[item.key] = item.entry;
      }
    }

    return NextResponse.json(
      {
        code: 200,
        message: '获取成功',
        today,
        entries,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  return NextResponse.json(
    { code: 400, message: '缺少 key 或 keys 参数' },
    { status: 400 }
  );
}
