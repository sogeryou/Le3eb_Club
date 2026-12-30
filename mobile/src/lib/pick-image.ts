import * as ImagePicker from 'expo-image-picker';
import type { PickedImage } from './uploads';

/** One image from the photo library, or null when the picker was closed. */
export async function pickImage(): Promise<PickedImage | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return null;
  const data = await (await fetch(asset.uri)).blob();
  return { uri: asset.uri, type: asset.mimeType ?? data.type ?? 'image/jpeg', data, size: data.size };
}
