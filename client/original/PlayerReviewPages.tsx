import { CountLabel } from '../i18n/count';
import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import type { WalletTransaction } from '@shared/types';
import { useApp } from '../app/AppContext';
import { businessApi, type BusinessOrder, type BusinessReview } from '../services/businessApi';
import type { View } from '../router/routes';
import { ResilientImage } from '../components/ResilientImage';
import { CoinIcon } from '../components/ui/CoinIcon';
import { PageHeader } from '../components/PageHeader';
import { EqualTabs } from '../components/SectionNavigation';
import { Chip, FlatRow, FlatRows, GroupLabel, HeaderIconButton, KeyValue, KeyValues, OptionSheet, SectionHeading } from '../components/ui/FlatRows';
import { accountDeletionCopy } from '../components/accountDeletionCopy';
import { isoDay, usePlayerCopy } from './playerCenterCopy';
import { Star, Filter, ChevronRight, SlidersHorizontal, Gamepad2, ChevronDown, ChevronUp, ArrowUpDown, List, Gem, Check } from 'lucide-react';

type Period = 'DAY' | 'WEEK' | 'MONTH' | 'ALL';

export function periodStart(period: Period) {
  if (period === 'ALL') return 0;
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (period === 'WEEK') date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  if (period === 'MONTH') date.setDate(1);
  return date.getTime();
}

type Insights = { accountId?: string; orders: BusinessOrder[]; ledger?: WalletTransaction[]; reviews: BusinessReview[]; ready: boolean };

const emptyInsights: Insights = { orders: [], reviews: [], ready: false };

function usePlayerInsights(kind: 'income' | 'reviews') {
  const { authToken, authUser } = useApp();
  const accountId = authUser?.id;
  const [data, setData] = useState(emptyInsights);
  useEffect(() => {
    if (!authToken || !accountId) return;
    let active = true;
    Promise.all([
      businessApi.listOrders(authToken),
      kind === 'income' ? businessApi.listWalletTransactions(authToken) : Promise.resolve(undefined),
      kind === 'reviews' ? businessApi.listReviews(authToken) : Promise.resolve([]),
    ]).then(([orders, ledger, reviews]) => {
      if (active) setData({ accountId, orders: orders.filter(order => order.userId !== accountId), ledger, reviews, ready: true });
    }).catch(() => {});
    return () => { active = false; };
  }, [kind, authToken, accountId]);
  return data.accountId === accountId ? data : emptyInsights;
}

function completedAt(order: BusinessOrder) {
  return order.completedAt ?? order.updatedAt ?? order.createdAt ?? 0;
}

function buildCustomers(orders: BusinessOrder[], start: number) {
  const grouped = new Map<string, BusinessOrder[]>();
  for (const order of orders) {
    const group = grouped.get(order.userId) ?? [];
    group.push(order);
    grouped.set(order.userId, group);
  }
  return [...grouped].flatMap(([id, group]) => {
    const relevant = group.filter(order => completedAt(order) >= start).sort((a, b) => completedAt(b) - completedAt(a));
    const last = relevant[0];
    if (!last) return [];
    return [{
      id, orderId: last.id, nickname: last.peer?.username || 'Customer', avatar: last.peer?.avatarUrl,
      totalOrders: relevant.length, totalSpend: relevant.reduce((sum, order) => sum + order.totalPrice, 0),
      lastServedAt: completedAt(last), isNew: start ? !group.some(order => completedAt(order) < start) : group.length === 1,
    }];
  });
}

type RatedOrder = { id: string; orderId: string; userName: string; userAvatar?: string | null; rating: number; content: string; accountDeleted?: boolean; timestamp: number; tags: string[] };
type ServiceRating = { name: string; rating: number | null; count: number; tags: { name: string; count: number }[]; reviews: RatedOrder[] };

function buildRatings(orders: BusinessOrder[], reviews: BusinessReview[], gameName?: string): ServiceRating[] {
  const game = (order: BusinessOrder) => order.gameName || order.serviceName;
  const orderById = new Map(orders.map(order => [order.id, order]));
  const groups = new Map<string, RatedOrder[]>();
  for (const order of orders) groups.set(game(order), []);
  if (gameName && !groups.has(gameName)) groups.set(gameName, []);
  for (const review of reviews) {
    const order = orderById.get(review.orderId);
    if (!order || review.userId !== order.userId || review.status !== 'APPROVED') continue;
    groups.get(game(order))?.push({
      id: review.id, orderId: order.id, userName: order.peer?.username ?? 'Customer', userAvatar: order.peer?.avatarUrl,
      rating: review.rating, content: review.accountDeleted ? '' : review.content, accountDeleted: review.accountDeleted, timestamp: review.createdAt, tags: [],
    });
  }
  return [...groups].map(([name, reviews]) => ({
    name, count: reviews.length, rating: reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null,
    tags: [], reviews,
  }));
}

const periods = ['DAY', 'WEEK', 'MONTH', 'ALL'] as const;

const stars = (id: string, value: number, size: string) => [0, 1, 2, 3, 4].map(i => (
  <Star key={`${id}-star-${i}`} className={`${size} fill-current ${i < value ? 'text-yellow-500' : 'text-white/15'}`} aria-hidden="true" />
));

const statBlock = 'min-w-0 rounded-xl bg-white/[0.05] p-3 text-start';

export const IncomeReview = ({ onBack }: { onBack: () => void }) => {
 const { locale: displayLocale } = useI18n();
  const copy = usePlayerCopy();
  const [timeDimension, setTimeDimension] = useState<'DAY' | 'WEEK' | 'MONTH' | 'ALL'>('WEEK');
  const [expandedService, setExpandedService] = useState<string | null>(null);

  const data = usePlayerInsights('income');
  const start = periodStart(timeDimension);
  const income = data.ledger?.filter(entry => entry.type === 'INCOME' && entry.timestamp >= start) ?? [];
  const currentTotal = data.ledger ? income.reduce((sum, entry) => sum + entry.amount, 0) : null;
  const orderById = new Map<string, BusinessOrder>(data.orders.map(order => [order.id, order]));
  const byGame = new Map<string, { amount: number; services: Map<string, number> }>();
  for (const entry of income) {
    const order = entry.referenceId ? orderById.get(entry.referenceId) : undefined;
    const name = order?.gameName || order?.serviceName || 'Game Services';
    const service = order?.serviceName || 'Service';
    const group = byGame.get(name) ?? { amount: 0, services: new Map() };
    group.amount += entry.amount;
    group.services.set(service, (group.services.get(service) ?? 0) + entry.amount);
    byGame.set(name, group);
  }
  const serviceBreakdown = [...byGame].map(([name, item]) => ({
    name, amount: item.amount, subItems: [...item.services].map(([name, amount]) => ({ name, amount })),
  }));
  const amount = (value: number) => value.toLocaleString(intlLocale(displayLocale));
  const chipLabel = {
    DAY: copy('Day', 'يوم', 'Gün'), WEEK: copy('Week', 'أسبوع'), MONTH: copy('Month', 'شهر'), ALL: copy('All', 'الكل'),
  };
  const periodLabel = {
    DAY: copy('Today', 'اليوم'), WEEK: copy('This Week', 'هذا الأسبوع'), MONTH: copy('This Month', 'هذا الشهر'), ALL: copy('All Time', 'كل الأوقات'),
  }[timeDimension];

  return (
    <motion.div className="min-h-screen bg-[#0f071a] pb-20">
      <div className="sticky top-0 z-50 bg-[#0f071a]/95 backdrop-blur-md">
        <PageHeader title={copy('Income Review', 'مراجعة الدخل')} onBack={onBack} />
        <div role="group" aria-label={copy('Time period', 'الفترة الزمنية')} className="flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
          {periods.map(d => (
            <Chip key={`review-trend-time-${d}`} selected={timeDimension === d} pressed={timeDimension === d}
              onClick={() => {
                setTimeDimension(d);
                setExpandedService(null);
              }}>
              {chipLabel[d]}
            </Chip>
          ))}
        </div>
      </div>

      {/* Totals */}
      <div className="p-4 text-center">
        <p className="text-[13px] font-semibold text-gray-400">{copy('Total Income', 'إجمالي الدخل')}</p>
        <p className="flex items-center justify-center gap-1.5 text-[44px] font-extrabold leading-tight text-sky-400">
          <Gem className="size-6 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <bdi>{currentTotal === null ? '—' : amount(currentTotal)}</bdi>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2.5 px-4">
        <div className={statBlock}>
          <p className="text-xs text-gray-400">{copy('Service', 'الخدمة')}</p>
          <b><bdi>{currentTotal === null ? '—' : amount(currentTotal)}</bdi></b>
        </div>
        <div className={statBlock}>
          <p className="text-xs text-gray-400">{copy('Gift', 'الهدايا')}</p>
          <b>—</b>
        </div>
      </div>

      {/* Per-game breakdown */}
      <GroupLabel>{copy('Service Breakdown', 'تفاصيل الخدمات')}</GroupLabel>
      {serviceBreakdown.length === 0 && (
        <p className="px-4 py-3 text-sm text-gray-400">{data.ledger ? copy('No income records for this period.', 'لا توجد سجلات دخل لهذه الفترة.') : '—'}</p>
      )}
      <FlatRows>
        {serviceBreakdown.map((service, idx) => {
          const isExpanded = expandedService === service.name;
          return (
            <div key={`service-${service.name}-${idx}`} className="relative before:absolute before:end-0 before:start-4 before:top-0 before:h-px before:bg-white/[0.08] first:before:hidden">
              <FlatRow title={<bdi>{service.name}</bdi>} description={periodLabel} expanded={isExpanded}
                onClick={() => setExpandedService(isExpanded ? null : service.name)}
                trailing={<span className="flex shrink-0 items-center gap-2">
                  <b className="text-sky-400"><bdi>{amount(service.amount)}</bdi></b>
                  <ChevronRight className={`size-[18px] text-gray-500 transition-transform ${isExpanded ? 'rotate-90' : 'rtl:rotate-180'}`} aria-hidden="true" />
                </span>} />
              {isExpanded && (
                <KeyValues>
                  {service.subItems.map((sub, sIdx) => (
                    <KeyValue key={`sub-${service.name}-${sub.name}-${sIdx}`} indent label={<bdi>{sub.name}</bdi>} value={<bdi>{amount(sub.amount)}</bdi>} />
                  ))}
                </KeyValues>
              )}
            </div>
          );
        })}
      </FlatRows>
    </motion.div>
  );
};

export const CustomerReview = ({ onBack, onNavigate }: { onBack: () => void; onNavigate: (view: View, data?: { orderId: string }) => void }) => {
  const { locale: displayLocale } = useI18n();
  const copy = usePlayerCopy();
  const { myCompanion, locale } = useApp();
  const deletionCopy = accountDeletionCopy(locale);
  const data = usePlayerInsights('reviews');
  const [timeDimension, setTimeDimension] = useState<Period>('WEEK');
  const completed = data.orders.filter(order => order.status === 'COMPLETED' && order.fundingStatus !== 'RELEASED');
  const start = periodStart(timeDimension);
  const customers = buildCustomers(completed, 0);
  const periodCustomers = buildCustomers(completed, start);
  const customerStats = {
    total: periodCustomers.length,
    old: periodCustomers.filter(customer => !customer.isNew).length,
    new: periodCustomers.filter(customer => customer.isNew).length,
  };
  const serviceRatings = buildRatings(completed, data.reviews, myCompanion?.gameName);

  const [showTimeFilter, setShowTimeFilter] = useState(false);

  // New states for drilling
  const [customerListView, setCustomerListView] = useState<'TOTAL' | 'OLD' | 'NEW' | null>(null);
  const [selectedServiceRating, setSelectedServiceRating] = useState<ServiceRating | null>(null);

  // Sorting and filtering for drill-downs
  const [drillSortField, setDrillSortField] = useState<'orders' | 'spend'>('orders');
  const [drillSortOrder, setDrillSortOrder] = useState<'desc' | 'asc'>('desc');
  const [showServiceSwitcher, setShowServiceSwitcher] = useState(false);

  const currentIndex = selectedServiceRating
    ? serviceRatings.findIndex(s => s.name === selectedServiceRating.name)
    : -1;

  const handleServiceSwipe = (direction: 'next' | 'prev') => {
    if (!selectedServiceRating || serviceRatings.length < 2) return;
    const newIndex = direction === 'next'
      ? (currentIndex + 1) % serviceRatings.length
      : (currentIndex - 1 + serviceRatings.length) % serviceRatings.length;
    setSelectedServiceRating(serviceRatings[newIndex]);
  };

  const [selectedReviewTag, setSelectedReviewTag] = useState<string | null>(null);
  const [selectedRatingFilter, setSelectedRatingFilter] = useState<number | null>(null);
  const [reviewSortOrder, setReviewSortOrder] = useState<'DEFAULT' | 'NEWEST' | 'OLDEST' | 'RATING_HIGH' | 'RATING_LOW'>('DEFAULT');
  const [showReviewFilterModal, setShowReviewFilterModal] = useState(false);

  const [customerSortField, setCustomerSortField] = useState<'lastServed' | 'orders' | 'spend'>('lastServed');
  const [customerSortOrder, setCustomerSortOrder] = useState<'asc' | 'desc'>('desc');
  const [showCustomerSort, setShowCustomerSort] = useState(false);

  const sortedCustomers = [...customers].sort((a, b) => {
    let valA, valB;
    if (customerSortField === 'lastServed') {
      valA = a.lastServedAt;
      valB = b.lastServedAt;
    } else if (customerSortField === 'orders') {
      valA = a.totalOrders;
      valB = b.totalOrders;
    } else {
      valA = a.totalSpend;
      valB = b.totalSpend;
    }
    return customerSortOrder === 'desc' ? valB - valA : valA - valB;
  });

  const number = (value: number) => value.toLocaleString(intlLocale(displayLocale));
  const close = copy('Close', 'إغلاق');
  const timePeriod = copy('Time period', 'الفترة الزمنية');
  const periodName = {
    DAY: copy('Today', 'اليوم'), WEEK: copy('Week', 'أسبوع'), MONTH: copy('Month', 'شهر'), ALL: copy('All', 'الكل'),
  };
  const customerType = {
    TOTAL: copy('Total', 'الإجمالي'), OLD: copy('Old', 'قدامى', 'Eski'), NEW: copy('New', 'جدد', 'Yeni'),
  };
  const sortName = {
    lastServed: copy('Time', 'الوقت'), orders: copy('Total Orders', 'إجمالي الطلبات'), spend: copy('Total Spend', 'إجمالي الإنفاق'),
  };
  const reviewSortName = {
    DEFAULT: copy('Recommended', 'موصى به'), NEWEST: copy('Newest First', 'الأحدث أولًا'), OLDEST: copy('Oldest', 'الأقدم'),
    RATING_HIGH: copy('Highest Rating', 'الأعلى تقييمًا'), RATING_LOW: copy('Lowest Rating', 'الأقل تقييمًا'),
  };
  const reviewFiltered = selectedRatingFilter || reviewSortOrder !== 'DEFAULT';
  const resetReviewFilters = () => {
    setSelectedReviewTag(null);
    setSelectedRatingFilter(null);
    setReviewSortOrder('DEFAULT');
  };

  const customerRow = (customer: (typeof customers)[number], key: string) => (
    <FlatRow key={key} inset="avatar" onClick={() => onNavigate('IM_DETAIL', { orderId: customer.orderId })}
      leading={<ResilientImage kind="avatar" src={customer.avatar} alt="" className="size-11 shrink-0 rounded-full object-cover" />}
      title={<bdi>{customer.nickname}</bdi>}
      description={<>
        {number(customer.totalOrders)} <CountLabel noun="Orders" arabic="طلبات" />
        {' · '}<CoinIcon className="me-1 size-3.5 align-[-2px]" textClassName="text-[8px]" /><bdi>{number(customer.totalSpend)}</bdi>
      </>} />
  );

  const drillCustomers = customerListView ? [...periodCustomers].filter(c => {
    if (customerListView === 'NEW') return c.isNew;
    if (customerListView === 'OLD') return !c.isNew;
    return true;
  }).sort((a, b) => {
    const valA = drillSortField === 'orders' ? a.totalOrders : a.totalSpend;
    const valB = drillSortField === 'orders' ? b.totalOrders : b.totalSpend;
    return drillSortOrder === 'desc' ? valB - valA : valA - valB;
  }) : [];

  const handleHeaderBack = () => {
    if (customerListView || selectedServiceRating) {
      setCustomerListView(null);
      setSelectedServiceRating(null);
    } else {
      onBack();
    }
  };

  return (
    <motion.div className="min-h-screen bg-[#0f071a] pb-20">
      <div className="sticky top-0 z-[60] bg-[#0f071a]/95 backdrop-blur-md">
        <PageHeader onBack={handleHeaderBack}
          title={customerListView ? copy('Served Customers', 'العملاء الذين تمت خدمتهم')
            : selectedServiceRating ? <bdi>{selectedServiceRating.name}</bdi> : copy('Customer Review', 'تقييمات العملاء')}
          end={selectedServiceRating ? (
            <HeaderIconButton label={copy('Select Service', 'اختر الخدمة')} onClick={() => setShowServiceSwitcher(true)}>
              <List className="size-[18px]" aria-hidden="true" />
            </HeaderIconButton>
          ) : customerListView ? (
            <HeaderIconButton label={timePeriod} onClick={() => setShowTimeFilter(true)}>
              <Filter className="size-[18px]" aria-hidden="true" />
            </HeaderIconButton>
          ) : undefined} />
        {customerListView && (
          <EqualTabs label={copy('Served Customers', 'العملاء الذين تمت خدمتهم')} selected={customerListView} onSelect={setCustomerListView} options={[
            { id: 'TOTAL', label: customerType.TOTAL },
            { id: 'OLD', label: customerType.OLD },
            { id: 'NEW', label: customerType.NEW },
          ]} />
        )}
      </div>

      {!customerListView && !selectedServiceRating && (
        <>
          {/* Served customers in the chosen period */}
          <SectionHeading title={copy('Served Customers', 'العملاء الذين تمت خدمتهم')} end={
            <Chip label={`${timePeriod}: ${periodName[timeDimension]}`} onClick={() => setShowTimeFilter(true)}>
              {periodName[timeDimension]}<ChevronDown className="size-3.5" aria-hidden="true" />
            </Chip>
          } />
          <div className="grid grid-cols-3 gap-2.5 px-4">
            {(['TOTAL', 'OLD', 'NEW'] as const).map(type => (
              <button type="button"
                key={`review-rating-type-${type}`}
                onClick={() => {
                  setCustomerListView(type);
                  setDrillSortField('orders');
                  setDrillSortOrder('desc');
                }}
                className={`${statBlock} hover:bg-white/[0.08]`}
              >
                <span className="block truncate text-xs text-gray-400">{customerType[type]}</span>
                <b className="text-[22px] leading-tight">
                  {data.ready ? number(customerStats[type.toLowerCase() as keyof typeof customerStats]) : '—'}
                </b>
              </button>
            ))}
          </div>

          {/* One card per service, scrolling sideways */}
          <SectionHeading title={copy('Service Review', 'تقييم الخدمات')} />
          {serviceRatings.length === 0
            ? <p className="px-4 py-3 text-sm text-gray-400">{copy('No service reviews yet.', 'لا توجد تقييمات للخدمات بعد.')}</p>
            : (
              <div className="flex gap-2.5 overflow-x-auto px-4 no-scrollbar">
                {serviceRatings.map((s) => (
                  <button type="button"
                    key={`service-rating-${s.name}`}
                    onClick={() => setSelectedServiceRating(s)}
                    className={`${statBlock} w-[150px] shrink-0 hover:bg-white/[0.08]`}
                  >
                    <Gamepad2 className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                    <span className="mt-1.5 block truncate font-semibold"><bdi>{s.name}</bdi></span>
                    <span className="flex items-center gap-1 text-[13px] text-gray-400">
                      <Star className="size-3.5 fill-current text-yellow-500" aria-hidden="true" />
                      <bdi>{s.rating?.toFixed(1) ?? '—'}</bdi>
                    </span>
                  </button>
                ))}
              </div>
            )}

          {/* Everyone served, with sorting */}
          <SectionHeading title={copy('My customers', 'عملائي')} end={
            <Chip label={`${copy('Sort By', 'الترتيب حسب')}: ${sortName[customerSortField]}`} onClick={() => setShowCustomerSort(true)}>
              <ArrowUpDown className="size-3.5" aria-hidden="true" />{sortName[customerSortField]}
            </Chip>
          } />
          {sortedCustomers.length === 0 && (
            <p className="px-4 py-3 text-sm text-gray-400">{data.ready ? copy('No customers yet.', 'لا يوجد عملاء بعد.') : '—'}</p>
          )}
          <FlatRows>{sortedCustomers.map(customer => customerRow(customer, customer.id))}</FlatRows>
        </>
      )}

      {customerListView && (
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
        >
          {drillCustomers.length === 0 && (
            <p className="px-7 py-14 text-center text-sm text-gray-400">{copy('No customers for this period.', 'لا يوجد عملاء في هذه الفترة.')}</p>
          )}
          <FlatRows>{drillCustomers.map(customer => customerRow(customer, `list-${customer.id}`))}</FlatRows>
        </motion.div>
      )}

      {selectedServiceRating && (
        <motion.div
          key={selectedServiceRating.name}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.2}
          onDragEnd={(_, info) => {
            if (info.offset.x < -100) handleServiceSwipe('next');
            else if (info.offset.x > 100) handleServiceSwipe('prev');
          }}
        >
          {/* Rating summary */}
          <div className="flex items-center gap-4 px-4 py-2">
            <span className="text-[44px] font-extrabold leading-none tracking-tight text-white">
              <bdi>{selectedServiceRating.rating?.toFixed(1) ?? '—'}</bdi>
            </span>
            <div>
              <div className="flex gap-0.5">{stars(`rating-star-summary-${selectedServiceRating.name}`, Math.floor(selectedServiceRating.rating ?? 0), 'size-[15px]')}</div>
              <div className="mt-0.5 text-[13px] text-gray-400">
                {number(selectedServiceRating.count)} <CountLabel noun="reviews" arabic="تقييمات" />
              </div>
            </div>
          </div>

          {/* Tags and filters */}
          <SectionHeading small title={copy('Filter by Tag', 'التصفية حسب الوسم')} end={<>
            {(selectedReviewTag || reviewFiltered) && (
              <button type="button" onClick={resetReviewFilters} className="min-h-11 px-2 text-sm font-semibold text-purple-300">
                {copy('Reset', 'إعادة تعيين')}
              </button>
            )}
            <Chip label={copy('Filter Reviews', 'تصفية التقييمات')} highlight={!!reviewFiltered} onClick={() => setShowReviewFilterModal(true)}>
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />{copy('Filter', 'تصفية')}
            </Chip>
          </>} />
          {(selectedServiceRating.tags.length > 0 || reviewFiltered) && (
            <div className="flex gap-2 overflow-x-auto px-4 no-scrollbar">
              {selectedServiceRating.tags.map((tag, idx) => (
                <Chip key={`tag-filter-${tag.name}-${idx}`} selected={selectedReviewTag === tag.name} pressed={selectedReviewTag === tag.name}
                  onClick={() => setSelectedReviewTag(tag.name === selectedReviewTag ? null : tag.name)}>
                  <bdi>{tag.name}</bdi> <span className="opacity-70">{tag.count}</span>
                </Chip>
              ))}
              {selectedRatingFilter && (
                <span className="inline-flex h-[34px] shrink-0 items-center self-center rounded-full bg-purple-500/15 px-3.5 text-sm font-semibold text-purple-300">
                  {selectedRatingFilter} {copy('Stars', 'نجوم')}
                </span>
              )}
              {reviewSortOrder !== 'DEFAULT' && (
                <span className="inline-flex h-[34px] shrink-0 items-center self-center rounded-full bg-purple-500/15 px-3.5 text-sm font-semibold text-purple-300">
                  {reviewSortName[reviewSortOrder]}
                </span>
              )}
            </div>
          )}

          {/* Reviews */}
          {(() => {
            let filtered = [...selectedServiceRating.reviews];
            if (selectedReviewTag) filtered = filtered.filter(r => r.tags.includes(selectedReviewTag));
            if (selectedRatingFilter) filtered = filtered.filter(r => r.rating === selectedRatingFilter);

            if (reviewSortOrder === 'NEWEST') filtered.sort((a, b) => b.timestamp - a.timestamp);
            else if (reviewSortOrder === 'RATING_HIGH') filtered.sort((a, b) => b.rating - a.rating);

            if (filtered.length === 0) {
              return (
                <div className="px-7 py-14 text-center">
                  <p className="font-bold text-white">{copy('No reviews found', 'لا توجد تقييمات')}</p>
                  <p className="mt-1 text-sm text-gray-400">{copy('Try selecting a different filter or tag', 'جرّب فلترًا أو وسمًا آخر')}</p>
                </div>
              );
            }

            return (
              <div>
                {filtered.map(review => (
                  <div key={`review-detail-${review.id}`} className="px-4 pt-3">
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" className="flex min-h-11 min-w-0 items-center gap-2.5 text-start"
                        onClick={() => onNavigate('IM_DETAIL', { orderId: review.orderId })}>
                        <ResilientImage kind="avatar" src={review.userAvatar} alt="" className="size-9 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                        <span className="min-w-0">
                          <span className="block truncate text-[15px] font-semibold"><bdi>{review.accountDeleted ? deletionCopy.deletedAccount : review.userName}</bdi></span>
                          <span className="flex gap-0.5 py-0.5">{stars(`module-review-${review.id}`, review.rating || 5, 'size-3')}</span>
                        </span>
                      </button>
                      <bdi dir="ltr" className="shrink-0 pt-1 text-xs text-gray-500">{isoDay(review.timestamp)}</bdi>
                    </div>
                    <p dir="auto" className={`ps-[46px] text-[15px] leading-snug [overflow-wrap:anywhere] ${review.accountDeleted ? 'italic text-gray-400' : 'text-gray-100'}`}>
                      {review.accountDeleted ? deletionCopy.deletedReview : `“${review.content}”`}
                    </p>
                    {review.tags.length > 0 && <p className="mt-1 ps-[46px] text-xs text-gray-400">{review.tags.join(' · ')}</p>}
                  </div>
                ))}
              </div>
            );
          })()}
        </motion.div>
      )}

      {showTimeFilter && (
        <OptionSheet label={timePeriod} closeLabel={close} selected={timeDimension} onClose={() => setShowTimeFilter(false)}
          options={periods.map(d => ({ id: d, label: periodName[d] }))}
          onSelect={d => {
            setTimeDimension(d);
            setShowTimeFilter(false);
          }} />
      )}

      {showCustomerSort && (
        <OptionSheet label={copy('Sort By', 'الترتيب حسب')} closeLabel={close} selected={customerSortField} onClose={() => setShowCustomerSort(false)}
          options={(['lastServed', 'orders', 'spend'] as const).map(field => ({
            id: field, label: sortName[field],
            end: customerSortField === field && (customerSortOrder === 'desc' ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronUp className="size-4" aria-hidden="true" />),
          }))}
          onSelect={field => {
            if (customerSortField === field) {
              setCustomerSortOrder(customerSortOrder === 'desc' ? 'asc' : 'desc');
            } else {
              setCustomerSortField(field);
              setCustomerSortOrder('desc');
            }
            setShowCustomerSort(false);
          }} />
      )}

      {showServiceSwitcher && selectedServiceRating && (
        <OptionSheet label={copy('Select Service', 'اختر الخدمة')} closeLabel={close} selected={selectedServiceRating.name} onClose={() => setShowServiceSwitcher(false)}
          options={serviceRatings.map(s => ({
            id: s.name, label: <bdi>{s.name}</bdi>,
            description: <span className="inline-flex items-center gap-1"><Star className="size-3 fill-current text-yellow-500" aria-hidden="true" /><bdi>{s.rating?.toFixed(1) ?? '—'}</bdi></span>,
          }))}
          onSelect={name => {
            const next = serviceRatings.find(s => s.name === name);
            if (next) setSelectedServiceRating(next);
            setShowServiceSwitcher(false);
          }} />
      )}

      {/* Rating and order filters for the review list */}
      {showReviewFilterModal && (
        <div className="fixed inset-0 z-[100] flex items-end bg-black/60" onClick={() => setShowReviewFilterModal(false)}>
          <motion.section
            role="dialog" aria-modal="true" aria-label={copy('Filter Reviews', 'تصفية التقييمات')}
            initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            onClick={event => event.stopPropagation()}
            onKeyDown={event => { if (event.key === 'Escape') setShowReviewFilterModal(false); }}
            className="mx-auto max-h-[80dvh] w-full max-w-2xl overflow-y-auto rounded-t-[20px] bg-[#1a102a] pb-[calc(16px+env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between gap-2 pe-2 ps-4 pt-2">
              <h2 className="text-[17px] font-bold text-white">{copy('Filter Reviews', 'تصفية التقييمات')}</h2>
              <button type="button" onClick={() => setShowReviewFilterModal(false)} className="min-h-11 px-2 text-sm font-semibold text-purple-300">{close}</button>
            </div>

            <GroupLabel>{copy('Rating', 'التقييم')}</GroupLabel>
            <div className="flex flex-wrap gap-x-2 px-4">
              {[5, 4, 3, 2, 1].map(r => (
                <Chip key={`review-rating-option-${r}`} selected={selectedRatingFilter === r} pressed={selectedRatingFilter === r}
                  onClick={() => setSelectedRatingFilter(r === selectedRatingFilter ? null : r)}>
                  {r} {copy('Stars', 'نجوم')}
                </Chip>
              ))}
            </div>

            <GroupLabel>{copy('Sort By', 'الترتيب حسب')}</GroupLabel>
            <FlatRows>
              {(['DEFAULT', 'NEWEST', 'RATING_HIGH', 'RATING_LOW'] as const).map(sort => (
                <FlatRow key={`sort-${sort}`} title={reviewSortName[sort]} onClick={() => setReviewSortOrder(sort)}
                  trailing={reviewSortOrder === sort ? <Check className="size-6 shrink-0 text-purple-300" aria-hidden="true" /> : <span />} />
              ))}
            </FlatRows>

            <div className="px-4 pt-3">
              <button type="button"
                onClick={() => setShowReviewFilterModal(false)}
                className="h-12 w-full rounded-[14px] bg-purple-600 font-bold text-white transition-transform active:scale-[0.97]"
              >
                {copy('Apply Filters', 'تطبيق الفلاتر')}</button>
            </div>
          </motion.section>
        </div>
      )}
    </motion.div>
  );
};
