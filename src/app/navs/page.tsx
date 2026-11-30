import type { Metadata } from 'next';
import { Suspense } from 'react';

import { getAppleStartupImages } from '@/lib/pwa';

import NavsPageClient from './NavsPageClient';

export const metadata: Metadata = {
  title: '导航 - navs',
  manifest: '/manifest-navs.json',
  appleWebApp: {
    capable: true,
    title: 'navs',
    statusBarStyle: 'default',
    startupImage: getAppleStartupImages('navs'),
  },
  icons: {
    icon: [
      {
        url: '/icons/navs-icon.svg',
        type: 'image/svg+xml',
      },
      {
        url: '/icons/navs-icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        url: '/icons/navs-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
    shortcut: '/icons/navs-icon.svg',
    apple: [
      {
        url: '/icons/navs-apple-touch-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
      {
        url: '/icons/navs-icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
    ],
  },
};

export const runtime = 'edge';

export default function NavsPage() {
  return (
    <Suspense
      fallback={
        <div className='flex h-screen items-center justify-center'>
          <div className='text-gray-500'>加载中...</div>
        </div>
      }
    >
      <NavsPageClient />
    </Suspense>
  );
}
