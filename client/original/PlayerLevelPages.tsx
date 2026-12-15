import { LocalizedNumber } from '../i18n/LocalizedNumber';
import { useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, HelpCircle, Zap, Lock, Info } from 'lucide-react';
import type { PlayerRanking } from '@shared/types';
import type { View } from '../router/routes';
import { LEVEL_TIERS } from '../../backend/policy/leveling';
import { PageHeader } from '../components/PageHeader';
import { EqualTabs } from '../components/SectionNavigation';
import { FlatRow, GroupLabel, KeyValue, KeyValues, ProgressBar } from '../components/ui/FlatRows';
import { usePlayerCopy, type PlayerCopy } from './playerCenterCopy';

const levelNames = [
  ['Bronze', 'برونزي'], ['Silver', 'فضي'], ['Gold', 'ذهبي'], ['Platinum', 'بلاتيني'], ['Diamond', 'ماسي'], ['Legend', 'أسطوري'],
] as const;
const COMPANION_LEVELS = LEVEL_TIERS.map(tier => ({
  level: tier.level, name: levelNames[tier.level - 1][0], nameAr: levelNames[tier.level - 1][1], minPoints: tier.scoreMin, decayRate: tier.decayPct,
  price: `$${tier.minRateUsd}–${tier.maxRateUsd}`,
}));

type TaskProgress = {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  earnedPts: number | null;
  capPts: number;
  currentValue: number | null;
  status: 'COMPLETED' | 'IN_PROGRESS' | null;
  unit: string;
  unitAr: string;
  rate?: number | null;
};

const pts = (copy: PlayerCopy) => copy('pts', 'نقطة');
const lv = (copy: PlayerCopy) => copy('LV.', 'LV.');
/** Prices and scores keep their left-to-right order inside Arabic text. */
const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;

const sheetButton = 'h-12 flex-1 rounded-[14px] px-3 text-[15px] font-bold transition-transform active:scale-[0.97]';

function Dialog({ label, onClose, children, layer = 'z-[100]', narrow = false }: {
  label: string;
  onClose?: () => void;
  children: ReactNode;
  layer?: string;
  narrow?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`fixed inset-0 ${layer} flex items-end justify-center bg-black/60 p-4 sm:items-center`}
      onClick={onClose}
    >
      <motion.div
        role="dialog" aria-modal="true" aria-label={label}
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        className={`max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-[20px] bg-[#1a102a] pb-4 pt-5 ${narrow ? 'max-w-xs' : 'max-w-md'}`}
        onClick={event => event.stopPropagation()}
      >
        <h3 className="px-4 text-lg font-bold text-white">{label}</h3>
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Level, points, price and exposure for every tier; the player's own tier is highlighted. */
function TierTable({ ranking }: { ranking?: PlayerRanking | null }) {
  const copy = usePlayerCopy();
  const heading = 'px-1 py-2 text-start font-semibold text-gray-500';
  return (
    <table className="mx-4 w-[calc(100%-2rem)] border-collapse text-[13.5px]">
      <thead>
        <tr>
          <th className={heading}>{copy('Level', 'المستوى')}</th>
          <th className={heading}>{copy('Points', 'النقاط')}</th>
          <th className={heading}>{copy('Price', 'السعر')}</th>
          <th className={heading}>{copy('Exposure', 'الظهور')}</th>
        </tr>
      </thead>
      <tbody>
        {COMPANION_LEVELS.map(l => {
          const current = l.level === ranking?.level;
          return (
            <tr key={l.level} aria-current={current ? 'true' : undefined}
              className={`border-t border-white/[0.08] ${current ? 'font-bold text-purple-300' : 'text-white'}`}>
              <td className="px-1 py-2.5">
                <span className="inline-flex items-center gap-1.5">
                  <Ltr>{lv(copy)}{l.level}</Ltr>
                  {ranking && l.level > ranking.level && <Lock className="size-3.5 text-gray-500" aria-hidden="true" />}
                </span>
              </td>
              <td className="px-1 py-2.5"><Ltr>{l.minPoints}+</Ltr></td>
              <td className="px-1 py-2.5"><Ltr>{l.price}</Ltr></td>
              <td className="px-1 py-2.5">—</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// --- Module 4: Decay & Penalty Explainer Modal ---
export const DecayExplainerModal = ({
  ranking,
  onClose,
  onGoToTasks
}: {
  ranking?: PlayerRanking | null,
  onClose: () => void,
  onGoToTasks: () => void
}) => {
  const copy = usePlayerCopy();
  const currentLevelInfo = COMPANION_LEVELS.find(l => l.level === ranking?.level);
  const decayAmount = ranking && currentLevelInfo ? Math.floor(ranking.score * currentLevelInfo.decayRate) : null;
  const penaltyAmount = ranking ? ranking.weeksWithoutOrder * 50 : null;
  const note = 'px-4 text-[13px] leading-relaxed text-gray-400';

  return (
    <Dialog label={copy('Score Rules', 'قواعد النقاط')}>
      <GroupLabel>{copy('Weekly Decay', 'التناقص الأسبوعي')}</GroupLabel>
      <p className={note}>{copy('Every Monday, scores are reduced by a percentage based on your level.', 'كل يوم اثنين تُخفَّض النقاط بنسبة تعتمد على مستواك.')}</p>
      <div className="mt-3 grid grid-cols-3 gap-2.5 px-4">
        {COMPANION_LEVELS.map(l => (
          <div key={l.level} className={`rounded-[10px] bg-white/[0.06] p-2 text-center ${l.level === ranking?.level ? 'text-purple-300' : 'text-white'}`}>
            <p className="text-xs text-gray-400"><Ltr>{lv(copy)}{l.level}</Ltr></p>
            <p className="font-bold"><Ltr>{Math.round(l.decayRate * 100)}%</Ltr></p>
          </div>
        ))}
      </div>
      {currentLevelInfo && decayAmount !== null && (
        <p className="mt-2.5 px-4 text-[13px] text-white">
          {copy('Your score will decrease by {percent}% = -{points} pts this Monday.', 'ستنخفض نقاطك بنسبة {percent}% = -{points} نقطة هذا الاثنين.',
            'Puanınız bu pazartesi %{percent} = -{points} puan azalacak.', { percent: Math.round(currentLevelInfo.decayRate * 100), points: decayAmount })}
        </p>
      )}

      <GroupLabel>{copy('Inactivity Penalties', 'عقوبات عدم النشاط')}</GroupLabel>
      <p className={note}>{copy('If you have no order income for consecutive weeks, additional penalties apply.', 'إذا لم تحقق دخلًا من الطلبات لأسابيع متتالية تُطبَّق عقوبات إضافية.')}</p>
      <KeyValues>
        {[1, 2, 3, 4].map(w => (
          <KeyValue key={`inactivity-penalty-week-${w}`}
            label={<><LocalizedNumber value={w} /> {w > 1 ? copy('Weeks', 'أسابيع') : copy('Week', 'أسبوع')}</>}
            value={<Ltr>-{w * 50} {pts(copy)}</Ltr>} valueClassName="text-red-400" />
        ))}
      </KeyValues>
      {ranking && ranking.weeksWithoutOrder > 0 && (
        <p className="px-4 pt-1 text-[13px] text-amber-400">
          {copy('Current streak: {weeks} week(s). Penalty: -{points} pts.', 'السلسلة الحالية: {weeks} أسبوع. العقوبة: -{points} نقطة.',
            'Mevcut seri: {weeks} hafta. Ceza: -{points} puan.', { weeks: ranking.weeksWithoutOrder, points: penaltyAmount ?? 0 })}
        </p>
      )}

      <GroupLabel>{copy('Protections', 'الحماية')}</GroupLabel>
      <ul className={`${note} list-disc space-y-1 ps-9`}>
        <li>{copy('No decay applies in the week you level up.', 'لا يُطبَّق التناقص في الأسبوع الذي ترتقي فيه.')}</li>
        <li>{copy('If your score reaches 0, no further decay or penalty is applied.', 'إذا وصلت نقاطك إلى 0 فلن يُطبَّق أي تناقص أو عقوبة إضافية.')}</li>
      </ul>

      {ranking && (ranking.weeksWithoutOrder >= 3 || ranking.weeklyStats.consecutiveL1Weeks >= 3) && <>
        <GroupLabel><span className="text-red-400">{copy('Disqualification Warning', 'تحذير من فقدان الأهلية')}</span></GroupLabel>
        <p className={note}>{copy('If you remain at Level 1 for 4 consecutive weeks, your companion qualification will be suspended for 1 month.', 'إذا بقيت في المستوى 1 لمدة 4 أسابيع متتالية فسيُعلَّق تأهيلك كمرافق لمدة شهر.')}</p>
      </>}

      <div className="mt-5 flex gap-2.5 px-4">
        <button type="button" onClick={onClose} className={`${sheetButton} bg-white/10 text-white`}>{copy('I Understand', 'فهمت')}</button>
        <button type="button" onClick={onGoToTasks} className={`${sheetButton} bg-purple-600 text-white`}>{copy('Go Earn Points', 'اكسب النقاط')}</button>
      </div>
    </Dialog>
  );
};

// --- Module 5: Tier Table Modal ---
export const TierTableModal = ({
  ranking,
  onClose
}: {
  ranking?: PlayerRanking | null,
  onClose: () => void
}) => {
  const copy = usePlayerCopy();
  return (
    <Dialog label={copy('Player Level', 'مستوى اللاعب')} onClose={onClose}>
      <div className="mt-2"><TierTable ranking={ranking} /></div>
      <div className="mt-4 flex px-4">
        <button type="button" onClick={onClose} className={`${sheetButton} bg-white/10 text-white`}>{copy('Close', 'إغلاق')}</button>
      </div>
    </Dialog>
  );
};

// --- Module 6: Metric Help Modal ---
export const MetricHelpModal = ({
  type,
  onClose
}: {
  type: 'REPLY' | 'ACCEPT' | 'RATING',
  onClose: () => void
}) => {
  const copy = usePlayerCopy();
  const rateTiers = [
    { label: '≥ 90%', pts: 35 },
    { label: '≥ 75%', pts: 20 },
    { label: '≥ 60%', pts: 5 },
    { label: '< 60%', pts: 0 },
  ];
  const configs = {
    REPLY: {
      title: copy('Reply Rate Rules (5min)', 'قواعد معدل الرد (5 دقائق)'),
      description: copy('Points earned based on your message response rate within 5 minutes this week.', 'النقاط المكتسبة بحسب معدل ردّك على الرسائل خلال 5 دقائق هذا الأسبوع.'),
      tiers: rateTiers,
    },
    ACCEPT: {
      title: copy('Acceptance Rate Rules (5min)', 'قواعد معدل القبول (5 دقائق)'),
      description: copy('Points earned based on your order acceptance rate within 5 minutes this week.', 'النقاط المكتسبة بحسب معدل قبولك للطلبات خلال 5 دقائق هذا الأسبوع.'),
      tiers: rateTiers,
    },
    RATING: {
      title: copy('Weekly Rating Rules', 'قواعد التقييم الأسبوعي'),
      description: copy('Points earned based on your total stars received this week.', 'النقاط المكتسبة بحسب مجموع النجوم التي حصلت عليها هذا الأسبوع.'),
      tiers: [
        { label: copy('≥ 150 Stars', '≥ 150 نجمة'), pts: 50 },
        { label: copy('≥ 100 Stars', '≥ 100 نجمة'), pts: 30 },
        { label: copy('≥ 50 Stars', '≥ 50 نجمة'), pts: 10 },
        { label: copy('≥ 20 Stars', '≥ 20 نجمة'), pts: 5 },
      ]
    }
  };

  const config = configs[type];

  return (
    <Dialog label={config.title} onClose={onClose} layer="z-[110]" narrow>
      <p className="px-4 pt-1 text-[13px] leading-relaxed text-gray-400">{config.description}</p>
      <div className="mt-2">
        <KeyValues>
          {config.tiers.map((tier, i) => (
            <KeyValue key={`metric-tier-${i}`} label={<Ltr>{tier.label}</Ltr>} value={<Ltr>+{tier.pts} {pts(copy)}</Ltr>} valueClassName="font-bold text-purple-300" />
          ))}
        </KeyValues>
      </div>
      <div className="mt-3 flex px-4">
        <button type="button" onClick={onClose} className={`${sheetButton} bg-white/10 text-white`}>{copy('Got it', 'حسنًا')}</button>
      </div>
    </Dialog>
  );
};

function CurrentBenefits({ ranking, price }: { ranking?: PlayerRanking | null; price?: string }) {
  const copy = usePlayerCopy();
  return <>
    <GroupLabel>{copy('Current Benefits', 'المزايا الحالية')}{ranking && <> <Ltr>({lv(copy)}{ranking.level})</Ltr></>}</GroupLabel>
    <KeyValues>
      <KeyValue label={copy('Pricing Range', 'نطاق السعر')} value={price ? <Ltr>{price}</Ltr> : '—'} />
      <KeyValue label={copy('Exposure', 'الظهور')} value="—" />
    </KeyValues>
  </>;
}

// --- Module 1: My Level Dashboard ---
export const CompanionLevelDashboard = ({
  ranking,
  onBack,
  onNavigate
}: {
  ranking?: PlayerRanking | null,
  onBack: () => void,
  onNavigate: (view: View) => void
}) => {
  const copy = usePlayerCopy();
  const [showDecayModal, setShowDecayModal] = useState(false);
  const [showTierModal, setShowTierModal] = useState(false);

  const currentLevelInfo = COMPANION_LEVELS.find(l => l.level === ranking?.level);
  const nextLevelInfo = ranking ? COMPANION_LEVELS.find(l => l.level === ranking.level + 1) : undefined;

  const projectedScore = ranking && currentLevelInfo
    ? ranking.justLeveledUpThisWeek ? ranking.score : Math.max(0, Math.floor(ranking.score * (1 - currentLevelInfo.decayRate)) - ranking.weeksWithoutOrder * 50)
    : null;
  const dropLevelRisk = !!ranking && !!currentLevelInfo && projectedScore !== null && ranking.level > 1 && projectedScore < currentLevelInfo.minPoints;
  const breakdown = ranking?.weeklyPointsBreakdown;

  return (
    <motion.div className="min-h-screen bg-[#0f071a] pb-12">
      <AnimatePresence>
        {showDecayModal && (
          <DecayExplainerModal
            ranking={ranking}
            onClose={() => setShowDecayModal(false)}
            onGoToTasks={() => {
              setShowDecayModal(false);
              onNavigate('TASK_CENTER');
            }}
          />
        )}
        {showTierModal && (
          <TierTableModal
            ranking={ranking}
            onClose={() => setShowTierModal(false)}
          />
        )}
      </AnimatePresence>

      <PageHeader title={copy('My Level', 'مستواي')} onBack={onBack} sticky end={
        <button type="button" onClick={() => onNavigate('TASK_CENTER')} aria-label={copy('Task Center', 'مركز المهام')} title={copy('Task Center', 'مركز المهام')}
          className="inline-grid min-h-11 min-w-11 place-items-center">
          <span className="grid size-9 place-items-center rounded-full bg-purple-600 text-white"><Zap className="size-[18px]" aria-hidden="true" /></span>
        </button>
      } />

      {/* Level card */}
      <div className="mx-4 mt-1 rounded-2xl bg-white/[0.05] px-4 pb-4 pt-1">
        <div className="flex items-center justify-between">
          <button type="button" className="-ms-2 min-h-11 px-2 text-[13px] font-semibold text-purple-300"
            onClick={() => onNavigate('LEVEL_BENEFITS')}>{copy('Level Benefits', 'مزايا المستوى')}</button>
          <button type="button" aria-label={copy('Level tiers', 'جدول المستويات')} title={copy('Level tiers', 'جدول المستويات')} onClick={() => setShowTierModal(true)}
            className="-me-3 inline-grid size-11 place-items-center text-gray-500 hover:text-white">
            <HelpCircle className="size-[18px]" aria-hidden="true" />
          </button>
        </div>

        <div className="pb-2.5 text-center">
          <Trophy className="mx-auto size-6 text-gray-400" strokeWidth={1.8} aria-hidden="true" />
          <p className="text-[44px] font-extrabold leading-tight tracking-tight"><Ltr>{lv(copy)}{ranking?.level ?? '—'}</Ltr></p>
          <h2 className="font-semibold">
            {currentLevelInfo
              ? copy('{level} Companion', 'مرافق {level}', undefined, { level: copy(currentLevelInfo.name, currentLevelInfo.nameAr) })
              : copy('Companion Level', 'مستوى المرافق')}
          </h2>
        </div>

        <ProgressBar percent={ranking && nextLevelInfo ? (ranking.score / nextLevelInfo.minPoints) * 100 : ranking?.level === 6 ? 100 : 0} />
        <div className="mt-1.5 flex justify-between gap-3 text-xs text-gray-400">
          {ranking?.level === 6 ? (
            <><span><Ltr>{ranking.score}</Ltr> {pts(copy)}</span><span>{copy('Max level reached', 'بلغت أعلى مستوى', 'En yüksek seviyeye ulaşıldı')}</span></>
          ) : nextLevelInfo && ranking ? (
            <><span><Ltr>{ranking.score}</Ltr> {pts(copy)}</span>
              <span>{nextLevelInfo.minPoints - ranking.score} {copy('pts to LV.', 'نقطة للوصول إلى LV.')}{ranking.level + 1}</span></>
          ) : (
            <><span>{copy('Points', 'النقاط')}</span><span>—</span></>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-1">
          <button type="button" onClick={() => setShowDecayModal(true)}
            className="-ms-2 inline-flex min-h-11 items-center gap-1 px-2 text-start text-[13px] text-gray-400 hover:text-white">
            {copy('Estimated Next Week', 'تقدير الأسبوع القادم')}<Info className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
          <b className={`shrink-0 ${dropLevelRisk ? 'text-red-400' : 'text-white'}`}>{projectedScore === null ? '—' : <><Ltr>{projectedScore}</Ltr> {pts(copy)}</>}</b>
        </div>
      </div>

      <CurrentBenefits ranking={ranking} price={currentLevelInfo?.price} />

      <GroupLabel>{copy('Points Breakdown', 'تفاصيل النقاط')}</GroupLabel>
      <KeyValues>
        <KeyValue label={copy('Activity Points', 'نقاط النشاط')} value={breakdown ? <Ltr>+{breakdown.activity}</Ltr> : '—'} valueClassName={breakdown ? 'text-green-400' : 'text-white'} />
        <KeyValue label={copy('Service Points', 'نقاط الخدمة')} value={breakdown ? <Ltr>+{breakdown.service}</Ltr> : '—'} valueClassName={breakdown ? 'text-green-400' : 'text-white'} />
        <KeyValue label={copy('Weekly Decay', 'التناقص الأسبوعي')} value={breakdown ? <Ltr>-{breakdown.decay}</Ltr> : '—'} valueClassName={breakdown ? 'text-red-400' : 'text-white'} />
        <KeyValue label={copy('Penalties', 'العقوبات')} value={breakdown ? <Ltr>-{breakdown.penalty}</Ltr> : '—'} valueClassName={breakdown ? 'text-amber-400' : 'text-white'} />
      </KeyValues>
    </motion.div>
  );
};

// --- Module 2: Task Center ---
export const TaskCenter = ({
  ranking,
  onBack,
  onNavigate
}: {
  ranking?: PlayerRanking | null,
  onBack: () => void,
  onNavigate: (view: View) => void
}) => {
  const copy = usePlayerCopy();
  const [activeTab, setActiveTab] = useState<'ACTIVITY' | 'SERVICE'>('ACTIVITY');
  const [helpType, setHelpType] = useState<'REPLY' | 'ACCEPT' | 'RATING' | null>(null);

  const stats = ranking?.weeklyStats;
  const unit = {
    days: 'أيام', posts: 'منشورات', users: 'مستخدمين', '%': '%', stars: 'نجوم', diamonds: 'ماسات',
  };
  const activityTasks: TaskProgress[] = [
    { id: 'login', name: 'Daily Login', nameAr: 'تسجيل الدخول اليومي', description: '+3 pts/day', descriptionAr: '+3 نقاط/يوم', earnedPts: stats ? (stats.logins * 3) : null, capPts: 15, currentValue: stats ? (stats.logins) : null, status: stats ? (stats.logins >= 5 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: 'days', unitAr: unit.days },
    { id: 'post', name: 'Daily Post', nameAr: 'منشور يومي', description: '+5 pts/day', descriptionAr: '+5 نقاط/يوم', earnedPts: stats ? (stats.posts * 5) : null, capPts: 15, currentValue: stats ? (stats.posts) : null, status: stats ? (stats.posts >= 3 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: 'posts', unitAr: unit.posts },
    { id: 'greet', name: 'Greet New Users', nameAr: 'رحّب بالمستخدمين الجدد', description: '+5 pts/reply', descriptionAr: '+5 نقاط/رد', earnedPts: stats ? (stats.greetings * 5) : null, capPts: 50, currentValue: stats ? (stats.greetings) : null, status: stats ? (stats.greetings >= 10 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: 'users', unitAr: unit.users },
    { id: 'reply', name: 'Reply Rate (5min)', nameAr: 'معدل الرد (5 دقائق)', description: '≥90%=35pts', descriptionAr: '≥90% = 35 نقطة', earnedPts: stats ? (stats.responseRate >= 0.9 ? 35 : stats.responseRate >= 0.75 ? 20 : stats.responseRate >= 0.6 ? 5 : 0) : null, capPts: 35, currentValue: stats ? (stats.responseRate * 100) : null, status: stats ? (stats.responseRate >= 0.9 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: '%', unitAr: unit['%'], rate: stats ? (stats.responseRate ) : null},
    { id: 'accept', name: 'Acceptance Rate (5min)', nameAr: 'معدل القبول (5 دقائق)', description: '≥90%=35pts', descriptionAr: '≥90% = 35 نقطة', earnedPts: stats ? (stats.acceptanceRate >= 0.9 ? 35 : stats.acceptanceRate >= 0.75 ? 20 : stats.acceptanceRate >= 0.6 ? 5 : 0) : null, capPts: 35, currentValue: stats ? (stats.acceptanceRate * 100) : null, status: stats ? (stats.acceptanceRate >= 0.9 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: '%', unitAr: unit['%'], rate: stats ? (stats.acceptanceRate ) : null},
  ];

  const serviceTasks: TaskProgress[] = [
    { id: 'new_users', name: 'New Users Served', nameAr: 'مستخدمون جدد تمت خدمتهم', description: '+10 pts/user', descriptionAr: '+10 نقاط/مستخدم', earnedPts: stats ? (stats.newUsersServed * 10) : null, capPts: 100, currentValue: stats ? (stats.newUsersServed) : null, status: stats ? (stats.newUsersServed >= 10 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: 'users', unitAr: unit.users },
    { id: 'repeat_users', name: 'Repeat Users Served', nameAr: 'عملاء متكررون تمت خدمتهم', description: '+5 pts/user', descriptionAr: '+5 نقاط/مستخدم', earnedPts: stats ? (stats.repeatUsersServed * 5) : null, capPts: 100, currentValue: stats ? (stats.repeatUsersServed) : null, status: stats ? (stats.repeatUsersServed >= 20 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: 'users', unitAr: unit.users },
    { id: 'rating', name: 'Weekly Rating Stars', nameAr: 'نجوم التقييم الأسبوعية', description: '≥150=50pts', descriptionAr: '≥150 = 50 نقطة', earnedPts: stats ? (stats.totalStars >= 150 ? 50 : stats.totalStars >= 100 ? 30 : stats.totalStars >= 50 ? 10 : stats.totalStars >= 20 ? 5 : 0) : null, capPts: 150, currentValue: stats ? (stats.totalStars) : null, status: stats ? (stats.totalStars >= 150 ? 'COMPLETED' : 'IN_PROGRESS') : null, unit: 'stars', unitAr: unit.stars },
    { id: 'gift', name: 'Gift Revenue', nameAr: 'إيرادات الهدايا', description: '+2 pts/10 diamonds', descriptionAr: '+2 نقطة/10 ماسات', earnedPts: stats ? (Math.floor(stats.giftIncome / 10) * 2) : null, capPts: 9999, currentValue: stats ? (stats.giftIncome) : null, status: stats ? ('IN_PROGRESS') : null, unit: 'diamonds', unitAr: unit.diamonds },
    { id: 'revenue', name: 'Total Revenue', nameAr: 'إجمالي الإيرادات', description: '+1 pt/20 diamonds', descriptionAr: '+1 نقطة/20 ماسة', earnedPts: stats ? (Math.floor(stats.totalIncome / 20) * 1) : null, capPts: 9999, currentValue: stats ? (stats.totalIncome) : null, status: stats ? ('IN_PROGRESS') : null, unit: 'diamonds', unitAr: unit.diamonds },
  ];

  const currentTasks = activeTab === 'ACTIVITY' ? activityTasks : serviceTasks;
  const totalEarned = stats ? currentTasks.reduce((sum, task) => sum + (task.earnedPts ?? 0), 0) : null;
  const totalCap = activeTab === 'ACTIVITY' ? 150 : 9999;

  const getRateColor = (rate: number) => {
    if (rate >= 0.9) return 'text-green-400';
    if (rate >= 0.75) return 'text-yellow-400';
    if (rate >= 0.6) return 'text-orange-400';
    return 'text-red-400';
  };

  const handleHelpClick = (taskId: string) => {
    if (taskId === 'reply') setHelpType('REPLY');
    else if (taskId === 'accept') setHelpType('ACCEPT');
    else if (taskId === 'rating') setHelpType('RATING');
  };

  return (
    <motion.div className="min-h-screen bg-[#0f071a] pb-20">
      <AnimatePresence>
        {helpType && (
          <MetricHelpModal
            type={helpType}
            onClose={() => setHelpType(null)}
          />
        )}
      </AnimatePresence>

      <div className="sticky top-0 z-50 bg-[#0f071a]/95 backdrop-blur-md">
        <PageHeader title={copy('Task Center', 'مركز المهام')} onBack={onBack} />

        {/* This week's totals */}
        <div className="flex items-end justify-between gap-3 px-4 pb-3 pt-1">
          <div className="min-w-0">
            <p className="text-[13px] text-gray-400">{copy('This Week Progress', 'تقدم هذا الأسبوع')}</p>
            <p>{totalEarned === null
              ? <b className="text-2xl">—</b>
              : <><b className="text-2xl"><LocalizedNumber value={totalEarned} /></b> <span className="text-gray-400">{copy('Points earned', 'نقطة مكتسبة')}</span></>}</p>
          </div>
          {activeTab === 'ACTIVITY' && (
            <div className="shrink-0 text-end">
              <p className="text-xs text-gray-400">{copy('Cap Remaining', 'المتبقي من الحد')}</p>
              <b>{totalEarned === null ? '—' : <><LocalizedNumber value={Math.max(0, totalCap - totalEarned)} /> {pts(copy)}</>}</b>
            </div>
          )}
        </div>

        <EqualTabs label={copy('Task Center', 'مركز المهام')} selected={activeTab} onSelect={setActiveTab} options={[
          { id: 'ACTIVITY', label: copy('Activity Tasks', 'مهام النشاط') },
          { id: 'SERVICE', label: copy('Service Tasks', 'مهام الخدمة') },
        ]} />
      </div>

      {/* Task list */}
      <div>
        {currentTasks.map(task => {
          const name = copy(task.name, task.nameAr);
          const hasRules = task.id === 'reply' || task.id === 'accept' || task.id === 'rating';
          return (
            <div key={task.id} className="border-b border-white/[0.08] px-4 py-3">
              <div className="flex justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center">
                    <h3 className="min-w-0 text-[15px] font-semibold text-white">{name}</h3>
                    {hasRules && (
                      <button type="button" aria-label={copy('{task} rules', 'قواعد {task}', '{task} kuralları', { task: name })} onClick={() => handleHelpClick(task.id)}
                        className="-my-3 -ms-2 inline-grid size-11 shrink-0 place-items-center text-gray-500 hover:text-purple-300">
                        <HelpCircle className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p className="text-[13px] text-gray-400"><bdi>{copy(task.description, task.descriptionAr)}</bdi></p>
                </div>
                <div className="shrink-0 text-end">
                  <b className="text-purple-300">{task.earnedPts === null ? '—' : <><Ltr>+<LocalizedNumber value={task.earnedPts} /></Ltr> {pts(copy)}</>}</b>
                  <p className="text-xs text-gray-500">{copy('earned', 'مكتسبة')}</p>
                </div>
              </div>

              <div className="mt-2 flex justify-between gap-3 text-xs text-gray-400">
                <span>
                  {task.rate != null
                    ? <span className={getRateColor(task.rate)}><Ltr><LocalizedNumber value={(task.rate * 100)} options={{ minimumFractionDigits: 0, maximumFractionDigits: 0 }} />%</Ltr></span>
                    : (task.currentValue ?? '—')}
                  {' '}/ {task.capPts === 9999 ? '∞' : task.capPts} {copy(task.unit, task.unitAr)}
                </span>
                <span className={task.status === 'COMPLETED' ? 'text-green-400' : ''}>
                  {task.status === 'COMPLETED' ? copy('Completed', 'مكتمل') : task.status === 'IN_PROGRESS' ? copy('In progress', 'قيد التنفيذ', 'Devam ediyor') : '—'}
                </span>
              </div>
              {task.capPts !== 9999 && (
                <ProgressBar className="mt-1.5" percent={((task.currentValue ?? 0) / task.capPts) * 100} done={task.status === 'COMPLETED'} />
              )}

              {task.id === 'greet' && task.status !== 'COMPLETED' && (
                <button type="button" onClick={() => onNavigate('NEW_USERS')} className="-mb-2 mt-1 min-h-11 text-start text-[13px] font-semibold text-purple-300">
                  {copy('Find New Users to Greet →', 'ابحث عن مستخدمين جدد للترحيب بهم ←')}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </motion.div>
  );
};

// --- Module 3: Level Benefits ---
export const LevelBenefits = ({
  ranking,
  onBack
}: {
  ranking?: PlayerRanking | null,
  onBack: () => void
}) => {
  const copy = usePlayerCopy();
  const currentLevelInfo = COMPANION_LEVELS.find(l => l.level === ranking?.level);
  const nextLevelInfo = ranking ? COMPANION_LEVELS.find(l => l.level === ranking.level + 1) : undefined;

  return (
    <motion.div className="min-h-screen bg-[#0f071a] pb-20">
      <PageHeader title={copy('Level Benefits', 'مزايا المستوى')} onBack={onBack} sticky />

      <CurrentBenefits ranking={ranking} price={currentLevelInfo?.price} />

      {/* Next level */}
      <GroupLabel>{copy('Unlock Next Level', 'افتح المستوى التالي')}</GroupLabel>
      {nextLevelInfo && ranking ? <>
        <FlatRow
          leading={<Lock className="size-6 shrink-0 text-gray-500" strokeWidth={1.8} aria-hidden="true" />}
          title={<><Ltr>{lv(copy)}{nextLevelInfo.level}</Ltr> {copy(nextLevelInfo.name, nextLevelInfo.nameAr)}</>}
          description={<>{nextLevelInfo.minPoints - ranking.score} {copy('pts to unlock', 'نقطة للفتح')}</>} />
        <KeyValues>
          <KeyValue label={copy('Pricing Range', 'نطاق السعر')} value={<Ltr>{nextLevelInfo.price}</Ltr>} />
          <KeyValue label={copy('Exposure', 'الظهور')} value="—" />
        </KeyValues>
      </> : ranking?.level === 6 ? (
        <FlatRow
          leading={<Trophy className="size-6 shrink-0 text-yellow-500" strokeWidth={1.8} aria-hidden="true" />}
          title={copy("You've reached the top!", 'لقد بلغت القمة!')}
          description={copy('Maintain your score to keep these benefits.', 'حافظ على نقاطك للاحتفاظ بهذه المزايا.')} />
      ) : (
        <FlatRow leading={<Lock className="size-6 shrink-0 text-gray-500" strokeWidth={1.8} aria-hidden="true" />} title="—" />
      )}

      <GroupLabel>{copy('Tier Comparison', 'مقارنة المستويات')}</GroupLabel>
      <TierTable ranking={ranking} />

      <GroupLabel>{copy('Earnings Estimator', 'حاسبة الأرباح')}</GroupLabel>
      <p className="px-4 text-gray-400">—</p>
    </motion.div>
  );
};
