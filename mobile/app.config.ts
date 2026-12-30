import type { ExpoConfig } from 'expo/config';
import { resolveApiOrigin } from './src/lib/config.ts';

const release = process.env.NODE_ENV === 'production' || process.env.EAS_BUILD_PROFILE === 'production';
// Fail the build before a release can contain an implicit simulator/LAN endpoint.
if (release) resolveApiOrigin(process.env.EXPO_PUBLIC_API_URL, false, 'ios');
const photos = 'Le3eb uses the photos you choose for your profile, posts, order proof and reports.';
// What the app sends to the Le3eb server, in Apple's categories. All of it is tied to the account and used to run
// the service; nothing is used for tracking and the app has no analytics or advertising SDK.
// Keep in step with qa-artifacts/data-collected.md when a screen starts sending something new.
const collected = [
  'NSPrivacyCollectedDataTypeEmailAddress', // sign-in
  'NSPrivacyCollectedDataTypeUserID', // nickname and account id
  'NSPrivacyCollectedDataTypePhotosorVideos', // profile photo, post images, order proof, dispute and report images, agency cover
  'NSPrivacyCollectedDataTypeOtherUserContent', // posts, comments, bio, reviews, companion and agency profiles
  'NSPrivacyCollectedDataTypeEmailsOrTextMessages', // one-to-one chat
  'NSPrivacyCollectedDataTypeCustomerSupport', // support tickets, reports, disputes, appeals
  'NSPrivacyCollectedDataTypePurchaseHistory', // orders and gifts paid in coins
  'NSPrivacyCollectedDataTypeOtherFinancialInfo', // coin and diamond balances, withdrawal and exchange requests
  'NSPrivacyCollectedDataTypeOtherDataTypes', // birth date, gender, country, system language
];
// Required-reason APIs: the reasons declared by the libraries this app links (React Native, expo-constants,
// expo-localization, expo-file-system). The app's own code calls none of them directly.
const accessed: Record<string, string[]> = {
  NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1'],
  NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1', '0A2A.1', '3B52.1'],
  NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'],
  NSPrivacyAccessedAPICategoryDiskSpace: ['E174.1', '85F4.1'],
};
const config: ExpoConfig = {
  name: 'Le3eb', slug: 'le3eb-mobile', version: '1.0.0', scheme: 'club.le3eb.mobile',
  orientation: 'portrait', userInterfaceStyle: 'dark',
  icon: './assets/icon.png',
  // The photo access text in Arabic and Turkish; English is the text in the plugin below.
  locales: { ar: './locales/ar.json', tr: './locales/tr.json' },
  ios: { supportsTablet: true, bundleIdentifier: 'club.le3eb.mobile', usesAppleSignIn: true,
    privacyManifests: {
      NSPrivacyTracking: false, NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: collected.map(type => ({ NSPrivacyCollectedDataType: type, NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] })),
      NSPrivacyAccessedAPITypes: Object.entries(accessed).map(([type, reasons]) => ({ NSPrivacyAccessedAPIType: type, NSPrivacyAccessedAPITypeReasons: reasons })),
    },
    infoPlist: { CFBundleLocalizations: ['en', 'ar', 'tr'], ...(release ? {} : { NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoads: true } }) } },
  android: { package: 'club.le3eb.mobile',
    adaptiveIcon: { foregroundImage: './assets/android-icon-foreground.png', backgroundImage: './assets/android-icon-background.png', monochromeImage: './assets/android-icon-monochrome.png' },
    // Images come from the system photo picker only, which needs no storage or media permission.
    blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_AUDIO', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED'] },
  plugins: ['expo-router',
    // The session is kept in the keychain without Face ID, so the app carries no Face ID text.
    ['expo-secure-store', { faceIDPermission: false }], 'expo-apple-authentication', 'expo-font',
    // Images are picked for the profile photo, posts, order proof, disputes and the agency cover; no camera or microphone is used.
    ['expo-image-picker', { cameraPermission: false, microphonePermission: false, photosPermission: photos }],
    ['expo-localization', { supportedLocales: { ios: ['en', 'ar', 'tr'], android: ['en', 'ar', 'tr'] } }],
    ['expo-build-properties', { android: { usesCleartextTraffic: !release } }]],
  extra: { supportsRTL: true },
};
export default config;
