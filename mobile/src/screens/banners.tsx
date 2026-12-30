import React from 'react';
import { FlatList, Pressable, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { bannerHref } from '../lib/banners';
import { browsePath } from '../lib/browse-language';
import { colors } from '../components/ui';
import type { PublicBanner } from '../../../shared/homeBanners';

/** Home banners for the viewer's region. Nothing is drawn when there are none. */
export function Banners() {
  const { user, locale } = useApp();
  const { width } = useWindowDimensions();
  const { data } = useResource<PublicBanner[]>('/api/home/banners', { auth: Boolean(user) });
  if (!data?.length) return null;
  const wide = Math.min(width - 44, 520);
  return <FlatList testID="home-banners" horizontal showsHorizontalScrollIndicator={false} data={data} keyExtractor={item => item.id} contentContainerStyle={{ gap: 12 }}
    snapToInterval={wide + 12} decelerationRate="fast" renderItem={({ item }) => {
      const href = bannerHref(item.target);
      return <Pressable testID={'banner-' + item.id} accessibilityRole={href ? 'button' : 'image'} accessibilityLabel={item.title} disabled={!href} onPress={() => { if (href) router.push(href); }}>
        <Image source={{ uri: api.origin + browsePath(item.imageUrl, Boolean(user), locale), headers: api.authHeaders() }} contentFit="cover" style={{ width: wide, height: Math.round(wide * 0.42), borderRadius: 18, backgroundColor: colors.border }} /></Pressable>;
    }} />;
}
