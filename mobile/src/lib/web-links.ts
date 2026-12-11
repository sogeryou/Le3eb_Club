import * as WebBrowser from 'expo-web-browser';
import { api } from './runtime';
import { webDestination } from './config';

export async function openWebPath(path: '/' | '/privacy' | '/terms') {
  await WebBrowser.openBrowserAsync(webDestination(process.env.EXPO_PUBLIC_WEB_URL, __DEV__, api.origin, path));
}
