import { CountLabel } from '../i18n/count';
import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { WalletTransaction } from '@shared/types';
import { useApp } from '../app/AppContext';
import { businessApi, type BusinessOrder, type BusinessReview } from '../services/businessApi';
import type { View } from '../router/routes';
import { ResilientImage } from '../components/ResilientImage';
import { CoinIcon } from '../components/ui/CoinIcon';
import { accountDeletionCopy } from '../components/accountDeletionCopy';
import { TrendingUp, Gift, Star, Filter, MessageCircle, ChevronRight, ArrowLeft, BarChart3, SlidersHorizontal, Gamepad2, ChevronDown, ChevronUp, ArrowUpDown, LayoutList, Gem, X } from 'lucide-react';

const GlassCard = ({ children, className = "", onClick }: { children: ReactNode, className?: string, onClick?: () => void, key?: string }) => (
  <div
    onClick={onClick}
    className={`bg-white/[0.04] backdrop-blur-2xl border border-white/[0.07] rounded-3xl overflow-hidden shadow-sm transition-all duration-200 ${className} ${onClick ? 'cursor-pointer active:scale-[0.98]' : ''}`}
  >
    {children}
  </div>
);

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

export const IncomeReview = ({ onBack }: { onBack: () => void }) => {
 const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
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

  return (
    <motion.div
      className="min-h-screen pb-20 bg-[#0f071a]"
    >
      <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-xl border-b border-white/[0.07] p-4">
        <div className="flex items-center justify-between relative">
          <button onClick={onBack} aria-label={localizeStatic("Back")} className="p-2 bg-white/[0.04] rounded-xl border border-white/[0.07] relative z-10 transition-all active:scale-95">
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
          </button>
          <h1 className="text-lg font-black text-white absolute left-1/2 -translate-x-1/2 uppercase tracking-tight"><SourceLabel text={"Income Review"} /></h1>
          <div className="w-10" />
        </div>
      </div>

      <div className="p-6 space-y-4">
        {/* Statistics Cards */}
        <div className="flex flex-col gap-4">
          <div className="flex bg-white/[0.04] rounded-2xl p-1.5 border border-white/[0.07] self-start">
            {(['DAY', 'WEEK', 'MONTH', 'ALL'] as const).map(d => (
                <button
                  key={`review-trend-time-${d}`}
                  onClick={() => {
                    setTimeDimension(d);
                    setExpandedService(null);
                  }}
                  className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                    timeDimension === d ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/20' : 'text-gray-500 hover:text-white'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4">
              <GlassCard className="p-6 bg-gradient-to-br from-purple-600/20 to-transparent border-purple-500/30">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-[10px] font-black text-purple-300 uppercase tracking-widest mb-1 opacity-60"><SourceLabel text={"Total Income"} /></p>
                    <div className="flex items-center gap-2">
                      <span className="text-4xl font-black text-white leading-none">{currentTotal?.toLocaleString(intlLocale(displayLocale)) ?? '—'}</span>
                      <div className="flex items-center justify-center -mb-0.5">
                        <Gem className="w-5 h-5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 bg-purple-500/10 rounded-2xl text-purple-400">
                    <TrendingUp className="w-8 h-8" />
                  </div>
                </div>
              </GlassCard>

              <div className="grid grid-cols-2 gap-4">
                <GlassCard className="p-5 space-y-3 bg-gradient-to-b from-white/[0.02] to-transparent">
                  <div className="flex items-center justify-between">
                    <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
                      <BarChart3 className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={"Service"} /></p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-xl font-black text-white">{currentTotal?.toLocaleString(intlLocale(displayLocale)) ?? '—'}</p>
                      <Gem className="w-4 h-4" />
                    </div>
                  </div>
                </GlassCard>

                <GlassCard className="p-5 space-y-3 bg-gradient-to-b from-white/[0.02] to-transparent">
                  <div className="flex items-center justify-between">
                    <div className="p-2 rounded-xl bg-pink-500/10 text-pink-400">
                      <Gift className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={"Gift"} /></p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-xl font-black text-white">—</p>
                      <Gem className="w-4 h-4" />
                    </div>
                  </div>
                </GlassCard>
              </div>
          </div>
        </div>
      </div>

      {/* Service Detail Breakdown */}
      <div className="p-6 pt-0 space-y-4">
        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Service Breakdown"} /></p>

        <div className="space-y-3">
          {serviceBreakdown.length === 0 && <p className="px-2 py-4 text-sm text-gray-400">{data.ledger ? <SourceLabel text={"No income records for this period."} /> : '—'}</p>}
          {serviceBreakdown.map((service, idx) => {
            const isExpanded = expandedService === service.name;
            const value = service.amount;

            return (
                  <div key={`service-${service.name}-${idx}`} className="space-y-2">
                <GlassCard
                  onClick={() => setExpandedService(isExpanded ? null : service.name)}
                  className={`p-4 flex items-center justify-between transition-all ${isExpanded ? 'border-purple-500/50 bg-white/10' : ''}`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${isExpanded ? 'bg-purple-500/20 text-purple-400 border-purple-500/30' : 'bg-white/[0.04] text-gray-400 border-white/[0.07]'}`}>
                      <BarChart3 className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-white">{service.name}</p>
                      <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                        {timeDimension === 'DAY' ? <SourceLabel text={"Today"} /> : timeDimension === 'WEEK' ? <SourceLabel text={"This Week"} /> : timeDimension === 'MONTH' ? <SourceLabel text={"This Month"} /> : <SourceLabel text={"All Time"} />}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="flex items-center gap-1 justify-end">
                        <span className="text-base font-black text-white">{value}</span>
                        <Gem className="w-3 h-3" />
                      </div>
                    </div>
                    <motion.div
                      animate={{ rotate: isExpanded ? 90 : 0 }}
                      className="text-gray-500"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </motion.div>
                  </div>
                </GlassCard>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden px-2"
                    >
                      <div className="bg-white/[0.04] rounded-2xl border border-white/[0.07] p-4 space-y-3">
                        {service.subItems.map((sub, sIdx) => {
                          const subValue = sub.amount;
                          return (
                            <div key={`sub-${service.name}-${sub.name}-${sIdx}`} className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                                <span className="text-xs text-gray-400 font-medium">{sub.name}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-bold text-white">{subValue}</span>
                                <Gem className="w-2.5 h-2.5" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

export const CustomerReview = ({ onBack, onNavigate }: { onBack: () => void; onNavigate: (view: View, data?: { orderId: string }) => void }) => {
  const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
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
  const [showDrillSort, setShowDrillSort] = useState(false);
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

  return (
    <motion.div
      className="min-h-screen pb-20 bg-[#0f071a]"
    >
      {/* Header - Fixed */}
      <div className="sticky top-0 z-[60] bg-[#0f071a]/80 backdrop-blur-xl border-b border-white/[0.07] p-6">
        <div className="flex items-center justify-between relative">
          <button aria-label={localizeStatic("Back")}
            onClick={() => {
              if (customerListView || selectedServiceRating) {
                setCustomerListView(null);
                setSelectedServiceRating(null);
              } else {
                onBack();
              }
            }}
            className="p-2 bg-white/[0.04] rounded-xl border border-white/[0.07] relative z-10"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
          </button>
          <h1 className="text-xl font-bold absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
            {customerListView ? <SourceLabel text={"Served Customers"} /> :
             selectedServiceRating ? selectedServiceRating.name : <SourceLabel text={"Customer Review"} />}
          </h1>

          <div className="flex items-center gap-2 relative z-10">
            {selectedServiceRating && (
              <div className="relative">
                <button
                  onClick={() => setShowServiceSwitcher(!showServiceSwitcher)}
                  className={`p-1.5 rounded-lg border transition-all ${showServiceSwitcher ? 'bg-purple-600 border-purple-500 shadow-lg' : 'bg-white/[0.04] border-white/[0.07] text-gray-400'}`}
                >
                  <LayoutList className="w-4 h-4" />
                </button>
                <AnimatePresence>
                  {showServiceSwitcher && (
                    <>
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setShowServiceSwitcher(false)}
                        className="fixed inset-0 z-[1000]"
                      />
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        className="absolute right-0 mt-2 w-56 bg-[#1a102a] border border-white/[0.07] rounded-2xl shadow-2xl z-[120] overflow-hidden max-h-[300px] overflow-y-auto p-2"
                      >
                        <div className="p-2 text-[10px] font-black text-gray-500 uppercase tracking-widest border-b border-white/[0.06] mb-1"><SourceLabel text={"Select Service"} /></div>
                        {serviceRatings.map(s => (
                          <button
                            key={`switcher-top-${s.name}`}
                            onClick={() => {
                              setSelectedServiceRating(s);
                              setShowServiceSwitcher(false);
                            }}
                            className={`w-full text-left p-3 rounded-xl transition-all ${selectedServiceRating?.name === s.name ? 'bg-purple-600 text-white' : 'text-gray-400 hover:bg-white/5'}`}
                          >
                            <p className="text-xs font-bold">{s.name}</p>
                            <div className="flex items-center gap-1 mt-0.5 opacity-60">
                              <Star className="w-2.5 h-2.5 text-yellow-500 fill-current" />
                              <span className="text-[10px]">{s.rating ?? '—'}</span>
                            </div>
                          </button>
                        ))}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            )}

            {customerListView && (
              <div className="relative">
                <button
                  aria-label={localizeStatic("Time period")} onClick={() => setShowTimeFilter(!showTimeFilter)}
                  className={`p-1.5 rounded-lg border transition-all ${showTimeFilter ? 'bg-purple-600 border-purple-500 shadow-lg' : 'bg-white/[0.04] border-white/[0.07] text-gray-400'}`}
                >
                  <Filter className="w-4 h-4" />
                </button>
                <AnimatePresence>
                  {showTimeFilter && (
                    <>
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setShowTimeFilter(false)}
                        className="fixed inset-0 z-[1000]"
                      />
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        className="absolute right-0 mt-2 w-40 bg-[#1a102a] border border-white/[0.07] rounded-2xl shadow-2xl z-[80] overflow-hidden"
                      >
                        {(['DAY', 'WEEK', 'MONTH', 'ALL'] as const).map(d => (
                          <button
                            key={`review-customer-time-${d}`}
                            onClick={() => {
                              setTimeDimension(d);
                              setShowTimeFilter(false);
                            }}
                            className={`w-full text-left p-4 text-[10px] font-black uppercase tracking-widest transition-all border-b border-white/[0.06] last:border-0 ${
                              timeDimension === d ? 'bg-purple-600 text-white' : 'text-gray-500 hover:bg-white/5'
                            }`}
                          >
                            {d === 'DAY' ? <SourceLabel text={"Today"} /> : d === 'WEEK' ? <SourceLabel text={"Week"} /> : d === 'MONTH' ? <SourceLabel text={"Month"} /> : <SourceLabel text={"All"} />}
                          </button>
                        ))}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-8">
        {!customerListView && !selectedServiceRating && (
          <>
            {/* Service Quality Breakdown */}
            <div className="space-y-4">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between px-2">
                  <div className="space-y-0.5">
                    <p className="text-[14px] font-black text-white uppercase tracking-wider leading-none"><SourceLabel text={"Served Customers"} /></p>
                  </div>
                  <div className="relative">
                    <button
                      aria-label={localizeStatic("Time period")} onClick={() => setShowTimeFilter(!showTimeFilter)}
                      className="px-3 py-2 bg-white/[0.04] rounded-xl border border-white/[0.07] text-gray-400 hover:text-purple-400 transition-all active:scale-95 flex items-center gap-2"
                    >
                      <Filter className="w-4 h-4" />
                      <span className="text-[10px] font-black uppercase tracking-widest">
                        {timeDimension === 'DAY' ? <SourceLabel text={"Today"} /> : timeDimension === 'WEEK' ? <SourceLabel text={"Week"} /> : timeDimension === 'MONTH' ? <SourceLabel text={"Month"} /> : <SourceLabel text={"All"} />}
                      </span>
                    </button>
                    <AnimatePresence>
                      {showTimeFilter && (
                        <>
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowTimeFilter(false)}
                            className="fixed inset-0 z-[70]"
                          />
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            className="absolute right-0 mt-2 w-40 bg-[#1a102a] border border-white/[0.07] rounded-2xl shadow-2xl z-[80] overflow-hidden"
                          >
                            {(['DAY', 'WEEK', 'MONTH', 'ALL'] as const).map(d => (
                              <button
                                key={`review-stats-time-${d}`}
                                onClick={() => {
                                  setTimeDimension(d);
                                  setShowTimeFilter(false);
                                }}
                                className={`w-full text-left p-4 text-[10px] font-black uppercase tracking-widest transition-all border-b border-white/[0.06] last:border-0 ${
                                  timeDimension === d ? 'bg-purple-600 text-white' : 'text-gray-500 hover:bg-white/5'
                                }`}
                              >
                                {d === 'DAY' ? <SourceLabel text={"Today"} /> : d === 'WEEK' ? <SourceLabel text={"Week"} /> : d === 'MONTH' ? <SourceLabel text={"Month"} /> : <SourceLabel text={"All"} />}
                              </button>
                            ))}
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {(['TOTAL', 'OLD', 'NEW'] as const).map(type => (
                    <GlassCard
                      key={`review-rating-type-${type}`}
                      onClick={() => {
                        setCustomerListView(type);
                        setDrillSortField('orders');
                        setDrillSortOrder('desc');
                      }}
                      className="min-w-0 px-2 py-5 flex flex-col items-center justify-center text-center space-y-2 border-white/[0.06] hover:border-purple-500/30 bg-gradient-to-b from-white/[0.02] to-transparent"
                    >
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={type} /></p>
                      <p className={`text-2xl font-black ${type === 'TOTAL' ? 'text-white' : type === 'OLD' ? 'text-blue-400' : 'text-green-400'}`}>
                        {data.ready ? customerStats[type.toLowerCase() as keyof typeof customerStats] : '—'}
                      </p>
                    </GlassCard>
                  ))}
                </div>
              </div>
            </div>

            {/* Service Review Cards (Horizontal Scroll) */}
            <div className="space-y-4">
              <p className="text-[14px] font-black text-white uppercase tracking-wider leading-none px-2"><SourceLabel text={"Service Review"} /></p>
              <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-hide -mx-6 px-6">
                {serviceRatings.length === 0 && <p className="py-4 text-sm text-gray-400"><SourceLabel text={"No service reviews yet."} /></p>}
                {serviceRatings.map((s) => (
                  <GlassCard
                    key={`service-rating-${s.name}`}
                    onClick={() => setSelectedServiceRating(s)}
                    className="min-w-[160px] flex-shrink-0 p-4 flex flex-col items-center gap-3 border-white/[0.06] hover:border-purple-500/30 bg-gradient-to-br from-white/[0.03] to-transparent text-center"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center">
                      <Gamepad2 className="w-6 h-6 text-purple-400" />
                    </div>
                    <div>
                      <p className="font-bold text-white text-xs leading-tight line-clamp-1">{s.name}</p>
                      <div className="flex items-center justify-center gap-1 mt-1">
                        <Star className="w-3 h-3 text-yellow-500 fill-current" />
                        <span className="text-xs text-white font-bold">{s.rating?.toFixed(1) ?? '—'}</span>
                      </div>
                    </div>
                  </GlassCard>
                ))}
              </div>
            </div>

            {!customerListView && !selectedServiceRating && (
              <div className="space-y-4">
                {/* Sorting UI */}
                <div className="flex items-center justify-between px-2">
                  <p className="text-[14px] font-black text-white uppercase tracking-wider leading-none"><SourceLabel text={"My customers"} /></p>
                  <div className="relative">
                    <button
                      onClick={() => setShowCustomerSort(!showCustomerSort)}
                      className="px-4 py-2 bg-purple-600/10 border border-purple-500/20 rounded-xl text-purple-400 hover:bg-purple-600/20 transition-all active:scale-95 flex items-center gap-2 group shadow-lg shadow-purple-500/5"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 group-hover:rotate-180 transition-transform duration-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest">
                        {customerSortField === 'lastServed' ? <SourceLabel text={"Time"} /> : customerSortField === 'orders' ? <SourceLabel text={"Orders"} /> : <SourceLabel text={"Spend"} />}
                      </span>
                      <ChevronDown className={`w-3 h-3 transition-transform duration-300 ${showCustomerSort ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence>
                      {showCustomerSort && (
                        <>
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowCustomerSort(false)}
                            className="fixed inset-0 z-[70]"
                          />
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            className="absolute right-0 mt-2 w-48 bg-[#1a102a] border border-white/[0.07] rounded-2xl shadow-2xl z-[80] overflow-hidden"
                          >
                            {[
                              { field: 'lastServed', label: 'Time' },
                              { field: 'orders', label: 'Total Orders' },
                              { field: 'spend', label: 'Total Spend' }
                            ].map(option => (
                              <button
                                key={`sort-opt-${option.field}`}
                                onClick={() => {
                                  if (customerSortField === option.field) {
                                    setCustomerSortOrder(customerSortOrder === 'desc' ? 'asc' : 'desc');
                                  } else {
                                    setCustomerSortField(option.field as any);
                                    setCustomerSortOrder('desc');
                                  }
                                  setShowCustomerSort(false);
                                }}
                                className={`w-full text-left p-4 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-between ${
                                  customerSortField === option.field ? 'bg-purple-600/20 text-purple-400' : 'text-gray-500 hover:bg-white/5'
                                }`}
                              >
                                <span><SourceLabel text={option.label} /></span>
                                {customerSortField === option.field && (
                                  customerSortOrder === 'desc' ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />
                                )}
                              </button>
                            ))}
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {sortedCustomers.length === 0 && <p className="px-2 py-4 text-sm text-gray-400">{data.ready ? <SourceLabel text={"No customers yet."} /> : '—'}</p>}
                {sortedCustomers.map(customer => (
                  <GlassCard
                    key={customer.id}
                    className="p-4"
                    onClick={() => onNavigate('IM_DETAIL', { orderId: customer.orderId })}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <ResilientImage kind="avatar"
                          src={customer.avatar}
                          alt=""
                          className="w-14 h-14 rounded-2xl object-cover border-2 border-white/[0.06] shadow-xl"
                        />
                        <div>
                          <p className="text-base font-black text-white">{customer.nickname}</p>
                          <div className="flex items-center gap-2 mt-1">
                             <div className="bg-white/[0.04] px-2 py-0.5 rounded border border-white/[0.06] flex items-center gap-1">
                                <span className="text-[10px] font-black text-purple-400">{customer.totalOrders.toLocaleString(intlLocale(displayLocale))}</span>{' '}
                                <span className="text-[8px] text-gray-500 font-bold uppercase tracking-tighter"><CountLabel noun="Orders" /></span>
                             </div>
                             <div className="bg-white/[0.04] px-2 py-0.5 rounded border border-white/[0.06] flex items-center gap-1">
                                <span className="text-[10px] font-black text-yellow-500">{customer.totalSpend.toLocaleString(intlLocale(displayLocale))}</span>
                                <CoinIcon className="w-2 h-2" />
                             </div>
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-gray-700" />
                    </div>
                  </GlassCard>
                ))}
              </div>
            )}
          </>
        )}

        {customerListView && (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-6"
          >
            {/* View Switcher Tabs inside Drill Down */}
            <div className="flex p-1 bg-white/[0.04] rounded-2xl border border-white/[0.07] mx-1">
              {(['TOTAL', 'OLD', 'NEW'] as const).map(type => (
                <button
                  key={`drill-tab-${type}`}
                  onClick={() => setCustomerListView(type)}
                  className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                    customerListView === type ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/20' : 'text-gray-500 hover:text-white'
                  }`}
                >
                  <SourceLabel text={type} />
                </button>
              ))}
            </div>

            <div className="space-y-4">
              {periodCustomers.length === 0 && <p className="px-2 py-4 text-sm text-gray-400"><SourceLabel text={"No customers for this period."} /></p>}
              {[...periodCustomers].filter(c => {
               if (customerListView === 'TOTAL') return true;
               if (customerListView === 'NEW') return c.isNew;
               if (customerListView === 'OLD') return !c.isNew;
               return true;
            }).sort((a, b) => {
              const valA = drillSortField === 'orders' ? a.totalOrders : a.totalSpend;
              const valB = drillSortField === 'orders' ? b.totalOrders : b.totalSpend;
              return drillSortOrder === 'desc' ? valB - valA : valA - valB;
            }).map(customer => (
              <GlassCard
                key={`list-${customer.id}`}
                className="p-4"
                onClick={() => onNavigate('IM_DETAIL', { orderId: customer.orderId })}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <ResilientImage kind="avatar"
                      src={customer.avatar}
                      alt=""
                      className="w-12 h-12 rounded-2xl object-cover border border-white/[0.07] shadow-xl"
                    />
                    <div>
                      <p className="text-sm font-black text-white">{customer.nickname}</p>
                      <div className="flex items-center gap-2 mt-1">
                         <div className="bg-white/[0.04] px-2 py-0.5 rounded border border-white/[0.06] flex items-center gap-1">
                            <span className="text-[10px] font-black text-purple-400">{customer.totalOrders.toLocaleString(intlLocale(displayLocale))}</span>{' '}
                            <span className="text-[8px] text-gray-500 font-bold uppercase tracking-tighter"><CountLabel noun="Orders" /></span>
                         </div>
                         <div className="bg-white/[0.04] px-2 py-0.5 rounded border border-white/[0.06] flex items-center gap-1">
                            <span className="text-[10px] font-black text-yellow-500">{customer.totalSpend.toLocaleString(intlLocale(displayLocale))}</span>
                            <CoinIcon className="w-2 h-2" />
                         </div>
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-800" />
                </div>
              </GlassCard>
            ))}
            </div>
          </motion.div>
        )}

        {selectedServiceRating && (
          <div className="space-y-8 relative">
            <motion.div
              key={selectedServiceRating.name}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragEnd={(_, info) => {
                if (info.offset.x < -100) handleServiceSwipe('next');
                else if (info.offset.x > 100) handleServiceSwipe('prev');
              }}
              className="space-y-8"
            >
              {/* Rating Summary (Matched to Profile Styles EXACTLY) */}
            <GlassCard className="p-8 flex items-center justify-between bg-white/[0.03] border-white/[0.06] rounded-[32px] overflow-hidden relative group">
              <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 via-transparent to-transparent opacity-50" />
              <div className="relative z-10 flex flex-col gap-3">
                <div className="flex items-baseline">
                  <span className="text-7xl font-bold text-white tracking-tighter">
                    {selectedServiceRating.rating?.toFixed(1) ?? '—'}
                  </span>
                </div>
                <div className="flex gap-1.5 px-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={`rating-star-summary-${selectedServiceRating.name}-${i}`}
                      className={`w-5 h-5 ${i < Math.floor(selectedServiceRating.rating ?? 0) ? 'text-yellow-400 fill-current' : 'text-white/10'}`}
                    />
                  ))}
                </div>
              </div>
              <div className="relative z-10 text-right">
                <div className="text-white/30 text-lg font-medium tracking-tight">
                  {selectedServiceRating.count.toLocaleString(intlLocale(displayLocale))} <CountLabel noun="reviews" /></div>
              </div>
            </GlassCard>

            {/* Tags Like Profile View */}
            <div className="space-y-4">
              <div className="flex justify-between items-center px-1">
                <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest"><SourceLabel text={"Filter by Tag"} /></h3>
                <div className="flex items-center gap-3">
                  {(selectedReviewTag || selectedRatingFilter || reviewSortOrder !== 'DEFAULT') && (
                    <button
                      onClick={() => {
                        setSelectedReviewTag(null);
                        setSelectedRatingFilter(null);
                        setReviewSortOrder('DEFAULT');
                      }}
                      className="text-[10px] font-bold text-purple-400 uppercase tracking-widest hover:text-purple-300 transition-colors"
                    >
                      <SourceLabel text={"Reset"} /></button>
                  )}
                  <button
                    aria-label={localizeStatic("Filter Reviews")} onClick={() => setShowReviewFilterModal(true)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-all ${
                      selectedRatingFilter || reviewSortOrder !== 'DEFAULT'
                        ? 'bg-purple-600/20 border-purple-500/50 text-purple-400'
                        : 'bg-white/[0.04] border-white/[0.07] text-gray-400'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span className="text-[10px] font-bold uppercase tracking-wider"><SourceLabel text={"Filter"} /></span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 px-1">
                {selectedServiceRating.tags.map((tag, idx) => (
                  <button
                    key={`tag-filter-${tag.name}-${idx}`}
                    onClick={() => setSelectedReviewTag(tag.name === selectedReviewTag ? null : tag.name)}
                    className={`px-4 py-2 rounded-2xl border transition-all flex items-center gap-2 ${
                      selectedReviewTag === tag.name
                        ? 'bg-purple-600/20 border-purple-500/50'
                        : 'bg-white/[0.04] border-white/[0.07] hover:bg-white/10'
                    }`}
                  >
                    <span className={`text-xs font-bold ${selectedReviewTag === tag.name ? 'text-purple-400' : 'text-gray-300'}`}>
                      {tag.name}
                    </span>
                    <span className="text-xs font-bold text-gray-500">
                      {tag.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Active Filters Display like App.tsx */}
            {(selectedRatingFilter || reviewSortOrder !== 'DEFAULT') && (
              <div className="flex flex-wrap gap-2 px-1">
                {selectedRatingFilter && (
                  <div className="px-3 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center gap-1.5">
                    <Star className="w-2.5 h-2.5 text-yellow-500 fill-current" />
                    <span className="text-[10px] font-bold text-purple-400">{selectedRatingFilter} <SourceLabel text={"Stars"} /></span>
                  </div>
                )}
                {reviewSortOrder !== 'DEFAULT' && (
                  <div className="px-3 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20">
                    <span className="text-[10px] font-bold text-purple-400">
                      {reviewSortOrder === 'NEWEST' ? <SourceLabel text={"Newest"} /> :
                       reviewSortOrder === 'OLDEST' ? <SourceLabel text={"Oldest"} /> :
                       reviewSortOrder === 'RATING_HIGH' ? <SourceLabel text={"Highest Rating"} /> : <SourceLabel text={"Lowest Rating"} />}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Review List List Like Profile View */}
            <div className="space-y-4">
              {(() => {
                let filtered = [...selectedServiceRating.reviews];
                if (selectedReviewTag) filtered = filtered.filter(r => r.tags.includes(selectedReviewTag));
                if (selectedRatingFilter) filtered = filtered.filter(r => r.rating === selectedRatingFilter);

                if (reviewSortOrder === 'NEWEST') filtered.sort((a, b) => b.timestamp - a.timestamp);
                else if (reviewSortOrder === 'RATING_HIGH') filtered.sort((a, b) => b.rating - a.rating);

                if (filtered.length === 0) {
                  return (
                    <div className="py-20 text-center space-y-4">
                      <div className="w-16 h-16 bg-white/[0.04] rounded-full flex items-center justify-center mx-auto border border-white/5">
                        <MessageCircle className="w-8 h-8 text-gray-700" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-white font-bold"><SourceLabel text={"No reviews found"} /></p>
                        <p className="text-xs text-gray-500"><SourceLabel text={"Try selecting a different filter or tag"} /></p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-4 px-1">
                    {filtered.map((review: any) => (
                      <GlassCard key={`review-detail-${review.id}`} className="p-5 space-y-4 border-white/5">
                        <div className="flex justify-between items-start">
                          <div
                            className="flex items-center gap-3 cursor-pointer group"
                            onClick={() => onNavigate('IM_DETAIL', { orderId: review.orderId })}
                          >
                            <ResilientImage kind="avatar"
                              src={review.userAvatar}
                              className="w-12 h-12 rounded-full object-cover border-2 border-white/[0.06] group-hover:border-purple-500/50 transition-all font-bold"
                              referrerPolicy="no-referrer"
                            />
                            <div>
                              <p className="text-sm font-bold group-hover:text-purple-400 transition-colors">{review.accountDeleted ? deletionCopy.deletedAccount : review.userName}</p>
                              <div className="flex gap-0.5 mt-0.5">
                                {[0, 1, 2, 3, 4].map((i) => (
                                  <Star key={`module-review-${review.id}-star-${i}`} className={`w-2.5 h-2.5 ${i < (review.rating || 5) ? 'text-yellow-500 fill-current' : 'text-gray-700'}`} />
                                ))}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-gray-600 uppercase tracking-widest">
                            {new Date(review.timestamp).toLocaleDateString(intlLocale(displayLocale))}
                          </span>
                        </div>
                        <p dir="auto" className={`text-sm leading-relaxed ${review.accountDeleted ? 'italic text-gray-400' : 'text-gray-300 font-medium'}`}>{review.accountDeleted ? deletionCopy.deletedReview : review.content}</p>
                      </GlassCard>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Sync Filter Modal like App.tsx */}
            <AnimatePresence>
              {showReviewFilterModal && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setShowReviewFilterModal(false)}
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
                  />
                  <motion.div
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    className="fixed bottom-0 left-0 right-0 bg-[#211332] border-t border-white/[0.07] rounded-t-[32px] p-6 z-[101] max-h-[80vh] overflow-y-auto"
                  >
                    <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-black text-white"><SourceLabel text={"Filter Reviews"} /></h3>
                      <button onClick={() => setShowReviewFilterModal(false)} className="p-2 bg-white/[0.04] rounded-full"><X className="w-5 h-5"/></button>
                    </div>

                    <div className="space-y-6">
                      <div className="space-y-3">
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={"Rating"} /></p>
                        <div className="flex flex-wrap gap-2">
                          {[5, 4, 3, 2, 1].map(r => (
                            <button
                              key={`review-rating-option-${r}`}
                              onClick={() => setSelectedRatingFilter(r === selectedRatingFilter ? null : r)}
                              className={`px-4 py-2 rounded-xl border flex items-center gap-2 transition-all ${
                                selectedRatingFilter === r ? 'bg-yellow-500/20 border-yellow-500/50 text-yellow-500' : 'bg-white/[0.04] border-white/[0.07] text-gray-400'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${selectedRatingFilter === r ? 'fill-current' : ''}`} />
                              <span className="text-xs font-bold">{r} <SourceLabel text={"Stars"} /></span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={"Sort By"} /></p>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { id: 'DEFAULT', label: 'Recommended' },
                            { id: 'NEWEST', label: 'Newest First' },
                            { id: 'RATING_HIGH', label: 'Highest Rating' },
                            { id: 'RATING_LOW', label: 'Lowest Rating' }
                          ].map(sort => (
                            <button
                              key={`sort-${sort.id}`}
                              onClick={() => setReviewSortOrder(sort.id as any)}
                              className={`px-4 py-3 rounded-xl border text-xs font-bold transition-all ${
                                reviewSortOrder === sort.id ? 'bg-purple-600/20 border-purple-500/50 text-purple-400' : 'bg-white/[0.04] border-white/[0.07] text-gray-400'
                              }`}
                            >
                              <SourceLabel text={sort.label} />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => setShowReviewFilterModal(false)}
                      className="w-full py-4 bg-purple-600 rounded-2xl font-bold text-white mt-8 shadow-lg shadow-purple-600/30"
                    >
                      <SourceLabel text={"Apply Filters"} /></button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </motion.div>
          </div>
        )}
      </div>

    </motion.div>
  );
};
