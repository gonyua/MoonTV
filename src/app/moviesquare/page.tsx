import type { Metadata } from 'next';
import { Suspense } from 'react';

import { getAppleStartupImages } from '@/lib/pwa';

import MoviesquarePageClient from './MoviesquarePageClient';

export const metadata: Metadata = {
  title: '电影票房榜 - moviesquare',
  manifest: '/manifest-moviesquare.json',
  appleWebApp: {
    capable: true,
    title: 'moviesquare',
    statusBarStyle: 'default',
    startupImage: getAppleStartupImages('moviesquare'),
  },
  icons: {
    apple: [
      {
        url: '/icons/moviesquare-apple-touch-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
      {
        url: '/icons/moviesquare-icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
    ],
  },
};

export const runtime = 'edge';

export default function MoviesquarePage() {
  return (
    <Suspense
      fallback={
        <div className='min-h-screen bg-white dark:bg-black' aria-busy='true' />
      }
    >
      <MoviesquarePageClient />
    </Suspense>
  );
}
