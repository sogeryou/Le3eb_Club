import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { useSourceCopy } from '../i18n/sourceCopy';
import { motion, AnimatePresence } from 'motion/react';

export const DatePickerModal = ({
  isOpen,
  onClose,
  value,
  onChange,
  title,
  mode = 'PAST',
  language = 'English'
}: {
  isOpen: boolean,
  onClose: () => void,
  value: string,
  onChange: (date: string) => void,
  title: string,
  mode?: 'PAST' | 'BIRTHDAY',
  language?: 'English' | 'Arabic'
}) => {
  const parts = (value || new Date().toISOString().split('T')[0]).split('-');
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];

  const now = new Date();
  const currentYear = now.getFullYear();
  const eighteenYearsAgoYear = currentYear - 18;

  const handleConfirm = () => {
    onClose();
  };

  const t_local = useSourceCopy();
  const { locale: displayLocale } = useI18n();

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[1000]"
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed bottom-0 left-0 right-0 bg-[#1a102d] border-t border-white/10 rounded-t-[40px] z-[1001] h-[60vh] flex flex-col pt-2 shadow-2xl"
            dir={language === 'Arabic' ? 'rtl' : 'ltr'}
          >
            <div className="w-12 h-1.5 bg-white/10 rounded-full mx-auto mb-4" />

            <div className="px-8 flex items-center justify-between mb-2">
              <button onClick={onClose} className="text-gray-500 font-bold text-sm transition-colors hover:text-white">{t_local('Cancel', 'إلغاء')}</button>
              <h3 className="text-white font-black uppercase tracking-widest text-sm">{title}</h3>
              <div className="w-10" />
            </div>

            <div className="flex-1 overflow-hidden relative px-8 py-4 flex gap-2">
              <div className="absolute top-1/2 left-8 right-8 h-14 -translate-y-1/2 pointer-events-none bg-white/5 border-y border-white/10 rounded-2xl" />

              {/* Year */}
              <div className="flex-1 h-full overflow-y-auto no-scrollbar snap-y snap-mandatory py-24 text-center">
                {Array.from({ length: 100 }, (_, i) => {
                  const y = (mode === 'BIRTHDAY' ? eighteenYearsAgoYear - i : currentYear - i).toString();
                  const isSelected = year === y;
                  return (
                    <div
                      key={`y-${y}`}
                      onClick={() => {
                        const newDate = `${y}-${month}-${day}`;
                        if (mode !== 'BIRTHDAY' && new Date(newDate) > now) {
                          onChange(now.toISOString().split('T')[0]);
                        } else {
                          onChange(newDate);
                        }
                      }}
                      className={`h-14 flex items-center justify-center snap-center transition-all duration-300 cursor-pointer ${
                        isSelected ? 'text-white text-xl font-black' : 'text-gray-600 text-sm font-bold'
                      }`}
                    >
                      {y}
                    </div>
                  );
                })}
              </div>

              {/* Month */}
              <div className="flex-1 h-full overflow-y-auto no-scrollbar snap-y snap-mandatory py-24 text-center">
                {Array.from({ length: 12 }, (_, i) => {
                  const m = (i + 1).toString().padStart(2, '0');
                  const isSelected = month === m;
                  return (
                    <div
                      key={`m-${m}`}
                      onClick={() => {
                        const newDate = `${year}-${m}-${day}`;
                        if (mode !== 'BIRTHDAY' && new Date(newDate) > now) {
                          onChange(now.toISOString().split('T')[0]);
                        } else {
                          onChange(newDate);
                        }
                      }}
                      className={`h-14 flex items-center justify-center snap-center transition-all duration-300 cursor-pointer ${
                        isSelected ? 'text-white text-xl font-black' : 'text-gray-600 text-sm font-bold'
                      }`}
                    >
                      {new Date(2000, i).toLocaleString(displayLocale === 'ar' ? 'ar-SA' : intlLocale(displayLocale), { month: 'short', calendar: 'gregory' })}
                    </div>
                  );
                })}
              </div>

              {/* Day */}
              <div className="flex-1 h-full overflow-y-auto no-scrollbar snap-y snap-mandatory py-24 text-center">
                {Array.from({ length: 31 }, (_, i) => {
                  const d = (i + 1).toString().padStart(2, '0');
                  const isSelected = day === d;
                  return (
                    <div
                      key={`d-${d}`}
                      onClick={() => {
                        const newDate = `${year}-${month}-${d}`;
                        if (mode !== 'BIRTHDAY' && new Date(newDate) > now) {
                          onChange(now.toISOString().split('T')[0]);
                        } else {
                          onChange(newDate);
                        }
                      }}
                      className={`h-14 flex items-center justify-center snap-center transition-all duration-300 cursor-pointer ${
                        isSelected ? 'text-white text-xl font-black' : 'text-gray-600 text-sm font-bold'
                      }`}
                    >
                      {d}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-8 pb-10 pt-4">
              <button
                onClick={handleConfirm}
                className="w-full py-4 bg-purple-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-[0_0_20px_rgba(168,85,247,0.3)] active:scale-95 transition-all"
              >
                {t_local('Confirm', 'تأكيد')}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
