import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Action, Copy, Header, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
export default function Placeholder({ me = false }: { me?: boolean }) {
  const { t, user, resumeError, retrySession } = useApp();
  const [error, setError] = React.useState(false);
  return <SafeAreaView edges={['top']} style={styles.page}><Header /><ScrollView contentContainerStyle={styles.content}><Copy style={styles.title}>{t(me ? 'mobile.me' : 'mobile.messages')}</Copy><View style={[styles.card, { gap: 20, marginTop: 30 }]}><Copy style={{ fontSize: 42, color: colors.accent }}>{me ? '◎' : '▤'}</Copy><Copy style={styles.section}>{me && user ? user.username : t('mobile.soon')}</Copy><Copy style={styles.muted}>{t(me ? 'mobile.meBody' : 'mobile.messagesBody')}</Copy>{me && <Action label={t(user ? 'mobile.logout' : 'mobile.login')} onPress={() => { if (user) void api.logout().catch(() => setError(true)); else router.push('/login'); }} />}{(resumeError || error) && <><Copy accessibilityRole="alert">{t('mobile.resume')}</Copy><Action label={t('mobile.retry')} onPress={() => { void retrySession(); }} secondary /></>}</View></ScrollView></SafeAreaView>;
}
