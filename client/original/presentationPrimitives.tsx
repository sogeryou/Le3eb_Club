import { PageHeader } from '../components/PageHeader';
import { SourceLabel } from './SourceLabel';
import React from 'react';
import { HelpCircle } from 'lucide-react';
import { motion } from 'motion/react';

export const GlassCard = ({ children, className = "", ...props }: { children: React.ReactNode, className?: string, [key: string]: any }) => (
  <div className={`bg-surface-1 backdrop-blur-xl border border-line rounded-2xl overflow-hidden ${className}`} {...props}>
    {children}
  </div>
);

export const ScoreMetricCard = ({ icon: Icon, label, value, color, className = "", onHelp }: { icon: any, label: string, value: string, color: string, className?: string, onHelp: () => void }) => (
  <GlassCard className={`p-4 space-y-2 relative group ${className}`}>
    <div className="flex items-center justify-between">
      <div className={`w-8 h-8 rounded-lg bg-surface-1 flex items-center justify-center ${color}`}>
        <Icon className="w-4 h-4" />
      </div>
      <button onClick={onHelp} className="text-ink-3 hover:text-white transition-colors">
        <HelpCircle className="w-3 h-3" />
      </button>
    </div>
    <div className="space-y-0.5">
      <p className="text-[8px] font-black text-ink-2">{label}</p>
      <p className="text-xs font-black text-ink">{value}</p>
    </div>
  </GlassCard>
);

export const RuleItem = ({ label, desc }: { label: string, desc: string }) => (
  <div className="space-y-1">
    <p className="text-xs font-bold text-ink">{label}</p>
    <p className="text-[10px] text-ink-2 font-medium">{desc}</p>
  </div>
);

export const WaveAnimation = ({ color = "bg-black" }: { color?: string }) => (
  <div className="flex items-center gap-[1px] h-2.5">
    {[1, 2, 3, 4, 5].map((i) => (
      <motion.div
        key={`wave-${i}`}
        animate={{
          height: [2, 7, 2],
        }}
        transition={{
          duration: 0.6,
          repeat: Infinity,
          delay: i * 0.1,
          ease: "easeInOut"
        }}
        className={`w-[1.2px] ${color} rounded-full shadow-[0_0_4px_rgba(255,255,255,0.3)]`}
      />
    ))}
  </div>
);

export { CoinIcon } from '../components/ui/CoinIcon';

export function ProfileLoadState({ failed, retry, message }: { failed: boolean; retry: () => void; message?: string }) {
  return failed ? <p role="alert" className="px-4 py-8 text-sm">
    {message ?? <SourceLabel text={"Could not load your profile."} />}{' '}
    <button type="button" className="min-h-11 px-2 text-brand-ink underline" onClick={retry}><SourceLabel text={"Retry"} /></button>
  </p> : <p role="status" className="px-4 py-8 text-sm text-ink-2"><SourceLabel text={"Loading profile…"} /></p>;
}

export const SettingsSubPage: React.FC<{
  title: string;
  onBack: () => void;
  children: React.ReactNode;
  rightElement?: React.ReactNode;
  stickyHeader?: boolean;
  /** Flat pages: the content runs edge to edge and sets its own 16px gutters (rows, separators). */
  flush?: boolean;
}> = ({ title, onBack, children, rightElement, stickyHeader, flush }) => (
  <div className={`${flush ? 'min-h-[calc(100dvh-5rem)] pb-5' : 'min-h-screen pb-20'} bg-canvas`}>
    <div className={stickyHeader ? `sticky top-0 z-[60] bg-canvas/80 backdrop-blur-md ${flush ? '' : 'border-b border-line'}` : ''}>
      <PageHeader title={title} onBack={onBack} end={rightElement} />
    </div>
    <div className={flush ? '' : 'p-6 pt-2 space-y-6'}>
      {children}
    </div>
  </div>
);

/** A list of flat rows separated by hairlines that start at the 16px gutter and run to the end edge. */
export const FlatRows = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <ul className={`divide-y divide-line [&>li]:ms-4 [&>li>*]:-ms-4 [&>li>*]:w-[calc(100%+1rem)] ${className}`}>
    {children}
  </ul>
);

/** Shared geometry of one flat row (54px tall, 16px gutters); use on the element inside each FlatRows <li>. */
export const flatRowClass = 'flex min-h-[54px] items-center gap-3 px-4 py-2.5 text-start';

/** The four tab glyphs, drawn as in prototype v4: 24px, 1.8 stroke, solid when selected (the globe stays outlined). */
const TAB_ICONS = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
} as const;

/** One bottom-navigation tab: icon only, a grey pill behind the selected one (prototype #tabbar). */
export const NavButton = ({ icon, active, onClick, label }: { icon: keyof typeof TAB_ICONS, active?: boolean, onClick?: () => void, label?: string }) => (
  <button
    aria-label={label}
    title={label}
    onClick={onClick}
    className={`grid h-[60px] w-full place-items-center transition-colors ${active ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}
  >
    <span className={`grid h-9 w-[52px] place-items-center rounded-full transition-colors ${active ? 'bg-surface-2' : ''}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill={active && icon !== 'globe' ? 'currentColor' : 'none'}
        stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{TAB_ICONS[icon]}</svg>
    </span>
  </button>
);
