import React from 'react';
import { Tabs } from 'expo-router';
import { Image } from 'expo-image';
import { useApp } from '../../providers/app-provider';
import { colors, fontFor } from '../../components/ui';
import home from '../../../assets/tabs/home.svg';
import homeOn from '../../../assets/tabs/home-on.svg';
import globe from '../../../assets/tabs/globe.svg';
import chat from '../../../assets/tabs/chat.svg';
import chatOn from '../../../assets/tabs/chat-on.svg';
import user from '../../../assets/tabs/user.svg';
import userOn from '../../../assets/tabs/user-on.svg';
import type { ColorValue } from 'react-native';

// The web's own tab icons (client/original/presentationPrimitives.tsx): outlined, filled when selected.
const icons = { home: [home, homeOn], globe: [globe, globe], chat: [chat, chatOn], user: [user, userOn] } as const;
const icon = (name: keyof typeof icons) => function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
  return <Image source={icons[name][focused ? 1 : 0]} tintColor={typeof color === 'string' ? color : undefined} contentFit="contain" style={{ width: 24, height: 24 }} />;
};
export default function TabLayout() {
  const { t, locale } = useApp();
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600', ...fontFor(locale, '600') } }}>
    <Tabs.Screen name="index" options={{ title: t('mobile.home'), tabBarIcon: icon('home') }} />
    <Tabs.Screen name="explore" options={{ title: t('mobile.explore'), tabBarIcon: icon('globe') }} />
    <Tabs.Screen name="messages" options={{ title: t('mobile.messages'), tabBarIcon: icon('chat') }} />
    <Tabs.Screen name="me" options={{ title: t('mobile.me'), tabBarIcon: icon('user') }} />
  </Tabs>;
}
