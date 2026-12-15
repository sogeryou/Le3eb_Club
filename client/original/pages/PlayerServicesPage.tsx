import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { useI18n } from '../../i18n/I18nProvider';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { createEmptyApplicationDraft } from '../../app/useAppState';
import { ResilientImage } from '../../components/ResilientImage';
import { PageHeader } from '../../components/PageHeader';
import { HeaderIconButton, OptionSheet } from '../../components/ui/FlatRows';
import { Play, Plus, SlidersHorizontal, Settings, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { CoinIcon, WaveAnimation } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';
import { usePlayerCopy } from '../playerCenterCopy';

const dialogButton = 'h-12 flex-1 rounded-[14px] px-3 text-[15px] font-bold transition-transform active:scale-[0.97]';

export function PlayerServicesPage() {
  const { locale: displayLocale } = useI18n();
  const copy = usePlayerCopy();
  const {
    setPlayerApplicationStep,
    setPlayerApplicationData,
    navigateTo,
    handleBack,
    playerServices,
    unavailable,
    serviceSort,
    setServiceSort,
    showServiceSortMenu,
    setShowServiceSortMenu,
    serviceToToggle,
    setServiceToToggle,
    serviceToDelete,
    setServiceToDelete,
    playingServiceId,
    setPlayingServiceId,
    setIsEditingService,
  } = usePresentation();

  const sortedServices = [...playerServices].sort((a, b) => {
    if (serviceSort === 'NAME_ASC') return a.name.localeCompare(b.name);
    if (serviceSort === 'NAME_DESC') return b.name.localeCompare(a.name);
    // orders is '—' until the public profile loads.
    if (serviceSort === 'ORDERS_DESC') return (Number(b.orders) || 0) - (Number(a.orders) || 0);
    if (serviceSort === 'ORDERS_ASC') return (Number(a.orders) || 0) - (Number(b.orders) || 0);
    return 0;
  });
  const grouped = sortedServices.reduce((acc, s) => {
    if (!acc[s.name]) acc[s.name] = [];
    acc[s.name].push(s);
    return acc;
  }, {} as Record<string, typeof playerServices>);
  const sortOptions = [
    { id: 'NAME_ASC', label: copy('Name (A-Z)', 'الاسم (أ-ي)') },
    { id: 'NAME_DESC', label: copy('Name (Z-A)', 'الاسم (ي-أ)') },
    { id: 'ORDERS_DESC', label: copy('Orders (High-Low)', 'الطلبات (الأكثر أولًا)') },
    { id: 'ORDERS_ASC', label: copy('Orders (Low-High)', 'الطلبات (الأقل أولًا)') },
  ] as const;
  const sortLabel = copy('Sort By', 'الترتيب حسب');

  return (
            <motion.div
              key="player_services"
              className="min-h-screen bg-[#0f071a] pb-28"
            >
              <PageHeader title={copy('Game Services', 'خدمات الألعاب')} onBack={handleBack} sticky end={
                <HeaderIconButton label={sortLabel} active={showServiceSortMenu} onClick={() => setShowServiceSortMenu(!showServiceSortMenu)}>
                  <SlidersHorizontal className="size-[18px]" aria-hidden="true" />
                </HeaderIconButton>
              } />

              {Object.entries(grouped).map(([gameName, services]) => (
                <section key={gameName}>
                  <h2 className="flex items-center gap-2 px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-white">
                    <i aria-hidden="true" className="h-3.5 w-[3px] rounded-sm bg-purple-500" /><bdi>{gameName}</bdi>
                  </h2>
                  {services.map(service => {
                    const listed = service.status === 'ONLINE';
                    const playing = playingServiceId === service.id;
                    return (
                      <div key={service.id} className="flex min-h-[54px] items-center gap-2 px-4 py-2.5">
                        {/* Cover; tapping it plays the voice preview. */}
                        <button type="button" aria-label={copy('Voice preview', 'معاينة الصوت', 'Ses önizlemesi')} aria-pressed={playing}
                          onClick={() => setPlayingServiceId(playing ? null : service.id)}
                          className="relative grid h-[58px] w-11 shrink-0 place-items-center overflow-hidden rounded-[14px] text-white transition-transform active:scale-95">
                          <ResilientImage src={service.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" referrerPolicy="no-referrer" />
                          <span aria-hidden="true" className="absolute inset-0 bg-black/20" />
                          <span className="relative">{playing ? <WaveAnimation color="bg-white" /> : <Play className="size-[18px] fill-current" aria-hidden="true" />}</span>
                        </button>

                        <div className="ms-1 min-w-0 flex-1">
                          <h3 className="truncate text-[15px] font-semibold text-white"><bdi>{service.name}</bdi></h3>
                          <p className="flex items-center gap-1 truncate text-[13.5px] text-gray-400">
                            <CoinIcon className="size-3.5" />
                            <span className="truncate"><LocalizedNumber value={service.price} /> / {localizeServiceUnit(service.unit === 'hr' ? 'hour' : service.unit, displayLocale)}</span>
                          </p>
                        </div>

                        {/* The switch keeps its size; the button around it is the 44px touch target. */}
                        <button type="button" role="switch" aria-checked={listed} aria-label={copy('Listed', 'معروضة', 'Yayında')}
                          onClick={() => setServiceToToggle(service)}
                          className="inline-flex min-h-11 shrink-0 items-center">
                          <span className={`relative block h-[30px] w-[50px] rounded-full transition-colors ${listed ? 'bg-purple-500' : 'bg-white/15'}`}>
                            <span className={`absolute start-[3px] top-[3px] size-6 rounded-full bg-white shadow transition-transform ${listed ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
                          </span>
                        </button>
                        <button type="button" aria-label={copy('Service settings', 'إعدادات الخدمة', 'Hizmet ayarları')} onClick={unavailable}
                          className="inline-grid size-11 shrink-0 place-items-center rounded-full text-white hover:bg-white/10">
                          <Settings className="size-[18px]" aria-hidden="true" />
                        </button>
                        <button type="button" aria-label={copy('Delete Service', 'حذف الخدمة')} onClick={() => setServiceToDelete(service)}
                          className="inline-grid size-11 shrink-0 place-items-center rounded-full text-red-400 hover:bg-white/10">
                          <X className="size-[18px]" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </section>
              ))}

              {/* Bottom bar */}
              <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-[#0f071a] px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-2.5">
                <button type="button"
                  onClick={() => {
                    setIsEditingService(false);
                    setPlayerApplicationStep(1);
                    // Start from the full empty draft: the old literal dropped serviceName, price,
                    // unit and promotion, leaving them undefined.
                    setPlayerApplicationData({ ...createEmptyApplicationDraft(), services: [] });
                    navigateTo('APPLY_PLAYER');
                  }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-purple-600 font-bold text-white transition-transform hover:bg-purple-500 active:scale-[0.97]"
                >
                  <Plus className="size-[18px]" aria-hidden="true" />
                  <span>{copy('Add New Service', 'إضافة خدمة جديدة')}</span>
                </button>
              </div>

              {showServiceSortMenu && (
                <OptionSheet label={sortLabel} closeLabel={copy('Close', 'إغلاق')} selected={serviceSort} options={sortOptions}
                  onClose={() => setShowServiceSortMenu(false)}
                  onSelect={id => {
                    setServiceSort(id);
                    setShowServiceSortMenu(false);
                  }} />
              )}

              {/* Confirmation dialogs */}
              <AnimatePresence>
                {(serviceToToggle || serviceToDelete) && (() => {
                  const title = serviceToDelete
                    ? copy('Delete Service?', 'هل تريد حذف الخدمة؟')
                    : serviceToToggle.status === 'ONLINE' ? copy('Take Down Service?', 'هل تريد إيقاف عرض الخدمة؟') : copy('List Service?', 'هل تريد عرض الخدمة؟');
                  const body = serviceToDelete
                    ? copy('This action cannot be undone. All service data and history will be permanently removed.', 'لا يمكن التراجع عن هذا الإجراء. ستُحذف جميع بيانات الخدمة وسجلّها نهائيًا.')
                    : serviceToToggle.status === 'ONLINE'
                      ? copy('This service will be hidden from the marketplace. You can list it again anytime.', 'ستُخفى هذه الخدمة من السوق. يمكنك عرضها مجددًا في أي وقت.')
                      : copy('This service will be visible to all users in the marketplace.', 'ستظهر هذه الخدمة لجميع المستخدمين في السوق.');
                  const dismiss = () => (serviceToDelete ? setServiceToDelete(null) : setServiceToToggle(null));
                  return (
                    <motion.div
                      key={serviceToDelete ? 'delete' : 'toggle'}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4"
                    >
                      <motion.div
                        role="alertdialog" aria-modal="true" aria-label={title}
                        initial={{ scale: 0.95, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.95, opacity: 0 }}
                        className="w-full max-w-sm space-y-4 rounded-[20px] bg-[#1a102a] p-5"
                      >
                        <h3 className="text-center text-lg font-bold text-white">{title}</h3>
                        <p className="text-center text-sm text-gray-300">{body}</p>
                        <div className="flex gap-2.5">
                          <button type="button" onClick={dismiss} className={`${dialogButton} bg-white/10 text-white`}>{copy('Cancel', 'إلغاء')}</button>
                          <button type="button" onClick={() => unavailable()}
                            className={`${dialogButton} text-white ${serviceToDelete ? 'bg-red-500' : 'bg-purple-600'}`}>
                            {serviceToDelete ? copy('Delete', 'حذف') : copy('Confirm', 'تأكيد')}
                          </button>
                        </div>
                      </motion.div>
                    </motion.div>
                  );
                })()}
              </AnimatePresence>
            </motion.div>
  );
}
