import { NextResponse } from 'next/server';

import { getCacheTime } from '@/lib/config';
import {
  getBoxOfficeCacheKey,
  MOVIESQUARE_MAX_YEAR,
  MOVIESQUARE_MIN_YEAR,
  MovieSquareDisplayResult,
} from '@/lib/moviesquare.types';
import {
  getMoviesquareDataByKey,
  getValidMaoyanYear,
} from '@/lib/server/moviesquare.server';
import { MovieSquareResult } from '@/lib/types';

export const runtime = 'edge';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const yearParam = searchParams.get('year');
  const forceRefresh = searchParams.get('refresh') === '1';
  const validYear = getValidMaoyanYear(yearParam);

  if (validYear === undefined) {
    return NextResponse.json(
      {
        code: 400,
        message: `year 必须为空或 ${MOVIESQUARE_MIN_YEAR}-${MOVIESQUARE_MAX_YEAR} 之间的年份`,
        selectedYear: 'all',
        yearLabel: '',
        updateTime: '',
        totalGrossText: '',
        list: [],
      } satisfies MovieSquareResult,
      { status: 400 }
    );
  }

  try {
    const selectedYear = validYear ?? 'all';
    const cacheKey = getBoxOfficeCacheKey(selectedYear);
    const resolved = await getMoviesquareDataByKey<MovieSquareDisplayResult>(
      cacheKey,
      { forceRefresh, fallbackLiveIfMissing: true }
    );

    if (!resolved.entry) {
      throw new Error('上游返回为空且无可用缓存');
    }

    const cacheTime = await getCacheTime();
    return NextResponse.json(resolved.entry.data, {
      headers: {
        'Cache-Control': `public, max-age=${cacheTime}, s-maxage=${cacheTime}`,
        'CDN-Cache-Control': `public, s-maxage=${cacheTime}`,
        'Vercel-CDN-Cache-Control': `public, s-maxage=${cacheTime}`,
        'X-Moviesquare-Cache-Source': resolved.source,
        'X-Moviesquare-Data-Date': resolved.entry.dataDate,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        code: 500,
        message: '获取电影票房榜失败',
        selectedYear: validYear ?? 'all',
        yearLabel: '',
        updateTime: '',
        totalGrossText: '',
        list: [],
        details: (error as Error).message,
      },
      { status: 500 }
    );
  }
}
