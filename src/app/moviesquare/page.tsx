import { Suspense } from 'react';

import {
  HOT_SECTION_CONFIGS,
  HotSectionKey,
  MOVIESQUARE_YEARS,
  MovieSquareInitialData,
  MoviesquareTab,
} from '@/lib/moviesquare.types';
import { loadInitialMoviesquareData } from '@/lib/server/moviesquare.server';

import MoviesquarePageClient from './MoviesquarePageClient';

export const metadata = {
  title: '电影票房榜 - moviesquare',
  manifest: '/manifest-moviesquare.json',
  appleWebApp: {
    capable: true,
    title: 'moviesquare',
    statusBarStyle: 'black',
  },
  icons: {
    apple: [
      {
        url: '/icons/moviesquare-icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        url: '/icons/moviesquare-icon-256x256.png',
        sizes: '256x256',
        type: 'image/png',
      },
    ],
  },
};

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

interface MoviesquarePageProps {
  searchParams?: {
    tab?: string | string[];
    year?: string | string[];
    section?: string | string[];
  };
}

function getSingleParam(value?: string | string[]): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === 'string' ? value : null;
}

function resolveInitialTab(value: string | null): MoviesquareTab {
  if (value === 'records') return 'records';
  return value === 'hot' ? 'hot' : 'boxoffice';
}

function resolveInitialYear(value: string | null): string {
  if (!value) return '2026';
  return MOVIESQUARE_YEARS.includes(value) ? value : '2026';
}

function resolveInitialHotSection(value: string | null): HotSectionKey {
  return HOT_SECTION_CONFIGS.some((section) => section.key === value)
    ? (value as HotSectionKey)
    : 'nowplaying';
}

export default async function MoviesquarePage({
  searchParams,
}: MoviesquarePageProps) {
  const initialTab = resolveInitialTab(getSingleParam(searchParams?.tab));
  const initialYear = resolveInitialYear(getSingleParam(searchParams?.year));
  const initialHotSection = resolveInitialHotSection(
    getSingleParam(searchParams?.section)
  );

  const loaded = await loadInitialMoviesquareData({
    tab: initialTab,
    year: initialYear,
  });

  const initialData: MovieSquareInitialData = {
    today: loaded.today,
    initialTab,
    initialYear,
    initialHotSection,
    boxOfficeEntry: loaded.boxOfficeEntry,
    hotEntries: loaded.hotEntries,
  };

  return (
    <Suspense
      fallback={
        <div className='flex min-h-screen items-center justify-center bg-white text-gray-500 dark:bg-black dark:text-gray-400'>
          加载中...
        </div>
      }
    >
      <MoviesquarePageClient initialData={initialData} />
    </Suspense>
  );
}
