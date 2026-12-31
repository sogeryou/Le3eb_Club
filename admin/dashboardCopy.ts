import type { AdminLocale } from './adminLocale';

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
    visitors: 'Visitors',
    ctr: 'Click-through rate',
    cvr: 'Conversion rate',
    day1Retention: 'Day-1 retention',
    day7Retention: 'Day-7 retention',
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
    visitors: 'الزوار',
    ctr: 'معدل النقر',
    cvr: 'معدل التحويل',
    day1Retention: 'الاستبقاء في اليوم الأول',
    day7Retention: 'الاستبقاء في اليوم السابع',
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
    visitors: 'Ziyaretçiler',
    ctr: 'Tıklama oranı',
    cvr: 'Dönüşüm oranı',
    day1Retention: '1. gün elde tutma',
    day7Retention: '7. gün elde tutma',
  },
};

const zh: typeof en = {
  title: '关键指标',
  roleTemplate: '管理员角色',
  coins: '{n} 金币',
  diamonds: '{n} 钻石',
  settlement: {
    title: '每周等级结算',
    last: '最近一次结算：{week} 当周',
    none: '尚未结算任何一周',
    next: '下次运行：{time}（利雅得）',
    failed: '{week} 当周结算失败',
    reason: '原因：{reason}',
    waitingWeeks: '待结算周数：{n}',
    waitingCompanions: '待结算陪玩周数：{n}',
    retryAt: '下次重试：{time}（利雅得）',
    retry: '立即重试',
  },
  roles: {
    SUPER_ADMIN: '超级管理员',
    FINANCE_ADMIN: '财务管理员',
    RISK_ADMIN: '风控管理员',
    CONTENT_ADMIN: '内容管理员',
    SUPPORT_ADMIN: '客服',
  },
  assign: {
    title: '管理员角色',
    choose: '选择角色',
    change: '更改角色',
    confirm: '把 {name} 的角色改为{role}？这会替换该账号现有的权限。',
    yes: '确认',
    no: '取消',
    done: '角色已更改。',
    failed: '角色更改失败。',
  },
  metrics: {
    companionsPending: '待审核陪玩',
    ordersDisputed: '争议订单',
    reviewsRejected: '驳回评价',
    openRiskEvents: '未处理风控',
    rechargePending: '待处理充值',
    totalRechargeUsd: '充值总额（USD）',
    totalOrderCoins: '订单总额（金币）',
    totalRefundCoins: '退款总额（金币）',
    totalStoreRefundCoins: '商店退款通知总额（金币）',
    totalIncomeCoins: '收入总额（钻石）',
    rechargeUserCount: '充值人数',
    orderPlacerCount: '下单人数',
    completedOrderCount: '完成订单数',
    completedOrderCoins: '完成订单金币',
    giftCoins: '送礼金币',
    diamondIncomeApprox: '钻石收入（近似）',
    platformCoins: '平台金币余额',
    platformDiamonds: '平台钻石余额',
    debtUsers: '欠额用户数',
    totalDebtCoins: '欠额总额（金币）',
    visitors: '访客数',
    ctr: '点击率',
    cvr: '转化率',
    day1Retention: '次日留存',
    day7Retention: '7 日留存',
  },
};

export const dashboardCopy = { zh, en, ar, tr } satisfies Record<AdminLocale, typeof en>;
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
