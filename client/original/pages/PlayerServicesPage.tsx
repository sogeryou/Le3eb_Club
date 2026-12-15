import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { useI18n } from '../../i18n/I18nProvider';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';






import { SourceLabel } from '../SourceLabel';


import { createEmptyApplicationDraft } from '../../app/useAppState';

import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { Play, ArrowLeft, Plus, ChevronDown, ChevronUp, SlidersHorizontal, AlertTriangle, Settings, X, TrendingUp } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';






import { CoinIcon, GlassCard, WaveAnimation } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function PlayerServicesPage() {
 const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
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
  return (
            <motion.div
              key="player_services"
              className="min-h-screen pb-24 bg-[#0f071a] flex flex-col"
            >
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-xl border-b border-white/10 p-6 flex items-center justify-between relative shrink-0">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10 relative z-10">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-bold absolute left-1/2 -translate-x-1/2"><SourceLabel text={"Game Services"} /></h1>

                <div className="relative z-10">
                  <button
                    onClick={() => setShowServiceSortMenu(!showServiceSortMenu)}
                    className={`inline-grid min-h-11 min-w-11 place-items-center rounded-xl border transition-all ${showServiceSortMenu ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-gray-400'}`}
                  >
                    <SlidersHorizontal className="w-5 h-5" />
                  </button>

                  <AnimatePresence>
                    {showServiceSortMenu && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute right-0 top-full mt-2 w-48 bg-[#1a102a] border border-white/10 rounded-2xl shadow-2xl z-50 p-2 space-y-1"
                      >
                        {[
                          { id: 'NAME_ASC', label: 'Name (A-Z)', icon: ChevronDown },
                          { id: 'NAME_DESC', label: 'Name (Z-A)', icon: ChevronUp },
                          { id: 'ORDERS_DESC', label: 'Orders (High-Low)', icon: TrendingUp },
                          { id: 'ORDERS_ASC', label: 'Orders (Low-High)', icon: TrendingUp },
                        ].map(sort => (
                          <button
                            key={sort.id}
                            onClick={() => {
                              setServiceSort(sort.id as any);
                              setShowServiceSortMenu(false);
                            }}
                            className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-start transition-all ${
                              serviceSort === sort.id ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            <span><SourceLabel text={sort.label} /></span>
                            <sort.icon className="w-3 h-3" />
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar px-6 pb-12">
                <div className="space-y-8">
                  {(() => {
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
                    }, {} as Record<string, any[]>);

                    return (Object.entries(grouped) as [string, any[]][]).map(([gameName, services]) => (
                      <div key={gameName} className="space-y-4">
                        <div className="flex items-center gap-2 px-2">
                          <div className="w-1 h-4 bg-purple-500 rounded-full" />
                          <h3 className="text-xs font-black text-white normal-case tracking-widest">{gameName}</h3>
                        </div>
                        <div className="grid grid-cols-1 gap-4">
                          {services.map((service) => (
                            <GlassCard key={service.id} className="relative group overflow-visible">
                              <div className="flex gap-4 p-4">
                                {/* Cover Image */}
                                <div className="relative w-24 h-32 rounded-xl overflow-hidden shrink-0">
                                  <ResilientImage
                                    src={service.coverUrl}
                                    alt={service.coverName}
                                    className="w-full h-full object-cover"
                                    referrerPolicy="no-referrer"
                                  />

                                  {/* Voice Preview Button - Moved to bottom right of image */}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPlayingServiceId(playingServiceId === service.id ? null : service.id);
                                    }}
                                    className="absolute bottom-0.5 right-0.5 grid size-11 place-items-center transition-all active:scale-90"
                                  >
                                    {/* The 32px disc keeps its look; the button around it is the 44px touch target. */}
                                    <span className={`flex h-8 w-8 items-center justify-center rounded-full border border-white/20 text-white shadow-lg ${
                                      playingServiceId === service.id ? 'bg-purple-600' : 'bg-purple-600/80 backdrop-blur-md'
                                    }`}>
                                      {playingServiceId === service.id ? (
                                        <WaveAnimation color="bg-white" />
                                      ) : (
                                        <Play className="w-3 h-3 fill-current ml-0.5" />
                                      )}
                                    </span>
                                  </button>
                                </div>

                                {/* Service Details */}
                                <div className="flex-1 flex flex-col justify-between py-1">
                                  <div>
                                    <div className="flex items-start justify-between gap-2">
                                      <h4 className="font-bold text-white text-base leading-tight">{service.coverName}</h4>
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between">
                                    <div className="flex flex-col gap-1">
                                      <div className="flex items-center gap-1">
                                        <span className="text-xl font-black text-white">{<LocalizedNumber value={service.price} />}</span>
                                        <CoinIcon className="w-3.5 h-3.5" />
                                        <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">/ {localizeServiceUnit(service.unit, displayLocale)}</span>
                                      </div>

                                      {/* Toggle Switch */}
                                      <div className="flex items-center gap-2 mt-1">
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setServiceToToggle(service);
                                          }}
                                          className="inline-flex min-h-11 items-center"
                                        >
                                          {/* The switch keeps its size; the button around it is the 44px touch target. */}
                                          <span className={`relative block w-12 h-6 rounded-full transition-all duration-500 ease-in-out ${
                                            service.status === 'ONLINE' ? 'bg-purple-500 shadow-[0_0_15px_rgba(34,197,94,0.4)]' : 'bg-gray-700'
                                          }`}>
                                          <motion.div
                                            layout
                                            initial={false}
                                            animate={{
                                              x: service.status === 'ONLINE' ? 24 : 4,
                                              scale: service.status === 'ONLINE' ? 1.1 : 1,
                                              backgroundColor: "#ffffff"
                                            }}
                                            transition={{
                                              type: "spring",
                                              stiffness: 500,
                                              damping: 30,
                                              mass: 1
                                            }}
                                            className="absolute top-1 left-0 w-4 h-4 rounded-full shadow-lg z-10"
                                          />
                                          <div className="absolute inset-0 flex items-center justify-between px-2 pointer-events-none">
                                            <div className={`w-1 h-1 rounded-full bg-white/20 transition-opacity duration-300 ${service.status === 'ONLINE' ? 'opacity-0' : 'opacity-100'}`} />
                                            <div className={`w-1 h-1 rounded-full bg-white/20 transition-opacity duration-300 ${service.status === 'ONLINE' ? 'opacity-100' : 'opacity-0'}`} />
                                          </div>
                                          </span>
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        onClick={unavailable}
                                        className="inline-grid min-h-11 min-w-11 place-items-center bg-white/5 border border-white/10 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-all active:scale-95"
                                      >
                                        <Settings className="w-4 h-4" />
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setServiceToDelete(service);
                                        }}
                                        className="inline-grid min-h-11 min-w-11 place-items-center bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 hover:bg-red-500/20 transition-all active:scale-95"
                                        title={localizeStatic("Delete Service")}
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </GlassCard>
                          ))}
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              </div>

              {/* Fixed Bottom Bar for Add New Service */}
              <div className="fixed bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#0f071a] via-[#0f071a] to-transparent pt-12 z-50">
                <button
                  onClick={() => {
                    setIsEditingService(false);
                    setPlayerApplicationStep(1);
                    // Start from the full empty draft: the old literal dropped serviceName, price,
                    // unit and promotion, leaving them undefined.
                    setPlayerApplicationData({ ...createEmptyApplicationDraft(), services: [] });
                    navigateTo('APPLY_PLAYER');
                  }}
                  className="w-full p-4 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl flex items-center justify-center gap-3 font-black uppercase tracking-widest text-xs shadow-[0_8px_25px_rgba(168,85,247,0.4)] transition-all active:scale-[0.98]"
                >
                  <Plus className="w-5 h-5" />
                  <span><SourceLabel text={"Add New Service"} /></span>
                </button>
              </div>

              {/* Confirmation Modals */}
              <AnimatePresence>
                {serviceToToggle && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-6"
                  >
                    <motion.div
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.9, opacity: 0 }}
                      className="w-full max-w-sm bg-[#1a102a] border border-white/10 rounded-[32px] p-8 space-y-6 shadow-2xl"
                    >
                      <div className="w-16 h-16 rounded-2xl bg-purple-500/10 flex items-center justify-center mx-auto">
                        <AlertTriangle className="w-8 h-8 text-purple-400" />
                      </div>
                      <div className="text-center space-y-2">
                        <h3 className="text-xl font-bold text-white">
                          {serviceToToggle.status === 'ONLINE' ? <SourceLabel text={"Take Down Service?"} /> : <SourceLabel text={"List Service?"} />}
                        </h3>
                        <p className="text-sm text-gray-400">
                          {serviceToToggle.status === 'ONLINE'
                            ? <SourceLabel text={"This service will be hidden from the marketplace. You can list it again anytime."} />
                            : <SourceLabel text={"This service will be visible to all users in the marketplace."} />}
                        </p>
                      </div>
                      <div className="flex gap-3">
                        <button
                          onClick={() => setServiceToToggle(null)}
                          className="flex-1 p-4 bg-white/5 hover:bg-white/10 text-white rounded-2xl font-bold transition-all"
                        ><SourceLabel text={"Cancel"} /></button>
                        <button
                          onClick={() => unavailable()}
                          className="flex-1 p-4 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl font-bold shadow-lg transition-all"
                        ><SourceLabel text={"Confirm"} /></button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}

                {serviceToDelete && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-6"
                  >
                    <motion.div
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.9, opacity: 0 }}
                      className="w-full max-w-sm bg-[#1a102a] border border-white/10 rounded-[32px] p-8 space-y-6 shadow-2xl"
                    >
                      <div className="w-16 h-16 rounded-2xl bg-red-500/10 flex items-center justify-center mx-auto">
                        <X className="w-8 h-8 text-red-400" />
                      </div>
                      <div className="text-center space-y-2">
                        <h3 className="text-xl font-bold text-white"><SourceLabel text={"Delete Service?"} /></h3>
                        <p className="text-sm text-gray-400">
                          <SourceLabel text={"This action cannot be undone. All service data and history will be permanently removed."} /></p>
                      </div>
                      <div className="flex gap-3">
                        <button
                          onClick={() => setServiceToDelete(null)}
                          className="flex-1 p-4 bg-white/5 hover:bg-white/10 text-white rounded-2xl font-bold transition-all"
                        ><SourceLabel text={"Cancel"} /></button>
                        <button
                          onClick={() => unavailable()}
                          className="flex-1 p-4 bg-red-500 hover:bg-red-600 text-white rounded-2xl font-bold shadow-lg transition-all"
                        ><SourceLabel text={"Delete"} /></button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
  );
}
