import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { MobileClient } from './client';
import { resolveApiOrigin } from './config';

const key = 'le3eb.mobile.credentials.v1';
export const api = new MobileClient(resolveApiOrigin(process.env.EXPO_PUBLIC_API_URL, __DEV__, Platform.OS), {
  get: () => SecureStore.getItemAsync(key),
  set: value => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  remove: () => SecureStore.deleteItemAsync(key),
});
export const assetUrl = (value?: string | null) => value ? value.startsWith('/') ? api.origin + value : /^https?:\/\//.test(value) ? value : undefined : undefined;
