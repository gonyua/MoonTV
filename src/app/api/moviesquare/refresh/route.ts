import { NextResponse } from 'next/server';

import {
  getBeijingDateString,
  MovieSquareCacheKey,
} from '@/lib/moviesquare.types';
import {
  ALL_MOVIESQUARE_CACHE_KEYS,
  isValidMoviesquareCacheKey,
  MOVIESQUARE_REFRESH_GROUPS,
  MoviesquareRefreshGroup,
  refreshMoviesquareKeys,
} from '@/lib/server/moviesquare.server';

export const runtime = 'edge';

function getExpectedSecret(): string {
  return (
    process.env.MOVIESQUARE_CRON_SECRET ||
    process.env.CRON_SECRET ||
    process.env.PASSWORD ||
    ''
  ).trim();
}

function extractProvidedSecret(request: Request): string {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  const headerSecret = request.headers.get('x-cron-secret');
  if (headerSecret) {
    return headerSecret.trim();
  }

  const { searchParams } = new URL(request.url);
  return (searchParams.get('secret') || '').trim();
}

function isAuthorized(request: Request): { ok: boolean; status: number; message?: string } {
  const expected = getExpectedSecret();
  if (!expected) {
    return {
      ok: false,
      status: 500,
      message: '未配置 MOVIESQUARE_CRON_SECRET / CRON_SECRET / PASSWORD',
    };
  }

  const provided = extractProvidedSecret(request);
  if (!provided || provided !== expected) {
    return {
      ok: false,
      status: 401,
      message: 'Unauthorized',
    };
  }

  return { ok: true, status: 200 };
}

function resolveTargetKeys(request: Request): {
  keys?: MovieSquareCacheKey[];
  label: string;
  error?: string;
} {
  const { searchParams } = new URL(request.url);
  const singleKey = searchParams.get('key')?.trim();
  const group = searchParams.get('group')?.trim();

  if (singleKey) {
    if (!isValidMoviesquareCacheKey(singleKey)) {
      return {
        label: singleKey,
        error: `无效的 key: ${singleKey}`,
      };
    }
    return { keys: [singleKey], label: singleKey };
  }

  if (!group || group === 'all') {
    return { keys: ALL_MOVIESQUARE_CACHE_KEYS, label: 'all' };
  }

  if (group in MOVIESQUARE_REFRESH_GROUPS) {
    const groupKeys =
      MOVIESQUARE_REFRESH_GROUPS[group as MoviesquareRefreshGroup];
    return { keys: groupKeys, label: group };
  }

  return {
    label: group,
    error: `无效的 group: ${group}，可选值: all, ${Object.keys(
      MOVIESQUARE_REFRESH_GROUPS
    ).join(', ')}`,
  };
}

async function handleRefresh(request: Request) {
  const auth = isAuthorized(request);
  if (!auth.ok) {
    return NextResponse.json(
      { code: auth.status, message: auth.message },
      { status: auth.status }
    );
  }

  const resolved = resolveTargetKeys(request);
  if (resolved.error || !resolved.keys) {
    return NextResponse.json(
      { code: 400, message: resolved.error || '参数错误' },
      { status: 400 }
    );
  }

  const startedAt = Date.now();
  const outcomes = await refreshMoviesquareKeys(resolved.keys, 4);
  const succeeded = outcomes.filter((item) => item.ok).length;
  const failed = outcomes.length - succeeded;

  return NextResponse.json(
    {
      code: failed === outcomes.length ? 500 : 200,
      message: `刷新完成: ${succeeded}/${outcomes.length} 成功`,
      group: resolved.label,
      dataDate: getBeijingDateString(),
      durationMs: Date.now() - startedAt,
      succeeded,
      failed,
      results: outcomes,
    },
    {
      status: failed === outcomes.length ? 500 : 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function GET(request: Request) {
  return handleRefresh(request);
}

export async function POST(request: Request) {
  return handleRefresh(request);
}
