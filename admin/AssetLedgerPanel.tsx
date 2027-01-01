import { useState } from 'react';
import type { AssetLedgerEntry, DebtObligation, LedgerBalanceSnapshot, LedgerCategory } from '@shared/assetLedger';
import type { RefundTraceResult } from '../backend/domain/assetLedger';
import { adminApi } from './services/adminApi';
import { adminTime } from './format';
import { useTx, type AdminText } from './text';

const categories: Record<LedgerCategory, AdminText> = {
  RECHARGE: '充值', DEBT_REPAY: '欠额抵扣', ORDER_HOLD: '订单冻结', ORDER_RELEASE: '订单解冻',
  ORDER_PAY: '订单结算', ORDER_INCOME: '订单收入', GIFT_SEND: '送礼', GIFT_INCOME: '礼物收入',
  REWARD_GRANT: '奖励发放', REWARD_CLAWBACK: '奖励收回', REFUND_CLAWBACK: '退款追偿',
  REFUND_INCOME_HOLD: '退款收入冻结',
  STORE_REFUND_NOTICE: '商店退款通知', WITHDRAW_HOLD: '提现冻结', WITHDRAW_RELEASE: '提现解冻',
  WITHDRAW_SETTLE: '提现结算', ADMIN_ADJUST: '后台调账', REGION_CLEAR: '转区换算',
  ACCOUNT_FORFEIT: '注销清零', OPENING_MIGRATION: '期初余额',
};
const accounts: AdminText[] = ['可用金币', '冻结金币', '待追偿', '可用钻石', '冻结钻石'];
const keys = ['availableCoins','frozenCoins','recoverableDebt','diamondAvailable','diamondFrozen'] as const;
const states: Record<string, AdminText> = { OPEN: '待追偿', PARTIALLY_REPAID: '部分抵扣', SETTLED: '已结清' };
const input = 'rounded-xl bg-slate-900 border border-white/20 px-3 py-2 text-sm';
type Ledger = { items: (AssetLedgerEntry & { lotIds: string[] })[]; balances: LedgerBalanceSnapshot; reconciliation: { balanced: boolean }; total: number };
type Debts = { obligations: (DebtObligation & { repayments: { edgeId: string; amount: number; createdAt: number; sourceRechargeOrderId: string | null }[] })[]; total: number };
const date = adminTime;
const tabs: AdminText[] = ['用户账本', '待追偿欠额', '退款资金追溯'];
const columns: AdminText[] = ['序号', '时间', '类型', '业务单号 / 批次', '可用金币变动', '冻结金币变动', '欠额变动', '钻石变动'];
export function AssetLedgerPanel({ token }: { token: string }) {
  const tx = useTx();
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
    <div className="flex gap-2">{tabs.map((name,i) =>
      <button key={name} disabled={busy} className={input + (tab === i ? ' bg-purple-600! font-bold' : '')}
        onClick={() => { reset(); select(i); setFilter(''); if (i === 2 || tab === 2) setLookup(''); }}>{tx(name)}</button>)}</div>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void query(1); }}>
      <input required={tab !== 1} className={input} placeholder={tab === 2 ? tx('充值单号或渠道交易号') : tab ? tx('用户 ID（可选）') : tx('用户 ID')}
        value={lookup} onChange={e => setLookup(e.target.value)} />
      {tab < 2 && <select className={input} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">{tab ? tx('全部状态') : tx('全部类型')}</option>
        {Object.entries(tab ? states : categories).map(([k,v]) => <option key={k} value={k}>{tx(v)}</option>)}</select>}
      {!tab && <><input aria-label={tx('起始日期')} className={input} type="date" value={start} onChange={e => setStart(e.target.value)} />
        <input aria-label={tx('结束日期')} className={input} type="date" value={end} onChange={e => setEnd(e.target.value)} /></>}
      <button disabled={busy} className="rounded-xl bg-purple-600 px-5 py-2 font-bold">{tx('查询')}</button>
    </form>
    {error && <p role="alert">{tx('查询失败，请核对查询条件及财务权限。')}</p>}
    {ledger && <>
      <p className={ledger.reconciliation.balanced ? 'text-emerald-300' : 'text-red-300'}>{ledger.reconciliation.balanced ? tx('账本核对一致') : tx('账本核对异常')}</p>
      <div className="grid grid-cols-4 gap-2 lg:grid-cols-7">{keys.map((key,i) => <div key={key} className="rounded-xl bg-white/5 p-3 text-gray-300">{tx(accounts[i])}
        <strong className="block text-xl text-white">{ledger.balances[key]}</strong></div>)}</div>
      <div className="overflow-auto"><table className="w-full text-left text-xs"><thead><tr>{columns.map(h => <th className="py-3" key={h}>{tx(h)}</th>)}</tr></thead>
        <tbody>{ledger.items.map(({ id, seq, timestamp, category, referenceId, lotIds, deltas: d }) =>
          <tr key={id} className="border-t border-white/10"><td>{seq}</td><td>{date(timestamp)}</td><td>{tx(categories[category])}</td>
            <td className="max-w-56 break-all py-3">{referenceId}{lotIds.map(l => <small key={l} className="block text-gray-400">{l}</small>)}</td>
            <td>{d.COIN_AVAILABLE ?? 0}</td><td>{d.COIN_FROZEN ?? 0}</td>
            <td>{d.RECOVERABLE_DEBT ?? 0}</td><td>{tx('{n} · 冻结 {frozen}', { n: d.DIAMOND_AVAILABLE ?? 0, frozen: d.DIAMOND_FROZEN ?? 0 })}</td></tr>)}</tbody></table></div>
    </>}
    {debts?.obligations.map(d => <details key={d.id} className="rounded-xl bg-white/5 p-4">
      <summary className="cursor-pointer"><bdi dir="ltr">{d.userId}</bdi> · {tx('原充值单 {id} · 原欠额 {principal} · 已抵扣 {repaid} · 待追偿 {remaining}', { id: d.rechargeOrderId, principal: d.principalAmount, repaid: d.repaidAmount, remaining: d.remainingAmount })} · {tx(states[d.status])}</summary>
      {d.repayments.length === 0 && <p className="mt-3">{tx('暂无抵扣记录')}</p>}
      {d.repayments.map(r => <p key={r.edgeId} className="mt-3 text-gray-300">{date(r.createdAt)} · {r.sourceRechargeOrderId ?? tx('已购余额返还或调账')} · {tx('抵扣 {n}', { n: r.amount })}</p>)}
    </details>)}
    {(ledger || debts) && <div className="flex items-center gap-3">{tx('共 {n} 条', { n: total })}
      <button type="button" className={`${input} disabled:cursor-not-allowed disabled:opacity-40`} disabled={busy || page <= 1} onClick={() => void query(page - 1)}>{tx('上一页')}</button>
      <span dir="ltr" className="tabular-nums text-gray-400">{page} / {Math.max(1, Math.ceil(total / 20))}</span>
      <button type="button" className={`${input} disabled:cursor-not-allowed disabled:opacity-40`} disabled={busy || page * 20 >= total} onClick={() => void query(page + 1)}>{tx('下一页')}</button></div>}
    {trace && <div className="space-y-3 rounded-xl bg-white/5 p-5">
      <h4 className="font-bold">{tx('充值单 {id} · {user} · {coins} 金币', { id: trace.recharge.rechargeOrderId, user: trace.recharge.userId, coins: trace.recharge.coins })}</h4>
      <p>{tx('原批次收回 {origin} · 其他批次收回 {other} · 产生欠额 {created} · 剩余欠额 {remaining}', { origin: trace.refundSummary.reclaimedFromOriginLot, other: trace.refundSummary.reclaimedFromOtherLots, created: trace.refundSummary.debtCreated, remaining: trace.refundSummary.debtRemaining })}</p>
      {trace.downstream.heldOrders.map(o => <p key={o.orderId}>{tx('冻结订单 {id} · {coins} 金币', { id: o.orderId, coins: o.heldByOriginLotCoins })}</p>)}
      {trace.downstream.orders.map(o => <p key={o.orderId}>{tx('订单 {id} · 陪玩 {companion} · {coins} 金币 · 衍生 {diamonds} 钻石', { id: o.orderId, companion: o.companionUserId, coins: o.fundedByOriginLotCoins, diamonds: o.derivedDiamonds })}
        {o.companionWithdrawals.map(w => <span key={w.withdrawalId}> · {tx('提现 {id}（关联上限 {diamonds} 钻石）', { id: w.withdrawalId, diamonds: w.linkedMaxAffectedDiamonds })}</span>)}</p>)}
      {trace.downstream.gifts.map(g => <p key={g.giftId}>{tx('礼物 {id} · {user} · {coins} 金币 · 衍生 {diamonds} 钻石', { id: g.giftId, user: g.recipientUserId, coins: g.fundedByOriginLotCoins, diamonds: g.derivedDiamonds })}</p>)}
      {trace.downstream.linkedRewards.map(r => <p key={r.rewardLotId}>{tx('奖励 {id} · {coins} 金币 · 剩余 {remaining}', { id: r.rewardGrantRefId, coins: r.initialCoins, remaining: r.remainingCoins })}</p>)}
      <p className={trace.invariantCheck.balanced ? 'text-emerald-300' : 'text-red-300'}>{tx(trace.invariantCheck.balanced ? '资金守恒核对通过（{accounted} / {origin} 金币）' : '资金守恒核对异常（{accounted} / {origin} 金币）', { accounted: trace.invariantCheck.accountedCoins, origin: trace.invariantCheck.originInitialCoins })}</p>
    </div>}
  </section>;
}
