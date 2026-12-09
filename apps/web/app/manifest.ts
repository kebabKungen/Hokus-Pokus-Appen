import type { MetadataRoute } from 'next';
import { BRAND } from '@hpq/brand';
import { lightColors } from '@hpq/ui';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.appName,
    short_name: BRAND.shortName,
    description: BRAND.tagline,
    start_url: '/hem',
    display: 'standalone',
    orientation: 'portrait',
    background_color: lightColors.bg,
    theme_color: lightColors.primary,
    lang: 'sv',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
