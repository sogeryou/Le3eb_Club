import React from 'react';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useApp } from '../../providers/app-provider';
import { colors, fontFor } from '../../components/ui';
export default function TabLayout() {
  const { t, locale } = useApp();
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600', ...fontFor(locale, '600') } }}>
    <Tabs.Screen name="index" options={{ title: t('mobile.home'), tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 23 }}>⌂</Text> }} />
    <Tabs.Screen name="explore" options={{ title: t('mobile.explore'), tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 23 }}>◎</Text> }} />
    <Tabs.Screen name="messages" options={{ title: t('mobile.messages'), tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 23 }}>▤</Text> }} />
    <Tabs.Screen name="me" options={{ title: t('mobile.me'), tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 23 }}>♙</Text> }} />
  </Tabs>;
}
