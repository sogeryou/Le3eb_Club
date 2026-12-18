import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Gift, Minus, Plus } from 'lucide-react';
import { MAX_GIFTS, type GiftItem, type GiftRequest } from '@shared/gifts';
import { ApiResponseError } from '@shared/apiClient';
import { useApp } from '../app/AppContext';
import { businessApi } from '../services/businessApi';
import { giftCopy, giftShortfall } from './giftCopy';
import { walletDisplayState } from './RegionChangePanel';
import { BottomSheet, SheetAction } from './ui/BottomSheet';

export function GiftButton({ companionId, name, onSent }: { companionId: string; name: string; onSent?: () => void }) {
  const { locale, authToken, openAuthModal } = useApp();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-label={giftCopy[locale].title} className="grid size-12 shrink-0 place-items-center self-center rounded-2xl bg-brand-soft text-brand-ink"
      onClick={() => authToken ? setOpen(true) : openAuthModal()}><Gift size={23}/></button>
    {open && authToken && <GiftDialog key={companionId} token={authToken} companionId={companionId} name={name}
      close={() => setOpen(false)} onSent={onSent}/>}
  </>;
}

function GiftDialog({ token, companionId, name, close, onSent }: {
  token: string; companionId: string; name: string; close: () => void; onSent?: () => void;
}) {
  const { locale, wallet, fetchWallet, fetchTransactions, navigateTo, notify } = useApp();
  const copy = giftCopy[locale];
  const balance = walletDisplayState(wallet);
  const retry = useRef<GiftRequest | null>(null);
  const lock = useRef(false);
  const [items, setItems] = useState<GiftItem[]>([]);
  const [index, setIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const item = items[index];
  const total = item ? item.price * quantity : 0;
  const insufficient = error === 'WALLET_INSUFFICIENT_BALANCE';
  const available = wallet && Number.isFinite(wallet.balance) ? balance.available : undefined;
  const shortfall = insufficient ? giftShortfall(locale, total, available) : null;
  const price = <><bdi dir="ltr">{total}</bdi> {locale === 'en' ? (total === 1 ? 'coin' : 'coins') : copy.coins}</>;

  useEffect(() => {
    let active = true;
    businessApi.gifts().then(rows => {
      if (active) { setItems(rows); if (!rows.length) setError('GIFT_UNAVAILABLE'); }
    }).catch(() => { if (active) setError('GIFT_UNAVAILABLE'); });
    return () => { active = false; };
  }, []);

  async function send() {
    if (lock.current || !item) return;
    lock.current = true;
    setBusy(true);
    setError('');
    retry.current ??= { companionId, giftId: item.id, unitPrice: item.price, quantity, requestId: crypto.randomUUID() };
    try {
      await businessApi.sendGift(token, retry.current);
    } catch (e) {
      setError(e instanceof ApiResponseError ? e.message : 'UNKNOWN');
      return;
    } finally {
      lock.current = false;
      setBusy(false);
    }
    void fetchWallet();
    void fetchTransactions();
    close();
    onSent?.();
    notify(copy.sent);
  }
  const change = () => { retry.current = null; setError(''); };
  const step = 'grid size-11 place-items-center disabled:opacity-30';
  return <BottomSheet open onClose={() => { if (!busy) close(); }} label={copy.title} dir={locale === 'ar' ? 'rtl' : 'ltr'} initialFocus="sheet">
    <header className="flex items-center gap-1.5 px-2 pb-2">
      <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30" disabled={busy} aria-label={copy.back} onClick={close}><ArrowLeft className="rtl:rotate-180"/></button>
      <div className="min-w-0"><h2 className="text-lg font-bold">{copy.title}</h2><p dir="auto" className="truncate text-[13.5px] text-ink-2">{name}</p></div>
    </header>
    <fieldset disabled={busy} className="min-w-0">
      <div className="flex justify-between gap-3 px-4 py-[11px] text-[14.5px] text-ink-2"><span>{copy.coins}</span><bdi className="text-ink">{available ?? '—'}</bdi></div>
      <div className="divide-y divide-surface-2">
        {items.map((row, i) => <button key={row.id} type="button" aria-pressed={i === index}
          className="flex min-h-[54px] w-full items-center gap-3 px-4 py-2.5 text-start aria-pressed:text-brand-ink"
          onClick={() => { if (i !== index) { change(); setIndex(i); } }}>
          <span className="text-2xl leading-none">{row.icon}</span><span className="min-w-0 flex-1 font-semibold">{row.name[locale]}</span>
          <bdi className="font-bold text-gold">{row.price}</bdi><Check size={22} className={i === index ? 'text-brand-ink' : 'invisible'}/>
        </button>)}
      </div>
      {item && <div className="flex min-h-[54px] items-center gap-3 px-4 py-2">
        <span className="min-w-0 flex-1 font-semibold">{copy.quantity}</span>
        <span className="flex shrink-0 items-center rounded-xl bg-surface-1">
          <button type="button" aria-label="−" disabled={quantity <= 1} className={step} onClick={() => { change(); setQuantity(quantity - 1); }}><Minus size={18}/></button>
          <b className="min-w-8 text-center"><bdi>{quantity}</bdi></b>
          <button type="button" aria-label="+" disabled={quantity >= MAX_GIFTS} className={step} onClick={() => { change(); setQuantity(quantity + 1); }}><Plus size={18}/></button>
        </span>
      </div>}
      <div className="px-4">
      {insufficient ? <>
        <div className="flex justify-between gap-3 py-[11px] text-[14.5px]">
          <span className="text-ink-2">{copy.total}</span><span>{price}</span>
        </div>
        <p role="alert" className="text-sm text-amber-200">
          {shortfall ? <>{shortfall.prefix}<bdi dir="ltr">{shortfall.amount}</bdi>{shortfall.suffix}</> : copy.low}
        </p>
        <SheetAction className="mt-3" onClick={() => { close(); navigateTo('WALLET'); }}>{copy.recharge}</SheetAction>
      </> : <>
        {error && <p role="alert" className="pt-2 text-sm text-amber-200">
          {error === 'WALLET_DEBT_BLOCKED' ? copy.debt : error === 'GIFT_CHANGED' ? copy.changed
            : error.startsWith('GIFT_') || error === 'AUTH_UNAUTHORIZED' ? copy.unavailable : copy.failed}
        </p>}
        {item && <SheetAction className="mt-3" onClick={send}>
          <span>{busy ? '…' : error ? copy.retry : copy.send} · <bdi dir="ltr">{item.icon} × {quantity}</bdi> · {price}</span>
        </SheetAction>}
      </>}
      </div>
    </fieldset>
  </BottomSheet>;
}
