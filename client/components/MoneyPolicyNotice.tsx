import { useI18n } from '../i18n/I18nProvider';
import { formatNumber } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import React from 'react';
import { useMoneyPolicy } from '../hooks/useMoneyPolicy';

export function MoneyPolicyNotice() {
  const localizeStatic = useSourceCopy();
  const { locale } = useI18n();
  const policy = useMoneyPolicy();
  return <aside role="status" className="rounded-xl border border-purple-400/40 p-3 text-sm text-purple-100">
    {policy ? <>
      <p>{policy.rechargeMode === 'sandbox'
        ? (localizeStatic("Local sandbox only — no real money is charged.", "اختبار محلي فقط — لا يتم خصم أموال حقيقية."))
        : (localizeStatic("Real recharge is not available.", "الشحن الحقيقي غير متاح حالياً."))}</p>
      <p>{localizeStatic('1 USD = {coins} coins before channel fees.', '1 USD = {coins} عملة قبل رسوم القناة.', { coins: formatNumber(policy.coinsPerUsd, locale) })}</p>
      <p>{localizeStatic("Channel fees reduce received coins; the final amount is rounded down.", "تُخصم رسوم القناة من العملات المستلمة، ثم يُقرب الرصيد لأسفل.")}</p>
    </> : (localizeStatic("Loading exchange policy…", "جارٍ تحميل أسعار التحويل…"))}
  </aside>;
}
