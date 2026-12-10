import type { ExpoConfig } from 'expo/config';
import { BRAND, PALETTE } from '@hpq/brand';

const projectId = process.env.EAS_PROJECT_ID ?? 'ae0031d8-2958-47ce-a386-93c888a2e6c7';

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
    versionCode: 2,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: PALETTE.indigo50 },
  },
  ios: { bundleIdentifier: BRAND.bundleId, supportsTablet: true },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: PALETTE.indigo50 }],
  ],
  experiments: { typedRoutes: false },
  // Över-luften-uppdateringar (issue #12). Fingerprint gör att en uppdatering bara når appar
  // med exakt samma native-kod; vid native-ändringar krävs en ny APK.
  runtimeVersion: { policy: 'fingerprint' },
  updates: {
    url: `https://u.expo.dev/${projectId}`,
    enabled: true,
    // Leta efter uppdatering vid start, men vänta aldrig på nätet: appen startar direkt med
    // befintlig kod och den nya laddas ner i bakgrunden (används vid nästa start eller via "Starta om").
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  extra: {
    eas: { projectId },
  },
};

export default config;
