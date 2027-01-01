import React from 'react';
import { FlatList, Pressable, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { bannerHref } from '../lib/banners';
import { browsePath } from '../lib/browse-language';
import { colors } from '../components/ui';
import type { PublicBanner } from '../../../shared/homeBanners';

const gap = 10;
/**
 * Home banners for the viewer's region, as on the web (client/views/HomeBanners.tsx): one slide the width of
 * the page, 328:177, with a row of dots under it when there are several. Nothing is drawn when there are none.
 */
export function Banners() {
  const { user, locale } = useApp();
  const { width } = useWindowDimensions();
  const { data } = useResource<PublicBanner[]>('/api/home/banners', { auth: Boolean(user) });
  const [active, setActive] = React.useState(0);
  if (!data?.length) return null;
  const wide = Math.min(width - 32, 520);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => setActive(Math.max(0, Math.min(data.length - 1, Math.round(Math.abs(event.nativeEvent.contentOffset.x) / (wide + gap)))));
  return <View>
    <FlatList testID="home-banners" horizontal showsHorizontalScrollIndicator={false} data={data} keyExtractor={item => item.id} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap, paddingHorizontal: 16 }}
      snapToInterval={wide + gap} decelerationRate="fast" onScroll={onScroll} scrollEventThrottle={32} renderItem={({ item }) => {
        const href = bannerHref(item.target);
        return <Pressable testID={'banner-' + item.id} accessibilityRole={href ? 'button' : 'image'} accessibilityLabel={item.title} disabled={!href} onPress={() => { if (href) router.push(href); }}>
          <Image source={{ uri: api.origin + browsePath(item.imageUrl, Boolean(user), locale), headers: api.authHeaders() }} contentFit="cover" style={{ width: wide, height: Math.round(wide * 177 / 328), borderRadius: 21, backgroundColor: colors.card }} /></Pressable>;
      }} />
    {data.length > 1 && <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5, paddingTop: 10 }}>{data.map((item, index) =>
      <View key={item.id} style={{ height: 6, width: index === active ? 18 : 6, borderRadius: 3, backgroundColor: index === active ? colors.brand : colors.surface3 }} />)}</View>}
  </View>;
}
