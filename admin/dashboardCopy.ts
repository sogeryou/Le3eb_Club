import type { Locale } from '../client/i18n/locale';

/** Copy for the admin dashboard's key metrics block. */
const en = {
  title: 'Key metrics',
  roleTemplate: 'Admin role template',
  coins: '{n} coins',
  diamonds: '{n} diamonds',
  settlement: {
    title: 'Weekly level settlement',
    last: 'Last settled: week of {week}',
    none: 'No week settled yet',
    next: 'Next run: {time} (Riyadh)',
    failed: 'Settlement failed for the week of {week}',
    reason: 'Reason: {reason}',
    waitingWeeks: 'Weeks waiting: {n}',
    waitingCompanions: 'Companion weeks waiting: {n}',
    retryAt: 'Next retry: {time} (Riyadh)',
    retry: 'Retry now',
  },
  roles: {
    SUPER_ADMIN: 'Super admin',
    FINANCE_ADMIN: 'Finance admin',
    RISK_ADMIN: 'Risk admin',
    CONTENT_ADMIN: 'Content admin',
    SUPPORT_ADMIN: 'Support',
  } as Record<string, string>,
  assign: {
    title: 'Admin role',
    choose: 'Choose a role',
    change: 'Change role',
    confirm: 'Give {name} the role {role}? This replaces the permissions the account has now.',
    yes: 'Confirm',
    no: 'Cancel',
    done: 'Role changed.',
    failed: 'Could not change the role.',
  },
  metrics: {
    companionsPending: 'Companions awaiting review',
    ordersDisputed: 'Disputed orders',
    reviewsRejected: 'Rejected reviews',
    openRiskEvents: 'Open risk events',
    rechargePending: 'Pending recharges',
    totalRechargeUsd: 'Total recharge (USD)',
    totalOrderCoins: 'Total orders (coins)',
    totalRefundCoins: 'Total refunds (coins)',
    totalStoreRefundCoins: 'Store refund notices (coins)',
    totalIncomeCoins: 'Total income (diamonds)',
    rechargeUserCount: 'Users who recharged',
    orderPlacerCount: 'Users who ordered',
    completedOrderCount: 'Completed orders',
    completedOrderCoins: 'Completed orders (coins)',
    giftCoins: 'Gifts (coins)',
    diamondIncomeApprox: 'Diamond income (approx.)',
    platformCoins: 'Platform coin balance',
    platformDiamonds: 'Platform diamond balance',
    debtUsers: 'Users in debt',
    totalDebtCoins: 'Total debt (coins)',
  } as Record<string, string>,
};

const ar: typeof en = {
  title: 'المؤشرات الرئيسية',
  roleTemplate: 'قالب صلاحيات المشرف',
  coins: '{n} عملة',
  diamonds: '{n} ماسة',
  settlement: {
    title: 'التسوية الأسبوعية للمستويات',
    last: 'آخر تسوية: أسبوع {week}',
    none: 'لم تتم تسوية أي أسبوع بعد',
    next: 'التشغيل القادم: {time} (الرياض)',
    failed: 'فشلت تسوية أسبوع {week}',
    reason: 'السبب: {reason}',
    waitingWeeks: 'أسابيع بالانتظار: {n}',
    waitingCompanions: 'أسابيع رفاق بالانتظار: {n}',
    retryAt: 'إعادة المحاولة القادمة: {time} (الرياض)',
    retry: 'أعد المحاولة الآن',
  },
  roles: {
    SUPER_ADMIN: 'مشرف عام',
    FINANCE_ADMIN: 'مشرف مالي',
    RISK_ADMIN: 'مشرف المخاطر',
    CONTENT_ADMIN: 'مشرف المحتوى',
    SUPPORT_ADMIN: 'الدعم',
  },
  assign: {
    title: 'دور المشرف',
    choose: 'اختر دورًا',
    change: 'تغيير الدور',
    confirm: 'هل تمنح {name} دور {role}؟ سيحل ذلك محل صلاحيات الحساب الحالية.',
    yes: 'تأكيد',
    no: 'إلغاء',
    done: 'تم تغيير الدور.',
    failed: 'تعذّر تغيير الدور.',
  },
  metrics: {
    companionsPending: 'رفاق بانتظار المراجعة',
    ordersDisputed: 'طلبات متنازع عليها',
    reviewsRejected: 'تقييمات مرفوضة',
    openRiskEvents: 'تنبيهات مخاطر مفتوحة',
    rechargePending: 'عمليات شحن معلّقة',
    totalRechargeUsd: 'إجمالي الشحن (دولار)',
    totalOrderCoins: 'إجمالي الطلبات (عملات)',
    totalRefundCoins: 'إجمالي المبالغ المستردة (عملات)',
    totalStoreRefundCoins: 'إشعارات استرداد المتجر (عملات)',
    totalIncomeCoins: 'إجمالي الدخل (ماسات)',
    rechargeUserCount: 'مستخدمون شحنوا',
    orderPlacerCount: 'مستخدمون طلبوا',
    completedOrderCount: 'طلبات مكتملة',
    completedOrderCoins: 'الطلبات المكتملة (عملات)',
    giftCoins: 'الهدايا (عملات)',
    diamondIncomeApprox: 'دخل الماسات (تقريبي)',
    platformCoins: 'رصيد عملات المنصة',
    platformDiamonds: 'رصيد ماسات المنصة',
    debtUsers: 'مستخدمون عليهم دين',
    totalDebtCoins: 'إجمالي الدين (عملات)',
  },
};

const tr: typeof en = {
  title: 'Temel göstergeler',
  roleTemplate: 'Yönetici rol şablonu',
  coins: '{n} jeton',
  diamonds: '{n} elmas',
  settlement: {
    title: 'Haftalık seviye hesaplaması',
    last: 'Son hesaplanan: {week} haftası',
    none: 'Henüz hesaplanan hafta yok',
    next: 'Sonraki çalışma: {time} (Riyad)',
    failed: '{week} haftasının hesaplaması başarısız oldu',
    reason: 'Neden: {reason}',
    waitingWeeks: 'Bekleyen haftalar: {n}',
    waitingCompanions: 'Bekleyen oyun arkadaşı haftaları: {n}',
    retryAt: 'Sonraki deneme: {time} (Riyad)',
    retry: 'Şimdi tekrar dene',
  },
  roles: {
    SUPER_ADMIN: 'Süper yönetici',
    FINANCE_ADMIN: 'Finans yöneticisi',
    RISK_ADMIN: 'Risk yöneticisi',
    CONTENT_ADMIN: 'İçerik yöneticisi',
    SUPPORT_ADMIN: 'Destek',
  },
  assign: {
    title: 'Yönetici rolü',
    choose: 'Bir rol seçin',
    change: 'Rolü değiştir',
    confirm: '{name} hesabına {role} rolü verilsin mi? Hesabın mevcut yetkilerinin yerini alır.',
    yes: 'Onayla',
    no: 'Vazgeç',
    done: 'Rol değiştirildi.',
    failed: 'Rol değiştirilemedi.',
  },
  metrics: {
    companionsPending: 'İnceleme bekleyen oyun arkadaşları',
    ordersDisputed: 'İtirazlı siparişler',
    reviewsRejected: 'Reddedilen değerlendirmeler',
    openRiskEvents: 'Açık risk olayları',
    rechargePending: 'Bekleyen yüklemeler',
    totalRechargeUsd: 'Toplam yükleme (USD)',
    totalOrderCoins: 'Toplam sipariş (jeton)',
    totalRefundCoins: 'Toplam iade (jeton)',
    totalStoreRefundCoins: 'Mağaza iade bildirimleri (jeton)',
    totalIncomeCoins: 'Toplam gelir (elmas)',
    rechargeUserCount: 'Yükleme yapan kullanıcılar',
    orderPlacerCount: 'Sipariş veren kullanıcılar',
    completedOrderCount: 'Tamamlanan siparişler',
    completedOrderCoins: 'Tamamlanan siparişler (jeton)',
    giftCoins: 'Hediyeler (jeton)',
    diamondIncomeApprox: 'Elmas geliri (yaklaşık)',
    platformCoins: 'Platform jeton bakiyesi',
    platformDiamonds: 'Platform elmas bakiyesi',
    debtUsers: 'Borçlu kullanıcılar',
    totalDebtCoins: 'Toplam borç (jeton)',
  },
};

export const dashboardCopy = { en, ar, tr } satisfies Record<Locale, typeof en>;
export type DashboardCopy = typeof en;

export function dashboardMetricLabel(copy: DashboardCopy, key: string): string {
  return copy.metrics[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Numbers keep Western digits in every language so staff can compare them with exports. */
export function dashboardMetricValue(copy: DashboardCopy, key: string, value: unknown): string {
  if (typeof value !== 'number') return String(value ?? '');
  const lower = key.toLowerCase();
  if (lower.includes('usd')) return `$${value.toFixed(2)}`;
  const n = value.toLocaleString('en-US');
  if (key === 'totalIncomeCoins') return copy.diamonds.replace('{n}', n);
  if (lower.includes('coins')) return copy.coins.replace('{n}', n);
  return n;
}

/** A settlement time as 2027/01/04 04:00, in Riyadh, with Western digits like the other dashboard numbers. */
export function riyadhTime(timestamp: number): string {
  return new Date(timestamp + 3 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ').replace(/-/g, '/');
}

/** A week named by its Monday, as 2026/12/21. */
export const weekDate = (weekKey: string) => weekKey.replace(/-/g, '/');
