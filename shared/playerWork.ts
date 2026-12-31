export type WorkDay = {
  date: string;
  accepted: number;
  completed: number;
  hours: number;
  matches: number;
  diamonds: number;
};
export type PlayerWork = { days: WorkDay[]; todayByHour: number[] };
export const workPeriods = ['1', '7', '30'] as const;
export type WorkPeriod = typeof workPeriods[number];

export function workSummary(work: PlayerWork, period: WorkPeriod) {
  const days = work.days.slice(-Number(period));
  const totals = days.reduce((sum, day) => ({
    accepted: sum.accepted + day.accepted, completed: sum.completed + day.completed,
    hours: sum.hours + day.hours, matches: sum.matches + day.matches, diamonds: sum.diamonds + day.diamonds,
  }), { accepted: 0, completed: 0, hours: 0, matches: 0, diamonds: 0 });
  const points = period === '1'
    ? work.todayByHour.map((value, i) => ({ label: String(i).padStart(2, '0') + ':00', value }))
    : days.map(day => ({ label: day.date.slice(5), value: day.diamonds }));
  const max = Math.max(0, ...points.map(point => point.value));
  return { totals, max, points: points.map(point => ({ ...point, ratio: max ? point.value / max : 0 })) };
}

export const workCopy = {
  en: {
    title: 'Work stats', '1': 'Today', '7': 'Last 7 days', '30': 'Last 30 days',
    accepted: 'Accepted', completed: 'Completed', hours: 'Booked hours', matches: 'Matches',
    diamonds: 'Order income · diamonds', none: 'No order income in this period',
    note: 'Riyadh time · Completed services only. Income is credited by payment date, excluding gifts.',
    orders: 'My orders', wallet: 'Diamond history', retry: 'Could not load work stats. Retry', loading: 'Loading work stats…',
  },
  ar: {
    title: 'إحصائيات العمل', '1': 'اليوم', '7': 'آخر 7 أيام', '30': 'آخر 30 يومًا',
    accepted: 'الطلبات المقبولة', completed: 'الطلبات المكتملة', hours: 'الساعات المحجوزة', matches: 'المباريات',
    diamonds: 'دخل الطلبات بالماس', none: 'لا يوجد دخل من الطلبات في هذه الفترة',
    note: 'بتوقيت الرياض · الخدمات المكتملة فقط. يُحتسب الدخل بتاريخ الإيداع دون الهدايا.',
    orders: 'طلباتي', wallet: 'سجل الماس', retry: 'تعذّر تحميل الإحصائيات. أعد المحاولة', loading: 'جارٍ تحميل الإحصائيات…',
  },
  tr: {
    title: 'Çalışma istatistikleri', '1': 'Bugün', '7': 'Son 7 gün', '30': 'Son 30 gün',
    accepted: 'Kabul edilen', completed: 'Tamamlanan', hours: 'Satılan saat', matches: 'Maçlar',
    diamonds: 'Sipariş geliri · elmas', none: 'Bu dönemde sipariş geliri yok',
    note: 'Riyad saati · Yalnızca tamamlanan hizmetler. Gelir hesaba geçtiği tarihe göre hesaplanır. Hediyeler hariçtir.',
    orders: 'Siparişlerim', wallet: 'Elmas geçmişi', retry: 'İstatistikler yüklenemedi. Tekrar dene', loading: 'İstatistikler yükleniyor…',
  },
};
export const workMetrics = ['accepted', 'completed', 'hours', 'matches'] as const;
