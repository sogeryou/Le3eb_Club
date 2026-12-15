import type { Region } from '@shared/regions';
import { regionCopy } from '../client/components/RegionChangePanel';

/** Copy for the admin region card. The web app ships en/ar/tr; the console body is Chinese, so the card adds zh. */
export type RegionCardLanguage = 'en' | 'ar' | 'tr' | 'zh';
export type PriceBasis = { amount: number; coins: number; currency: string };
type RateText = { from: string; to: string; value: string; exact: boolean };
type BasisText = { region: string; amount: string; coins: string };
type CardExtra = {
  selected: string; currentRegion: string; rate: string; roundedDown: string; basisTitle: string;
  rateLine: (text: RateText) => string; basisLine: (text: BasisText) => string;
  searchFailed: string; queueFailed: string; errors: Record<string, string>;
};
type SharedKeys = 'admin' | 'all' | 'unplaced' | 'none' | 'pages' | 'previous' | 'next' | 'refresh' | 'target' | 'reason' |
  'reviewNote' | 'place' | 'dismiss' | 'defaultFallback' | 'transfer' | 'search' | 'user' | 'preview' | 'confirm' | 'coins' |
  'clearDiamonds' | 'done' | 'failed';
export type RegionCardCopy = Record<SharedKeys, string> & { names: Record<Region, string> } & CardExtra;

const sign = (exact: boolean) => exact ? '=' : '≈';

// Keys are the codes the transfer endpoints really return (backend/routes/regions.ts, admin auth in backend/server.ts).
// One code can cover several causes; the message lists all of them because the API does not say which one applied.
const extra: Record<'en' | 'ar' | 'tr', CardExtra> = {
  en: {
    selected: 'Selected user', currentRegion: 'Current region', rate: 'Rate', roundedDown: 'The result is rounded down.',
    basisTitle: 'Price basis (lowest package, coins credited after the channel fee)',
    rateLine: t => `1 coin in the ${t.from} ${sign(t.exact)} ${t.value} coins in the ${t.to}`,
    basisLine: t => `${t.region}: ${t.amount} = ${t.coins} coins`,
    searchFailed: 'Could not load users. Try again.',
    queueFailed: 'Could not load or save the review. Refresh and try again.',
    errors: {
      REGION_REQUEST_EXPIRED: 'The preview expired (it is valid for 5 minutes). Preview again.',
      REGION_ASSETS_CHANGED: 'This user\'s data changed after the preview. Preview again and check the numbers.',
      REGION_ASSETS_PENDING: 'This user has an unfinished order, held coins or diamonds, a withdrawal under review, or a top-up that is not credited yet. Clear those first, then preview again.',
      REGION_BALANCE_INVALID: 'This user has unpaid refund debt, or the wallet does not match the ledger. Settle that first, then preview again.',
      REGION_DELETION_PENDING: 'This account is being deleted and cannot be transferred.',
      REGION_REVIEW_FORBIDDEN: 'You cannot transfer your own account or an admin account.',
      REGION_USER_NOT_FOUND: 'User not found. Search again.',
      REGION_TARGET_INVALID: 'Choose a different target region: the user is already there, or has no region yet.',
      REGION_REASON_REQUIRED: 'Enter a reason.',
      REGION_REQUEST_INVALID: 'Choose a target region and enter a reason of up to 500 characters.',
      REGION_CONFIRMATION_REQUIRED: 'This preview cannot be confirmed. Preview again.',
      AUTH_PERMISSION_DENIED: 'You do not have permission to transfer regions.',
      AUTH_ADMIN_ONLY: 'You do not have permission to transfer regions.',
      AUTH_UNAUTHORIZED: 'Your session expired. Sign in again.',
    },
  },
  ar: {
    selected: 'المستخدم المحدد', currentRegion: 'المنطقة الحالية', rate: 'سعر التحويل', roundedDown: 'يُقرَّب الناتج إلى الأسفل.',
    basisTitle: 'أساس السعر (أصغر باقة، العملات المضافة بعد رسوم القناة)',
    rateLine: t => `1 عملة في ${t.from} ${sign(t.exact)} ${t.value} عملة في ${t.to}`,
    basisLine: t => `${t.region}: ${t.amount} = ${t.coins} عملة`,
    searchFailed: 'تعذّر تحميل المستخدمين. حاول مرة أخرى.',
    queueFailed: 'تعذّر تحميل المراجعة أو حفظها. حدّث الصفحة وحاول مرة أخرى.',
    errors: {
      REGION_REQUEST_EXPIRED: 'انتهت صلاحية المعاينة (صالحة لمدة 5 دقائق). أعد المعاينة.',
      REGION_ASSETS_CHANGED: 'تغيّرت بيانات المستخدم بعد المعاينة. أعد المعاينة وتحقق من الأرقام.',
      REGION_ASSETS_PENDING: 'لدى المستخدم طلب غير مكتمل، أو عملات أو ماس مجمّد، أو سحب قيد المراجعة، أو شحن لم يُضف بعد. أنهِ ذلك أولًا ثم أعد المعاينة.',
      REGION_BALANCE_INVALID: 'على المستخدم دين استرداد غير مسدَّد، أو المحفظة لا تطابق السجل. سوِّ ذلك أولًا ثم أعد المعاينة.',
      REGION_DELETION_PENDING: 'الحساب قيد الحذف ولا يمكن نقله.',
      REGION_REVIEW_FORBIDDEN: 'لا يمكنك نقل حسابك أو حساب مسؤول.',
      REGION_USER_NOT_FOUND: 'المستخدم غير موجود. ابحث مرة أخرى.',
      REGION_TARGET_INVALID: 'اختر منطقة مطلوبة أخرى: المستخدم فيها بالفعل، أو لم تُحدَّد منطقته بعد.',
      REGION_REASON_REQUIRED: 'اكتب السبب.',
      REGION_REQUEST_INVALID: 'اختر المنطقة المطلوبة واكتب سببًا لا يزيد على 500 حرف.',
      REGION_CONFIRMATION_REQUIRED: 'لا يمكن تأكيد هذه المعاينة. أعد المعاينة.',
      AUTH_PERMISSION_DENIED: 'لا تملك صلاحية نقل المنطقة.',
      AUTH_ADMIN_ONLY: 'لا تملك صلاحية نقل المنطقة.',
      AUTH_UNAUTHORIZED: 'انتهت الجلسة. سجّل الدخول من جديد.',
    },
  },
  tr: {
    selected: 'Seçilen kullanıcı', currentRegion: 'Mevcut bölge', rate: 'Kur', roundedDown: 'Sonuç aşağı yuvarlanır.',
    basisTitle: 'Fiyat dayanağı (en küçük paket, kanal ücretinden sonra yüklenen jeton)',
    rateLine: t => `${t.from} için 1 jeton ${sign(t.exact)} ${t.to} için ${t.value} jeton`,
    basisLine: t => `${t.region}: ${t.amount} = ${t.coins} jeton`,
    searchFailed: 'Kullanıcılar yüklenemedi. Tekrar deneyin.',
    queueFailed: 'İnceleme yüklenemedi veya kaydedilemedi. Yenileyip tekrar deneyin.',
    errors: {
      REGION_REQUEST_EXPIRED: 'Önizlemenin süresi doldu (5 dakika geçerlidir). Tekrar önizleyin.',
      REGION_ASSETS_CHANGED: 'Kullanıcının verileri önizlemeden sonra değişti. Tekrar önizleyip rakamları kontrol edin.',
      REGION_ASSETS_PENDING: 'Kullanıcının tamamlanmamış siparişi, bloke jetonu veya elması, incelemedeki çekimi ya da henüz yüklenmemiş ödemesi var. Önce bunları kapatın, sonra tekrar önizleyin.',
      REGION_BALANCE_INVALID: 'Kullanıcının ödenmemiş iade borcu var veya cüzdan defterle uyuşmuyor. Önce bunu kapatın, sonra tekrar önizleyin.',
      REGION_DELETION_PENDING: 'Bu hesap siliniyor, aktarılamaz.',
      REGION_REVIEW_FORBIDDEN: 'Kendi hesabınızı veya bir yönetici hesabını aktaramazsınız.',
      REGION_USER_NOT_FOUND: 'Kullanıcı bulunamadı. Tekrar arayın.',
      REGION_TARGET_INVALID: 'Başka bir hedef bölge seçin: kullanıcı zaten orada veya henüz bölgesi yok.',
      REGION_REASON_REQUIRED: 'Gerekçe yazın.',
      REGION_REQUEST_INVALID: 'Hedef bölgeyi seçin ve en fazla 500 karakterlik bir gerekçe yazın.',
      REGION_CONFIRMATION_REQUIRED: 'Bu önizleme onaylanamıyor. Tekrar önizleyin.',
      AUTH_PERMISSION_DENIED: 'Bölge aktarma yetkiniz yok.',
      AUTH_ADMIN_ONLY: 'Bölge aktarma yetkiniz yok.',
      AUTH_UNAUTHORIZED: 'Oturumunuzun süresi doldu. Tekrar giriş yapın.',
    },
  },
};

const zh: RegionCardCopy = {
  admin: '区域审核', all: '全部区域', unplaced: '待落区', none: '没有待处理的审核',
  pages: '审核分页', previous: '上一页', next: '下一页', refresh: '刷新',
  target: '目标区', reason: '理由', reviewNote: '处理理由', place: '确认落区', dismiss: '保持当前区',
  defaultFallback: '已按默认区落区 · 待复核',
  names: { ar: '阿语区', tr: '土语区', en: '国际区' },
  transfer: '用户转区', search: '按用户名或 ID 搜索', user: '用户',
  preview: '预览转区', confirm: '确认转区并清零钻石', coins: '金币', clearDiamonds: '钻石清零', done: '转区完成',
  failed: '转区失败。请检查未完成订单、冻结资金、欠款、未到账充值和权限后重新预览。',
  selected: '已选用户', currentRegion: '当前区', rate: '汇率', roundedDown: '结果向下取整。',
  basisTitle: '单价依据（最低套餐，扣渠道费后到账的金币）',
  rateLine: t => `1 ${t.from}金币 ${sign(t.exact)} ${t.value} ${t.to}金币`,
  basisLine: t => `${t.region}：${t.amount} = ${t.coins} 金币`,
  searchFailed: '用户列表加载失败，请重试。',
  queueFailed: '审核列表加载或保存失败，请刷新后重试。',
  errors: {
    REGION_REQUEST_EXPIRED: '预览已过期（有效期 5 分钟），请重新预览。',
    REGION_ASSETS_CHANGED: '预览之后该用户的数据有变化，请重新预览并核对数字。',
    REGION_ASSETS_PENDING: '该用户有未完成的订单、冻结中的金币或钻石、待审核的提现，或未到账的充值。处理完后再预览。',
    REGION_BALANCE_INVALID: '该用户有未还清的退款欠款，或钱包余额与账本不一致。处理完后再预览。',
    REGION_DELETION_PENDING: '该账号正在注销，不能转区。',
    REGION_REVIEW_FORBIDDEN: '不能给自己或管理员账号转区。',
    REGION_USER_NOT_FOUND: '找不到该用户，请重新搜索。',
    REGION_TARGET_INVALID: '请换一个目标区：用户已在该区，或还没有落区。',
    REGION_REASON_REQUIRED: '请填写理由。',
    REGION_REQUEST_INVALID: '请选择目标区并填写理由（最多 500 字）。',
    REGION_CONFIRMATION_REQUIRED: '这次预览无法确认，请重新预览。',
    AUTH_PERMISSION_DENIED: '你没有转区权限。',
    AUTH_ADMIN_ONLY: '你没有转区权限。',
    AUTH_UNAUTHORIZED: '登录已失效，请重新登录。',
  },
};

export const regionCardCopy: Record<RegionCardLanguage, RegionCardCopy> = {
  en: { ...regionCopy.en, ...extra.en }, ar: { ...regionCopy.ar, ...extra.ar }, tr: { ...regionCopy.tr, ...extra.tr }, zh,
};

/** Arabic and Turkish follow the app locale. Otherwise a Chinese browser gets Chinese, like the rest of the console. */
export function regionCardLanguage(locale: string, browserLanguage?: string): RegionCardLanguage {
  if (locale === 'ar' || locale === 'tr') return locale;
  return /^zh\b/i.test(browserLanguage ?? '') ? 'zh' : 'en';
}

/** The API sends the rate as "numerator/denominator". Shown to four decimals; `exact` is false when that rounds. */
export function describeRate(rate: string) {
  const match = /^(\d+)\/(\d+)$/.exec(rate);
  if (!match) return null;
  const numerator = BigInt(match[1]); const denominator = BigInt(match[2]); const scale = BigInt(10000);
  if (denominator === BigInt(0)) return null;
  const scaled = (numerator * scale * BigInt(2) + denominator) / (denominator * BigInt(2));
  if (scaled === BigInt(0)) return null;
  const fraction = (scaled % scale).toString().padStart(4, '0').replace(/0+$/, '');
  return { value: (scaled / scale).toString() + (fraction ? '.' + fraction : ''), exact: numerator * scale % denominator === BigInt(0) };
}

/** Message for a failed preview or confirm. Unknown codes keep the generic text and show the code for support. */
export function transferErrorMessage(copy: RegionCardCopy, error: unknown) {
  const code = error instanceof Error ? error.message : '';
  if (Object.hasOwn(copy.errors, code)) return copy.errors[code];
  return /^[A-Z][A-Z0-9_]+$/.test(code) ? `${copy.failed} (${code})` : copy.failed;
}
