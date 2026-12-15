import { giftCopy, giftText } from '../components/giftCopy';
import { rechargeCopy } from '../components/rechargeCopy';
import { useRegionCopy, walletDisplayState } from '../components/RegionChangePanel';
import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { LocalizedNumber, LtrAmount } from '../i18n/LocalizedNumber';
import { SourceLabel } from './SourceLabel';
import { useMoneyPolicy } from '../hooks/useMoneyPolicy';
import { useApp } from '../app/AppContext';
import { useState } from 'react';
import { Filter, Zap, History, Calendar, Gem, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Wallet as WalletType, RechargePackage, WalletTransaction } from '@shared/types';
import { CoinIcon } from './presentationPrimitives';
import { PageHeader } from '../components/PageHeader';
import { formatLedgerTime } from '../lib/ledgerTime';

// A small grey caption above a block; the blocks themselves are flat, not cards.
const sectionLabel = 'pb-1.5 pt-[18px] text-[13px] font-semibold text-gray-400';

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
  const { locale, fetchTransactions, isRecharging } = useApp();
  const policy = useMoneyPolicy();
  // Production always answers 'unavailable'; the packs stay on the page, greyed out.
  const rechargeClosed = Boolean(policy && policy.rechargeMode !== 'sandbox');
  const label = localizeStatic;
  const historyLabels = locale === 'ar'
    ? { refund: 'استرداد قيمة الشحن', repay: 'سداد تلقائي', left: 'المبلغ المتبقي', recharge: 'شحن', reward: 'مكافأة', notice: 'استرداد من المتجر دون تغيير الرصيد', income: 'أرباح' }
    : locale === 'tr'
      ? { refund: 'Yükleme iadesi', repay: 'Otomatik borç ödemesi', left: 'Kalan borç', recharge: 'Jeton yükleme', reward: 'Ödül', notice: 'Mağaza iadesi · Bakiye değişmedi', income: 'Kazanç' }
      : { refund: 'Recharge refund', repay: 'Automatic repayment', left: 'Debt remaining', recharge: 'Recharge', reward: 'Reward', notice: 'Store refund · Balance unchanged', income: 'Earnings' };
  const formatCount = (value: number) => new Intl.NumberFormat(intlLocale(locale)).format(value);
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

  const iconButton = 'grid size-11 shrink-0 place-items-center rounded-full active:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-400';
  // Companions hold coins and diamonds; the same grey switch sits on the wallet and on its history.
  const assetSwitch = userRole === 'PLAYER' && (
    <div className="mb-2 mt-1 flex rounded-xl bg-white/5 p-[3px]">
      {(['COINS', 'DIAMONDS'] as const).map(tab => (
        <button key={tab} type="button" aria-pressed={walletTab === tab} onClick={() => setWalletTab(tab)}
          className={`min-h-11 min-w-0 flex-1 rounded-[9px] px-2 text-center text-sm font-semibold leading-tight focus-visible:outline-2 focus-visible:outline-purple-400 ${walletTab === tab ? 'bg-white/15 text-white' : 'text-gray-400'}`}>
          {label(tab === 'COINS' ? 'Coins' : 'Diamonds')}
        </button>
      ))}
    </div>
  );

  return (
    <div className="bg-[#0f071a]">
      <PageHeader sticky title={label(showHistory ? 'History' : (userRole === 'PLAYER' ? 'My Assets' : 'Wallet'))}
        onBack={showHistory ? () => setShowHistory(false) : onBack}
        end={!showHistory ? (
          <button
            aria-label={label('History')}
            onClick={() => {
              setShowHistory(true);
              void fetchTransactions();
            }}
            className={`${iconButton} text-gray-200`}
          >
            <History className="size-[22px]" />
          </button>
        ) : (
          <>
            <div className="relative">
              <button
                aria-label={label('Transaction type')}
                aria-expanded={showTypeMenu}
                onClick={() => {
                  setShowTypeMenu(!showTypeMenu);
                  setShowDatePicker(false);
                }}
                className={`${iconButton} ${showTypeMenu || typeFilter !== 'ALL' ? 'text-purple-300' : 'text-gray-300'}`}
              >
                <Filter className="size-5" />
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
                          typeFilter === type.id ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'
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
                className={`${iconButton} ${showDatePicker || startDate || endDate ? 'text-purple-300' : 'text-gray-300'}`}
              >
                <Calendar className="size-5" />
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
                        className="min-h-11 flex-1 px-2 py-2 bg-white/10 rounded-xl text-sm font-semibold text-white"
                      >
                        {label('Reset')}
                      </button>
                      <button
                        onClick={() => setShowDatePicker(false)}
                        className="min-h-11 flex-1 py-2 bg-purple-600 rounded-xl text-sm font-semibold text-white"
                      >
                        {label('Apply')}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          </>
        )} />

      <div className="px-4 pb-6">
        {assetSwitch}
        {!showHistory ? (
          walletTab === 'COINS' ? (
            <>
              <div className="pb-[18px] pt-7 text-center">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-5xl font-extrabold tracking-tight text-white"><LocalizedNumber value={displayWallet.available} /></span>
                  <CoinIcon className="size-7" textClassName="text-xs" />
                </div>
                {displayWallet.blocked && (
                  <p role="alert" className="mt-2 text-sm text-amber-300">{regionLabels.debtLine(formatCount(displayWallet.debt))}</p>
                )}
              </div>

              {/* Recharge Packages */}
              <p className={sectionLabel}><SourceLabel text={"Recharge Packages"} /></p>
              <div className="grid grid-cols-2 gap-2.5">
                {packages.map(pkg => (
                  <button
                    key={`wallet-recharge-package-${pkg.id}`}
                    data-recharge-package={pkg.id}
                    disabled={policy?.rechargeMode !== 'sandbox' || isRecharging}
                    onClick={() => onSelectPackage(pkg, detectPaymentMethod())}
                    className={`relative flex min-w-0 flex-col items-center gap-0.5 rounded-[14px] bg-white/5 px-2 py-[18px] ${rechargeClosed ? 'cursor-not-allowed opacity-40 grayscale' : 'active:scale-[0.96] active:bg-white/10'}`}
                  >
                    {Number(pkg.bonus) > 0 && (
                      <span className="absolute -end-1.5 -top-2 z-10 rounded-full bg-yellow-500 px-2 py-0.5 text-[11px] font-bold text-yellow-950">
                        +{pkg.bonus} <SourceLabel text={"BONUS"} /></span>
                    )}
                    <span className="flex items-center gap-1.5 text-xl font-bold text-white">
                      <CoinIcon className="size-4" textClassName="text-[9px]" />
                      <LocalizedNumber value={pkg.coins} />
                    </span>
                    <span className="text-sm font-bold text-purple-300"><LocalizedNumber value={pkg.amount} options={{ style: 'currency', currency: 'USD' }} /></span>
                    {!!pkg.channelFeeUsd && <span className="text-xs text-gray-300">{localizeStatic("Channel fee:", "رسوم القناة:")} <LocalizedNumber value={pkg.channelFeeUsd} options={{ style: 'currency', currency: 'USD' }} /></span>}
                  </button>
                ))}
              </div>
              {policy && policy.rechargeMode !== 'sandbox' && (
                <p role="status" className="pt-3 text-sm text-gray-400">{rechargeCopy[locale].closed}</p>
              )}
            </>
          ) : (
            <>
              {/* Diamond balance: a plain number, then the two actions. */}
              <div className="pb-[18px] pt-7 text-center">
                <p className="text-[13px] font-semibold text-gray-400">{label('Diamond Balance')}</p>
                <p className="text-5xl font-extrabold tracking-tight text-sky-400"><LocalizedNumber value={userDiamonds} /></p>
                <p className="text-[13px] text-gray-400">≈ {policy ? <LocalizedNumber value={userDiamonds / policy.diamondsPerUsd} options={{ style: 'currency', currency: 'USD' }} /> : '—'}</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={onExchange}
                  className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-[14px] bg-purple-600 px-2 text-[15px] font-bold leading-tight text-white"
                >
                  <Zap className="size-[18px] shrink-0" aria-hidden="true" />
                  {label('Exchange')}
                </button>
                <button
                  onClick={onWithdraw}
                  className="min-h-12 min-w-0 rounded-[14px] bg-white/10 px-2 text-[15px] font-bold leading-tight text-white"
                >
                  {label('Withdraw')}
                </button>
              </div>

              {/* Earning Info */}
              <p className={sectionLabel}>{label('Earning Tips')}</p>
              <div className="divide-y divide-white/10">
                <div className="py-2.5">
                  <p className="font-semibold text-white">{label('Complete Orders')}</p>
                  <p className="text-[13.5px] text-gray-400">{label('Earn diamonds by providing high-quality services to your customers.')}</p>
                </div>
                <div className="py-2.5">
                  <p className="font-semibold text-white">{giftCopy[locale].income}</p>
                  <p className="text-[13.5px] text-gray-400">{giftCopy[locale].earn}</p>
                </div>
              </div>
            </>
          )
        ) : filteredTransactions.length > 0 ? (
          <div className="divide-y divide-white/10">
            {filteredTransactions.map(tx => (
              <div key={tx.id} className="flex min-h-[54px] items-center gap-3 py-2.5">
                <span className={`shrink-0 ${tx.amount > 0 ? 'text-purple-300' : 'text-rose-400'}`}>
                  {tx.amount > 0
                    ? <ArrowDownLeft className="size-[18px]" aria-hidden="true" />
                    : <ArrowUpRight className="size-[18px]" aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{
                    tx.gift ? (tx.type === 'GIFT_PAY' ? giftCopy[locale].sent : giftCopy[locale].income)
                      : tx.type === 'REFUND' ? historyLabels.refund
                      : tx.type === 'STORE_REFUND' ? historyLabels.notice
                      : tx.type === 'RECHARGE' ? historyLabels.recharge
                      : tx.type === 'INCOME' ? (tx.description === 'Order income' ? label('Order income') : historyLabels.income)
                      : tx.type === 'REWARD_GRANT' ? historyLabels.reward
                      : tx.type === 'DEBT_REPAY' ? historyLabels.repay
                      : tx.type === 'REGION_CLEAR' ? (tx.currency === 'DIAMOND' ? regionLabels.clearDiamonds : regionLabels.transfer)
                      : tx.type === 'ORDER_PAY' ? label('Order payment')
                      : tx.type === 'ORDER_RELEASE' ? label('Dispute refund')
                      : tx.type === 'ADMIN_ADJUST' ? label('Wallet adjustment')
                      : label(tx.description)
                  }</div>
                  {tx.gift && <div className="text-[13.5px] text-gray-400">
                    <p>{giftText(tx.gift, locale)}</p>
                  </div>}
                  {tx.remainingDebtAfter !== undefined && tx.type !== 'RECHARGE' &&
                    <p className="text-[13.5px] text-amber-200">{historyLabels.left} <LocalizedNumber value={tx.remainingDebtAfter} /></p>}
                  {tx.type === 'ADMIN_ADJUST' && (
                    <div dir="auto" className="text-[13.5px] text-gray-400 [overflow-wrap:anywhere]">
                      {tx.description.replace(/^\[后台调账\]\s*/, '')}
                    </div>
                  )}
                  <div className="text-[13.5px] text-gray-400">
                    <time dateTime={new Date(tx.timestamp).toISOString()}>{formatLedgerTime(tx.timestamp, locale)}</time>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className={`font-bold ${tx.amount > 0 ? 'text-purple-300' : 'text-white'}`}>
                    <LtrAmount>{tx.amount > 0 ? '+' : ''}{locale === 'ar' ? tx.amount.toLocaleString('en') : <LocalizedNumber value={tx.amount} />}</LtrAmount>
                  </span>
                  {walletTab === 'COINS' ? <CoinIcon className="size-3.5" /> : <Gem className="size-3.5 text-sky-400" aria-hidden="true" />}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-4 py-14 text-center font-bold text-gray-300">{label('No transactions found')}</p>
        )}
      </div>
    </div>
  );
};
