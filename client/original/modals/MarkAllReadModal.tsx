



















import { useSourceCopy } from '../../i18n/sourceCopy';
import { SourceLabel } from '../SourceLabel';








import React from 'react';
import { CheckCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function MarkAllReadModal() {
  const localizeStatic = useSourceCopy();
  const {
    unavailable,
    notificationTab,
    markSystemNotificationsRead,
    socialMarkAllRead,
    isMarkReadConfirmOpen,
    setIsMarkReadConfirmOpen,
  } = usePresentation();
  return (
          <AnimatePresence>
            {isMarkReadConfirmOpen && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsMarkReadConfirmOpen(false)}
                  className="absolute inset-0 bg-scrim"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 20 }}
                  className="w-full max-w-sm raised border border-line rounded-[32px] p-8 space-y-6 relative z-10"
                >
                  <div className="flex flex-col items-center text-center space-y-4">
                    <div className="w-16 h-16 bg-brand-soft rounded-full flex items-center justify-center">
                      <CheckCheck className="w-8 h-8 text-brand-ink" />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-xl font-bold text-ink text-center">{localizeStatic("Mark all as read?", "تحديد كل الإشعارات كمقروءة؟")}</h3>
                      <p className="text-sm text-ink-2 leading-relaxed px-4 text-center">
                        {localizeStatic("All notifications in this category will be marked as read.", "سيتم تحديد كل إشعارات هذه الفئة كمقروءة.")}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setIsMarkReadConfirmOpen(false)}
                      className="flex-1 px-4 py-4 bg-surface-1 hover:bg-surface-2 text-ink rounded-2xl font-black text-xs transition-all active:scale-95"
                    ><SourceLabel text="Cancel" /></button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (notificationTab === 'SYSTEM') {
                          try {
                            await markSystemNotificationsRead();
                          } finally {
                            setIsMarkReadConfirmOpen(false);
                          }
                          return;
                        }
                        if (notificationTab === 'SOCIAL') {
                          try {
                            await socialMarkAllRead.current?.();
                          } finally {
                            setIsMarkReadConfirmOpen(false);
                          }
                          return;
                        }
                        setIsMarkReadConfirmOpen(false);
                        unavailable();
                      }}
                      className="flex-1 px-4 py-4 bg-brand hover:bg-brand/90 text-white rounded-2xl font-black text-xs transition-all active:scale-95"
                    ><SourceLabel text="Confirm" /></button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
  );
}
