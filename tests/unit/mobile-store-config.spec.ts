import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../mobile/app.config';

const root = join(__dirname, '../../mobile');
const manifest = config.ios?.privacyManifests;

describe('store configuration', () => {
  it('declares no tracking and ties every collected data type to app functionality only', () => {
    expect(manifest?.NSPrivacyTracking).toBe(false);
    expect(manifest?.NSPrivacyTrackingDomains).toEqual([]);
    const types = manifest?.NSPrivacyCollectedDataTypes ?? [];
    expect(types.length).toBeGreaterThan(0);
    expect(new Set(types.map(item => item.NSPrivacyCollectedDataType)).size).toBe(types.length);
    for (const item of types) {
      expect(item.NSPrivacyCollectedDataTypeTracking).toBe(false);
      expect(item.NSPrivacyCollectedDataTypeLinked).toBe(true);
      expect(item.NSPrivacyCollectedDataTypePurposes).toEqual(['NSPrivacyCollectedDataTypePurposeAppFunctionality']);
    }
    // Nothing in the app reads these; adding one must be a deliberate change.
    for (const absent of ['PreciseLocation', 'CoarseLocation', 'Contacts', 'DeviceID', 'AdvertisingData', 'PhoneNumber', 'CrashData', 'ProductInteraction']) {
      expect(types.map(item => item.NSPrivacyCollectedDataType)).not.toContain('NSPrivacyCollectedDataType' + absent);
    }
  });
  it('gives a reason for each required-reason API category', () => {
    const apis = Object.fromEntries((manifest?.NSPrivacyAccessedAPITypes ?? []).map(item => [item.NSPrivacyAccessedAPIType, item.NSPrivacyAccessedAPITypeReasons]));
    expect(apis).toEqual({
      NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1'], NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1', '0A2A.1', '3B52.1'],
      NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'], NSPrivacyAccessedAPICategoryDiskSpace: ['E174.1', '85F4.1'],
    });
  });
  it('has the photo access text in Arabic and Turkish, in Western digits', () => {
    expect(Object.keys(config.locales ?? {}).sort()).toEqual(['ar', 'tr']);
    for (const path of Object.values(config.locales ?? {})) {
      const text = JSON.parse(readFileSync(join(root, path as string), 'utf8')).ios.NSPhotoLibraryUsageDescription as string;
      expect(text.length).toBeGreaterThan(20);
      expect(text).toContain('Le3eb');
      expect(text).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/);
    }
  });
  it('uses the adaptive icon images that exist and asks for no storage, media, camera or microphone permission', () => {
    const icon = config.android?.adaptiveIcon;
    for (const file of [icon?.foregroundImage, icon?.backgroundImage, icon?.monochromeImage]) expect(existsSync(join(root, file ?? 'missing'))).toBe(true);
    expect(config.android?.blockedPermissions).toEqual(expect.arrayContaining(['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED']));
    const picker = config.plugins?.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-image-picker') as [string, Record<string, unknown>];
    expect(picker[1]).toMatchObject({ cameraPermission: false, microphonePermission: false });
    const store = config.plugins?.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-secure-store') as [string, Record<string, unknown>];
    expect(store[1]).toEqual({ faceIDPermission: false });
  });
});
