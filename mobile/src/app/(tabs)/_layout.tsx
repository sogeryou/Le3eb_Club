import React from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../providers/app-provider';
import { colors } from '../../components/ui';
import home from '../../../assets/tabs/home.svg';
import homeOn from '../../../assets/tabs/home-on.svg';
import globe from '../../../assets/tabs/globe.svg';
import chat from '../../../assets/tabs/chat.svg';
import chatOn from '../../../assets/tabs/chat-on.svg';
import user from '../../../assets/tabs/user.svg';
import userOn from '../../../assets/tabs/user-on.svg';

// The web's own tab bar (client/original/presentationPrimitives.tsx NavButton): four icons without labels,
// outlined and grey; the selected one is white, filled (the globe stays outlined) and sits in a grey pill.
const icons = { home: [home, homeOn], globe: [globe, globe], chat: [chat, chatOn], user: [user, userOn] } as const;
const icon = (name: keyof typeof icons) => function TabIcon({ focused }: { focused: boolean }) {
  return <View style={{ width: 52, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? colors.border : 'transparent' }}>
    <Image source={icons[name][focused ? 1 : 0]} tintColor={focused ? colors.text : colors.faint} contentFit="contain" style={{ width: 24, height: 24 }} /></View>;
};
export default function TabLayout() {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const tab = (label: string, name: keyof typeof icons, testID: string) => ({ title: label, tabBarAccessibilityLabel: label, tabBarIcon: icon(name), tabBarButtonTestID: testID });
  return <Tabs screenOptions={{ headerShown: false, tabBarShowLabel: false, tabBarActiveTintColor: colors.text, tabBarInactiveTintColor: colors.faint,
    tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.line, borderTopWidth: 1, elevation: 0, height: 61 + insets.bottom }, tabBarItemStyle: { height: 60 }, tabBarIconStyle: { width: 52, height: 60 },
    sceneStyle: { backgroundColor: colors.bg } }}>
    <Tabs.Screen name="index" options={tab(t('mobile.home'), 'home', 'tab-home')} />
    <Tabs.Screen name="community" options={tab(t('mobile.community'), 'globe', 'tab-community')} />
    <Tabs.Screen name="messages" options={tab(t('mobile.messages'), 'chat', 'tab-messages')} />
    <Tabs.Screen name="me" options={tab(t('mobile.me'), 'user', 'tab-me')} />
  </Tabs>;
}
