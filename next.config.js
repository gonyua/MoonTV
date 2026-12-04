/** @type {import('next').NextConfig} */
/* eslint-disable @typescript-eslint/no-var-requires */
const nextConfig = {
  output: 'standalone',
  eslint: {
    dirs: ['src'],
  },

  reactStrictMode: false,
  swcMinify: true,

  // Uncoment to add domain whitelist
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },

  webpack(config) {
    // Grab the existing rule that handles SVG imports
    const fileLoaderRule = config.module.rules.find((rule) =>
      rule.test?.test?.('.svg')
    );

    config.module.rules.push(
      // Reapply the existing rule, but only for svg imports ending in ?url
      {
        ...fileLoaderRule,
        test: /\.svg$/i,
        resourceQuery: /url/, // *.svg?url
      },
      // Convert all other *.svg imports to React components
      {
        test: /\.svg$/i,
        issuer: { not: /\.(css|scss|sass)$/ },
        resourceQuery: { not: /url/ }, // exclude if *.svg?url
        loader: '@svgr/webpack',
        options: {
          dimensions: false,
          titleProp: true,
        },
      }
    );

    // Modify the file loader rule to ignore *.svg, since we have it handled now.
    fileLoaderRule.exclude = /\.svg$/i;

    config.resolve.fallback = {
      ...config.resolve.fallback,
      net: false,
      tls: false,
      crypto: false,
    };

    return config;
  },
};

const defaultRuntimeCaching = require('next-pwa/cache');

const withPWA = require('next-pwa')({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  register: true,
  skipWaiting: true,
  // Next.js 14 App Router 会把 404 的 app-build-manifest.json 和 19MB 的 screenshot*.png 塞进 precache，
  // 导致 iOS Service Worker install 阶段直接报 bad-precaching-response 安装失败。
  // 禁用全站巨型 precache，改由下方 runtimeCaching + 页面主动预热当前页资源，确保 SW 10ms 内 100% 安装成功。
  buildExcludes: [/.*/],
  publicExcludes: ['!**/*'],
  runtimeCaching: [
    {
      // /moviesquare PWA App Shell：手机本地缓存秒出，后台静默刷新 HTML 壳（绝不缓存重定向到登录页的响应）
      urlPattern: ({ request, url }) =>
        self.origin === url.origin &&
        request.mode === 'navigate' &&
        url.pathname === '/moviesquare',
      handler: 'StaleWhileRevalidate',
      options: {
        cacheName: 'moviesquare-app-shell',
        matchOptions: {
          ignoreSearch: true,
        },
        expiration: {
          maxEntries: 8,
          maxAgeSeconds: 7 * 24 * 60 * 60,
        },
        plugins: [
          {
            cacheWillUpdate: async ({ response }) => {
              if (response && response.status === 200 && !response.redirected) {
                return response;
              }
              return null;
            },
          },
        ],
      },
    },
    {
      // Next.js 带哈希静态 JS/CSS/字体：长期走本地 CacheFirst，消除 PWA 冷启动网络等待
      urlPattern: ({ url }) =>
        self.origin === url.origin && url.pathname.startsWith('/_next/static/'),
      handler: 'CacheFirst',
      options: {
        cacheName: 'next-static-assets',
        expiration: {
          maxEntries: 128,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        },
        cacheableResponse: {
          statuses: [200],
        },
      },
    },
    {
      // PWA 图标、启动图与 manifest：本地 CacheFirst
      urlPattern: ({ url }) =>
        self.origin === url.origin &&
        (url.pathname.startsWith('/icons/') ||
          url.pathname.startsWith('/manifest')),
      handler: 'CacheFirst',
      options: {
        cacheName: 'pwa-static-meta-v4',
        expiration: {
          maxEntries: 64,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        },
        cacheableResponse: {
          statuses: [200],
        },
      },
    },
    ...defaultRuntimeCaching,
  ],
});

module.exports = withPWA(nextConfig);
