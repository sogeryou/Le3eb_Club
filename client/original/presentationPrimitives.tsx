import { useBackLabel } from './backLabel';
import { SourceLabel } from './SourceLabel';
import React from 'react';
import { ArrowLeft, HelpCircle } from 'lucide-react';
import { motion } from 'motion/react';

export const GlassCard = ({ children, className = "", ...props }: { children: React.ReactNode, className?: string, [key: string]: any }) => (
  <div className={`bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden ${className}`} {...props}>
    {children}
  </div>
);

export const ScoreMetricCard = ({ icon: Icon, label, value, color, className = "", onHelp }: { icon: any, label: string, value: string, color: string, className?: string, onHelp: () => void }) => (
  <GlassCard className={`p-4 space-y-2 relative group ${className}`}>
    <div className="flex items-center justify-between">
      <div className={`w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center ${color}`}>
        <Icon className="w-4 h-4" />
      </div>
      <button onClick={onHelp} className="text-gray-600 hover:text-white transition-colors">
        <HelpCircle className="w-3 h-3" />
      </button>
    </div>
    <div className="space-y-0.5">
      <p className="text-[8px] font-black text-gray-500 uppercase tracking-widest">{label}</p>
      <p className="text-xs font-black text-white">{value}</p>
    </div>
  </GlassCard>
);

export const RuleItem = ({ label, desc }: { label: string, desc: string }) => (
  <div className="space-y-1">
    <p className="text-xs font-bold text-white">{label}</p>
    <p className="text-[10px] text-gray-500 font-medium">{desc}</p>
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

export const CoinIcon = ({ className = "w-3 h-3", textClassName = "text-[8px]" }: { className?: string, textClassName?: string }) => (
  <span className={`${className} rounded-full bg-yellow-500 inline-flex items-center justify-center shrink-0`}>
    <span className={`${textClassName} text-black font-black leading-none`}>C</span>
  </span>
);

export function ProfileLoadState({ failed, retry }: { failed: boolean; retry: () => void }) {
  return failed ? <p role="alert" className="px-4 py-8 text-sm">
    <SourceLabel text={"Could not load your profile."} />{' '}
    <button type="button" className="min-h-11 px-2 text-purple-300 underline" onClick={retry}><SourceLabel text={"Retry"} /></button>
  </p> : <p role="status" className="px-4 py-8 text-sm text-gray-400"><SourceLabel text={"Loading profile…"} /></p>;
}

export const SettingsSubPage: React.FC<{
  title: string;
  onBack: () => void;
  children: React.ReactNode;
  rightElement?: React.ReactNode;
  stickyHeader?: boolean;
}> = ({ title, onBack, children, rightElement, stickyHeader }) => (
  <div className="min-h-screen pb-20 bg-[#0f071a]">
    <div className={`${stickyHeader ? 'sticky top-0 z-[60] bg-[#0f071a]/80 backdrop-blur-md border-b border-white/5' : ''} p-6 pb-4`}>
      <div className="flex items-center justify-between relative">
        <button aria-label={useBackLabel()} onClick={onBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10 relative z-10 transition-all active:scale-95">
          <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
        </button>
        <h1 className="text-xl font-bold absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{title}</h1>
        <div className="relative z-10 flex items-center justify-end">
          {rightElement || <div className="w-10" />}
        </div>
      </div>
    </div>
    <div className="p-6 pt-0 space-y-6">
      {children}
    </div>
  </div>
);

export const NavButton = ({ icon: Icon, active, onClick, label }: { icon: any, active?: boolean, onClick?: () => void, label?: string }) => (
  <button
    aria-label={label}
    title={label}
    onClick={onClick}
    className={`grid min-h-12 w-full place-items-center transition-colors ${
      active
        ? 'text-purple-400'
        : 'text-gray-500 hover:text-purple-400'
    }`}
  >
    <div className={`p-2 rounded-full ${active ? 'scale-105 bg-purple-600/10' : ''}`}>
      <Icon className="w-5 h-5" fill={active ? "currentColor" : "none"} />
    </div>
  </button>
);
