import { giftCopy, giftText } from '../components/giftCopy';
import { rechargeCopy } from '../components/rechargeCopy';
import { useRegionCopy, walletDisplayState } from '../components/RegionChangePanel';
import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { LocalizedNumber, LtrAmount } from '../i18n/LocalizedNumber';
import { SourceLabel } from './SourceLabel';
import { useMoneyPolicyState } from '../hooks/useMoneyPolicy';
import { diamondCopy, fill } from '../components/diamondCopy';
import { ExchangeSheet, WithdrawSheet } from './DiamondSheets';
import { WithdrawalRecords } from './WithdrawalRecords';
import { useApp } from '../app/AppContext';
import { useState } from 'react';
import { Filter, Zap, History, Calendar, Gem, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { OptionSheet } from '../components/ui/FlatRows';
import { DateRangeSheet } from '../components/DateRangeSheet';
import { Wallet as WalletType, RechargePackage, WalletTransaction } from '@shared/types';
import { CoinIcon } from './presentationPrimitives';
import { PageHeader } from '../components/PageHeader';
import { formatLedgerTime } from '../lib/ledgerTime';

const typeOptions = [
  { id: 'ALL', label: 'All Types' },
  { id: 'INCOME', label: 'Income' },
  { id: 'EXPENSE', label: 'Expenses' },
] as const;

// A small grey caption above a block; the blocks themselves are flat, not cards.
const sectionLabel = 'pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2';

export const WalletView = ({
  wallet,
  transactions,
  packages,
  onSelectPackage,
  onBack,
  userRole,
  userDiamonds,
  startDate,
  endDate,
  onDatesChange
}: {
  wallet: WalletType | null,
  transactions: WalletTransaction[],
  packages: RechargePackage[],
  onSelectPackage: (pkg: RechargePackage, method: 'GOOGLE_PAY' | 'APPLE_PAY') => void,
  onBack: () => void,
  userRole: 'USER' | 'PLAYER',
  userDiamonds: number,
  startDate: string,
  endDate: string,
  onDatesChange: (range: { start: string; end: string }) => void
}) => {
  const regionLabels = useRegionCopy();
  const displayWallet = walletDisplayState(wallet);
  const localizeStatic = useSourceCopy();
  const [showHistory, setShowHistory] = useState(false);
  const { locale, fetchTransactions, isRecharging } = useApp();
  const { policy, refresh: refreshPolicy } = useMoneyPolicyState();
  const [diamondSheet, setDiamondSheet] = useState<'withdraw' | 'exchange' | null>(null);
  const [withdrawalsRevision, setWithdrawalsRevision] = useState(0);
  // The balance read carries the live diamond accounts; the profile summary is the fallback until it arrives.
  const diamonds = wallet?.diamondAvailable ?? userDiamonds;
  const diamondsHeld = wallet?.diamondFrozen ?? 0;
  const canWithdraw = Boolean(policy?.withdrawalsEnabled);
  const canExchange = Boolean(policy?.exchangeEnabled);
  // Production always answers 'unavailable'; the packs stay on the page, greyed out.
  const rechargeClosed = Boolean(policy && policy.rechargeMode !== 'sandbox');
  const label = localizeStatic;
  const historyLabels = locale === 'ar'
    ? { refund: 'استرداد قيمة الشحن', repay: 'سداد تلقائي', left: 'المبلغ المتبقي', recharge: 'شحن', reward: 'مكافأة', notice: 'استرداد من المتجر دون تغيير الرصيد', income: 'أرباح' }
    : locale === 'tr'
      ? { refund: 'Yükleme iadesi', repay: 'Otomatik borç ödemesi', left: 'Kalan borç', recharge: 'Jeton yükleme', reward: 'Ödül', notice: 'Mağaza iadesi · Bakiye değişmedi', income: 'Kazanç' }
      : { refund: 'Recharge refund', repay: 'Automatic repayment', left: 'Debt remaining', recharge: 'Recharge', reward: 'Reward', notice: 'Store refund · Balance unchanged', income: 'Earnings' };
  const formatCount = (value: number) => new Intl.NumberFormat(intlLocale(locale)).format(value);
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

  const iconButton = 'grid size-11 shrink-0 place-items-center rounded-full active:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink';
  // Companions hold coins and diamonds; the same grey switch sits on the wallet and on its history.
  const assetSwitch = userRole === 'PLAYER' && (
    <div className="mb-2 mt-1 flex rounded-xl bg-surface-1 p-[3px]">
      {(['COINS', 'DIAMONDS'] as const).map(tab => (
        <button key={tab} type="button" aria-pressed={walletTab === tab} onClick={() => setWalletTab(tab)}
          className={`min-h-11 min-w-0 flex-1 rounded-[9px] px-2 text-center text-sm font-semibold leading-tight focus-visible:outline-2 focus-visible:outline-brand-ink ${walletTab === tab ? 'bg-surface-3 text-ink' : 'text-ink-2'}`}>
          {label(tab === 'COINS' ? 'Coins' : 'Diamonds')}
        </button>
      ))}
    </div>
  );

  return (
    <div className="bg-canvas">
      <PageHeader sticky title={label(showHistory ? 'History' : (userRole === 'PLAYER' ? 'My Assets' : 'Wallet'))}
        onBack={showHistory ? () => setShowHistory(false) : onBack}
        end={!showHistory ? (
          <button
            aria-label={label('History')}
            onClick={() => {
              setShowHistory(true);
              void fetchTransactions();
            }}
            className={`${iconButton} text-ink`}
          >
            <History className="size-[22px]" />
          </button>
        ) : (
          <>
            <button aria-label={label('Transaction type')} aria-haspopup="dialog" onClick={() => setShowTypeMenu(true)}
              className={`${iconButton} ${typeFilter !== 'ALL' ? 'text-brand-ink' : 'text-ink'}`}>
              <Filter className="size-[18px]" />
            </button>
            <button aria-label={label('Date Range')} aria-haspopup="dialog" onClick={() => setShowDatePicker(true)}
              className={`${iconButton} ${startDate || endDate ? 'text-brand-ink' : 'text-ink'}`}>
              <Calendar className="size-[18px]" />
            </button>
            {showTypeMenu && <OptionSheet label={label('Transaction type')} hideLabel closeLabel={label('Close', 'إغلاق')}
              options={typeOptions.map(type => ({ id: type.id, label: label(type.label) }))} selected={typeFilter}
              onSelect={id => { setTypeFilter(id); setShowTypeMenu(false); }} onClose={() => setShowTypeMenu(false)} />}
            <DateRangeSheet open={showDatePicker} ar={locale === 'ar'} range={{ start: startDate, end: endDate }}
              onChange={onDatesChange} onClose={() => setShowDatePicker(false)} />
          </>
        )} />

      <div className="px-4 pb-6">
        {assetSwitch}
        {!showHistory ? (
          walletTab === 'COINS' ? (
            <>
              <div className="pb-[18px] pt-7 text-center">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-5xl font-extrabold tracking-tight text-ink"><LocalizedNumber value={displayWallet.available} /></span>
                  <CoinIcon className="size-7" />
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
                    className={`relative flex min-w-0 flex-col items-center gap-0.5 rounded-[14px] bg-surface-1 px-2 py-[18px] ${rechargeClosed ? 'cursor-not-allowed opacity-40 grayscale' : 'active:scale-[0.96] active:bg-surface-2'}`}
                  >
                    {Number(pkg.bonus) > 0 && (
                      <span className="absolute -end-1.5 -top-2 z-10 rounded-full bg-yellow-500 px-2 py-0.5 text-[11px] font-bold text-yellow-950">
                        +{pkg.bonus} <SourceLabel text={"BONUS"} /></span>
                    )}
                    <span className="flex items-center gap-1.5 text-xl font-bold text-ink">
                      <CoinIcon className="size-4" />
                      <LocalizedNumber value={pkg.coins} />
                    </span>
                    <span className="text-sm font-bold text-brand-ink"><LocalizedNumber value={pkg.amount} options={{ style: 'currency', currency: 'USD' }} /></span>
                    {!!pkg.channelFeeUsd && <span className="text-xs text-ink-2">{localizeStatic("Channel fee:", "رسوم القناة:")} <LocalizedNumber value={pkg.channelFeeUsd} options={{ style: 'currency', currency: 'USD' }} /></span>}
                  </button>
                ))}
              </div>
              {policy && policy.rechargeMode !== 'sandbox' && (
                <p role="status" className="pt-3 text-sm text-ink-2">{rechargeCopy[locale].closed}</p>
              )}
            </>
          ) : (
            <>
              {/* Diamond balance: a plain number, then the two actions. */}
              <div className="pb-[18px] pt-7 text-center">
                <p className="text-[13px] font-semibold text-ink-2">{label('Diamond Balance')}</p>
                <p className="text-5xl font-extrabold tracking-tight text-sky-400"><LocalizedNumber value={diamonds} /></p>
                <p className="text-[13px] text-ink-2">≈ {policy ? <LocalizedNumber value={diamonds / policy.diamondsPerUsd} options={{ style: 'currency', currency: 'USD' }} /> : '—'}</p>
              </div>
              {diamondsHeld > 0 && (
                <p data-diamonds-held className="-mt-2.5 pb-[18px] text-center text-[13px] text-ink-2">{fill(diamondCopy[locale].frozen, { n: formatCount(diamondsHeld) })}</p>
              )}
              {/* An action is shown only while the policy enables it. */}
              {(canExchange || canWithdraw) && (
                <div className={`grid gap-2.5 ${canExchange && canWithdraw ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {canExchange && (
                    <button
                      onClick={() => setDiamondSheet('exchange')}
                      className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-[14px] bg-brand px-2 text-[15px] font-bold leading-tight text-white"
                    >
                      <Zap className="size-[18px] shrink-0" aria-hidden="true" />
                      {label('Exchange')}
                    </button>
                  )}
                  {canWithdraw && (
                    <button
                      onClick={() => setDiamondSheet('withdraw')}
                      className="min-h-12 min-w-0 rounded-[14px] bg-surface-2 px-2 text-[15px] font-bold leading-tight text-ink"
                    >
                      {label('Withdraw')}
                    </button>
                  )}
                </div>
              )}
              {policy && <>
                <WithdrawSheet open={diamondSheet === 'withdraw' && canWithdraw} onClose={() => setDiamondSheet(null)} policy={policy}
                  refreshPolicy={refreshPolicy} available={diamonds} debt={displayWallet.debt} onDone={() => setWithdrawalsRevision(value => value + 1)} />
                <ExchangeSheet open={diamondSheet === 'exchange' && canExchange} onClose={() => setDiamondSheet(null)} policy={policy}
                  refreshPolicy={refreshPolicy} available={diamonds} debt={displayWallet.debt} />
              </>}
              {/* Past requests stay listed even when new withdrawals are switched off. */}
              <WithdrawalRecords revision={withdrawalsRevision} />

              {/* Earning Info */}
              <p className={sectionLabel}>{label('Earning Tips')}</p>
              <div className="divide-y divide-line">
                <div className="py-2.5">
                  <p className="font-semibold text-ink">{label('Complete Orders')}</p>
                  <p className="text-[13.5px] text-ink-2">{label('Earn diamonds by providing high-quality services to your customers.')}</p>
                </div>
                <div className="py-2.5">
                  <p className="font-semibold text-ink">{giftCopy[locale].income}</p>
                  <p className="text-[13.5px] text-ink-2">{giftCopy[locale].earn}</p>
                </div>
              </div>
            </>
          )
        ) : filteredTransactions.length > 0 ? (
          <div className="divide-y divide-line">
            {filteredTransactions.map(tx => (
              <div key={tx.id} className="flex min-h-[54px] items-center gap-3 py-2.5">
                <span className={`shrink-0 ${tx.amount > 0 ? 'text-brand-ink' : 'text-rose-400'}`}>
                  {tx.amount > 0
                    ? <ArrowDownLeft className="size-[18px]" aria-hidden="true" />
                    : <ArrowUpRight className="size-[18px]" aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ink">{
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
                  {tx.gift && <div className="text-[13.5px] text-ink-2">
                    <p>{giftText(tx.gift, locale)}</p>
                  </div>}
                  {tx.remainingDebtAfter !== undefined && tx.type !== 'RECHARGE' &&
                    <p className="text-[13.5px] text-amber-200">{historyLabels.left} <LocalizedNumber value={tx.remainingDebtAfter} /></p>}
                  {tx.type === 'ADMIN_ADJUST' && (
                    <div dir="auto" className="text-[13.5px] text-ink-2 [overflow-wrap:anywhere]">
                      {tx.description.replace(/^\[后台调账\]\s*/, '')}
                    </div>
                  )}
                  <div className="text-[13.5px] text-ink-2">
                    <time dateTime={new Date(tx.timestamp).toISOString()}>{formatLedgerTime(tx.timestamp, locale)}</time>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className={`font-bold ${tx.amount > 0 ? 'text-brand-ink' : 'text-ink'}`}>
                    <LtrAmount>{tx.amount > 0 ? '+' : ''}{locale === 'ar' ? tx.amount.toLocaleString('en') : <LocalizedNumber value={tx.amount} />}</LtrAmount>
                  </span>
                  {walletTab === 'COINS' ? <CoinIcon className="size-3.5" /> : <Gem className="size-3.5 text-sky-400" aria-hidden="true" />}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-4 py-14 text-center font-bold text-ink">{label('No transactions found')}</p>
        )}
      </div>
    </div>
  );
};
