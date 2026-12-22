import type { ExpoConfig } from 'expo/config';
import { resolveApiOrigin } from './src/lib/config.ts';

const release = process.env.NODE_ENV === 'production' || process.env.EAS_BUILD_PROFILE === 'production';
// Fail the build before a release can contain an implicit simulator/LAN endpoint.
if (release) resolveApiOrigin(process.env.EXPO_PUBLIC_API_URL, false, 'ios');
const config: ExpoConfig = {
  name: 'Le3eb', slug: 'le3eb-mobile', version: '1.0.0', scheme: 'club.le3eb.mobile',
  orientation: 'portrait', userInterfaceStyle: 'dark',
  icon: './assets/icon.png',
  ios: { supportsTablet: true, bundleIdentifier: 'club.le3eb.mobile', usesAppleSignIn: true,
    infoPlist: { CFBundleLocalizations: ['en', 'ar', 'tr'], ...(release ? {} : { NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoads: true } }) } },
  android: { package: 'club.le3eb.mobile' },
  plugins: ['expo-router', 'expo-secure-store', 'expo-apple-authentication', 'expo-font',
    // The companion picks one screenshot as completion proof; no camera or microphone is used.
    ['expo-image-picker', { cameraPermission: false, microphonePermission: false, photosPermission: 'Le3eb uses the screenshot you choose as proof that an order was completed.' }],
    ['expo-localization', { supportedLocales: { ios: ['en', 'ar', 'tr'], android: ['en', 'ar', 'tr'] } }],
    ['expo-build-properties', { android: { usesCleartextTraffic: !release } }]],
  extra: { supportsRTL: true },
};
export default config;
