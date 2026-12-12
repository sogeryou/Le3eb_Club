import React from 'react';
import { Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AppProvider, useApp } from '../providers/app-provider';
import { colors, Copy } from '../components/ui';

function Navigation() {
  const { ready, startupError, t } = useApp();
  if (startupError) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}><Copy accessibilityRole="alert">{t('mobile.restart')}</Copy></View>;
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.accent} /></View>;
  return <><StatusBar style="light" /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}><Stack.Screen name="(tabs)" /><Stack.Screen name="login" options={{ presentation: 'modal' }} /></Stack></>;
}
export default function RootLayout() { return <AppProvider><Navigation /></AppProvider>; }
