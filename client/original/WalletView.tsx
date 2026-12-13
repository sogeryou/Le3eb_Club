import { giftCopy, giftText } from '../components/giftCopy';
import { formatPurchasedDebtNotice, useRegionCopy, walletDisplayState } from '../components/RegionChangePanel';
import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { LocalizedNumber, LtrAmount } from '../i18n/LocalizedNumber';
import { SourceLabel } from './SourceLabel';
import { MoneyPolicyNotice } from '../components/MoneyPolicyNotice';
import { useMoneyPolicy } from '../hooks/useMoneyPolicy';
import { useApp } from '../app/AppContext';
import { useState } from 'react';
import { ArrowLeft, Filter, Zap, Smile, Wallet, History, Calendar, Gem, ArrowUpRight, ArrowDownLeft, ArrowDownToLine } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Wallet as WalletType, RechargePackage, WalletTransaction } from '@shared/types';
import { CoinIcon, GlassCard } from './presentationPrimitives';

export const WalletView = ({
  wallet,
  transactions,
  packages,
  onSelectPackage,
  onBack,
  userRole,
  userDiamonds,
  onWithdraw,
  onExchange,
  onOpenDatePicker,
  startDate,
  endDate,
  onResetDates
}: {
  wallet: WalletType | null,
  transactions: WalletTransaction[],
  packages: RechargePackage[],
  onSelectPackage: (pkg: RechargePackage, method: 'GOOGLE_PAY' | 'APPLE_PAY') => void,
  onBack: () => void,
  userRole: 'USER' | 'PLAYER',
  userDiamonds: number,
  onWithdraw: () => void,
  onExchange: () => void,
  onOpenDatePicker: (id: string, value: string, title: string) => void,
  startDate: string,
  endDate: string,
  onResetDates: () => void
}) => {
  const regionLabels = useRegionCopy();
  const displayWallet = walletDisplayState(wallet);
  const localizeStatic = useSourceCopy();
  const [showHistory, setShowHistory] = useState(false);
  const { locale, navigateTo, fetchTransactions } = useApp();
  const policy = useMoneyPolicy();
  const label = localizeStatic;
  const historyLabels = locale === 'ar'
    ? { refund: 'استرداد قيمة الشحن', repay: 'سداد تلقائي', left: 'المبلغ المتبقي', recharge: 'شحن', reward: 'مكافأة', notice: 'استرداد من المتجر دون تغيير الرصيد', income: 'أرباح' }
    : locale === 'tr'
      ? { refund: 'Yükleme iadesi', repay: 'Otomatik borç ödemesi', left: 'Kalan borç', recharge: 'Jeton yükleme', reward: 'Ödül', notice: 'Mağaza iadesi · Bakiye değişmedi', income: 'Kazanç' }
      : { refund: 'Recharge refund', repay: 'Automatic repayment', left: 'Debt remaining', recharge: 'Recharge', reward: 'Reward', notice: 'Store refund · Balance unchanged', income: 'Earnings' };
  const dateLabel = (date: string) => date
    ? new Date(`${date}T00:00:00`).toLocaleDateString(intlLocale(locale), { calendar: 'gregory' })
    : label('Select Date');
  const [walletTab, setWalletTab] = useState<'COINS' | 'DIAMONDS'>('COINS');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'EXPENSE' | 'INCOME'>('ALL');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTypeMenu, setShowTypeMenu] = useState(false);

  const detectPaymentMethod = (): 'APPLE_PAY' | 'GOOGLE_PAY' => {
    const ua = navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod|macintosh/.test(ua)) return 'APPLE_PAY';
    return 'GOOGLE_PAY';
  };

  const filteredTransactions = transactions.filter(tx => {
    const isDiamond = tx.currency === 'DIAMOND' || tx.type === 'INCOME' || tx.type === 'WITHDRAW';
    if (isDiamond !== (walletTab === 'DIAMONDS')) return false;
    // Type Filter
    if (typeFilter === 'EXPENSE' && tx.amount > 0) return false;
    if (typeFilter === 'INCOME' && tx.amount < 0) return false;

    // Time Filter
    if (!startDate && !endDate) return true;
    const txTime = tx.timestamp;
    const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : 0;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : Infinity;
    return txTime >= start && txTime <= end;
  });

  return (
    <div className="flex flex-col h-full bg-[#0a0514]">
      <div className="p-4 flex items-center justify-between border-b border-white/5">
        <div className="flex items-center gap-4">
          <button aria-label={localizeStatic("Back", "رجوع")} onClick={showHistory ? () => setShowHistory(false) : onBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/5 rounded-full transition-colors">
            <ArrowLeft className="w-6 h-6 text-white rtl:rotate-180" />
          </button>
          <h2 className="text-xl font-bold text-white">{label(showHistory ? 'History' : (userRole === 'PLAYER' ? 'My Assets' : 'Wallet'))}</h2>
        </div>
        {!showHistory ? (
          <button
            aria-label={label('History')}
            onClick={() => {
              setShowHistory(true);
              void fetchTransactions();
            }}
            className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 text-gray-400 hover:text-white transition-colors"
          >
            <History className="w-6 h-6" />
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                aria-label={label('Transaction type')}
                aria-expanded={showTypeMenu}
                onClick={() => {
                  setShowTypeMenu(!showTypeMenu);
                  setShowDatePicker(false);
                }}
                className={`inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 rounded-full transition-all ${showTypeMenu ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
              >
                <Filter className="w-6 h-6" />
              </button>

              <AnimatePresence>
                {showTypeMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    role="group"
                    aria-label={label('Transaction type')}
                    className="absolute end-0 top-full mt-2 w-40 max-w-[calc(100vw-5rem)] bg-[#1a102a] border border-white/10 rounded-2xl shadow-2xl z-50 p-2 space-y-1"
                  >
                    {([
                      { id: 'ALL', label: 'All Types' },
                      { id: 'INCOME', label: 'Income' },
                      { id: 'EXPENSE', label: 'Expenses' }
                    ] as const).map(type => (
                      <button
                        key={type.id}
                        aria-pressed={typeFilter === type.id}
                        onClick={() => {
                          setTypeFilter(type.id);
                          setShowTypeMenu(false);
                        }}
                        className={`min-h-11 w-full px-4 py-2.5 rounded-xl text-sm font-semibold text-start transition-all ${
                          typeFilter === type.id ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {label(type.label)}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="relative">
              <button
                aria-label={label('Date Range')}
                aria-expanded={showDatePicker}
                onClick={() => {
                  setShowDatePicker(!showDatePicker);
                  setShowTypeMenu(false);
                }}
                className={`inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 rounded-full transition-all ${showDatePicker ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
              >
                <Calendar className="w-6 h-6" />
              </button>

              <AnimatePresence>
                {showDatePicker && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    role="group"
                    aria-label={label('Date Range')}
                    className="absolute end-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] bg-[#1a102a] border border-white/10 rounded-2xl shadow-2xl z-50 p-4 space-y-4"
                  >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-white">{label('Date Range')}</span>
                  </div>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="wallet-start-date" className="text-xs font-medium text-gray-400">{label('Start Date')}</label>
                      <button
                        id="wallet-start-date"
                        onClick={() => onOpenDatePicker('WALLET_START', startDate, label('Start Date'))}
                        className="min-h-11 w-full bg-[#0f071a] border border-white/10 rounded-lg px-3 py-2 text-sm text-white text-start font-medium"
                      >
                        {dateLabel(startDate)}
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="wallet-end-date" className="text-xs font-medium text-gray-400">{label('End Date')}</label>
                      <button
                        id="wallet-end-date"
                        onClick={() => onOpenDatePicker('WALLET_END', endDate, label('End Date'))}
                        className="min-h-11 w-full bg-[#0f071a] border border-white/10 rounded-lg px-3 py-2 text-sm text-white text-start font-medium"
                      >
                        {dateLabel(endDate)}
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={onResetDates}
                        className="min-h-11 flex-1 px-2 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-purple-400 hover:bg-white/10 transition-all"
                      >
                        {label('Reset')}
                      </button>
                      <button
                        onClick={() => setShowDatePicker(false)}
                        className="min-h-11 flex-1 py-2 bg-purple-600 rounded-xl text-sm font-semibold text-white shadow-lg active:scale-95 transition-all"
                      >
                        {label('Apply')}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6 no-scrollbar">
        {!showHistory ? (
          <>
            {userRole === 'PLAYER' && (
              <div className="flex bg-white/5 p-1 rounded-2xl border border-white/10 w-full">
                <button
                  onClick={() => setWalletTab('COINS')}
                  className={`flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${walletTab === 'COINS' ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/20' : 'text-gray-500 hover:text-gray-300'}`}
                >
                  {label('Coins')}
                </button>
                <button
                  onClick={() => setWalletTab('DIAMONDS')}
                  className={`flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${walletTab === 'DIAMONDS' ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/20' : 'text-gray-500 hover:text-gray-300'}`}
                >
                  {label('Diamonds')}
                </button>
              </div>
            )}

            {walletTab === 'COINS' ? (
              <>
                {displayWallet.blocked && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-400/40 bg-rose-500/15 p-4 text-sm text-rose-100 space-y-1"
                  >
                    <p className="font-bold text-rose-200">{regionLabels.purchasedDebt}: {displayWallet.debt}</p>
                    <p className="text-xs leading-relaxed text-rose-100/95">{formatPurchasedDebtNotice(locale, displayWallet.debt)} {regionLabels.autoRepay}</p>
                  </div>
                )}

                {/* Coin Balance Card */}
                <GlassCard className="p-8 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-purple-600/20 to-blue-600/20 border-purple-500/30">
                  <div className="w-16 h-16 rounded-full bg-yellow-500/20 flex items-center justify-center border border-yellow-500/30">
                    <Wallet className="w-8 h-8 text-yellow-500" />
                  </div>
                  <div className="text-center">
                    <div className="text-gray-400 text-sm font-bold uppercase tracking-widest mb-1">{localizeStatic("Available coins", "العملات المتاحة")}</div>
                    <div className="flex items-center justify-center gap-2">
                      <span className="text-5xl font-black text-white tracking-tighter"><LocalizedNumber value={displayWallet.available} /></span>
                      <CoinIcon className="w-6 h-6" />
                    </div>
                    {displayWallet.blocked && (
                      <p className="mt-2 inline-flex rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-200">
                        {regionLabels.spendingPaused}
                      </p>
                    )}
                  </div>
                </GlassCard>

                {/* Recharge Packages */}
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <p className={displayWallet.blocked ? 'font-bold text-rose-300' : ''}>{regionLabels.walletPurchased}: <LtrAmount>{displayWallet.purchased}</LtrAmount></p>
                    <p>{regionLabels.walletGifted}: <LtrAmount>{displayWallet.gifted}</LtrAmount></p>
                  </div>
                  <p className="text-xs text-gray-400">{regionLabels.giftedFirst}</p>
                  <MoneyPolicyNotice />
                  <button className="min-h-11 px-2 text-sm font-bold text-purple-400" onClick={() => navigateTo('RECHARGE')}>{localizeStatic("Recharge Coins", "شحن العملات")}</button>
                  <p className="text-gray-400 text-xs font-black uppercase tracking-widest px-2"><SourceLabel text={"Recharge Packages"} /></p>
                  <div className="grid grid-cols-2 gap-4">
                    {packages.map(pkg => (
                      <button
                        key={`wallet-recharge-package-${pkg.id}`}
                        data-recharge-package={pkg.id}
                        disabled={policy?.rechargeMode !== 'sandbox'}
                        onClick={() => onSelectPackage(pkg, detectPaymentMethod())}
                        className="relative p-6 rounded-3xl border-2 bg-white/5 border-white/10 hover:bg-white/10 hover:border-purple-500/50 transition-all flex flex-col items-center gap-3 active:scale-95 group"
                      >
                        {Number(pkg.bonus) > 0 && (
                          <div className="absolute -top-2 -right-2 bg-yellow-500 text-yellow-950 text-[10px] font-black px-2 py-1 rounded-full shadow-lg z-10">
                            +{pkg.bonus} <SourceLabel text={"BONUS"} /></div>
                        )}
                        <div className="flex items-center gap-2 group-hover:scale-110 transition-transform">
                          <span className="text-3xl font-black text-white"><LocalizedNumber value={pkg.coins} /></span>
                          <CoinIcon className="w-5 h-5" />
                        </div>
                        <div className="text-purple-400 font-black text-lg"><LocalizedNumber value={pkg.amount} options={{ style: 'currency', currency: 'USD' }} /></div>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Diamond Balance Card */}
                <GlassCard className="p-8 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-purple-600/20 to-blue-600/20 border-purple-500/30">
                  <div className="w-16 h-16 rounded-full bg-purple-500/20 flex items-center justify-center border border-purple-500/30">
                    <Gem className="w-8 h-8 text-purple-400" />
                  </div>
                  <div className="text-center">
                    <div className="text-gray-400 text-sm font-bold uppercase tracking-widest mb-1">{label('Diamond Balance')}</div>
                    <div className="flex items-center justify-center gap-2">
                      <span className="text-5xl font-black text-white tracking-tighter"><LocalizedNumber value={userDiamonds} /></span>
                      <Gem className="w-6 h-6 text-purple-400" />
                    </div>
                    <p className="text-[10px] text-gray-500 font-bold mt-2">≈ {policy ? <LocalizedNumber value={userDiamonds / policy.diamondsPerUsd} options={{ style: 'currency', currency: 'USD' }} /> : '—'}</p>
                  </div>
                  <div className="mt-4 w-full flex gap-3">
                    <button
                      onClick={onExchange}
                      className="flex-1 py-4 bg-white/5 border border-white/10 rounded-2xl font-black text-purple-400 text-[10px] uppercase tracking-widest hover:bg-white/10 active:scale-95 transition-all flex items-center justify-center gap-2"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      {label('Exchange')}
                    </button>
                    <button
                      onClick={onWithdraw}
                      className="flex-1 py-4 bg-purple-600 rounded-2xl font-black text-white text-[10px] uppercase tracking-widest shadow-lg shadow-purple-500/20 active:scale-95 transition-all flex items-center justify-center gap-2"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                      {label('Withdraw')}
                    </button>
                  </div>
                </GlassCard>

                {/* Earning Info */}
                <div className="space-y-4">
                  <p className="text-gray-400 text-xs font-black uppercase tracking-widest px-2">{label('Earning Tips')}</p>
                  <GlassCard className="p-6 space-y-4">
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-400 shrink-0">
                        <Zap className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="font-bold text-white text-sm">{label('Complete Orders')}</p>
                        <p className="text-xs text-gray-500">{label('Earn diamonds by providing high-quality services to your customers.')}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400 shrink-0">
                        <Smile className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="font-bold text-white text-sm">{giftCopy[locale].income}</p>
                        <p className="text-xs text-gray-500">{giftCopy[locale].earn}</p>
                      </div>
                    </div>
                  </GlassCard>
                </div>
              </>
            )}
          </>
        ) : (
          <div className="space-y-6">
            {/* History Tabs */}
            {userRole === 'PLAYER' && (
              <div className="flex bg-white/5 p-1 rounded-2xl border border-white/10 w-full">
                <button
                  onClick={() => setWalletTab('COINS')}
                  className={`flex-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${walletTab === 'COINS' ? 'bg-purple-600 text-white shadow-lg' : 'text-gray-500'}`}
                >
                  {label('Coins')}
                </button>
                <button
                  onClick={() => setWalletTab('DIAMONDS')}
                  className={`flex-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${walletTab === 'DIAMONDS' ? 'bg-purple-600 text-white shadow-lg' : 'text-gray-500'}`}
                >
                  {label('Diamonds')}
                </button>
              </div>
            )}

            <div className="space-y-3">
              {filteredTransactions.length > 0 ? (
                filteredTransactions.map(tx => (
                  <GlassCard key={tx.id} className="p-4 flex items-center justify-between hover:bg-white/[0.02] transition-colors">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        tx.amount > 0 ? 'bg-purple-500/10' : 'bg-red-500/10'
                      }`}>
                        {tx.amount > 0 ? (
                          <ArrowDownLeft className="w-5 h-5 text-purple-500" />
                        ) : (
                          <ArrowUpRight className="w-5 h-5 text-red-500" />
                        )}
                      </div>
                      <div>
                        <div className="text-white font-bold text-sm">{
                          tx.gift ? (tx.type === 'GIFT_PAY' ? giftCopy[locale].sent : giftCopy[locale].income)
                            : tx.type === 'REFUND' ? historyLabels.refund
                            : tx.type === 'STORE_REFUND' ? historyLabels.notice
                            : tx.type === 'RECHARGE' ? historyLabels.recharge
                            : tx.type === 'INCOME' ? (tx.description === 'Order income' ? label('Order income') : historyLabels.income)
                            : tx.type === 'REWARD_GRANT' ? historyLabels.reward
                            : tx.type === 'DEBT_REPAY' ? historyLabels.repay
                            : tx.type === 'REGION_CLEAR' ? (tx.currency === 'DIAMOND' ? regionLabels.clearDiamonds : regionLabels.clearGifts)
                            : tx.type === 'ORDER_PAY' ? label('Order payment')
                            : tx.type === 'ORDER_RELEASE' ? label('Dispute refund')
                            : tx.type === 'ADMIN_ADJUST' ? label('Wallet adjustment')
                            : label(tx.description)
                        }</div>
                        {tx.gift && <div className="text-xs text-gray-300">
                          <p>{giftText(tx.gift, locale)}</p>
                          {tx.gift.payment && <p data-testid="gift-sources">
                            {tx.gift.payment.gifted > 0 && <>
                              {tx.gift.payment.purchased > 0 ? giftCopy[locale].gifted : regionLabels.walletGifted} <LtrAmount>{tx.gift.payment.gifted}</LtrAmount>
                            </>}
                            {tx.gift.payment.gifted > 0 && tx.gift.payment.purchased > 0 && ' · '}
                            {tx.gift.payment.purchased > 0 && <>
                              {tx.gift.payment.gifted > 0 ? giftCopy[locale].purchased : regionLabels.walletPurchased} <LtrAmount>{tx.gift.payment.purchased}</LtrAmount>
                            </>}
                          </p>}
                        </div>}
                        {tx.remainingDebtAfter !== undefined && tx.type !== 'RECHARGE' &&
                          <p className="text-xs text-amber-200">{historyLabels.left} <LocalizedNumber value={tx.remainingDebtAfter} /></p>}
                        {tx.type === 'ADMIN_ADJUST' && (
                          <div dir="auto" className="text-gray-400 text-xs">
                            {tx.description.replace(/^\[后台调账\]\s*/, '')}
                          </div>
                        )}
                        <div className="text-gray-500 text-[10px] font-medium">
                          <time dateTime={new Date(tx.timestamp).toISOString()}>{new Date(tx.timestamp).toLocaleString(intlLocale(locale), { calendar: 'gregory' })}</time>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-bold ${tx.amount > 0 ? 'text-purple-500' : 'text-red-500'}`}>
                        <LtrAmount>{tx.amount > 0 ? '+' : ''}{locale === 'ar' ? tx.amount.toLocaleString('en') : <LocalizedNumber value={tx.amount} />}</LtrAmount>
                      </span>
                      {walletTab === 'COINS' ? <CoinIcon className="w-3 h-3" /> : <Gem className="w-3.5 h-3.5 text-purple-400" />}
                    </div>
                  </GlassCard>
                ))
              ) : (
                <div className="py-20 flex flex-col items-center justify-center text-gray-600 gap-4">
                  <History className="w-12 h-12 opacity-20" />
                  <p className="font-bold">{label('No transactions found')}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
