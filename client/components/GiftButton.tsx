import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Gift, Minus, Plus } from 'lucide-react';
import { MAX_GIFTS, type GiftItem, type GiftRequest } from '@shared/gifts';
import { ApiResponseError } from '@shared/apiClient';
import { useApp } from '../app/AppContext';
import { businessApi } from '../services/businessApi';
import { giftCopy, giftShortfall } from './giftCopy';
import { walletDisplayState } from './RegionChangePanel';

export function GiftButton({ companionId, name, onSent }: { companionId: string; name: string; onSent?: () => void }) {
  const { locale, authToken, openAuthModal } = useApp();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-label={giftCopy[locale].title} className="grid size-12 shrink-0 place-items-center self-center rounded-2xl bg-purple-500/15 text-purple-300"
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
  const dialog = useRef<HTMLDialogElement>(null);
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
    const node = dialog.current!;
    node.showModal();
    let active = true;
    businessApi.gifts().then(rows => {
      if (active) { setItems(rows); if (!rows.length) setError('GIFT_UNAVAILABLE'); }
    }).catch(() => { if (active) setError('GIFT_UNAVAILABLE'); });
    return () => { active = false; node.close(); };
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
  const primary = 'mt-5 min-h-12 w-full rounded-2xl bg-purple-600 font-bold disabled:opacity-50';
  const step = 'grid size-11 place-items-center rounded-full bg-white/5 disabled:opacity-30';
  return <dialog ref={dialog} dir={locale === 'ar' ? 'rtl' : 'ltr'} aria-label={copy.title}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    className="fixed inset-x-0 top-auto bottom-0 mx-auto mb-0 w-full max-w-md max-h-[92dvh] rounded-t-3xl bg-[#180e27] p-5 pb-8 text-white backdrop:bg-black/65">
    <header className="flex items-center gap-3">
      <button type="button" className="grid size-11 shrink-0 place-items-center disabled:opacity-30" disabled={busy} aria-label={copy.back} onClick={close}><ArrowLeft className="rtl:rotate-180"/></button>
      <div className="min-w-0"><h2 className="font-bold text-lg">{copy.title}</h2><p dir="auto" className="text-sm truncate text-gray-300">{name}</p></div>
    </header>
    <fieldset disabled={busy} className="mt-5">
      <div className="flex justify-between text-sm text-gray-300"><span>{copy.coins}</span><bdi>{available ?? '—'}</bdi></div>
      <div className="my-4 divide-y divide-white/10">
        {items.map((row, i) => <button key={row.id} type="button" aria-pressed={i === index}
          className="flex w-full items-center gap-3 py-3 text-start aria-pressed:text-purple-300"
          onClick={() => { if (i !== index) { change(); setIndex(i); } }}>
          <span className="text-2xl">{row.icon}</span><span className="flex-1 font-semibold">{row.name[locale]}</span>
          <span className="text-amber-300">{row.price}</span><Check size={20} className={i === index ? '' : 'invisible'}/>
        </button>)}
      </div>
      {item && <div className="flex items-center gap-4">
        <span className="flex-1">{copy.quantity}</span>
        <button type="button" aria-label="−" disabled={quantity <= 1} className={step} onClick={() => { change(); setQuantity(quantity - 1); }}><Minus size={18}/></button>
        <bdi>{quantity}</bdi>
        <button type="button" aria-label="+" disabled={quantity >= MAX_GIFTS} className={step} onClick={() => { change(); setQuantity(quantity + 1); }}><Plus size={18}/></button>
      </div>}
      {insufficient ? <>
        <div className="mt-4 flex justify-between gap-3 text-sm">
          <span>{copy.total}</span><span>{price}</span>
        </div>
        <p role="alert" className="mt-2 text-sm text-amber-200">
          {shortfall ? <>{shortfall.prefix}<bdi dir="ltr">{shortfall.amount}</bdi>{shortfall.suffix}</> : copy.low}
        </p>
        <button type="button" className={primary} onClick={() => { close(); navigateTo('WALLET'); }}>{copy.recharge}</button>
      </> : <>
        {error && <p role="alert" className="mt-4 text-sm text-amber-200">
          {error === 'WALLET_PURCHASED_DEBT_BLOCKED' ? copy.debt : error === 'GIFT_CHANGED' ? copy.changed
            : error.startsWith('GIFT_') || error === 'AUTH_UNAUTHORIZED' ? copy.unavailable : copy.failed}
        </p>}
        {item && <button type="button" className={primary} onClick={send}>
          {busy ? '…' : error ? copy.retry : copy.send} · <bdi dir="ltr">{item.icon} × {quantity}</bdi> · {price}
        </button>}
      </>}
    </fieldset>
  </dialog>;
}
