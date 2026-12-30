import { LocalizedNumber } from '../i18n/LocalizedNumber';
import { useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, HelpCircle, Zap, Lock, Info } from 'lucide-react';
import {
  ACTIVITY_WEEKLY_CAP_PTS, COMPANION_LEVEL_TIERS, INACTIVITY_PENALTY_RULES, RATE_METRIC_TIERS, RATING_STAR_TIERS,
  computeInactivityPenalty, type CompanionTaskProgressItem, type TaskId,
} from '@shared/companionLevelRules';
import type { View } from '../router/routes';
import { useApp } from '../app/AppContext';
import { PageHeader } from '../components/PageHeader';
import { EqualTabs } from '../components/SectionNavigation';
import { FlatRow, GroupLabel, KeyValue, KeyValues, ProgressBar } from '../components/ui/FlatRows';
import { usePlayerCopy, type PlayerCopy } from './playerCenterCopy';
import { useCompanionLevel, type CompanionLevelData, type CompanionLevelState } from './useCompanionLevel';

type Summary = CompanionLevelData['level'];

const pts = (copy: PlayerCopy) => copy('pts', 'نقطة');
const lv = (copy: PlayerCopy) => copy('LV.', 'LV.');
/** Shown wherever a number exists only once the first weekly settlement has run. */
export const afterFirstSettlement = (copy: PlayerCopy) =>
  copy('Updates after the first settlement', 'يُحدَّث بعد أول تسوية أسبوعية', 'İlk haftalık hesaplamadan sonra güncellenir');
/** Scores keep their left-to-right order inside Arabic text. */
const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;
const Exposure = ({ multiplier }: { multiplier: number }) => <Ltr>×{multiplier.toFixed(2)}</Ltr>;

/** What a level page shows while it has no numbers: loading, a failed read with a retry, or no level at all. */
export function LevelNotice({ state }: { state: CompanionLevelState & { retry: () => void } }) {
  const copy = usePlayerCopy();
  if (state.status === 'loading') return <p role="status" className="px-4 py-8 text-sm text-ink-2">{copy('Loading…', 'جارٍ التحميل…')}</p>;
  if (state.status === 'failed') return <p role="alert" className="px-4 py-8 text-sm text-ink">
    {copy('Could not load your level.', 'تعذر تحميل مستواك.', 'Seviyeniz yüklenemedi.')}{' '}
    <button type="button" className="min-h-11 px-2 text-brand-ink underline" onClick={state.retry}>{copy('Try again', 'حاول مجددًا', 'Tekrar dene')}</button>
  </p>;
  if (state.status === 'forbidden') return <p className="px-[30px] py-14 text-center text-base font-bold text-ink">
    {copy('Levels are for approved players only.', 'المستويات للاعبين المعتمدين فقط.', 'Seviyeler yalnızca onaylı oyuncular içindir.')}
  </p>;
  return null;
}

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
      className={`fixed inset-0 ${layer} flex items-end justify-center bg-scrim p-4 sm:items-center`}
      onClick={onClose}
    >
      <motion.div
        role="dialog" aria-modal="true" aria-label={label}
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        className={`max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-[20px] raised pb-4 pt-5 ${narrow ? 'max-w-xs' : 'max-w-md'}`}
        onClick={event => event.stopPropagation()}
      >
        <h3 className="px-4 text-lg font-bold text-ink">{label}</h3>
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Level, points and exposure for every tier; the player's own tier is highlighted once it is settled. */
function TierTable({ level }: { level?: Summary | null }) {
  const copy = usePlayerCopy();
  const heading = 'px-1 py-2 text-start font-semibold text-ink-3';
  const own = level?.isRanked ? level.level : null;
  return (
    <table className="mx-4 w-[calc(100%-2rem)] border-collapse text-[13.5px]">
      <thead>
        <tr>
          <th className={heading}>{copy('Level', 'المستوى')}</th>
          <th className={heading}>{copy('Points', 'النقاط')}</th>
          <th className={heading}>{copy('Exposure', 'الظهور')}</th>
        </tr>
      </thead>
      <tbody>
        {(level?.tiers ?? COMPANION_LEVEL_TIERS).map(tier => {
          const current = tier.level === own;
          return (
            <tr key={tier.level} aria-current={current ? 'true' : undefined}
              className={`border-t border-line ${current ? 'font-bold text-brand-ink' : 'text-ink'}`}>
              <td className="px-1 py-2.5">
                <span className="inline-flex items-center gap-1.5">
                  <Ltr>{lv(copy)}{tier.level}</Ltr>
                  {own !== null && tier.level > own && <Lock className="size-3.5 text-ink-3" aria-hidden="true" />}
                </span>
              </td>
              <td className="px-1 py-2.5"><Ltr>{tier.scoreMin}+</Ltr></td>
              <td className="px-1 py-2.5"><Exposure multiplier={tier.exposureMultiplier} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// --- Score rules: weekly decay and the inactivity deduction ---
export const DecayExplainerModal = ({ level, onClose, onGoToTasks }: {
  level?: Summary | null,
  onClose: () => void,
  onGoToTasks: () => void
}) => {
  const copy = usePlayerCopy();
  const own = level?.isRanked ? level : null;
  const decay = own?.currentWeek.estimate.projectedDecay ?? 0;
  const tier = own && COMPANION_LEVEL_TIERS.find(row => row.level === own.level);
  const note = 'px-4 text-[13px] leading-relaxed text-ink-2';

  return (
    <Dialog label={copy('Score Rules', 'قواعد النقاط')}>
      <GroupLabel>{copy('Weekly Decay', 'التناقص الأسبوعي')}</GroupLabel>
      <p className={note}>{copy('Every Monday, scores are reduced by a percentage based on your level.', 'كل يوم اثنين تُخفَّض النقاط بنسبة تعتمد على مستواك.')}</p>
      <div className="mt-3 grid grid-cols-3 gap-2.5 px-4">
        {COMPANION_LEVEL_TIERS.map(row => (
          <div key={row.level} className={`rounded-[10px] bg-surface-1 p-2 text-center ${row.level === own?.level ? 'text-brand-ink' : 'text-ink'}`}>
            <p className="text-xs text-ink-2"><Ltr>{lv(copy)}{row.level}</Ltr></p>
            <p className="font-bold"><Ltr>{Math.round(row.decayPct * 100)}%</Ltr></p>
          </div>
        ))}
      </div>
      {tier && decay > 0 && (
        <p className="mt-2.5 px-4 text-[13px] text-ink">
          {copy('Your score will decrease by {percent}% = -{points} pts this Monday.', 'ستنخفض نقاطك بنسبة {percent}% = -{points} نقطة هذا الاثنين.',
            'Puanınız bu pazartesi %{percent} = -{points} puan azalacak.', { percent: Math.round(tier.decayPct * 100), points: decay })}
        </p>
      )}

      <GroupLabel>{copy('Inactivity Penalties', 'عقوبات عدم النشاط')}</GroupLabel>
      <p className={note}>{copy('Each week in a row without a completed order takes points off, {max} pts a week at most.',
        'كل أسبوع متتالٍ بلا طلب مكتمل يخصم نقاطًا، بحد أقصى {max} نقطة في الأسبوع.',
        'Tamamlanan siparişsiz geçen art arda her hafta puan düşürür; haftada en fazla {max} puan.', { max: INACTIVITY_PENALTY_RULES.maxPointsPerWeek })}</p>
      <KeyValues>
        {INACTIVITY_PENALTY_RULES.tiers.map((row, index, rows) => (
          <KeyValue key={row.weeks}
            label={index === rows.length - 1
              ? copy('{weeks} weeks or more', '{weeks} أسابيع أو أكثر', '{weeks} hafta veya daha fazla', { weeks: row.weeks })
              : <><LocalizedNumber value={row.weeks} /> {row.weeks > 1 ? copy('Weeks', 'أسابيع') : copy('Week', 'أسبوع')}</>}
            value={<Ltr>-{row.penalty} {pts(copy)}</Ltr>} valueClassName="text-red-400" />
        ))}
      </KeyValues>
      {own && own.weeksWithoutOrder > 0 && (
        <p className="px-4 pt-1 text-[13px] text-amber-400">
          {copy('Current streak: {weeks} week(s). Penalty: -{points} pts.', 'السلسلة الحالية: {weeks} أسبوع. العقوبة: -{points} نقطة.',
            'Mevcut seri: {weeks} hafta. Ceza: -{points} puan.', { weeks: own.weeksWithoutOrder, points: computeInactivityPenalty(own.weeksWithoutOrder) })}
        </p>
      )}

      <GroupLabel>{copy('Protections', 'الحماية')}</GroupLabel>
      <ul className={`${note} list-disc space-y-1 ps-9`}>
        <li>{copy('No decay applies in the week you level up.', 'لا يُطبَّق التناقص في الأسبوع الذي ترتقي فيه.')}</li>
        <li>{copy('Your score never goes below 0.', 'لا تنخفض نقاطك عن 0 أبدًا.', 'Puanınız hiçbir zaman 0\'ın altına düşmez.')}</li>
      </ul>

      <div className="mt-5 flex gap-2.5 px-4">
        <button type="button" onClick={onClose} className={`${sheetButton} bg-surface-2 text-ink`}>{copy('I Understand', 'فهمت')}</button>
        <button type="button" onClick={onGoToTasks} className={`${sheetButton} bg-brand text-white`}>{copy('Go Earn Points', 'اكسب النقاط')}</button>
      </div>
    </Dialog>
  );
};

export const TierTableModal = ({ level, onClose }: { level?: Summary | null, onClose: () => void }) => {
  const copy = usePlayerCopy();
  return (
    <Dialog label={copy('Player Level', 'مستوى اللاعب')} onClose={onClose}>
      <div className="mt-2"><TierTable level={level} /></div>
      <div className="mt-4 flex px-4">
        <button type="button" onClick={onClose} className={`${sheetButton} bg-surface-2 text-ink`}>{copy('Close', 'إغلاق')}</button>
      </div>
    </Dialog>
  );
};

// --- How the two rates and the rating turn into points ---
export const MetricHelpModal = ({ type, onClose }: { type: 'REPLY' | 'ACCEPT' | 'RATING', onClose: () => void }) => {
  const copy = usePlayerCopy();
  const lowest = RATE_METRIC_TIERS[RATE_METRIC_TIERS.length - 1];
  const rateTiers = [
    ...RATE_METRIC_TIERS.map(tier => ({ label: `≥ ${Math.round(tier.min * 100)}%`, pts: tier.pts })),
    { label: `< ${Math.round(lowest.min * 100)}%`, pts: 0 },
  ];
  const configs = {
    REPLY: {
      title: copy('Reply Rate Rules (5min)', 'قواعد معدل الرد (5 دقائق)'),
      description: copy('Points earned based on your message response rate within 5 minutes this week.', 'النقاط المكتسبة بحسب معدل ردّك على الرسائل خلال 5 دقائق هذا الأسبوع.'),
      note: copy('A week with no incoming messages gives 0 pts.', 'الأسبوع الذي لا تصلك فيه رسائل يمنح 0 نقطة.', 'Hiç mesaj gelmeyen hafta 0 puan verir.'),
      tiers: rateTiers,
    },
    ACCEPT: {
      title: copy('Acceptance Rate Rules (5min)', 'قواعد معدل القبول (5 دقائق)'),
      description: copy('Points earned based on your order acceptance rate within 5 minutes this week.', 'النقاط المكتسبة بحسب معدل قبولك للطلبات خلال 5 دقائق هذا الأسبوع.'),
      note: copy('A week with no incoming orders gives 0 pts. An order the buyer cancels within 5 minutes, before you respond, is not counted.',
        'الأسبوع الذي لا تصلك فيه طلبات يمنح 0 نقطة. الطلب الذي يلغيه المشتري خلال 5 دقائق قبل ردّك لا يُحتسب.',
        'Hiç sipariş gelmeyen hafta 0 puan verir. Alıcının siz yanıtlamadan 5 dakika içinde iptal ettiği sipariş sayılmaz.'),
      tiers: rateTiers,
    },
    RATING: {
      title: copy('Weekly Rating Rules', 'قواعد التقييم الأسبوعي'),
      description: copy('Points earned based on your total stars received this week.', 'النقاط المكتسبة بحسب مجموع النجوم التي حصلت عليها هذا الأسبوع.'),
      note: null,
      tiers: RATING_STAR_TIERS.map(tier => ({ label: copy(`≥ ${tier.min} Stars`, `≥ ${tier.min} نجمة`), pts: tier.pts })),
    }
  };

  const config = configs[type];

  return (
    <Dialog label={config.title} onClose={onClose} layer="z-[110]" narrow>
      <p className="px-4 pt-1 text-[13px] leading-relaxed text-ink-2">{config.description}</p>
      <div className="mt-2">
        <KeyValues>
          {config.tiers.map((tier, i) => (
            <KeyValue key={`metric-tier-${i}`} label={<Ltr>{tier.label}</Ltr>} value={<Ltr>+{tier.pts} {pts(copy)}</Ltr>} valueClassName="font-bold text-brand-ink" />
          ))}
        </KeyValues>
      </div>
      {config.note && <p className="px-4 pt-2 text-[13px] leading-relaxed text-ink-2">{config.note}</p>}
      <div className="mt-3 flex px-4">
        <button type="button" onClick={onClose} className={`${sheetButton} bg-surface-2 text-ink`}>{copy('Got it', 'حسنًا')}</button>
      </div>
    </Dialog>
  );
};

function CurrentBenefits({ level }: { level: Summary }) {
  const copy = usePlayerCopy();
  return <>
    <GroupLabel>{copy('Current Benefits', 'المزايا الحالية')}{level.isRanked && <> <Ltr>({lv(copy)}{level.level})</Ltr></>}</GroupLabel>
    {level.isRanked
      ? <KeyValues><KeyValue label={copy('Exposure', 'الظهور')} value={<Exposure multiplier={level.exposure.multiplier} />} /></KeyValues>
      : <p className="px-4 text-[13px] leading-relaxed text-ink-2">{afterFirstSettlement(copy)}</p>}
  </>;
}

// --- My Level ---
export const CompanionLevelDashboard = ({ onBack, onNavigate }: { onBack: () => void, onNavigate: (view: View) => void }) => {
  const copy = usePlayerCopy();
  const { authToken } = useApp();
  const state = useCompanionLevel(authToken);
  const [showDecayModal, setShowDecayModal] = useState(false);
  const [showTierModal, setShowTierModal] = useState(false);
  const level = state.status === 'ready' ? state.level : null;
  const week = level?.currentWeek;
  const last = level?.isRanked ? level.latestBreakdown : null;
  const signed = (value: number) => <Ltr>{value > 0 ? '+' : value < 0 ? '-' : ''}{Math.abs(value)}</Ltr>;

  return (
    <motion.div className="min-h-screen bg-canvas pb-12">
      <AnimatePresence>
        {showDecayModal && (
          <DecayExplainerModal
            level={level}
            onClose={() => setShowDecayModal(false)}
            onGoToTasks={() => {
              setShowDecayModal(false);
              onNavigate('TASK_CENTER');
            }}
          />
        )}
        {showTierModal && <TierTableModal level={level} onClose={() => setShowTierModal(false)} />}
      </AnimatePresence>

      <PageHeader title={copy('My Level', 'مستواي')} onBack={onBack} sticky end={level
        ? <button type="button" onClick={() => onNavigate('TASK_CENTER')} aria-label={copy('Task Center', 'مركز المهام')} title={copy('Task Center', 'مركز المهام')}
          className="inline-grid min-h-11 min-w-11 place-items-center">
          <span className="grid size-9 place-items-center rounded-full bg-brand text-white"><Zap className="size-[18px]" aria-hidden="true" /></span>
        </button>
        : undefined} />

      <LevelNotice state={state} />
      {level && week && <>
        <div className="mx-4 mt-1 rounded-2xl bg-surface-1 px-4 pb-4 pt-1">
          <div className="flex items-center justify-between">
            <button type="button" className="-ms-2 min-h-11 px-2 text-[13px] font-semibold text-brand-ink"
              onClick={() => onNavigate('LEVEL_BENEFITS')}>{copy('Level Benefits', 'مزايا المستوى')}</button>
            <button type="button" aria-label={copy('Level tiers', 'جدول المستويات')} title={copy('Level tiers', 'جدول المستويات')} onClick={() => setShowTierModal(true)}
              className="-me-3 inline-grid size-11 place-items-center text-ink-3 hover:text-white">
              <HelpCircle className="size-[18px]" aria-hidden="true" />
            </button>
          </div>

          {level.isRanked ? <>
            <div className="pb-2.5 text-center">
              <Trophy className="mx-auto size-6 text-ink-2" strokeWidth={1.8} aria-hidden="true" />
              <p className="text-[44px] font-extrabold leading-tight tracking-tight"><Ltr>{lv(copy)}{level.level}</Ltr></p>
              <h2 className="font-semibold">
                {copy('{level} Companion', 'مرافق {level}', undefined, { level: copy(level.levelName, COMPANION_LEVEL_TIERS[level.level - 1].nameAr) })}
              </h2>
            </div>
            <ProgressBar percent={level.nextLevel ? (level.score / level.nextLevel.minScore) * 100 : 100} />
            <div className="mt-1.5 flex justify-between gap-3 text-xs text-ink-2">
              <span><Ltr>{level.score}</Ltr> {pts(copy)}</span>
              {level.nextLevel
                ? <span>{level.nextLevel.pointsRemaining} {copy('pts to LV.', 'نقطة للوصول إلى LV.')}{level.nextLevel.level}</span>
                : <span>{copy('Max level reached', 'بلغت أعلى مستوى', 'En yüksek seviyeye ulaşıldı')}</span>}
            </div>
          </> : (
            <div className="pb-3 text-center">
              <Trophy className="mx-auto size-6 text-ink-2" strokeWidth={1.8} aria-hidden="true" />
              <h2 className="mt-1.5 font-semibold">{copy('Companion Level', 'مستوى المرافق')}</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{afterFirstSettlement(copy)}</p>
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-1">
            <button type="button" onClick={() => setShowDecayModal(true)}
              className="-ms-2 inline-flex min-h-11 items-center gap-1 px-2 text-start text-[13px] text-ink-2 hover:text-white">
              {copy('Estimated Next Week', 'تقدير الأسبوع القادم')}<Info className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
            <b className={`shrink-0 ${week.estimate.dropLevelRisk ? 'text-red-400' : 'text-ink'}`}><Ltr>{week.estimate.projectedScore}</Ltr> {pts(copy)}</b>
          </div>
        </div>

        <CurrentBenefits level={level} />

        <GroupLabel>{copy('This Week So Far', 'هذا الأسبوع حتى الآن', 'Bu Hafta Şimdiye Kadar')}</GroupLabel>
        <KeyValues>
          <KeyValue label={copy('Activity Points', 'نقاط النشاط')} value={<><Ltr>+{week.earned.activity}</Ltr> <span className="text-ink-3">/ <Ltr>{week.earned.activityCap}</Ltr></span></>} valueClassName="text-green-400" />
          <KeyValue label={copy('Service Points', 'نقاط الخدمة')} value={<Ltr>+{week.earned.service}</Ltr>} valueClassName="text-green-400" />
        </KeyValues>

        <GroupLabel>{copy('Last Settlement', 'آخر تسوية', 'Son Hesaplama')}</GroupLabel>
        {last ? (
          <KeyValues>
            <KeyValue label={copy('Activity Points', 'نقاط النشاط')} value={<Ltr>+{last.activity}</Ltr>} valueClassName="text-green-400" />
            <KeyValue label={copy('Service Points', 'نقاط الخدمة')} value={<Ltr>+{last.service}</Ltr>} valueClassName="text-green-400" />
            <KeyValue label={copy('Weekly Decay', 'التناقص الأسبوعي')} value={<Ltr>-{last.decay}</Ltr>} valueClassName="text-red-400" />
            <KeyValue label={copy('Penalties', 'العقوبات')} value={<Ltr>-{last.penalty}</Ltr>} valueClassName="text-amber-400" />
            <KeyValue label={copy('Score change', 'تغيّر النقاط', 'Puan değişimi')} value={signed(last.scoreDelta)} valueClassName="font-bold text-ink" />
          </KeyValues>
        ) : <p className="px-4 text-[13px] leading-relaxed text-ink-2">{afterFirstSettlement(copy)}</p>}
      </>}
    </motion.div>
  );
};

/** One line under each task: how it scores, in the same words as the settlement rules. */
function taskRule(copy: PlayerCopy, id: TaskId): string {
  switch (id) {
    case 'login': return copy('+3 pts a day, 5 days a week at most', '+3 نقاط في اليوم، 5 أيام في الأسبوع كحد أقصى', 'Günde +3 puan, haftada en fazla 5 gün');
    case 'post': return copy('+5 pts for a day with a post. One post counts per day, 3 days a week at most',
      '+5 نقاط لليوم الذي تنشر فيه. يُحتسب منشور واحد في اليوم، و3 أيام في الأسبوع كحد أقصى',
      'Gönderi paylaşılan gün için +5 puan. Günde bir gönderi sayılır, haftada en fazla 3 gün');
    case 'greet': return copy('+5 pts for each new user who replies to your greeting, 10 users at most',
      '+5 نقاط لكل مستخدم جديد يرد على تحيتك، 10 مستخدمين كحد أقصى',
      'Selamınıza yanıt veren her yeni kullanıcı için +5 puan, en fazla 10 kullanıcı');
    case 'reply': return copy('90% or more gives 35 pts. No incoming messages gives 0 pts',
      '90% أو أكثر يمنح 35 نقطة. عدم وصول رسائل يمنح 0 نقطة', '%90 ve üzeri 35 puan verir. Hiç mesaj gelmezse 0 puan');
    case 'accept': return copy('90% or more gives 35 pts. No incoming orders gives 0 pts',
      '90% أو أكثر يمنح 35 نقطة. عدم وصول طلبات يمنح 0 نقطة', '%90 ve üzeri 35 puan verir. Hiç sipariş gelmezse 0 puan');
    case 'new_users': return copy('+10 pts for each new buyer, 10 at most. The week of a buyer\'s first order counts here only',
      '+10 نقاط لكل مشترٍ جديد، 10 كحد أقصى. أسبوع الطلب الأول للمشتري يُحتسب هنا فقط',
      'Her yeni alıcı için +10 puan, en fazla 10. Alıcının ilk sipariş haftası yalnızca burada sayılır');
    case 'repeat_users': return copy('+5 pts for each returning buyer, once a week each, 20 at most',
      '+5 نقاط لكل مشترٍ عائد، مرة واحدة في الأسبوع لكل منهم، 20 كحد أقصى',
      'Geri dönen her alıcı için +5 puan, haftada bir kez, en fazla 20');
    case 'rating': return copy('150 stars or more gives 50 pts', '150 نجمة أو أكثر تمنح 50 نقطة', '150 yıldız ve üzeri 50 puan verir');
    case 'revenue': return copy('+1 pt for every 20 diamonds from completed orders. Gifts do not count',
      '+1 نقطة لكل 20 ماسة من الطلبات المكتملة. الهدايا لا تُحتسب',
      'Tamamlanan siparişlerden her 20 elmas için +1 puan. Hediyeler sayılmaz');
  }
}

// --- Task Center ---
export const TaskCenter = ({ onBack, onNavigate }: { onBack: () => void, onNavigate: (view: View) => void }) => {
  const copy = usePlayerCopy();
  const { authToken } = useApp();
  const state = useCompanionLevel(authToken);
  const [activeTab, setActiveTab] = useState<'ACTIVITY' | 'SERVICE'>('ACTIVITY');
  const [helpType, setHelpType] = useState<'REPLY' | 'ACCEPT' | 'RATING' | null>(null);
  const tasks = state.status === 'ready' ? state.tasks : null;
  const currentTasks: CompanionTaskProgressItem[] = tasks ? (activeTab === 'ACTIVITY' ? tasks.activityTasks : tasks.serviceTasks) : [];
  const help = { reply: 'REPLY', accept: 'ACCEPT', rating: 'RATING' } as const;

  const getRateColor = (rate: number) => {
    if (rate >= 0.9) return 'text-green-400';
    if (rate >= 0.75) return 'text-yellow-400';
    if (rate >= 0.6) return 'text-orange-400';
    return 'text-red-400';
  };
  const percent = (value: number) => <Ltr><LocalizedNumber value={value} options={{ minimumFractionDigits: 0, maximumFractionDigits: 0 }} />%</Ltr>;

  return (
    <motion.div className="min-h-screen bg-canvas pb-20">
      <AnimatePresence>
        {helpType && <MetricHelpModal type={helpType} onClose={() => setHelpType(null)} />}
      </AnimatePresence>

      <div className="sticky top-0 z-50 bg-canvas/95 backdrop-blur-md">
        <PageHeader title={copy('Task Center', 'مركز المهام')} onBack={onBack} />
        {tasks && <>
          <div className="flex items-end justify-between gap-3 px-4 pb-3 pt-1">
            <div className="min-w-0">
              <p className="text-[13px] text-ink-2">{copy('This Week Progress', 'تقدم هذا الأسبوع')}</p>
              <p><b className="text-2xl"><LocalizedNumber value={activeTab === 'ACTIVITY' ? tasks.activityEarned : tasks.serviceEarned} /></b> <span className="text-ink-2">{copy('Points earned', 'نقطة مكتسبة')}</span></p>
            </div>
            {activeTab === 'ACTIVITY' && (
              <div className="shrink-0 text-end">
                <p className="text-xs text-ink-2">{copy('Cap Remaining', 'المتبقي من الحد')}</p>
                <b><LocalizedNumber value={tasks.activityCapRemaining} /> <span className="font-normal text-ink-3">/ <LocalizedNumber value={ACTIVITY_WEEKLY_CAP_PTS} /></span> {pts(copy)}</b>
              </div>
            )}
          </div>
          <EqualTabs label={copy('Task Center', 'مركز المهام')} selected={activeTab} onSelect={setActiveTab} options={[
            { id: 'ACTIVITY', label: copy('Activity Tasks', 'مهام النشاط') },
            { id: 'SERVICE', label: copy('Service Tasks', 'مهام الخدمة') },
          ]} />
        </>}
      </div>

      <LevelNotice state={state} />
      <div>
        {currentTasks.map(task => {
          const name = copy(task.name, task.nameAr);
          const helpKey = help[task.id as keyof typeof help];
          const unit = copy(task.unit, task.unitAr);
          const isRate = task.unit === '%';
          const done = task.status === 'COMPLETED';
          return (
            <div key={task.id} data-task={task.id} className="border-b border-line px-4 py-3">
              <div className="flex justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center">
                    <h3 className="min-w-0 text-[15px] font-semibold text-ink">{name}</h3>
                    {helpKey && (
                      <button type="button" aria-label={copy('{task} rules', 'قواعد {task}', '{task} kuralları', { task: name })} onClick={() => setHelpType(helpKey)}
                        className="-my-3 -ms-2 inline-grid size-11 shrink-0 place-items-center text-ink-3 hover:text-brand-ink">
                        <HelpCircle className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p className="text-[13px] leading-snug text-ink-2">{taskRule(copy, task.id)}</p>
                </div>
                <div className="shrink-0 text-end">
                  <b className="text-brand-ink"><Ltr>+<LocalizedNumber value={task.earnedPts} /></Ltr> {pts(copy)}</b>
                  <p className="text-xs text-ink-3">
                    {task.capPts === null ? copy('earned', 'مكتسبة')
                      : copy('of {cap}', 'من {cap}', '/ {cap}', { cap: task.capPts })}
                  </p>
                </div>
              </div>

              <div className="mt-2 flex justify-between gap-3 text-xs text-ink-2">
                <span data-progress>
                  {isRate
                    ? task.rate == null
                      ? task.id === 'reply'
                        ? copy('No incoming messages this week', 'لا رسائل واردة هذا الأسبوع', 'Bu hafta gelen mesaj yok')
                        : copy('No incoming orders this week', 'لا طلبات واردة هذا الأسبوع', 'Bu hafta gelen sipariş yok')
                      : <><span className={getRateColor(task.rate)}>{percent(task.rate * 100)}</span> / {percent(task.targetValue ?? 0)}</>
                    : task.targetValue === null
                      ? <><LocalizedNumber value={task.currentValue} /> {unit}</>
                      : <><Ltr><LocalizedNumber value={task.currentValue} /> / <LocalizedNumber value={task.targetValue} /></Ltr> {unit}</>}
                </span>
                <span className={done ? 'text-green-400' : ''}>
                  {done ? copy('Completed', 'مكتمل') : copy('In progress', 'قيد التنفيذ', 'Devam ediyor')}
                </span>
              </div>
              {task.targetValue !== null && (
                <ProgressBar className="mt-1.5" percent={(task.currentValue / task.targetValue) * 100} done={done} />
              )}

              {task.id === 'greet' && !done && (
                <button type="button" onClick={() => onNavigate('NEW_USERS')} className="-mb-2 mt-1 min-h-11 text-start text-[13px] font-semibold text-brand-ink">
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

// --- Level Benefits ---
export const LevelBenefits = ({ onBack }: { onBack: () => void }) => {
  const copy = usePlayerCopy();
  const { authToken } = useApp();
  const state = useCompanionLevel(authToken);
  const level = state.status === 'ready' ? state.level : null;
  const next = level?.isRanked ? level.nextLevel : null;
  const nextTier = next && level?.tiers.find(tier => tier.level === next.level);

  return (
    <motion.div className="min-h-screen bg-canvas pb-20">
      <PageHeader title={copy('Level Benefits', 'مزايا المستوى')} onBack={onBack} sticky />
      <LevelNotice state={state} />
      {level && <>
        <CurrentBenefits level={level} />

        <GroupLabel>{copy('Unlock Next Level', 'افتح المستوى التالي')}</GroupLabel>
        {!level.isRanked ? (
          <p className="px-4 text-[13px] leading-relaxed text-ink-2">{afterFirstSettlement(copy)}</p>
        ) : next && nextTier ? <>
          <FlatRow
            leading={<Lock className="size-6 shrink-0 text-ink-3" strokeWidth={1.8} aria-hidden="true" />}
            title={<><Ltr>{lv(copy)}{next.level}</Ltr> {copy(nextTier.name, nextTier.nameAr)}</>}
            description={<>{next.pointsRemaining} {copy('pts to unlock', 'نقطة للفتح')}</>} />
          <KeyValues>
            <KeyValue label={copy('Exposure', 'الظهور')} value={<Exposure multiplier={nextTier.exposureMultiplier} />} />
          </KeyValues>
        </> : (
          <FlatRow
            leading={<Trophy className="size-6 shrink-0 text-gold" strokeWidth={1.8} aria-hidden="true" />}
            title={copy("You've reached the top!", 'لقد بلغت القمة!')}
            description={copy('Maintain your score to keep these benefits.', 'حافظ على نقاطك للاحتفاظ بهذه المزايا.')} />
        )}

        <GroupLabel>{copy('Tier Comparison', 'مقارنة المستويات')}</GroupLabel>
        <TierTable level={level} />
      </>}
    </motion.div>
  );
};
