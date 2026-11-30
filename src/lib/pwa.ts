export type PwaAppKey = 'moontv' | 'moviesquare' | 'navs';

export interface AppleStartupImage {
  url: string;
  media: string;
}

const IPHONE_SPLASH_SPECS = [
  {
    width: 1320,
    height: 2868,
    media:
      '(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1290,
    height: 2796,
    media:
      '(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1284,
    height: 2778,
    media:
      '(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1260,
    height: 2736,
    media:
      '(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1242,
    height: 2688,
    media:
      '(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 828,
    height: 1792,
    media:
      '(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)',
  },
  {
    width: 1206,
    height: 2622,
    media:
      '(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1179,
    height: 2556,
    media:
      '(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1170,
    height: 2532,
    media:
      '(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 1125,
    height: 2436,
    media:
      '(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  },
  {
    width: 750,
    height: 1334,
    media:
      '(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)',
  },
] as const;

export function getAppleStartupImages(app: PwaAppKey): AppleStartupImage[] {
  // 单套深邃微光品牌底色开屏图（适配深色与浅色模式，规避 iOS WebClip 锁定单图问题）
  return IPHONE_SPLASH_SPECS.map(({ width, height, media }) => ({
    url: `/icons/splash/${app}-${width}x${height}.png?v=2`,
    media,
  }));
}
