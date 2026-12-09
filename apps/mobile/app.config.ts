import type { ExpoConfig } from 'expo/config';
import { BRAND, PALETTE } from '@hpq/brand';

const config: ExpoConfig = {
  name: BRAND.appName,
  slug: BRAND.slug,
  owner: 'kebabkungens-team',
  scheme: BRAND.scheme,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  android: {
    package: BRAND.bundleId,
    versionCode: 1,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: PALETTE.indigo50 },
  },
  ios: { bundleIdentifier: BRAND.bundleId, supportsTablet: true },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: PALETTE.indigo50 }],
  ],
  experiments: { typedRoutes: false },
  extra: {
    eas: { projectId: process.env.EAS_PROJECT_ID ?? 'ae0031d8-2958-47ce-a386-93c888a2e6c7' },
  },
};

export default config;
