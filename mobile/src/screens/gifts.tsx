import React, { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Action, Copy, Row, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatNumber } from '../lib/locale';
import { giftError, giftNeedsRefresh, giftQuantity, giftRequest, giftTotal, maxGifts } from '../lib/gifts';
import type { GiftItem } from '../../../shared/gifts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

/** Choose a gift and how many, see the total in coins, send. Shown above the chat input. */
export function GiftPanel({ companionId, onSent, onClose }: { companionId: string; onSent: () => void; onClose: () => void }) {
  const { t, locale } = useApp();
  const { data, loading, error, retry } = useResource<GiftItem[]>('/api/gifts/catalog', { auth: false });
  const [chosen, setChosen] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<MobileMessageKey>();
  // One id per choice: a retry after a lost reply is not charged twice.
  const requestId = useRef(Crypto.randomUUID());
  const item = data?.find(row => row.id === chosen);
  const change = (next: { id?: string; quantity?: number }) => {
    requestId.current = Crypto.randomUUID(); setFailed(undefined);
    if (next.id !== undefined) setChosen(next.id);
    if (next.quantity !== undefined) setQuantity(giftQuantity(next.quantity));
  };
  const send = async () => {
    if (!item || busy) return;
    setBusy(true); setFailed(undefined);
    try {
      await api.request('/api/gifts/send', { method: 'POST', body: giftRequest(requestId.current, companionId, item, quantity) });
      requestId.current = Crypto.randomUUID(); onSent();
    } catch (failure) {
      setFailed(giftError(failure));
      if (giftNeedsRefresh(failure)) { requestId.current = Crypto.randomUUID(); setChosen(undefined); retry(); }
    } finally { setBusy(false); }
  };
  const step = (label: MobileMessageKey, sign: string, delta: number, off: boolean) => <Pressable testID={'gift-' + (delta > 0 ? 'more' : 'less')} accessibilityRole="button" accessibilityLabel={t(label)} disabled={off || busy} onPress={() => change({ quantity: quantity + delta })}
    style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}><Copy style={{ fontSize: 20 }}>{sign}</Copy></Pressable>;
  return <View testID="gift-panel" style={{ gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
    <Row style={{ justifyContent: 'space-between' }}><Copy style={{ fontWeight: '600', fontSize: 16 }}>{t('mobile.gift')}</Copy><TextLink testID="gift-close" label={t('mobile.cancel')} disabled={busy} onPress={onClose} /></Row>
    {!data ? <Status loading={loading} error={error} retry={retry} /> : <>
      <Row accessibilityRole="radiogroup" style={{ flexWrap: 'wrap', gap: 8 }}>{data.map(gift => <Pressable key={gift.id} testID={'gift-' + gift.id} accessibilityRole="radio" accessibilityState={{ selected: chosen === gift.id }} accessibilityLabel={gift.name[locale]} disabled={busy} onPress={() => change({ id: gift.id })}
        style={{ minWidth: 76, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: chosen === gift.id ? colors.brand : colors.border, alignItems: 'center', gap: 2 }}>
        <Copy style={{ fontSize: 24 }}>{gift.icon}</Copy><Copy style={{ fontSize: 13 }}>{gift.name[locale]}</Copy><Copy style={[styles.muted, { fontSize: 12 }]}>{formatNumber(locale, gift.price)} {t(gift.price === 1 ? 'mobile.coin' : 'mobile.coins')}</Copy></Pressable>)}</Row>
      {item && <Row style={{ justifyContent: 'space-between' }}><Copy style={styles.muted}>{t('mobile.giftQuantity')}</Copy>
        <Row style={{ gap: 14 }}>{step('mobile.less', '−', -1, quantity <= 1)}<Copy testID="gift-quantity" style={{ fontSize: 17, minWidth: 28, textAlign: 'center' }}>{formatNumber(locale, quantity)}</Copy>{step('mobile.more', '+', 1, quantity >= maxGifts)}</Row></Row>}
      {failed && <Copy testID="gift-error" accessibilityRole="alert" style={{ color: colors.danger }}>{t(failed)}</Copy>}
      <Action testID="gift-send" label={item ? `${t('mobile.giftSend')} · ${formatNumber(locale, giftTotal(item, quantity))} ${t(giftTotal(item, quantity) === 1 ? 'mobile.coin' : 'mobile.coins')}` : t('mobile.giftSend')} disabled={!item || busy} onPress={() => { void send(); }} />
    </>}
  </View>;
}
