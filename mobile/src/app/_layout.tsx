import React from 'react';
import { Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold } from '@expo-google-fonts/figtree';
import { AppProvider, useApp } from '../providers/app-provider';
import { colors, Copy } from '../components/ui';

function Navigation() {
  const { ready, startupError, t, rtl } = useApp();
  // A font that fails to load falls back to the system typeface instead of blocking the app.
  const [fontsLoaded, fontError] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold });
  if (startupError) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}><Copy accessibilityRole="alert">{t('mobile.restart')}</Copy></View>;
  if (!ready || (!fontsLoaded && !fontError)) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.accent} /></View>;
  // The direction is set here as well as natively, so the layout mirrors even where the host ignores forceRTL.
  return <View style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }}><StatusBar style="light" /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}><Stack.Screen name="(tabs)" /><Stack.Screen name="login" options={{ presentation: 'modal' }} /></Stack></View>;
}
export default function RootLayout() { return <AppProvider><Navigation /></AppProvider>; }
