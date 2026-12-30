import { useState } from 'react';
import type { AssetLedgerEntry, DebtObligation, LedgerBalanceSnapshot, LedgerCategory } from '@shared/assetLedger';
import type { RefundTraceResult } from '../backend/domain/assetLedger';
import { adminApi } from './services/adminApi';

const categories: Record<LedgerCategory, string> = {
  RECHARGE: '充值', DEBT_REPAY: '欠额抵扣', ORDER_HOLD: '订单冻结', ORDER_RELEASE: '订单解冻',
  ORDER_PAY: '订单结算', ORDER_INCOME: '订单收入', GIFT_SEND: '送礼', GIFT_INCOME: '礼物收入',
  REWARD_GRANT: '奖励发放', REWARD_CLAWBACK: '奖励收回', REFUND_CLAWBACK: '退款追偿',
  STORE_REFUND_NOTICE: '商店退款通知', WITHDRAW_HOLD: '提现冻结', WITHDRAW_RELEASE: '提现解冻',
  WITHDRAW_SETTLE: '提现结算', ADMIN_ADJUST: '后台调账', REGION_CLEAR: '转区换算',
  ACCOUNT_FORFEIT: '注销清零', OPENING_MIGRATION: '期初余额',
};
const accounts = ['可用金币', '冻结金币', '待追偿', '可用钻石', '冻结钻石'];
const keys = ['availableCoins','frozenCoins','recoverableDebt','diamondAvailable','diamondFrozen'] as const;
const states = { OPEN: '待追偿', PARTIALLY_REPAID: '部分抵扣', SETTLED: '已结清' };
const input = 'rounded-xl bg-slate-900 border border-white/20 px-3 py-2 text-sm';
type Ledger = { items: (AssetLedgerEntry & { lotIds: string[] })[]; balances: LedgerBalanceSnapshot; reconciliation: { balanced: boolean }; total: number };
type Debts = { obligations: (DebtObligation & { repayments: { edgeId: string; amount: number; createdAt: number; sourceRechargeOrderId: string | null }[] })[]; total: number };
const date = (time: number) => new Date(time).toLocaleString('zh-CN', { hour12: false });
export function AssetLedgerPanel({ token }: { token: string }) {
  const [tab, select] = useState(0);
  const [ledger, setLedger] = useState<Ledger>();
  const [debts, setDebts] = useState<Debts>();
  const [trace, setTrace] = useState<RefundTraceResult>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [lookup, setLookup] = useState('');
  const [filter, setFilter] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  function reset() { setLedger(undefined); setDebts(undefined); setTrace(undefined); setError(false); }
  async function query(number: number) {
    reset(); setPage(number); setBusy(true);
    const id = encodeURIComponent(lookup.trim());
    const params = new URLSearchParams({ page: String(number), pageSize: '20' });
    if (filter) params.set(tab === 0 ? 'category' : 'status', filter);
    try {
      if (tab === 0) {
        if (start) params.set('start', String(new Date(start + 'T00:00:00').getTime()));
        if (end) params.set('end', String(new Date(end + 'T23:59:59.999').getTime()));
        setLedger(await adminApi.financeRead<Ledger>(token, 'users/' + id + '/ledger?' + params));
      } else if (tab === 1) {
        setDebts(await adminApi.financeRead<Debts>(token, (id ? 'users/' + id + '/' : '') + 'debts?' + params));
      } else setTrace(await adminApi.financeRead<RefundTraceResult>(token, 'refunds/' + id + '/trace'));
    } catch { setError(true); } finally { setBusy(false); }
  }
  const total = ledger?.total ?? debts?.total ?? 0;
  return <section className="mb-8 space-y-4 border-b border-white/10 pb-6 text-sm">
    <div className="flex gap-2">{['用户账本','待追偿欠额','退款资金追溯'].map((name,i) =>
      <button key={name} disabled={busy} className={input + (tab === i ? ' bg-purple-600! font-bold' : '')}
        onClick={() => { reset(); select(i); setFilter(''); if (i === 2 || tab === 2) setLookup(''); }}>{name}</button>)}</div>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void query(1); }}>
      <input required={tab !== 1} className={input} placeholder={tab === 2 ? '充值单号或渠道交易号' : tab ? '用户 ID（可选）' : '用户 ID'}
        value={lookup} onChange={e => setLookup(e.target.value)} />
      {tab < 2 && <select className={input} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">{tab ? '全部状态' : '全部类型'}</option>
        {Object.entries(tab ? states : categories).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>}
      {!tab && <><input aria-label="起始日期" className={input} type="date" value={start} onChange={e => setStart(e.target.value)} />
        <input aria-label="结束日期" className={input} type="date" value={end} onChange={e => setEnd(e.target.value)} /></>}
      <button disabled={busy} className="rounded-xl bg-purple-600 px-5 py-2 font-bold">查询</button>
    </form>
    {error && <p role="alert">查询失败，请核对查询条件及财务权限。</p>}
    {ledger && <>
      <p className={ledger.reconciliation.balanced ? 'text-emerald-300' : 'text-red-300'}>{ledger.reconciliation.balanced ? '账本核对一致' : '账本核对异常'}</p>
      <div className="grid grid-cols-4 gap-2 lg:grid-cols-7">{keys.map((key,i) => <div key={key} className="rounded-xl bg-white/5 p-3 text-gray-300">{accounts[i]}
        <strong className="block text-xl text-white">{ledger.balances[key]}</strong></div>)}</div>
      <div className="overflow-auto"><table className="w-full text-left text-xs"><thead><tr>{['序号','时间','类型','业务单号 / 批次','可用金币变动','冻结金币变动','欠额变动','钻石变动'].map(h => <th className="py-3" key={h}>{h}</th>)}</tr></thead>
        <tbody>{ledger.items.map(({ id, seq, timestamp, category, referenceId, lotIds, deltas: d }) =>
          <tr key={id} className="border-t border-white/10"><td>{seq}</td><td>{date(timestamp)}</td><td>{categories[category]}</td>
            <td className="max-w-56 break-all py-3">{referenceId}{lotIds.map(l => <small key={l} className="block text-gray-400">{l}</small>)}</td>
            <td>{d.COIN_AVAILABLE ?? 0}</td><td>{d.COIN_FROZEN ?? 0}</td>
            <td>{d.RECOVERABLE_DEBT ?? 0}</td><td>{d.DIAMOND_AVAILABLE ?? 0} · 冻结 {d.DIAMOND_FROZEN ?? 0}</td></tr>)}</tbody></table></div>
    </>}
    {debts?.obligations.map(d => <details key={d.id} className="rounded-xl bg-white/5 p-4">
      <summary className="cursor-pointer">{d.userId} · 原充值单 {d.rechargeOrderId} · 原欠额 {d.principalAmount} · 已抵扣 {d.repaidAmount} · 待追偿 {d.remainingAmount} · {states[d.status]}</summary>
      {d.repayments.length === 0 && <p className="mt-3">暂无抵扣记录</p>}
      {d.repayments.map(r => <p key={r.edgeId} className="mt-3 text-gray-300">{date(r.createdAt)} · {r.sourceRechargeOrderId ?? '已购余额返还或调账'} · 抵扣 {r.amount}</p>)}
    </details>)}
    {(ledger || debts) && <div className="flex items-center gap-3">共 {total} 条
      <button type="button" className={`${input} disabled:cursor-not-allowed disabled:opacity-40`} disabled={busy || page <= 1} onClick={() => void query(page - 1)}>上一页</button>
      <span dir="ltr" className="tabular-nums text-gray-400">{page} / {Math.max(1, Math.ceil(total / 20))}</span>
      <button type="button" className={`${input} disabled:cursor-not-allowed disabled:opacity-40`} disabled={busy || page * 20 >= total} onClick={() => void query(page + 1)}>下一页</button></div>}
    {trace && <div className="space-y-3 rounded-xl bg-white/5 p-5">
      <h4 className="font-bold">充值单 {trace.recharge.rechargeOrderId} · {trace.recharge.userId} · {trace.recharge.coins} 金币</h4>
      <p>原批次收回 {trace.refundSummary.reclaimedFromOriginLot} · 其他批次收回 {trace.refundSummary.reclaimedFromOtherLots} · 产生欠额 {trace.refundSummary.debtCreated} · 剩余欠额 {trace.refundSummary.debtRemaining}</p>
      {trace.downstream.heldOrders.map(o => <p key={o.orderId}>冻结订单 {o.orderId} · {o.heldByOriginLotCoins} 金币</p>)}
      {trace.downstream.orders.map(o => <p key={o.orderId}>订单 {o.orderId} · 陪玩 {o.companionUserId} · {o.fundedByOriginLotCoins} 金币 · 衍生 {o.derivedDiamonds} 钻石
        {o.companionWithdrawals.map(w => <span key={w.withdrawalId}> · 提现 {w.withdrawalId}（关联上限 {w.linkedMaxAffectedDiamonds} 钻石）</span>)}</p>)}
      {trace.downstream.gifts.map(g => <p key={g.giftId}>礼物 {g.giftId} · {g.recipientUserId} · {g.fundedByOriginLotCoins} 金币 · 衍生 {g.derivedDiamonds} 钻石</p>)}
      {trace.downstream.linkedRewards.map(r => <p key={r.rewardLotId}>奖励 {r.rewardGrantRefId} · {r.initialCoins} 金币 · 剩余 {r.remainingCoins}</p>)}
      <p className={trace.invariantCheck.balanced ? 'text-emerald-300' : 'text-red-300'}>资金守恒核对{trace.invariantCheck.balanced ? '通过' : '异常'}（{trace.invariantCheck.accountedCoins} / {trace.invariantCheck.originInitialCoins} 金币）</p>
    </div>}
  </section>;
}
