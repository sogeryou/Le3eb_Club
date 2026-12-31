import { AssetLedgerPanel } from './AssetLedgerPanel';
import { CompanionRegionControl } from "./CompanionRegionControl";
import { setAdminRegionFilter } from "./services/adminApi";
import { RegionManager } from "./RegionManager";
import { ModerationPanel } from "./ModerationPanel";
import { TicketsPanel } from "./TicketsPanel";
import { dashboardCopy, dashboardMetricLabel, dashboardMetricValue, riyadhTime, weekDate } from "./dashboardCopy";
import { AgencyManagement } from "./AgencyManagement";
import { AgencyReviews } from "./AgencyReviews";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ResilientImage } from '../client/components/ResilientImage';
import { GAME_CATALOG } from '../shared/games';
import {
  LayoutDashboard,
  Gamepad2,
  ShoppingBag,
  Star,
  ShieldAlert,
  Wallet,
  ScrollText,
  Bell,
  LogOut,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Users,
  Banknote,
  Gem,
  Flag,
  LifeBuoy,
  BarChart3,
  Images,
  Building2,
  ClipboardCheck,
  ReceiptText
} from 'lucide-react';
import { HomeBannerManager } from './HomeBannerManager';
import { PlayerApplicationReview } from './PlayerApplicationReview';
import { PLAYER_APPLICATION_ERROR_CODES } from '../shared/playerApplications';
import { AUDIT_EXPORT_ACCESS, DATA_TAB_ACCESS, ROLE_ASSIGN_ACCESS, USER_FORM_ACCESS, allows, canOpenNav, isNavId, seesFullRecords, type NavId } from './access';
import { adminApi, type AdminOrderDetail, type PagedResult } from './services/adminApi';
import { autoConfirmDeadline } from '../shared/orderAutoConfirm';
import { RefundsPanel } from './RefundsPanel';
import { useI18n } from '../client/i18n/I18nProvider';
import { AdminLanguagePicker, useAdminLocale } from './adminLocale';
import { adminTime } from './format';
import { useAdminRegionCopy } from './sharedCopy';
import { useTx, type AdminText, type Tx } from './text';
import { isDenied, supportCopy } from './supportCopy';
import { WithdrawalsPanel } from './WithdrawalsPanel';
import { DiamondPolicyPanel } from './DiamondPolicyPanel';
import type { MessageKey } from '../client/i18n/messages';

type AdminWorkbenchProps = {
  token: string;
  adminEmail: string;
  permissions: string[];
  /** The signed-in admin's role, known at sign-in; pages for the super admin alone depend on it. */
  roleTemplate?: string;
  /** The signed-in admin's own user ID. */
  adminId?: string;
  onLogout: () => void | Promise<void>;
};

type SchemaAction = { label: AdminText; action: string };
type SchemaModule = {
  key: 'companions' | 'orders' | 'reviews' | 'risks';
  title: AdminText;
  columns: Array<{ key: string; label: AdminText }>;
  actions: SchemaAction[];
};

const MODULES: SchemaModule[] = [
  {
    key: 'companions',
    title: '陪玩审核',
    columns: [
      { key: 'displayName', label: '陪玩' },
      { key: 'gameName', label: '游戏' },
      { key: 'hourlyRate', label: '时薪（币）' },
      { key: 'status', label: '状态' },
      { key: 'intro', label: '简介' }
    ],
    actions: [{ label: '通过', action: 'APPROVE' }, { label: '驳回', action: 'REJECT' }]
  },
  {
    key: 'orders',
    title: '订单管理',
    columns: [
      { key: 'id', label: '编号' },
      { key: 'status', label: '状态' },
      { key: 'autoConfirmAt', label: '自动确认到期' },
      { key: 'totalPrice', label: '金额' },
      { key: 'serviceName', label: '服务' },
      { key: 'disputeReason', label: '申诉原因' }
    ],
    actions: [{ label: '强制取消', action: 'FORCE_CANCEL' }, { label: '解决争议', action: 'RESOLVE_DISPUTE' }]
  },
  {
    key: 'reviews',
    title: '评价审核',
    columns: [
      { key: 'id', label: '编号' },
      { key: 'rating', label: '评分' },
      { key: 'status', label: '状态' },
      { key: 'content', label: '内容' }
    ],
    actions: [{ label: '通过', action: 'APPROVE' }, { label: '驳回', action: 'REJECT' }]
  },
  {
    key: 'risks',
    title: '风控事件',
    columns: [
      { key: 'id', label: '编号' },
      { key: 'type', label: '类型' },
      { key: 'severity', label: '严重度' },
      { key: 'status', label: '状态' }
    ],
    actions: [{ label: '标记已处理', action: 'RESOLVE' }]
  }
];

const DATA_TABS = [
  ['overview', '大盘'],
  ['recharges', '充值'],
  ['orders', '订单'],
  ['withdrawals', '提现'],
  ['companions', '陪玩'],
  ['recharge_risk', '充值风控'],
] as const;
type DataTab = typeof DATA_TABS[number][0];

const PAGED_LISTS = ['companions', 'orders', 'reviews', 'risks', 'audit'] as const;
type PagedList = typeof PAGED_LISTS[number];
type PageState = { page: number; pages: number; hasNext: boolean };
const FIRST_PAGES: Record<PagedList, number> = { companions: 1, orders: 1, reviews: 1, risks: 1, audit: 1 };
const NO_PAGES: PageState = { page: 1, pages: 1, hasNext: false };
/** Where a list stands, from what the server returned: its total and page size, and whether a page follows. */
const pageState = (page: number, result: PagedResult<unknown>): PageState => ({
  page,
  pages: Math.max(page, Math.ceil((result.total ?? 0) / (result.pageSize || 1)) || 1),
  hasNext: Boolean(result.nextCursor),
});

const NAV_ITEMS: Array<{ id: NavId; labelKey: MessageKey; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', labelKey: 'admin.nav.dashboard', icon: LayoutDashboard },
  { id: 'users', labelKey: 'admin.nav.users', icon: Users },
  { id: 'withdrawals', labelKey: 'admin.nav.withdrawals', icon: Banknote },
  { id: 'diamondPolicy', labelKey: 'admin.nav.diamondPolicy', icon: Gem },
  { id: 'reports', labelKey: 'admin.nav.reports', icon: Flag },
  { id: 'tickets', labelKey: 'admin.nav.tickets', icon: LifeBuoy },
  { id: 'data', labelKey: 'admin.nav.data', icon: BarChart3 },
  { id: 'companions', labelKey: 'admin.nav.companions', icon: Gamepad2 },
  { id: 'playerApplications', labelKey: 'admin.nav.playerApplications', icon: ClipboardCheck },
  { id: 'orders', labelKey: 'admin.nav.orders', icon: ShoppingBag },
  { id: 'banners', labelKey: 'admin.nav.banners', icon: Images },
  { id: 'reviews', labelKey: 'admin.nav.reviews', icon: Star },
  { id: 'risks', labelKey: 'admin.nav.risks', icon: ShieldAlert },
  { id: 'finance', labelKey: 'admin.nav.finance', icon: Wallet },
  { id: 'agencies', labelKey: 'agency.admin.title', icon: Building2 },
  { id: 'refunds', labelKey: 'admin.nav.refunds', icon: ReceiptText },
  { id: 'audit', labelKey: 'admin.nav.audit', icon: ScrollText }
];

const NAV_TITLE_KEY: Record<NavId, MessageKey> = {
  dashboard: 'admin.nav.dashboard',
  users: 'admin.nav.users',
  withdrawals: 'admin.nav.withdrawals',
  diamondPolicy: 'admin.nav.diamondPolicy',
  reports: 'admin.nav.reports',
  tickets: 'admin.nav.tickets',
  data: 'admin.nav.data',
  companions: 'admin.nav.companions',
  playerApplications: 'admin.nav.playerApplications',
  orders: 'admin.nav.orders',
  banners: 'admin.nav.banners',
  reviews: 'admin.nav.reviews',
  risks: 'admin.nav.risks',
  finance: 'admin.nav.finance',
  agencies: 'agency.admin.title',
  refunds: 'admin.nav.refunds',
  audit: 'admin.nav.audit'
};

const cardClass = 'bg-white/5 border border-white/10 rounded-2xl p-5 backdrop-blur-xl';
const inputClass =
  'bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-gray-500 focus:border-purple-500/50 focus:outline-none transition-all';
/** 与主按钮、次按钮同高同圆角，工具栏里对齐成一列 */
const controlBarShapeClass = 'h-9 rounded-xl px-3 text-xs box-border';
const primaryBtnClass = `${controlBarShapeClass} inline-flex shrink-0 items-center justify-center font-bold bg-purple-600 text-white transition-colors hover:bg-purple-500`;
const subtleBtnClass = `${controlBarShapeClass} inline-flex shrink-0 items-center justify-center border border-white/10 bg-white/5 text-gray-200 transition-colors hover:bg-white/10`;
/** 深色磨砂玻璃风格下拉框；轮廓与按钮一致，箭头用 style 避免盖住底色 */
const selectClass = [
  controlBarShapeClass,
  'pr-9 py-0 leading-snug',
  'appearance-none cursor-pointer border border-white/10',
  'bg-white/[0.07] backdrop-blur-xl text-gray-100',
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
  'transition-all [color-scheme:dark]',
  'focus:border-purple-500/45 focus:outline-none focus:ring-2 focus:ring-purple-500/20',
  'hover:border-white/20 hover:bg-white/[0.09]'
].join(' ');

const selectDropdownArrowStyle: CSSProperties = {
  backgroundImage: `url("data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2214%22%20height%3D%2214%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%2394a3b8%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22%2F%3E%3C%2Fsvg%3E")`,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 0.65rem center',
  backgroundSize: '14px 14px'
};
const optionClass = 'bg-[#130d1c] text-gray-100';

const STATUS_LABELS: Record<string, AdminText> = {
  ACTIVE: '正常',
  FROZEN: '已冻结',
  RISK_HOLD: '风控中',
  PENDING: '待处理',
  APPROVED: '已通过',
  PENDING_REVIEW: '待审核',
  ONLINE: '在线',
  COMPLETED: '已完成',
  SUCCESS: '成功',
  RESOLVED: '已处理',
  CREATED: '已创建',
  IN_SERVICE: '服务中',
  AWAITING_COMPLETION: '待买家确认',
  DISPUTED: '争议中',
  OPEN: '待跟进',
  REJECTED: '已驳回',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
  FAILED: '失败',
  LOW: '低',
  MEDIUM: '中',
  HIGH: '高',
  CRITICAL: '紧急',
  DISMISSED: '已驳回',
  USER: '用户',
  ORDER: '订单',
  COMPANION: '陪玩',
  HIGH_FREQUENCY_RECHARGE: '高频充值',
  ORDER_DISPUTE: '订单争议',
  ACCOUNT_DELETION_CONFLICT: '账号注销冲突',
  NEGATIVE_BALANCE: '负余额'
};

const formatMaybeTimestamp = (value: unknown): string =>
  typeof value === 'number' && value > 1_000_000_000_000 ? adminTime(value) : String(value ?? '');

function statusBadgeClass(value: unknown): string {
  const v = String(value || '').toUpperCase();
  if (['APPROVED', 'ONLINE', 'COMPLETED', 'SUCCESS', 'RESOLVED'].includes(v)) {
    return 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300';
  }
  if (['PENDING', 'CREATED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'DISPUTED', 'OPEN'].includes(v)) {
    return 'bg-amber-500/15 border-amber-400/30 text-amber-300';
  }
  if (['REJECTED', 'CANCELLED', 'REFUNDED', 'FAILED'].includes(v)) {
    return 'bg-rose-500/15 border-rose-400/30 text-rose-300';
  }
  return 'bg-white/10 border-white/20 text-gray-200';
}

function renderCell(value: unknown, tx: Tx) {
  if (typeof value === 'string') {
    const upper = value.toUpperCase();
    if (/^[A-Z_]+$/.test(upper) && upper.length >= 3) {
      const text = STATUS_LABELS[upper] ? tx(STATUS_LABELS[upper]) : value;
      return (
        <span className={`inline-flex px-2 py-0.5 rounded-lg border text-[10px] font-bold ${statusBadgeClass(value)}`}>
          {text}
        </span>
      );
    }
  }
  if (typeof value === 'number' && value > 1_000_000_000_000) {
    return formatMaybeTimestamp(value);
  }
  return String(value ?? '');
}

/** Order columns that need more than the raw value. The automatic confirmation only applies while the buyer's confirmation is awaited. */
function renderOrderCell(record: { status: string; autoConfirmAt?: number } & Record<string, unknown>, key: string, tx: Tx) {
  if (key !== 'autoConfirmAt') return renderCell(record[key], tx);
  return autoConfirmDeadline(record) === undefined ? '—' : formatMaybeTimestamp(record.autoConfirmAt);
}

/** Time left on the server's clock, as of when the order was read. */
function remainingText(ms: number, tx: Tx) {
  if (ms <= 0) return tx('已到期，等待系统结算');
  const minutes = Math.floor(ms / 60_000);
  return minutes >= 60 ? tx('{h} 小时 {m} 分钟', { h: Math.floor(minutes / 60), m: minutes % 60 }) : minutes ? tx('{m} 分钟', { m: minutes }) : tx('不足 1 分钟');
}

function renderRecordTitle(module: SchemaModule, record: any): string {
  if (module.key === 'companions') return record.gameName || record.id;
  if (module.key === 'orders') return record.serviceName || record.id;
  if (module.key === 'reviews') return record.content || record.id;
  if (module.key === 'risks') return record.type || record.id;
  return record.id;
}

export default function AdminWorkbench({ token, adminEmail, permissions, roleTemplate, adminId, onLogout }: AdminWorkbenchProps) {
  const { t } = useI18n();
  const { locale } = useAdminLocale();
  const tx = useTx();
  const renderCellValue = (value: unknown) => renderCell(value, tx);
  /** A failure in the console's language: the role sentence for a refusal, otherwise the plain sentence with the server's code. */
  const failText = (error: unknown, fallback: string) => {
    const code = error instanceof Error ? error.message : '';
    if (isDenied(error)) return supportCopy[locale].forbidden;
    return /^[A-Z][A-Z0-9_]+$/.test(code) ? `${fallback} (${code})` : fallback;
  };
  const dash = dashboardCopy[locale];
  const regionLabels = useAdminRegionCopy();
  const [regionFilter, setRegionFilter] = useState("");
  const [status, setStatus] = useState(t('admin.status.ready'));
  // A status sentence is written in the language of its moment; a new language starts from the plain one.
  useEffect(() => { setStatus(t('admin.status.ready')); }, [locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const [dashboard, setDashboard] = useState<any>(null);
  const [settlement, setSettlement] = useState<import('./services/adminApi').SettlementStatusView | null>(null);
  const [companions, setCompanions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [orderDetail, setOrderDetail] = useState<AdminOrderDetail>();
  const [orderProof, setOrderProof] = useState<{ url: string; isVideo: boolean; name: string }>();
  const orderProofDialog = useRef<HTMLDialogElement>(null);
  const orderDetailDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => () => { if (orderProof) URL.revokeObjectURL(orderProof.url); }, [orderProof]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [risks, setRisks] = useState<any[]>([]);
  const [deletionConflicts, setDeletionConflicts] = useState<Awaited<ReturnType<typeof adminApi.listDeletionConflicts>>['items']>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [finance, setFinance] = useState<any>(null);
  const [auditReport, setAuditReport] = useState<any>(null);
  const [roleTemplates, setRoleTemplates] = useState<Record<string, string[]>>({});
  const [moduleFilters, setModuleFilters] = useState<
    Record<string, { q?: string; status?: string; severity?: string; page: number; pageSize: number; cursor?: string; sortBy?: string; sortDir?: 'asc' | 'desc' }>
  >({
    companions: { q: '', status: 'PENDING_REVIEW', page: 1, pageSize: 10, cursor: '', sortBy: 'updatedAt', sortDir: 'desc' },
    orders: { q: '', status: '', page: 1, pageSize: 10, cursor: '', sortBy: 'updatedAt', sortDir: 'desc' },
    reviews: { q: '', status: '', page: 1, pageSize: 10, cursor: '', sortBy: 'updatedAt', sortDir: 'desc' },
    risks: { status: '', severity: '', page: 1, pageSize: 10, cursor: '', sortBy: 'createdAt', sortDir: 'desc' }
  });
  const [auditFilter, setAuditFilter] = useState({
    action: '',
    actorUserId: '',
    page: 1,
    pageSize: 20,
    cursor: '',
    sortBy: 'timestamp',
    sortDir: 'desc' as 'asc' | 'desc'
  });
  // The page asked for, by a click or by the address (/admin#orders). It is shown only when this
  // admin may open it; otherwise nothing of the page is drawn or loaded.
  const [requestedNav, setRequestedNav] = useState<NavId>(() => {
    const asked = typeof window === 'undefined' ? '' : window.location.hash.slice(1);
    // Without an address, the first page this admin has: the dashboard, or tickets for support.
    return isNavId(asked) ? asked : NAV_ITEMS.find(item => canOpenNav({ permissions, roleTemplate }, item.id))?.id ?? 'dashboard';
  });
  const setActiveNav = (id: NavId) => {
    setRequestedNav(id);
    if (typeof window !== 'undefined') window.history.replaceState(null, '', '#' + id);
  };
  useEffect(() => {
    const onHash = () => { const asked = window.location.hash.slice(1); if (isNavId(asked)) setRequestedNav(asked); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const access = { permissions, roleTemplate: roleTemplate ?? dashboard?.me?.adminRoleTemplate };
  const isSuperAdmin = allows(access, 'SUPER_ADMIN');
  const fullRecords = seesFullRecords(access);
  const myId = adminId ?? dashboard?.me?.id;
  const navItems = NAV_ITEMS.filter(item => canOpenNav(access, item.id));
  const denied = !canOpenNav(access, requestedNav);
  const activeNav: NavId | 'denied' = denied ? 'denied' : requestedNav;


  const [opsUsers, setOpsUsers] = useState<any[]>([]);
  const [userListQ, setUserListQ] = useState('');
  const [userListStatus, setUserListStatus] = useState('');
  const [userDetail, setUserDetail] = useState<any | null>(null);
  const [roleChoice, setRoleChoice] = useState('');
  const [roleConfirm, setRoleConfirm] = useState(false);
  useEffect(() => { setRoleChoice(''); setRoleConfirm(false); }, [userDetail?.user?.id]);


  const [dataTab, setDataTab] = useState<DataTab>(() =>
    DATA_TABS.find(([key]) => allows({ permissions, roleTemplate }, DATA_TAB_ACCESS[key]))?.[0] ?? 'overview');
  const [dataRange, setDataRange] = useState(() => {
    const end = Date.now();
    const start = end - 30 * 24 * 60 * 60 * 1000;
    return { start, end };
  });
  const [dataOverview, setDataOverview] = useState<any>(null);
  const [dataRecharges, setDataRecharges] = useState<any[]>([]);
  const [dataOrders, setDataOrders] = useState<any[]>([]);
  const [dataWithdrawals, setDataWithdrawals] = useState<any[]>([]);
  const [dataCompanions, setDataCompanions] = useState<any[]>([]);
  const [dataRechargeRisk, setDataRechargeRisk] = useState<any[]>([]);

  const [companionEditId, setCompanionEditId] = useState('');
  const [companionHourly, setCompanionHourly] = useState('');
  const [companionServicesJson, setCompanionServicesJson] = useState('');

  const [walletReason, setWalletReason] = useState('');
  const [walletCoin, setWalletCoin] = useState('');
  const [walletDiamond, setWalletDiamond] = useState('');
  const [voucherCoinsIn, setVoucherCoinsIn] = useState('');
  const [voucherCodeIn, setVoucherCodeIn] = useState('');
  const [acctStatusPick, setAcctStatusPick] = useState('ACTIVE');
  const [profileNameIn, setProfileNameIn] = useState('');

  useEffect(() => {
    const u = userDetail?.user;
    if (!u) return;
    setProfileNameIn(u.username);
    setAcctStatusPick(u.accountStatus || 'ACTIVE');
    setWalletReason('');
    setWalletCoin('');
    setWalletDiamond('');
    setVoucherCoinsIn('');
    setVoucherCodeIn('');
  }, [userDetail?.user?.id]);

  useEffect(() => {
    loadAll(token, 'first').catch(() => {
      setStatus(t('admin.status.sessionExpired'));
    });
  }, [token, regionFilter]);

  const setModuleFilter = (
    key: string,
    patch: Partial<{ q?: string; status?: string; severity?: string; page: number; pageSize: number; cursor?: string; sortBy?: string; sortDir?: 'asc' | 'desc' }>
  ) => {
    pageOf.current = { ...pageOf.current, [key]: 1 };
    setModuleFilters(prev => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  };

  // The page each list is on. Kept apart from the filters, so a refresh after a write reloads the
  // page on screen; a changed filter or region starts again from the first page.
  const pageOf = useRef<Record<PagedList, number>>({ ...FIRST_PAGES });
  const [paging, setPaging] = useState<Record<PagedList, PageState>>(() => ({
    companions: NO_PAGES, orders: NO_PAGES, reviews: NO_PAGES, risks: NO_PAGES, audit: NO_PAGES,
  }));

  const loadAll = async (authToken: string, go?: { key: PagedList; page: number } | 'first', retried = false): Promise<void> => {
    // Support works tickets only; none of the console's own data is asked for.
    if (!allows(access, 'STAFF')) return;
    const now = Date.now();
    const start = now - 30 * 24 * 60 * 60 * 1000;
    const pages: Record<PagedList, number> = go === 'first' ? { ...FIRST_PAGES } : go ? { ...pageOf.current, [go.key]: Math.max(1, go.page) } : { ...pageOf.current };
    const companionFilter = { ...moduleFilters.companions, cursor: '', page: pages.companions };
    const orderFilter = { ...moduleFilters.orders, cursor: '', page: pages.orders };
    const reviewFilter = { ...moduleFilters.reviews, cursor: '', page: pages.reviews };
    const riskFilter = { ...moduleFilters.risks, cursor: '', page: pages.risks };
    const emptyPage = { items: [], nextCursor: null };
    const [d, c, o, r, rk, dc, a, f, ar] = await Promise.all([
      adminApi.dashboard(authToken),
      permissions.includes('COMPANION_REVIEW') ? adminApi.listCompanions(authToken, companionFilter) : emptyPage,
      permissions.includes('ORDER_OPERATE') ? adminApi.listOrders(authToken, orderFilter) : emptyPage,
      permissions.includes('REVIEW_MODERATE') ? adminApi.listReviews(authToken, reviewFilter) : emptyPage,
      permissions.includes('RISK_REVIEW') ? adminApi.listRiskEvents(authToken, riskFilter) : emptyPage,
      permissions.includes('RISK_REVIEW') ? adminApi.listDeletionConflicts(authToken) : { items: [] },
      adminApi.auditLogs(authToken, { ...auditFilter, cursor: '', page: pages.audit }),
      permissions.includes('FINANCE_RECON') ? adminApi.reconcile(authToken, start, now) : null,
      adminApi.auditLogReport(authToken, start, now)
    ]);
    const results: Record<PagedList, PagedResult<any>> = { companions: c as PagedResult<any>, orders: o as PagedResult<any>, reviews: r as PagedResult<any>, risks: rk as PagedResult<any>, audit: a };
    // Rows can leave a list between two loads. A page past the end steps back to the last page, once.
    const lastPages = { ...pages };
    for (const key of PAGED_LISTS) {
      const result = results[key];
      if (pages[key] > 1 && !(result.items || []).length) lastPages[key] = Math.max(1, Math.ceil((result.total ?? 0) / (result.pageSize || 1)));
    }
    if (!retried && PAGED_LISTS.some(key => lastPages[key] !== pages[key])) {
      pageOf.current = lastPages;
      return loadAll(authToken, undefined, true);
    }
    pageOf.current = pages;
    setPaging(Object.fromEntries(PAGED_LISTS.map(key => [key, pageState(pages[key], results[key])])) as Record<PagedList, PageState>);
    const templates = await adminApi.roleTemplates(authToken);
    // Shown to admins who review companions; a failed read hides the row rather than the dashboard.
    setSettlement(permissions.includes('COMPANION_REVIEW') ? await adminApi.settlementStatus(authToken).catch(() => null) : null);
    setDashboard(d);
    setCompanions(c.items || []);
    setOrders(o.items || []);
    setReviews(r.items || []);
    setRisks(rk.items || []);
    setDeletionConflicts(dc.items || []);
    setAuditLogs(a.items || []);
    setFinance(f);
    setAuditReport(ar);
    setRoleTemplates(templates);
  };

  useEffect(() => {
    if (!token || activeNav !== 'users') return;
    adminApi
      .listOperationsUsers(token, { q: userListQ || undefined, status: userListStatus || undefined, page: 1, pageSize: 40 })
      .then(r => setOpsUsers(r.items || []))
      .catch((e: Error) => setStatus(failText(e, t('admin.status.operationFailed'))));
  }, [token, activeNav, userListQ, userListStatus, regionFilter]);

  useEffect(() => {
    if (!token || activeNav !== 'data') return;
    const { start, end } = dataRange;
    const load = async () => {
      try {
        if (dataTab === 'overview') {
          setDataOverview(await adminApi.reportsOverview(token, start, end));
        } else if (dataTab === 'recharges') {
          const r = await adminApi.reportsRecharges(token, { start, end, page: 1, pageSize: 80 });
          setDataRecharges(r.items || []);
        } else if (dataTab === 'orders') {
          const r = await adminApi.reportsOrders(token, { start, end, page: 1, pageSize: 80 });
          setDataOrders(r.items || []);
        } else if (dataTab === 'withdrawals') {
          const r = await adminApi.reportsWithdrawals(token, { start, end, page: 1, pageSize: 80 });
          setDataWithdrawals(r.items || []);
        } else if (dataTab === 'companions') {
          const r = await adminApi.reportsCompanions(token, start, end);
          setDataCompanions(r.items || []);
        } else if (dataTab === 'recharge_risk') {
          const r = await adminApi.reportsRechargeRisk(token, start, end);
          setDataRechargeRisk(r.items || []);
        }
      } catch (e: any) {
        setStatus(failText(e, t('admin.status.dataReportLoadFailed')));
      }
    };
    void load();
  }, [token, activeNav, dataTab, dataRange.start, dataRange.end, regionFilter]);

  // `reload` refreshes every list after a write. Pass false when `fn` is itself the list load:
  // reloading after "next page" would put the first page back over the page just fetched.
  const run = async (label: string, fn: () => Promise<unknown>, reload = true) => {
    if (!token) return;
    setStatus(label);
    try {
      await fn();
      if (reload) await loadAll(token);
      setStatus(t('admin.status.runCompleted', { label }));
    } catch (error) {
      const message = (error as Error).message;
      // Approved players' games are changed through Player Applications, not the legacy record.
      setStatus(message === PLAYER_APPLICATION_ERROR_CODES.APPLICATION_REQUIRED ? t('admin.playerApps.legacyEdit') : failText(error, t('admin.status.operationFailed')));
    }
  };
  const reviewCompanion = (record: { id: string; updatedAt: number }, action: 'APPROVE' | 'REJECT') => {
    if (!token) return;
    let reason: string | undefined;
    if (action === 'REJECT') {
      const value = window.prompt(tx('请输入驳回理由（申请人可见）'));
      if (value === null) return;
      reason = value.trim();
      if (!reason || reason.length > 1000) {
        setStatus(tx('驳回理由必须为 1–1000 个字符。'));
        return;
      }
    }
    void run(action === 'APPROVE' ? tx('批准陪玩') : tx('驳回申请'),
      () => adminApi.reviewCompanion(token, record.id, action, reason, record.updatedAt));
  };
  const gameResolution = (record: { id: string; gameName: string; gameResolutionRequired?: boolean }) => record.gameResolutionRequired ? (
    <form className="space-y-2 my-2" onSubmit={event => {
      event.preventDefault();
      if (!token) return;
      const gameId = String(new FormData(event.currentTarget).get('gameId') ?? '');
      void run(tx('更正游戏并送审'), () => adminApi.resolveCompanionGame(token, record.id, gameId));
    }}>
      <p className="text-amber-300">{tx('旧游戏名待确认：{name}。未确认前不在公共列表展示。', { name: record.gameName })}</p>
      <select name="gameId" required defaultValue="" className="bg-[#07382a] rounded p-2">
        <option value="" disabled>{tx('选择真实游戏')}</option>
        {GAME_CATALOG.map(game => <option value={game.id} key={game.id}>{game.name}</option>)}
      </select>
      <button className="rounded border p-2" type="submit">{tx('更正并送审')}</button>
    </form>
  ) : null;
  const handleLogout = async () => {
    setDashboard(null);
    setCompanions([]);
    setOrders([]);
    setReviews([]);
    setRisks([]);
    setDeletionConflicts([]);
    setAuditLogs([]);
    setFinance(null);
    setAuditReport(null);
    setStatus(t('admin.status.loggedOut'));
    await onLogout();
  };

  const recordsMap = useMemo(() => ({ companions, orders, reviews, risks }), [companions, orders, reviews, risks]);

  const activeModule = MODULES.find(m => m.key === activeNav);
  const canManageBanners = permissions.includes('BANNER_MANAGE');
  // A store refund and the trace need FINANCE_RECON; a chargeback needs RECHARGE_MANUAL. The page is hidden without either.
  const canRecordStoreRefund = permissions.includes('FINANCE_RECON');
  const canRecordChargeback = permissions.includes('RECHARGE_MANUAL');
  const canOpenRefunds = canRecordStoreRefund || canRecordChargeback;
  // Withdrawal review needs FINANCE_RECON; payout and the diamond policy are for the super admin only.
  const canReviewWithdrawals = permissions.includes('FINANCE_RECON');
  const renderOrderActions = (record: any) => {
    const canRefund = !['CANCELLED', 'COMPLETED'].includes(record.status) && record.fundingStatus !== 'SPENT' && !record.settlementDone;
    const canSettle = record.status === 'DISPUTED' && record.fundingStatus === 'HELD' &&
      record.serviceDisputedAt !== undefined && record.completionProof && !record.settlementDone;
    const legacyDispute = record.status === 'DISPUTED' && !record.startException && !record.serviceDisputedAt && !record.fundingStatus;
    const small = 'rounded-lg bg-white/10 px-2 py-1 text-[10px] text-purple-200 hover:bg-white/20';
    const showProof = async (attachment?: { id: string; name: string }) => {
      if (!token) return;
      try {
        const proof = await adminApi.getOrderCompletionProof(token, record.id, attachment?.id);
        setOrderProof({ url: URL.createObjectURL(proof), isVideo: proof.type.startsWith('video/'), name: attachment?.name ?? tx('订单截图') });
        orderProofDialog.current?.showModal();
      } catch { setStatus(tx('无法打开订单凭证')); }
    };
    const showDetail = async () => {
      if (!token) return;
      try {
        setOrderDetail(await adminApi.getOrder(token, record.id));
        orderDetailDialog.current?.showModal();
      } catch { setStatus(tx('无法打开订单详情')); }
    };
    return <>
      <button type="button" className={small} onClick={() => void showDetail()}>{tx('详情')}</button>
      {record.completionProof && <button type="button" className={small} onClick={() => void showProof()}>{tx('查看截图')}</button>}
      {record.disputeAttachments?.map((file: { id: string; name: string }) =>
        <button key={file.id} type="button" title={file.name} className={`${small} max-w-36 truncate`} onClick={() => void showProof(file)}>{file.name}</button>)}
      {canRefund && <button type="button" className={small} onClick={() => {
        if (window.confirm(tx('关闭该订单并将冻结金币全额退给买家？'))) void run(tx('订单退款关闭'), () => adminApi.operateOrder(token!, record.id, 'FORCE_CANCEL'));
      }}>{record.status === 'DISPUTED' ? tx('退款关闭') : tx('强制取消')}</button>}
      {canSettle && <button type="button" className={small} onClick={() => {
        if (window.confirm(tx('确认服务已完成，将冻结金币用于支付并向陪玩结算？'))) {
          void run(tx('完成结算'), () => adminApi.operateOrder(token!, record.id, 'SETTLE_DISPUTE'));
        }
      }}>{tx('完成结算')}</button>}
      {legacyDispute && <button type="button" className={small} onClick={() => run(tx('解决争议'), () => adminApi.operateOrder(token!, record.id, 'RESOLVE_DISPUTE'))}>{tx('解决争议')}</button>}
    </>;
  };

  // Previous / page x of y / next. In a right-to-left page the row order and the arrows mirror.
  const pager = (key: PagedList, previous: string, next: string, title: string) => {
    const state = paging[key];
    const turn = (page: number, label: string) => run(`${label} · ${title}`, () => loadAll(token!, { key, page }), false);
    return (
      <div data-admin-pager={key} data-page={state.page} data-pages={state.pages} className="flex items-center gap-2">
        <button type="button" data-pager-previous className={`${subtleBtnClass} inline-flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40`}
          disabled={state.page <= 1} onClick={() => turn(state.page - 1, previous)}>
          <ChevronLeft className="w-4 h-4 rtl:-scale-x-100" aria-hidden="true" />{previous}
        </button>
        <span data-pager-position dir="ltr" className="text-xs text-gray-400 tabular-nums">{state.page} / {state.pages}</span>
        <button type="button" data-pager-next className={`${subtleBtnClass} inline-flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40`}
          disabled={!state.hasNext} onClick={() => turn(state.page + 1, next)}>
          {next}<ChevronRight className="w-4 h-4 rtl:-scale-x-100" aria-hidden="true" />
        </button>
      </div>
    );
  };

  const renderModuleSection = (module: SchemaModule) => (
    <section className={cardClass}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-bold">{tx(module.title)}</h3>
        <span className="text-[10px] text-gray-500">{tx('最多展示 30 条')}</span>
      </div>
      <div className="flex gap-2 mb-3 flex-wrap p-3 rounded-2xl bg-black/20 border border-white/10">
        {(module.key === 'companions' || module.key === 'orders' || module.key === 'reviews') && (
          <input
            className={inputClass}
            placeholder={tx('关键词')}
            value={moduleFilters[module.key].q || ''}
            onChange={e => setModuleFilter(module.key, { q: e.target.value })}
          />
        )}
        {(module.key === 'companions' || module.key === 'orders' || module.key === 'reviews') && (
          <input
            className={inputClass}
            placeholder={tx('状态筛选')}
            value={moduleFilters[module.key].status || ''}
            onChange={e => setModuleFilter(module.key, { status: e.target.value })}
          />
        )}
        {module.key === 'risks' && (
          <>
            <input
              className={inputClass}
              placeholder={tx('状态')}
              value={moduleFilters[module.key].status || ''}
              onChange={e => setModuleFilter(module.key, { status: e.target.value })}
            />
            <input
              className={inputClass}
              placeholder={tx('严重度')}
              value={moduleFilters[module.key].severity || ''}
              onChange={e => setModuleFilter(module.key, { severity: e.target.value })}
            />
          </>
        )}
        <select
          className={selectClass}
          style={selectDropdownArrowStyle}
          value={moduleFilters[module.key].sortDir || 'desc'}
          onChange={e => setModuleFilter(module.key, { sortDir: e.target.value as 'asc' | 'desc' })}
        >
          <option className={optionClass} value="desc">
            {tx('降序')}
          </option>
          <option className={optionClass} value="asc">
            {tx('升序')}
          </option>
        </select>
        <button className={primaryBtnClass} onClick={() => run(tx('刷新「{title}」', { title: tx(module.title) }), () => loadAll(token!, { key: module.key, page: 1 }), false)}>
          {tx('应用筛选')}
        </button>
        {pager(module.key, tx('上一页'), tx('下一页'), tx(module.title))}
      </div>
      <div className="md:hidden space-y-2">
        {(recordsMap[module.key] || []).length === 0 && (
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-400">{tx('暂无数据，调整筛选或刷新后重试。')}</div>
        )}
        {(recordsMap[module.key] || []).slice(0, 30).map((record: any) => (
          <div key={record.id} data-admin-row={record.id} className="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-white">{renderRecordTitle(module, record)}</p>
                <p className="text-[10px] text-gray-500">{record.id}</p>
              </div>
              <div>{renderCellValue(record.status ?? record.severity ?? '')}</div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              {module.columns.slice(0, 4).map(col => (
                <div key={`${record.id}-${col.key}`} className="rounded-xl bg-white/5 border border-white/10 p-2">
                  <p className="text-gray-500">{tx(col.label)}</p>
                  <p className="text-gray-200 mt-1">{module.key === 'orders' ? renderOrderCell(record, col.key, tx) : renderCellValue(record[col.key])}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 pt-1">
              {module.key === 'companions' && <div className="flex w-full gap-2 items-start">
                {record.avatarUrl !== undefined && <ResilientImage kind="avatar" src={record.avatarUrl} className="w-10 h-10 rounded object-cover" />}
                <p className="whitespace-pre-wrap break-all">{record.intro}</p>
              </div>}
              {module.key === 'companions' && gameResolution(record)}
                  {module.key === 'companions' && <CompanionRegionControl token={token} row={record} onSaved={() => loadAll(token)} />}
              {module.key === 'companions' && record.status === 'PENDING_REVIEW' &&
                module.actions.map(a => (
                  <button
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-[10px]"
                    key={a.action}
                    onClick={() => reviewCompanion(record, a.action as 'APPROVE' | 'REJECT')}
                  >
                    {tx(a.label)}
                  </button>
                ))}
              {module.key === 'orders' && renderOrderActions(record)}
              {module.key === 'reviews' &&
                module.actions.map(a => (
                  <button
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-[10px]"
                    key={a.action}
                    onClick={() =>
                      run(tx('评价 {action}', { action: tx(a.label) }), () =>
                        adminApi.moderateReview(token!, record.id, a.action as 'APPROVE' | 'REJECT', tx('后台审核'))
                      )
                    }
                  >
                    {tx(a.label)}
                  </button>
                ))}
              {module.key === 'risks' && (
                record.type === 'ACCOUNT_DELETION_CONFLICT' ? (
                  <span className="text-[10px] text-amber-300">{tx('请在下方冲突队列复核')}</span>
                ) : (
                  <button
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-[10px]"
                    onClick={() => run(t('admin.ops.resolveRiskEvent'), () => adminApi.resolveRiskEvent(token!, record.id))}
                  >
                    {tx('标记已处理')}
                  </button>
                )
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10 bg-black/20">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              {module.columns.map(col => (
                <th key={col.key} className="text-left border-b border-white/10 py-3 px-3 text-gray-300 font-bold">
                  {tx(col.label)}
                </th>
              ))}
              <th className="text-left border-b border-white/10 py-3 px-3 text-gray-300 font-bold w-48">{tx('操作')}</th>
            </tr>
          </thead>
          <tbody>
            {(recordsMap[module.key] || []).length === 0 && (
              <tr>
                <td colSpan={module.columns.length + 1} className="py-8 px-3 text-center text-gray-400">
                  {tx('暂无数据，调整筛选或刷新后重试。')}
                </td>
              </tr>
            )}
            {(recordsMap[module.key] || []).slice(0, 30).map((record: any) => (
              <tr key={record.id} data-admin-row={record.id} className="hover:bg-white/5 transition-colors">
                {module.columns.map(col => (
                  <td key={`${record.id}-${col.key}`} className="border-b border-white/5 py-2 px-3 text-gray-200">
                    {module.key === 'companions' && col.key === 'displayName' && record.avatarUrl !== undefined &&
                      <ResilientImage kind="avatar" src={record.avatarUrl} className="inline-block w-9 h-9 rounded me-2 object-cover" />}
                    {module.key === 'orders' ? renderOrderCell(record, col.key, tx) : renderCellValue(record[col.key])}
                  </td>
                ))}
                <td className="border-b border-white/5 py-2 px-3 space-x-1 whitespace-nowrap">
                  {module.key === 'companions' && gameResolution(record)}
                  {module.key === 'companions' && <CompanionRegionControl token={token} row={record} onSaved={() => loadAll(token)} />}
                  {module.key === 'companions' && record.status === 'PENDING_REVIEW' &&
                    module.actions.map(a => (
                      <button
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-purple-200"
                        key={a.action}
                        onClick={() => reviewCompanion(record, a.action as 'APPROVE' | 'REJECT')}
                      >
                        {tx(a.label)}
                      </button>
                    ))}
                  {module.key === 'orders' && renderOrderActions(record)}
                  {module.key === 'reviews' &&
                    module.actions.map(a => (
                      <button
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-purple-200"
                        key={a.action}
                        onClick={() =>
                          run(tx('评价 {action}', { action: tx(a.label) }), () =>
                            adminApi.moderateReview(token!, record.id, a.action as 'APPROVE' | 'REJECT', tx('后台审核'))
                          )
                        }
                      >
                        {tx(a.label)}
                      </button>
                    ))}
                  {module.key === 'risks' && (
                    record.type === 'ACCOUNT_DELETION_CONFLICT' ? (
                      <span className="text-xs text-amber-300">{tx('请在冲突队列复核')}</span>
                    ) : (
                      <button
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-purple-200"
                        onClick={() => run(t('admin.ops.resolveRiskEvent'), () => adminApi.resolveRiskEvent(token!, record.id))}
                      >
                        {tx('标记已处理')}
                      </button>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  const adminInitial = (dashboard?.me?.email || adminEmail || 'A').slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[#0f071a] text-white font-sans selection:bg-purple-500/30 flex">
      <dialog ref={orderDetailDialog} aria-labelledby="admin-order-detail-title" onClose={() => setOrderDetail(undefined)}
        className="m-auto max-h-[90dvh] w-[min(90vw,32rem)] overflow-y-auto rounded-2xl border border-white/10 bg-[#1a0b2e] p-4 text-white backdrop:bg-black/70">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="admin-order-detail-title" className="font-bold">{tx('订单详情')}</h2>
          <button type="button" className="rounded-lg bg-white/10 px-3 py-2" onClick={() => orderDetailDialog.current?.close()}>{tx('关闭')}</button>
        </div>
        {orderDetail && <dl data-admin-order-detail={orderDetail.id} className="divide-y divide-white/10 text-sm">
          {([
            ['编号', orderDetail.id],
            ['状态', STATUS_LABELS[orderDetail.status] ? tx(STATUS_LABELS[orderDetail.status]) : orderDetail.status],
            ['服务', orderDetail.serviceName],
            ['金额', orderDetail.totalPrice],
            ['买家', orderDetail.userId],
            ['陪玩', orderDetail.companionId],
            ['下单时间', formatMaybeTimestamp(orderDetail.createdAt)],
            ...(orderDetail.completionProof ? [['截图提交时间', formatMaybeTimestamp(orderDetail.completionProof.submittedAt)]] : []),
            ...(autoConfirmDeadline(orderDetail) !== undefined ? [
              ['自动确认到期', formatMaybeTimestamp(orderDetail.autoConfirmAt)],
              ['距到期', remainingText(orderDetail.autoConfirmAt! - orderDetail.serverTime, tx)],
              ['到期前提醒', orderDetail.completionReminderSentAt ? tx('已发送 {time}', { time: formatMaybeTimestamp(orderDetail.completionReminderSentAt) }) : tx('未发送')],
            ] : []),
            ...(orderDetail.completedAt ? [['完成时间', formatMaybeTimestamp(orderDetail.completedAt)]] : []),
            ...(orderDetail.disputeReason ? [['申诉原因', orderDetail.disputeReason]] : []),
          ] as [AdminText, unknown][]).map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2">
            <dt className="shrink-0 text-gray-400">{tx(label)}</dt>
            <dd className="min-w-0 break-all text-end text-gray-100">{String(value ?? '')}</dd>
          </div>)}
        </dl>}
      </dialog>
      <dialog ref={orderProofDialog} aria-labelledby="admin-order-proof-title" onClose={() => setOrderProof(undefined)}
        className="m-auto max-h-[90dvh] w-[min(90vw,40rem)] rounded-2xl border border-white/10 bg-[#1a0b2e] p-4 text-white backdrop:bg-black/70">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="admin-order-proof-title" className="min-w-0 truncate font-bold">{orderProof?.name ?? tx('订单凭证')}</h2>
          <button type="button" className="rounded-lg bg-white/10 px-3 py-2" onClick={() => orderProofDialog.current?.close()}>{tx('关闭')}</button>
        </div>
        {orderProof && (orderProof.isVideo ? <>
          <video controls playsInline preload="metadata" aria-label={tx('申诉视频')} src={orderProof.url} className="max-h-[65dvh] w-full rounded-lg bg-black" />
          <a href={orderProof.url} download={orderProof.name} className="mt-3 inline-block text-sm text-purple-300 underline">{tx('下载视频')}</a>
        </> : <img className="max-h-[70dvh] w-full object-contain" src={orderProof.url} alt={tx('订单凭证')} />)}
      </dialog>
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-white/10 bg-[#1a0b2e]/95 backdrop-blur-md">
        <div className="h-16 flex items-center px-5 border-b border-white/10">
          <div>
            <p className="text-[10px] uppercase tracking-[0.25em] text-purple-300/90 font-bold">Le3eb</p>
            <p className="text-sm font-black">{t('admin.shell.title')}</p>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {navItems.map(item => {
            const Icon = item.icon;
            const active = requestedNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                  active ? 'bg-purple-600/25 text-white border border-purple-500/30' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 opacity-90" />
                <span className="font-medium">{t(item.labelKey)}</span>
                {active && <ChevronRight className="w-4 h-4 ms-auto opacity-60 rtl:-scale-x-100" />}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10 text-[10px] text-gray-500">{t('admin.shell.localWorkbench')}</div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 md:px-6 border-b border-white/10 bg-[#0f071a]/95 backdrop-blur-md sticky top-0 z-40">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden">
              <select
                className={`${selectClass} max-w-[140px]`}
                style={selectDropdownArrowStyle}
                value={requestedNav}
                onChange={e => setActiveNav(e.target.value as NavId)}
              >
                {navItems.map(n => (
                  <option className={optionClass} key={n.id} value={n.id}>
                    {t(n.labelKey)}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-gray-500 truncate">{t('admin.shell.console')}</p>
              <h1 className="text-base md:text-lg font-black truncate">{t(NAV_TITLE_KEY[requestedNav])}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-[10px] text-gray-500 max-w-[200px] truncate" title={status}>
              {status}
            </span>
            <AdminLanguagePicker className="rounded-xl border border-white/15 bg-[#130d1c] px-2 py-1.5 text-xs text-gray-100" />
            <button type="button" className="p-2 rounded-xl text-gray-400 hover:bg-white/10 hover:text-white transition-colors" aria-label={t('admin.shell.notifications')}>
              <Bell className="w-4 h-4" />
            </button>
            <div
              className="w-8 h-8 rounded-full bg-purple-600/40 border border-purple-400/40 flex items-center justify-center text-xs font-bold"
              title={dashboard?.me?.email || adminEmail}
            >
              {adminInitial}
            </div>
            <a
              href="/"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-2 text-xs rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t('admin.shell.userSide')}
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 hover:bg-red-500/25 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('admin.shell.logout')}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5">
          {/* The community region filter and region review do not apply to the player application queue or to guilds, which are listed across regions. */}
          {denied && <section className={cardClass} data-admin-no-access role="alert">
            <p className="text-sm text-gray-300">{t('agency.admin.forbidden')}</p>
          </section>}
          {!denied && activeNav !== 'playerApplications' && activeNav !== 'agencies' && <>
          <label className="flex flex-wrap items-center gap-3"><span>{regionLabels.title}</span><select aria-label={regionLabels.all} className={selectClass} value={regionFilter} onChange={e => { setAdminRegionFilter(e.target.value); setRegionFilter(e.target.value); }}><option value="">{regionLabels.all}</option>{(['ar', 'tr', 'en'] as const).map(r => <option key={r} value={r}>{regionLabels.names[r]}</option>)}<option value="unplaced">{regionLabels.unplaced}</option></select></label>
          {permissions.includes("REGION_REVIEW") && <RegionManager key={activeNav === 'users' ? 'open' : 'closed'} token={token} defaultOpen={activeNav === 'users'} />}
          </>}
          {activeNav === 'dashboard' && (
            <section className={cardClass}>
              <h3 className="text-lg font-bold mb-3">{dash.title}</h3>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
                {Object.entries(dashboard?.metrics || {}).map(([key, value]) => (
                  <div key={key} className="bg-black/20 border border-white/10 rounded-2xl p-3">
                    <p className="text-[10px] text-gray-500 font-bold leading-tight">{dashboardMetricLabel(dash, key)}</p>
                    <p className="text-xl font-black text-white mt-1">{dashboardMetricValue(dash, key, value)}</p>
                  </div>
                ))}
              </div>
              {settlement && permissions.includes('COMPANION_REVIEW') && (() => {
                const copy = dash.settlement;
                const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
                const failed = settlement.failedWeeks[0];
                const waiting = settlement.pendingWeeks.length > 0 || settlement.pendingCompanions > 0;
                const details = [
                  settlement.lastCompletedWeekKey ? fill(copy.last, { week: weekDate(settlement.lastCompletedWeekKey) }) : copy.none,
                  ...(settlement.pendingWeeks.length > 0 ? [fill(copy.waitingWeeks, { n: settlement.pendingWeeks.length })] : []),
                  ...(settlement.pendingCompanions > 0 ? [fill(copy.waitingCompanions, { n: settlement.pendingCompanions })] : []),
                  settlement.nextRetryAt ? fill(copy.retryAt, { time: riyadhTime(settlement.nextRetryAt) }) : fill(copy.next, { time: riyadhTime(settlement.nextSettlementAt) }),
                ];
                // Quiet while all is well; a failed week is the one thing on this row that asks for attention.
                return failed ? (
                  <div role="alert" data-settlement="failed" className="mb-4 rounded-2xl border border-red-500/50 bg-red-500/10 p-3">
                    <p className="text-sm font-bold text-red-300">{fill(copy.failed, { week: weekDate(failed.weekKey) })}</p>
                    {failed.lastError && <p className="mt-1 break-words text-xs text-red-200"><bdi>{fill(copy.reason, { reason: failed.lastError })}</bdi></p>}
                    <p className="mt-1 text-xs text-gray-300">{details.join(' · ')}</p>
                    <button type="button" className={`${subtleBtnClass} mt-2`} onClick={() => run(copy.retry, () => adminApi.retrySettlement(token))}>{copy.retry}</button>
                  </div>
                ) : (
                  <p data-settlement={waiting ? 'waiting' : 'ok'} className={`mb-4 text-xs ${waiting ? 'text-amber-300' : 'text-gray-500'}`}>
                    <span className="font-bold">{copy.title}</span> · {details.join(' · ')}
                    {waiting && <button type="button" className="ms-2 underline" onClick={() => run(copy.retry, () => adminApi.retrySettlement(token))}>{copy.retry}</button>}
                  </p>
                );
              })()}
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-sm text-gray-300">{dash.roleTemplate}</span>
                {/* Shown, not edited: an admin can never change its own role. */}
                <span data-admin-role className="text-sm font-bold text-white">{dash.roles[access.roleTemplate ?? ''] ?? access.roleTemplate ?? '—'}</span>
              </div>
            </section>
          )}

          {activeNav === 'users' && (
            <section className={cardClass}>
              <h3 className="text-lg font-bold mb-3">{tx('用户列表')}</h3>
              <div className="flex flex-wrap gap-2 mb-3">
                <input
                  className={inputClass}
                  placeholder={fullRecords ? tx('搜索 ID / 用户名 / 邮箱') : tx('搜索 ID / 用户名')}
                  value={userListQ}
                  onChange={e => setUserListQ(e.target.value)}
                />
                {fullRecords && <select
                  className={selectClass}
                  style={selectDropdownArrowStyle}
                  value={userListStatus}
                  onChange={e => setUserListStatus(e.target.value)}
                >
                  <option className={optionClass} value="">
                    {tx('全部状态')}
                  </option>
                  <option className={optionClass} value="ACTIVE">
                    {tx('正常')}
                  </option>
                  <option className={optionClass} value="FROZEN">
                    {tx('已冻结')}
                  </option>
                  <option className={optionClass} value="RISK_HOLD">
                    {tx('风控中')}
                  </option>
                </select>}
              </div>
              <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10 bg-black/20">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('用户')}</th>
                      {fullRecords && <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('状态')}</th>}
                      {fullRecords && <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('金币')}</th>}
                      {fullRecords && <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('钻石')}</th>}
                      {fullRecords && <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('累充 USD')}</th>}
                      {fullRecords && <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('陪玩')}</th>}
                      <th className="text-left border-b border-white/10 py-2 px-2 text-gray-400">{tx('操作')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opsUsers.map((u: any) => (
                      <tr key={u.id} data-user-row={u.id} className="hover:bg-white/5">
                        <td className="border-b border-white/5 py-2 px-2">
                          <p className="font-bold text-white">{u.username}</p>
                          <p className="text-[10px] text-gray-500">{u.id}</p>
                        </td>
                        {fullRecords && <>
                        <td className="border-b border-white/5 py-2 px-2">{renderCellValue(u.accountStatus)}</td>
                        <td className="border-b border-white/5 py-2 px-2">
                          <p>{u.coins}</p>
                          {(u.recoverableDebt ?? 0) > 0 && (
                            <p className="mt-1 inline-flex rounded-md border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                              {tx('金币欠额 {n}', { n: u.recoverableDebt })}
                            </p>
                          )}
                        </td>
                        <td className="border-b border-white/5 py-2 px-2">{u.diamonds}</td>
                        <td className="border-b border-white/5 py-2 px-2">${Number(u.lifetimeRechargeUsd || 0).toFixed(2)}</td>
                        <td className="border-b border-white/5 py-2 px-2">{u.isCompanion ? tx('是') : tx('否')}</td>
                        </>}
                        <td className="border-b border-white/5 py-2 px-2">
                          <button
                            type="button"
                            className="text-purple-300 hover:underline"
                            onClick={() =>
                              adminApi
                                .getOperationsUser(token!, u.id)
                                .then(setUserDetail)
                                .catch((e: Error) => setStatus(failText(e, t('admin.status.operationFailed'))))
                            }
                          >
                            {tx('详情')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden space-y-2">
                {opsUsers.map((u: any) => (
                  <div key={u.id} className="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-2">
                    <p className="font-bold">{u.username}</p>
                    <p className="text-[10px] text-gray-500">{u.id}</p>
                    {(u.recoverableDebt ?? 0) > 0 && (
                      <p className="inline-flex rounded-md border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                        {tx('金币欠额 {n}', { n: u.recoverableDebt })}
                      </p>
                    )}
                    <button
                      type="button"
                      className={primaryBtnClass}
                      onClick={() =>
                        adminApi
                          .getOperationsUser(token!, u.id)
                          .then(setUserDetail)
                          .catch((e: Error) => setStatus(failText(e, t('admin.status.operationFailed'))))
                      }
                    >
                      {tx('详情')}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeNav === 'withdrawals' && canReviewWithdrawals && (
            <WithdrawalsPanel token={token} superAdmin={isSuperAdmin} adminId={dashboard?.me?.id} regionFilter={regionFilter} />
          )}
          {activeNav === 'diamondPolicy' && isSuperAdmin && <DiamondPolicyPanel token={token} />}

          {activeNav === 'reports' && token && permissions.includes('REVIEW_MODERATE') && (
            <ModerationPanel token={token} regionFilter={regionFilter} />
          )}
          {activeNav === 'tickets' && token && <TicketsPanel token={token} adminId={adminId ?? dashboard?.me?.id} regionFilter={regionFilter} />}

          {activeNav === 'data' && (
            <section className={cardClass}>
              <h3 className="text-lg font-bold mb-3">{tx('数据报表')}</h3>
              <div className="flex flex-wrap gap-2 mb-3 items-end">
                <label className="text-[10px] text-gray-500">
                  {tx('开始')}
                  <input
                    type="datetime-local"
                    className={`${inputClass} block mt-1`}
                    value={new Date(dataRange.start).toISOString().slice(0, 16)}
                    onChange={e => { const time = new Date(e.target.value).getTime(); if (Number.isFinite(time)) setDataRange(d => ({ ...d, start: time })); }}
                  />
                </label>
                <label className="text-[10px] text-gray-500">
                  {tx('结束')}
                  <input
                    type="datetime-local"
                    className={`${inputClass} block mt-1`}
                    value={new Date(dataRange.end).toISOString().slice(0, 16)}
                    onChange={e => { const time = new Date(e.target.value).getTime(); if (Number.isFinite(time)) setDataRange(d => ({ ...d, end: time })); }}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2 mb-4">
                {DATA_TABS.filter(([key]) => allows(access, DATA_TAB_ACCESS[key])).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-report-tab={key}
                    className={dataTab === key ? primaryBtnClass : subtleBtnClass}
                    onClick={() => setDataTab(key)}
                  >
                    {tx(label)}
                  </button>
                ))}
              </div>
              {dataTab === 'overview' && dataOverview && (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {Object.entries(dataOverview as Record<string, unknown>)
                    .filter(([k, v]) => k !== 'range' && typeof v !== 'object')
                    .map(([k, v]) => (
                      <div key={k} className="bg-black/20 border border-white/10 rounded-2xl p-3">
                        <p className="text-[10px] text-gray-500 font-bold">{dashboardMetricLabel(dash, k)}</p>
                        <p className="text-lg font-black text-white mt-1">{dashboardMetricValue(dash, k, v)}</p>
                      </div>
                    ))}
                </div>
              )}
              {dataTab === 'recharges' && (
                <div className="overflow-x-auto text-xs rounded-2xl border border-white/10">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left text-gray-400 border-b border-white/10">
                        <th className="p-2">{tx('时间')}</th>
                        <th className="p-2">{tx('用户')}</th>
                        <th className="p-2">{tx('金额 USD')}</th>
                        <th className="p-2">{tx('金币')}</th>
                        <th className="p-2">{tx('状态')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataRecharges.map((row: any) => (
                        <tr key={row.id} className="border-b border-white/5">
                          <td className="p-2">{formatMaybeTimestamp(row.timestamp)}</td>
                          <td className="p-2">{row.username || row.userId}</td>
                          <td className="p-2">{row.amount}</td>
                          <td className="p-2">{row.coins}</td>
                          <td className="p-2">{renderCellValue(row.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {dataTab === 'orders' && (
                <div className="overflow-x-auto text-xs rounded-2xl border border-white/10">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left text-gray-400 border-b border-white/10">
                        <th className="p-2">{tx('订单')}</th>
                        <th className="p-2">{tx('买家')}</th>
                        <th className="p-2">{tx('陪玩')}</th>
                        <th className="p-2">{tx('金额')}</th>
                        <th className="p-2">{tx('状态')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataOrders.map((row: any) => (
                        <tr key={row.id} className="border-b border-white/5">
                          <td className="p-2">{row.id}</td>
                          <td className="p-2">{row.buyerUsername}</td>
                          <td className="p-2">{row.companionGameName}</td>
                          <td className="p-2">{row.totalPrice}</td>
                          <td className="p-2">{renderCellValue(row.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {dataTab === 'withdrawals' && (
                <div className="overflow-x-auto text-xs rounded-2xl border border-white/10">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left text-gray-400 border-b border-white/10">
                        <th className="p-2">{tx('时间')}</th>
                        <th className="p-2">{tx('用户')}</th>
                        <th className="p-2">{tx('钻石')}</th>
                        <th className="p-2">{tx('状态')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataWithdrawals.map((row: any) => (
                        <tr key={row.id} className="border-b border-white/5">
                          <td className="p-2">{formatMaybeTimestamp(row.createdAt)}</td>
                          <td className="p-2">{row.username || row.userId}</td>
                          <td className="p-2">{row.diamondAmount}</td>
                          <td className="p-2">{renderCellValue(row.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {dataTab === 'companions' && (
                <div className="overflow-x-auto text-xs rounded-2xl border border-white/10">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left text-gray-400 border-b border-white/10">
                        <th className="p-2">{tx('陪玩')}</th>
                        <th className="p-2">{tx('完成单')}</th>
                        <th className="p-2">{tx('争议')}</th>
                        <th className="p-2">{tx('评分')}</th>
                        <th className="p-2">{tx('收入金币')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataCompanions.map((row: any) => (
                        <tr key={row.companionId} className="border-b border-white/5">
                          <td className="p-2">
                            {row.gameName} · {row.username}
                          </td>
                          <td className="p-2">{row.completedOrders}</td>
                          <td className="p-2">{row.disputedOrders}</td>
                          <td className="p-2">
                            {row.ratingAvg} ({row.ratingCount})
                          </td>
                          <td className="p-2">{row.orderIncomeCoins}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {dataTab === 'recharge_risk' && (
                <ul className="space-y-2 text-xs">
                  {dataRechargeRisk.map((row: any, i: number) => (
                    <li key={i} className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <p className="font-bold text-white">{row.username || row.recharge?.userId}</p>
                      <p className="text-gray-400">{row.triggerReason}</p>
                      <p className="text-gray-500">{tx('累充 USD')} {Number(row.lifetimeRechargeUsd || 0).toFixed(2)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {activeModule && renderModuleSection(activeModule)}
          {activeNav === 'risks' && (() => {
            const deletionPhaseLabel = (phase: string) =>
              phase === 'REQUEST' ? tx('申请阶段') : phase === 'EXECUTION' ? tx('执行阶段') : phase;
            const deletionReasonLabel = (code: string) => ({
              DELETION_ASSETS_CHANGED: tx('申请后资产有变动'),
              DELETION_BALANCE_CHANGED: tx('钻石余额已变动'),
              DELETION_PENDING_ORDER: tx('存在未完成或未结算订单'),
              DELETION_PENDING_WITHDRAWAL: tx('存在待处理提现申请'),
              DELETION_PENDING_PAYMENT: tx('存在待确认充值支付'),
              DELETION_PENDING_REGION_CHANGE: tx('存在待审核改区申请'),
              DELETION_HELD_FUNDS: tx('存在冻结订单资金'),
              DELETION_BLOCKED_BY_DEBT: tx('存在未结清待追偿欠额'),
              DELETION_INVALID_FUNDS: tx('账户余额异常或存在未还欠额'),
              DELETION_MANUAL_REVIEW_REQUIRED: tx('需人工复核'),
              DELETION_RECONCILIATION_REQUIRED: tx('需先完成资产对账'),
            } as Record<string, string>)[code] ?? code;
            const accountStatusLabel = (st: string) =>
              st === 'ACTIVE' ? tx('正常') : st === 'FROZEN' ? tx('已冻结') : st === 'RISK_HOLD' ? tx('风控限制') : st;
            const formatSigned = (diff: number) => (diff > 0 ? `+${diff}` : `${diff}`);
            return (
              <section className={cardClass} aria-label={tx('账号注销冲突审核队列')}>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-lg font-bold">{tx('账号注销冲突审核队列')}</h3>
                    <p className="text-xs text-gray-400">
                      {tx('当注销申请或到期执行期间余额或订单状态发生变动时，请先核对资产快照差异；执行阶段冲突须先完成对账使当前资产与用户确认快照一致，方可重试注销。')}
                    </p>
                  </div>
                  <button className={subtleBtnClass} onClick={() => run(tx('刷新注销冲突队列'), () => loadAll(token!), false)}>
                    {tx('刷新队列')}
                  </button>
                </div>
                {deletionConflicts.length === 0 ? (
                  <p className="text-sm text-gray-400">{tx('当前没有待处理的账号注销冲突。')}</p>
                ) : (
                  <div className="space-y-3">
                    {deletionConflicts.map(item => {
                      const diffs: string[] = [];
                      if (item.confirmedSnapshot) {
                        const coinDiff = item.currentSnapshot.coins - item.confirmedSnapshot.coins;
                        const diamondsDiff = item.currentSnapshot.diamonds - item.confirmedSnapshot.diamonds;
                        if (coinDiff !== 0) diffs.push(`${tx('金币')} ${formatSigned(coinDiff)}`);
                        if (diamondsDiff !== 0) diffs.push(`${tx('钻石')} ${formatSigned(diamondsDiff)}`);
                      }
                      return (
                        <div key={item.userId} className="rounded-2xl border border-amber-400/25 bg-black/25 p-4 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <p className="text-sm font-bold text-white">{tx('用户 ID：{id}', { id: item.userId })}</p>
                              <p className="text-xs text-amber-300">
                                {tx('阶段：{phase} · 原因：{reason} · 账号状态：{status}', { phase: deletionPhaseLabel(item.phase), reason: deletionReasonLabel(item.reason), status: accountStatusLabel(item.accountStatus) })}
                                {item.blocker ? ' · ' + tx('阻塞项：{reason}', { reason: deletionReasonLabel(item.blocker) }) : ''}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className={subtleBtnClass}
                                onClick={() =>
                                  run(`${tx('核对用户资产')} (${item.userId})`, async () => {
                                    const detail = await adminApi.getOperationsUser(token!, item.userId);
                                    setUserDetail(detail);
                                  })
                                }
                              >
                                {tx('核对用户资产')}
                              </button>
                              <button
                                type="button"
                                className={subtleBtnClass}
                                onClick={() => setActiveNav('finance')}
                              >
                                {tx('前往财务对账')}
                              </button>
                              {item.blocker === 'DELETION_PENDING_ORDER' && (
                                <button type="button" className={subtleBtnClass} onClick={() => setActiveNav('orders')}>
                                  {tx('查看订单')}
                                </button>
                              )}
                              {item.blocker === 'DELETION_PENDING_REGION_CHANGE' && (
                                <button type="button" className={subtleBtnClass} onClick={() => setActiveNav('dashboard')}>
                                  {tx('前往改区审核')}
                                </button>
                              )}
                              {item.reconciliationRequired && (
                                <button
                                  type="button"
                                  className={subtleBtnClass}
                                  onClick={() => run(tx('重新核验注销快照'), () => loadAll(token!), false)}
                                >
                                  {tx('重新核验')}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={item.reconciliationRequired}
                                title={item.reconciliationRequired ? tx('请先核对用户资产并完成对账，待实时快照与确认快照一致后方可重试') : undefined}
                                className={`${primaryBtnClass} disabled:opacity-45 disabled:cursor-not-allowed`}
                                onClick={() =>
                                  run(`${tx('复核并重试注销')} (${item.userId})`, () =>
                                    adminApi.retryDeletionConflict(token!, item.userId, item.observedRevision)
                                  )
                                }
                              >
                                {item.reconciliationRequired ? tx('待对账后重试') : tx('复核并重试注销')}
                              </button>
                            </div>
                          </div>
                          {item.reconciliationRequired && (
                            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-100 space-y-1">
                              <p className="font-bold text-amber-200">
                                {tx('下一步处理指引')}
                                {diffs.length > 0 ? ' ' + tx('（资产差异：{diffs}）', { diffs: diffs.join(' · ') }) : ''}
                              </p>
                              <p className="text-amber-100/90 leading-relaxed">
                                {tx('请先点击「核对用户资产」排查钱包流水、充值或订单变动，或前往「财务对账」完成对账并处理阻塞项；待当前实时快照与用户确认快照恢复一致后，点击「重新核验」即可启用「复核并重试注销」。')}
                              </p>
                            </div>
                          )}
                          <div className="grid gap-3 md:grid-cols-2 text-xs">
                            <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-1">
                              <p className="font-bold text-gray-300">{tx('用户确认快照')}</p>
                              {item.confirmedSnapshot ? (
                                <p className="text-gray-200">
                                  {tx('金币：{coins} · 钻石：{diamonds}', { coins: item.confirmedSnapshot.coins, diamonds: item.confirmedSnapshot.diamonds })}
                                </p>
                              ) : (
                                <p className="text-gray-400">{tx('无（申请阶段冲突，尚未进入冷静期）')}</p>
                              )}
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-1">
                              <p className="font-bold text-gray-300">{tx('当前实时快照')}</p>
                              <p className="text-gray-200">
                                {tx('金币：{coins} · 钻石：{diamonds}', { coins: item.currentSnapshot.coins, diamonds: item.currentSnapshot.diamonds })}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}
          {activeNav === 'agencies' && token && <><AgencyReviews token={token} /><AgencyManagement token={token} /></>}
          {activeNav === 'playerApplications' && token && permissions.includes('COMPANION_REVIEW') && <PlayerApplicationReview token={token} />}
          {activeNav === 'banners' && canManageBanners && <HomeBannerManager key={regionFilter} token={token} />}

          {activeNav === 'companions' && (
            <section className={cardClass}>
              <h3 className="text-lg font-bold mb-2">{tx('陪玩服务与定价')}</h3>
              <p className="text-[10px] text-gray-500 mb-3">{tx('填写陪玩档案 ID，可更新小时价或服务列表（JSON 数组）。')}</p>
              <div className="grid gap-2 md:grid-cols-2">
                <input className={inputClass} placeholder={tx('陪玩档案 ID (cp_...)')} value={companionEditId} onChange={e => setCompanionEditId(e.target.value)} />
                <input className={inputClass} placeholder={tx('小时价（数字）')} value={companionHourly} onChange={e => setCompanionHourly(e.target.value)} />
              </div>
              <textarea
                className={`${inputClass} w-full mt-2 min-h-[100px] font-mono`}
                placeholder={tx('服务 JSON，例：{example}', { example: '[{"id":"svc1","name":"Rank","unitPrice":50,"unit":"hour"}]' })}
                value={companionServicesJson}
                onChange={e => setCompanionServicesJson(e.target.value)}
              />
              <button
                type="button"
                className={`${primaryBtnClass} mt-2`}
                onClick={() => {
                  const body: { hourlyRate?: number; services?: Array<{ id: string; name: string; unitPrice: number; unit: string }> } = {};
                  if (companionHourly.trim()) body.hourlyRate = Number(companionHourly);
                  if (companionServicesJson.trim()) {
                    try {
                      body.services = JSON.parse(companionServicesJson);
                    } catch {
                      setStatus(t('admin.status.invalidServiceJson'));
                      return;
                    }
                  }
                  run(t('admin.ops.updateCompanionServices'), () =>
                    adminApi.patchCompanionOperator(token!, companionEditId.trim(), body)
                  );
                }}
              >
                {tx('保存')}
              </button>
            </section>
          )}

          {activeNav === 'finance' && !permissions.includes('FINANCE_RECON') && <p role="alert">{tx('无财务查询权限')}</p>}
          {activeNav === 'finance' && permissions.includes('FINANCE_RECON') && (
            <section className={cardClass}>
              <AssetLedgerPanel key={regionFilter} token={token} />
              <h3 className="text-lg font-bold mb-3">{tx('财务对账（近 30 天）')}</h3>
              <p className="mb-3 text-xs text-gray-400">{tx('全平台汇总，不随上方用户筛选变化。充值仅计当前成功的充值单，订单按完成时间统计，退款含商店退款通知。欠额为当前快照。')}</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {Object.entries(finance?.summary || {}).map(([key, value]) => (
                  <div key={key} className="bg-black/20 border border-white/10 rounded-2xl p-3">
                    <p className="text-[10px] text-gray-500 font-bold leading-tight">{dashboardMetricLabel(dash, key)}</p>
                    <p className="text-lg font-black text-white mt-1">{dashboardMetricValue(dash, key, value)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeNav === 'refunds' && canOpenRefunds && (
            <RefundsPanel token={token} canStoreRefund={canRecordStoreRefund} canChargeback={canRecordChargeback} />
          )}

          {activeNav === 'audit' && (
            <section className={cardClass}>
              <h3 className="text-lg font-bold mb-3">{tx('不可篡改审计日志')}</h3>
              <div className="flex gap-2 mb-3 flex-wrap">
                <input
                  className={inputClass}
                  placeholder={tx('操作类型')}
                  value={auditFilter.action}
                  onChange={e => setAuditFilter(prev => ({ ...prev, action: e.target.value }))}
                />
                <input
                  className={inputClass}
                  placeholder={tx('操作者用户 ID')}
                  value={auditFilter.actorUserId}
                  onChange={e => setAuditFilter(prev => ({ ...prev, actorUserId: e.target.value }))}
                />
                <select
                  className={selectClass}
                  style={selectDropdownArrowStyle}
                  value={auditFilter.sortDir}
                  onChange={e => setAuditFilter(prev => ({ ...prev, sortDir: e.target.value as 'asc' | 'desc' }))}
                >
                  <option className={optionClass} value="desc">
                    {tx('最新优先')}
                  </option>
                  <option className={optionClass} value="asc">
                    {tx('最早优先')}
                  </option>
                </select>
                <button className={primaryBtnClass} onClick={() => run(t('admin.ops.filterAuditLogs'), () => loadAll(token, { key: 'audit', page: 1 }), false)}>
                  {tx('应用')}
                </button>
                {pager('audit', tx('上一批'), tx('下一批'), t('admin.nav.audit'))}
                {allows(access, AUDIT_EXPORT_ACCESS) && <button
                  data-audit-export
                  className={subtleBtnClass}
                  onClick={() =>
                    run(t('admin.ops.exportAuditCsv'), async () => {
                      const now = Date.now();
                      const start = now - 30 * 24 * 60 * 60 * 1000;
                      const csv = await adminApi.exportAuditLogs(token, start, now);
                      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = 'audit-logs.csv';
                      link.click();
                      URL.revokeObjectURL(url);
                    })
                  }
                >
                  {tx('导出 CSV')}
                </button>}
              </div>
              <ul className="space-y-1">
                {auditLogs.slice(0, 20).map(log => (
                  <li data-admin-row={log.id} className="text-xs text-gray-300 p-2 rounded-lg hover:bg-white/5 transition-colors font-mono" key={log.id}>
                    {formatMaybeTimestamp(log.timestamp)} · {log.action} · {log.targetType}{log.targetId ? `:${log.targetId}` : ''}{log.hash ? ` · ${log.hash.slice(0, 12)}…` : ''}
                  </li>
                ))}
              </ul>
              <h4 className="mt-4 mb-2 text-sm font-bold">{tx('操作者汇总（近 30 天）')}</h4>
              <ul className="space-y-1">
                {(auditReport?.actors || []).slice(0, 10).map((actor: any) => (
                  <li
                    className="text-xs text-gray-300 p-3 rounded-lg hover:bg-white/5 transition-colors border border-white/5"
                    key={actor.actorUserId}
                  >
                    <span className="font-bold text-white">{actor.actorUserId}</span> · {tx('操作次数 {n} · 最近 {time}', { n: actor.actionCount, time: formatMaybeTimestamp(actor.lastActionAt) })}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>

        {userDetail && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <div className={`${cardClass} max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-4`}>
              <div className="flex justify-between items-start gap-2">
                <h3 className="text-lg font-bold">{tx('用户详情')}</h3>
                <button type="button" className={subtleBtnClass} onClick={() => setUserDetail(null)}>
                  {tx('关闭')}
                </button>
              </div>
              {(() => {
                const pack = userDetail as any;
                const u = pack.user;
                if (!u) return <p className="text-sm text-gray-400">{tx('无数据')}</p>;
                // The trimmed record is a nickname and an ID; nothing else is drawn for it.
                if (!fullRecords) return (
                  <div data-user-brief className="grid grid-cols-2 gap-2 text-xs text-gray-300">
                    <p><span className="text-gray-500">{tx('用户名')}</span> <bdi>{u.username}</bdi></p>
                    <p><span className="text-gray-500">ID</span> <bdi dir="ltr">{u.id}</bdi></p>
                  </div>
                );
                return (
                  <>
                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-300">
                      <p>
                        <span className="text-gray-500">{tx('用户名')}</span> <bdi>{u.username}</bdi>
                      </p>
                      <p>
                        <span className="text-gray-500">ID</span> <bdi dir="ltr">{u.id}</bdi>
                      </p>
                      <p>
                        <span className="text-gray-500">{tx('邮箱')}</span> {u.email}
                      </p>
                      <p>
                        <span className="text-gray-500">{tx('角色')}</span> {u.role === 'ADMIN' ? tx('管理员') : u.role === 'PLAYER' ? tx('陪玩') : tx('用户')}
                      </p>
                      <p>
                        <span className="text-gray-500">{tx('状态')}</span> {renderCellValue(u.accountStatus)}
                      </p>
                      <p>
                        <span className="text-gray-500">{tx('金币')}</span> {pack.wallet?.balance}
                      </p>
                      <p>
                        <span className="text-gray-500">{tx('钻石')}</span> {pack.diamondWallet?.balance}
                      </p>
                      <p>
                        <span className="text-gray-500">{tx('累充 USD')}</span> {Number(pack.lifetimeRechargeUsd || 0).toFixed(2)}
                      </p>
                    </div>
                    {(pack.wallet?.recoverableDebt ?? 0) > 0 && (
                      <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs text-rose-200" role="status">
                        <p className="font-bold">{tx('金币欠额 {n}', { n: pack.wallet.recoverableDebt })}</p>
                        <p className="mt-1 text-[11px]">{tx('欠额补足前禁止一切消费')}</p>
                      </div>
                    )}
                    {/* Another admin's role. Never the signed-in admin's own, and only after a confirmation. */}
                    {allows(access, ROLE_ASSIGN_ACCESS) && u.role === 'ADMIN' && u.id !== myId && <div data-role-assign className="border-t border-white/10 pt-3 space-y-2">
                      <p className="text-sm font-bold text-white">{dash.assign.title}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <select aria-label={dash.assign.title} className={selectClass} style={selectDropdownArrowStyle} value={roleChoice}
                          onChange={e => { setRoleChoice(e.target.value); setRoleConfirm(false); }}>
                          <option className={optionClass} value="">{dash.assign.choose}</option>
                          {Object.keys(roleTemplates).map(key => <option className={optionClass} key={key} value={key}>{dash.roles[key] ?? key}</option>)}
                        </select>
                        <button type="button" className={primaryBtnClass} disabled={!roleChoice || roleConfirm} onClick={() => setRoleConfirm(true)}>{dash.assign.change}</button>
                      </div>
                      {roleConfirm && roleChoice && <div data-role-confirm className="rounded-xl border border-purple-400/40 bg-purple-500/10 p-3 space-y-2">
                        <p className="text-xs text-gray-200">{dash.assign.confirm.replace('{name}', '\u2068' + u.username + '\u2069').replace('{role}', dash.roles[roleChoice] ?? roleChoice)}</p>
                        <div className="flex gap-2">
                          <button type="button" className={primaryBtnClass} onClick={async () => {
                            if (!token) return;
                            try {
                              await adminApi.updateAdminRoleTemplate(token, u.id, roleChoice as Parameters<typeof adminApi.updateAdminRoleTemplate>[2]);
                              setStatus(dash.assign.done);
                              setRoleChoice('');
                            } catch { setStatus(dash.assign.failed); }
                            setRoleConfirm(false);
                          }}>{dash.assign.yes}</button>
                          <button type="button" className={subtleBtnClass} onClick={() => setRoleConfirm(false)}>{dash.assign.no}</button>
                        </div>
                      </div>}
                    </div>}
                    {allows(access, USER_FORM_ACCESS.walletAdjust) && <div data-user-form="walletAdjust" className="border-t border-white/10 pt-3 space-y-2">
                      <p className="text-sm font-bold text-white">{tx('资产调账')}</p>
                      <input className={inputClass} placeholder={tx('原因（必填）')} value={walletReason} onChange={e => setWalletReason(e.target.value)} />
                      <div className="flex flex-wrap gap-2">
                        <input className={inputClass} placeholder={tx('金币增减')} value={walletCoin} onChange={e => setWalletCoin(e.target.value)} />
                        <input className={inputClass} placeholder={tx('钻石增减')} value={walletDiamond} onChange={e => setWalletDiamond(e.target.value)} />
                      </div>
                      <button
                        type="button"
                        className={primaryBtnClass}
                        onClick={async () => {
                          if (!token) return;
                          const cd = walletCoin.trim() === '' ? 0 : Number(walletCoin);
                          const dd = walletDiamond.trim() === '' ? 0 : Number(walletDiamond);
                          if (cd === 0 && dd === 0) {
                            setStatus(t('admin.status.fillWalletDelta'));
                            return;
                          }
                          try {
                            await adminApi.adjustUserWallet(token, u.id, {
                              coinDelta: cd,
                              diamondDelta: dd,
                              reason: walletReason || tx('后台调账')
                            });
                            setUserDetail(await adminApi.getOperationsUser(token, u.id));
                            setStatus(t('admin.status.adjustDone'));
                          } catch (e: any) {
                            setStatus(failText(e, t('admin.status.adjustFailed')));
                          }
                        }}
                      >
                        {tx('提交调账')}
                      </button>
                    </div>}
                    {allows(access, USER_FORM_ACCESS.voucher) && <div data-user-form="voucher" className="border-t border-white/10 pt-3 space-y-2">
                      <p className="text-sm font-bold text-white">{tx('代金券（加金币）')}</p>
                      <div className="flex flex-wrap gap-2">
                        <input className={inputClass} placeholder={tx('金币数量')} value={voucherCoinsIn} onChange={e => setVoucherCoinsIn(e.target.value)} />
                        <input className={inputClass} placeholder={tx('券码/备注')} value={voucherCodeIn} onChange={e => setVoucherCodeIn(e.target.value)} />
                      </div>
                      <button
                        type="button"
                        className={subtleBtnClass}
                        onClick={async () => {
                          if (!token) return;
                          try {
                            await adminApi.grantUserVoucher(token, u.id, {
                              coins: Number(voucherCoinsIn),
                              code: voucherCodeIn || 'MANUAL'
                            });
                            setUserDetail(await adminApi.getOperationsUser(token, u.id));
                            setStatus(t('admin.status.voucherIssued'));
                          } catch (e: any) {
                            setStatus(failText(e, t('admin.status.voucherIssueFailed')));
                          }
                        }}
                      >
                        {tx('发放')}
                      </button>
                    </div>}
                    {allows(access, USER_FORM_ACCESS.accountStatus) && <div data-user-form="accountStatus" className="border-t border-white/10 pt-3 space-y-2">
                      <p className="text-sm font-bold text-white">{tx('账号状态')}</p>
                      <select
                        className={selectClass}
                        style={selectDropdownArrowStyle}
                        value={acctStatusPick}
                        onChange={e => setAcctStatusPick(e.target.value)}
                      >
                        <option className={optionClass} value="ACTIVE">
                          {tx('正常')}
                        </option>
                        <option className={optionClass} value="FROZEN">
                          {tx('冻结')}
                        </option>
                        <option className={optionClass} value="RISK_HOLD">
                          {tx('风控中')}
                        </option>
                      </select>
                      <button
                        type="button"
                        className={primaryBtnClass}
                        onClick={async () => {
                          if (!token) return;
                          try {
                            await adminApi.setUserAccountStatus(token, u.id, { accountStatus: acctStatusPick as any });
                            setUserDetail(await adminApi.getOperationsUser(token, u.id));
                            setStatus(t('admin.status.accountStatusUpdated'));
                          } catch (e: any) {
                            setStatus(failText(e, t('admin.status.updateFailed')));
                          }
                        }}
                      >
                        {tx('保存状态')}
                      </button>
                    </div>}
                    {allows(access, USER_FORM_ACCESS.profile) && <div data-user-form="profile" className="border-t border-white/10 pt-3 space-y-2">
                      <p className="text-sm font-bold text-white">{tx('资料')}</p>
                      <input className={inputClass} value={profileNameIn} onChange={e => setProfileNameIn(e.target.value)} />
                      <button
                        type="button"
                        className={subtleBtnClass}
                        onClick={async () => {
                          if (!token) return;
                          try {
                            await adminApi.updateUserProfile(token, u.id, { username: profileNameIn });
                            setUserDetail(await adminApi.getOperationsUser(token, u.id));
                            setStatus(t('admin.status.profileUpdated'));
                          } catch (e: any) {
                            setStatus(failText(e, t('admin.status.updateFailed')));
                          }
                        }}
                      >
                        {tx('保存用户名')}
                      </button>
                    </div>}
                    <div className="border-t border-white/10 pt-3">
                      <p className="text-sm font-bold text-white mb-2">{tx('最近流水（最多 200 条）')}</p>
                      {/* Stored ledger lines, shown as written. */}
                      <ul data-stored-text dir="ltr" className="text-[10px] text-gray-400 space-y-1 max-h-40 overflow-y-auto font-mono">
                        {(pack.transactions || []).slice(0, 40).map((t: any) => (
                          <li key={t.id}>
                            {formatMaybeTimestamp(t.timestamp)} · {t.type} · {t.amount} · {t.description}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
