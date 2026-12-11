import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { useSourceCopy } from '../../i18n/sourceCopy';






import { SourceLabel } from '../SourceLabel';




import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { Search, Gamepad2, ChevronRight, ArrowLeft, CheckCircle2, Mic2, Plus, History, Settings, X, Camera } from 'lucide-react';
import { motion } from 'motion/react';
import { Game } from '@shared/types';






import { CoinIcon, GlassCard } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function ApplyPlayerPage() {
 const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
  const {
    myCompanion,
    isRecording,
    setIsRecording,
    recordingTime,
    setRecordingTime,
    playerApplicationStatus,
    playerApplicationStep,
    setPlayerApplicationStep,
    playerApplicationData,
    setPlayerApplicationData,
    applyGameSearchQuery,
    setApplyGameSearchQuery,
    setShowApplySelectionModal,
    selectedApplyGameCategory,
    setSelectedApplyGameCategory,
    navigateTo,
    handleBack,
    GAMES,
    unavailable,
    submitApplication,
    isEditingService,
    setEditingServiceIndex,
    setServiceForm,
  } = usePresentation();
  return (
            <motion.div
              key="apply_player"
              className="min-h-screen bg-[#0f071a] flex flex-col"
            >
              <div className="sticky top-0 z-50 backdrop-blur-md bg-[#0f071a]/80 p-6 flex items-center gap-4 border-b border-white/5">
                <button
                  onClick={() => {
                    if (playerApplicationStep > 1) {
                      setPlayerApplicationStep(prev => prev - 1);
                    } else {
                      handleBack();
                    }
                  }}
                  className="p-2 bg-white/5 rounded-xl border border-white/10"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="flex-1">
                  <h1 className="text-xl font-bold"><SourceLabel text={isEditingService ? 'Edit Service' : 'Become a Player'} /></h1>
                  {!isEditingService && (
                    <p className="text-[10px] text-purple-400 font-black uppercase tracking-widest"><SourceLabel text={"Step"} />{playerApplicationStep} <SourceLabel text={"of 4"} /></p>
                  )}
                </div>
              </div>
              <div className="p-6 space-y-6 flex-1 overflow-y-auto pb-20">

                {/* Progress Bar */}
                {!isEditingService && (
                  <div className="flex gap-2 h-1">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className={`flex-1 rounded-full transition-all duration-500 ${
                          step <= playerApplicationStep ? 'bg-purple-600 shadow-[0_0_10px_rgba(168,85,247,0.5)]' : 'bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                )}

                {playerApplicationStatus === 'PENDING' ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-20 space-y-6 text-center">
                    <div className="w-24 h-24 rounded-[40px] bg-purple-600/10 border border-purple-500/20 flex items-center justify-center">
                      <History className="w-12 h-12 text-purple-400 animate-spin-slow" />
                    </div>
                    <div className="space-y-2">
                      <h2 className="text-2xl font-black text-white"><SourceLabel text={"Application Pending"} /></h2>
                      <p className="text-sm text-gray-500 max-w-[280px] mx-auto">
                        <SourceLabel text={"Your application is awaiting review. Check this page for the actual approval status."} /></p>
                    </div>
                    <button
                      onClick={handleBack}
                      className="px-8 py-4 bg-white/5 border border-white/10 rounded-2xl font-bold text-white hover:bg-white/10 transition-all"
                    >
                      <SourceLabel text={"Back to Profile"} /></button>
                  </div>
                ) : (
                  <div className="space-y-8">
                    {playerApplicationStatus === 'REJECTED' && (
                      <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 space-y-1">
                        <p className="font-bold text-red-300"><SourceLabel text={"Application not approved"} /></p>
                        {myCompanion?.rejectionReason && <p className="text-sm text-gray-300 break-words">{myCompanion.rejectionReason}</p>}
                        <p className="text-xs text-gray-400"><SourceLabel text={"You can update your application and submit it again."} /></p>
                      </div>
                    )}
                    {/* Step 1: Select Category */}
                    {playerApplicationStep === 1 && (
                      <div className="space-y-6">
                        <div className="space-y-2">
                          <h2 className="text-2xl font-black text-white"><SourceLabel text={"Choose Your Game"} /></h2>
                          <p className="text-sm text-gray-500"><SourceLabel text={"Select the main game you want to provide services for."} /></p>
                        </div>

                        {/* Search Bar */}
                        <div className="relative">
                          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                          <input
                            type="text"
                            placeholder={localizeStatic("Search games...")}
                            value={applyGameSearchQuery}
                            onChange={(e) => setApplyGameSearchQuery(e.target.value)}
                            className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                          />
                        </div>

                        <div className="flex gap-2 p-1 bg-white/5 rounded-2xl border border-white/10">
                          {[
                            { id: 'GAMES', label: 'Games' },
                            { id: 'CHILLING', label: 'Chill' }
                          ].map((tab) => (
                            <button
                              key={tab.id}
                              onClick={() => setSelectedApplyGameCategory(tab.id)}
                              className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                                selectedApplyGameCategory === tab.id ? 'bg-purple-600 text-white shadow-[0_0_20px_rgba(168,85,247,0.3)]' : 'text-gray-500 hover:text-gray-300'
                              }`}
                            >
                              <SourceLabel text={tab.label} />
                            </button>
                          ))}
                        </div>

                        <div className="space-y-8">
                          {Object.entries(
                            GAMES
                              .filter(game =>
                                game.category === selectedApplyGameCategory &&
                                game.name.toLocaleLowerCase(intlLocale(displayLocale)).includes(applyGameSearchQuery.toLocaleLowerCase(intlLocale(displayLocale)))
                              )
                              .reduce((acc, game) => {
                                const firstLetter = game.name[0].toLocaleUpperCase(intlLocale(displayLocale));
                                if (!acc[firstLetter]) acc[firstLetter] = [];
                                acc[firstLetter].push(game);
                                return acc;
                              }, {} as Record<string, Game[]>)
                          )
                          .sort(([a], [b]) => a.localeCompare(b, intlLocale(displayLocale)))
                          .map(([letter, games]) => (
                            <div key={`apply-game-selector-letter-${letter}`} className="space-y-2">
                              <p className="text-[10px] font-black text-purple-400 uppercase tracking-widest px-2">{letter}</p>
                              <div className="space-y-1">
                                {(games as Game[]).sort((a, b) => a.name.localeCompare(b.name, intlLocale(displayLocale))).map(game => (
                                  <button
                                    key={`apply-game-selector-option-${game.id}`}
                                    onClick={() => {
                                      setPlayerApplicationData(prev => ({ ...prev, gameId: game.id }));
                                    }}
                                    className={`w-full py-4 px-4 flex items-center gap-4 rounded-2xl border transition-all group ${
                                      playerApplicationData.gameId === game.id
                                        ? 'bg-purple-600/20 border-purple-500/50'
                                        : 'bg-transparent border-transparent hover:bg-white/5'
                                    }`}
                                  >
                                    <div className="w-12 h-12 rounded-xl overflow-hidden shadow-2xl shrink-0">
                                      <ResilientImage src={game.imageUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                    </div>
                                    <div className="flex-1 text-start">
                                      <p className={`text-base font-bold transition-colors ${
                                        playerApplicationData.gameId === game.id ? 'text-white' : 'text-gray-300'
                                      }`}>{game.name}</p>
                                    </div>
                                    {playerApplicationData.gameId === game.id && (
                                      <CheckCircle2 className="w-5 h-5 text-purple-400" />
                                    )}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Step 2: Configuration */}
                    {playerApplicationStep === 2 && (
                      <div className="space-y-8">
                        <div className="space-y-2">
                          <h2 className="text-2xl font-black text-white"><SourceLabel text={"Game Configuration"} /></h2>
                          <p className="text-xs text-purple-300">{localizeStatic("Currently only the game, introduction and hourly price are saved. Other fields are optional and not stored yet.", "يُحفظ حاليًا اسم اللعبة والنبذة والسعر بالساعة فقط. بقية الحقول اختيارية وغير محفوظة بعد.")}</p>
                          <p className="text-sm text-gray-500">
                            <SourceLabel text={"Configure your"} />{GAMES.find(g => g.id === playerApplicationData.gameId)?.name} <SourceLabel text={"details."} /></p>
                        </div>

                        <div className="space-y-4">
                          {GAMES.find(g => g.id === playerApplicationData.gameId)?.hasRank && (
                            <button
                              onClick={() => setShowApplySelectionModal({
                                show: true,
                                type: 'RANK',
                                title: 'Select Rank',
                                options: ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master']
                              })}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between group active:scale-[0.98] transition-all"
                            >
                              <div className="text-start">
                                <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1"><SourceLabel text={"Rank"} /></p>
                                <p className={`text-sm font-bold ${playerApplicationData.rank ? 'text-white' : 'text-gray-600'}`}>
                                  {playerApplicationData.rank || 'Select Rank'}
                                </p>
                              </div>
                              <ChevronRight className="w-5 h-5 text-gray-600 group-hover:translate-x-1 transition-transform" />
                            </button>
                          )}

                          {GAMES.find(g => g.id === playerApplicationData.gameId)?.hasMain && (
                            <button
                              onClick={() => setShowApplySelectionModal({
                                show: true,
                                type: 'MAIN',
                                title: 'Select Position',
                                options: ['Top', 'Jungle', 'Mid', 'ADC', 'Support']
                              })}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between group active:scale-[0.98] transition-all"
                            >
                              <div className="text-start">
                                <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1"><SourceLabel text={"Main Position"} /></p>
                                <p className={`text-sm font-bold ${playerApplicationData.mainPosition ? 'text-white' : 'text-gray-600'}`}>
                                  {playerApplicationData.mainPosition || 'Select Position'}
                                </p>
                              </div>
                              <ChevronRight className="w-5 h-5 text-gray-600 group-hover:translate-x-1 transition-transform" />
                            </button>
                          )}

                          {GAMES.find(g => g.id === playerApplicationData.gameId)?.hasServer && (
                            <button
                              onClick={() => setShowApplySelectionModal({
                                show: true,
                                type: 'SERVER',
                                title: 'Select Server',
                                options: ['NA', 'EUW', 'EUNE', 'SEA', 'KR', 'JP']
                              })}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between group active:scale-[0.98] transition-all"
                            >
                              <div className="text-start">
                                <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1"><SourceLabel text={"Server"} /></p>
                                <p className={`text-sm font-bold ${playerApplicationData.server ? 'text-white' : 'text-gray-600'}`}>
                                  {playerApplicationData.server || 'Select Server'}
                                </p>
                              </div>
                              <ChevronRight className="w-5 h-5 text-gray-600 group-hover:translate-x-1 transition-transform" />
                            </button>
                          )}

                          {GAMES.find(g => g.id === playerApplicationData.gameId)?.hasPlatform && (
                            <button
                              onClick={() => setShowApplySelectionModal({
                                show: true,
                                type: 'PLATFORM',
                                title: 'Select Platform',
                                options: ['PC', 'PS4/5', 'Xbox', 'Mobile', 'Switch']
                              })}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between group active:scale-[0.98] transition-all"
                            >
                              <div className="text-start">
                                <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1"><SourceLabel text={"Platform"} /></p>
                                <p className={`text-sm font-bold ${playerApplicationData.platform ? 'text-white' : 'text-gray-600'}`}>
                                  {playerApplicationData.platform || 'Select Platform'}
                                </p>
                              </div>
                              <ChevronRight className="w-5 h-5 text-gray-600 group-hover:translate-x-1 transition-transform" />
                            </button>
                          )}

                          <div className="space-y-3">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Style"} /></p>
                            <input
                              type="text"
                              placeholder={localizeStatic("e.g. Aggressive, Strategic, Chill")}
                              value={playerApplicationData.style}
                              onChange={(e) => setPlayerApplicationData(prev => ({ ...prev, style: e.target.value }))}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                            />
                          </div>

                          <div className="space-y-3">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Introduction"} /></p>
                            <textarea
                              placeholder={localizeStatic("Tell users about your skills and playstyle...")}
                              rows={4}
                              value={playerApplicationData.intro}
                              onChange={(e) => setPlayerApplicationData(prev => ({ ...prev, intro: e.target.value }))}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all resize-none"
                            />
                          </div>

                          <div className="space-y-3">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Game Screenshot"} /></p>
                            <div className="space-y-3">
                              {playerApplicationData.screenshots.length > 0 ? (
                                <div className="w-full aspect-video rounded-2xl overflow-hidden border border-white/10 relative">
                                  <ResilientImage src={playerApplicationData.screenshots[0]} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  <button
                                    onClick={() => setPlayerApplicationData(prev => ({ ...prev, screenshots: [] }))}
                                    className="absolute top-4 right-4 p-2 bg-black/50 rounded-xl text-white backdrop-blur-md"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={unavailable}
                                  className="w-full aspect-video rounded-2xl bg-white/5 border border-dashed border-white/20 flex flex-col items-center justify-center gap-3 text-gray-500 hover:bg-white/10 transition-all"
                                >
                                  <Camera className="w-8 h-8" />
                                  <span className="text-[10px] font-black uppercase tracking-widest"><SourceLabel text={"Add Game Screenshot"} /></span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Step 3: Voice & Cover */}
                    {playerApplicationStep === 3 && (
                      <div className="space-y-8">
                        <div className="space-y-2">
                          <h2 className="text-2xl font-black text-white"><SourceLabel text={"Voice & Cover"} /></h2>
                          <p className="text-sm text-gray-500">
                            <SourceLabel text={"Make your profile stand out with a voice recording and a great cover."} /></p>
                        </div>

                        <div className="space-y-8">
                          <div className="space-y-4">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Voice Recording"} /></p>
                            <div className="p-8 bg-white/5 border border-white/10 rounded-[32px] flex flex-col items-center gap-6 min-h-[240px] justify-center">
                              <div className="w-20 h-20 rounded-full bg-purple-600/20 flex items-center justify-center relative shrink-0">
                                {isRecording && (
                                  <motion.div
                                    initial={{ scale: 1, opacity: 0.5 }}
                                    animate={{ scale: [1, 1.4, 1], opacity: [0.5, 0, 0.5] }}
                                    transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                                    className="absolute inset-0 rounded-full bg-purple-600"
                                  />
                                )}
                                <Mic2 className={`w-8 h-8 relative z-10 ${isRecording ? 'text-white' : 'text-purple-400'}`} />
                              </div>

                              <div className="text-center space-y-1 h-16 flex flex-col justify-center">
                                {isRecording ? (
                                  <div className="flex flex-col items-center gap-2">
                                    <span className="text-2xl font-black text-white tabular-nums">
                                      0:{recordingTime.toString().padStart(2, '0')}
                                    </span>
                                    <div className="flex gap-2 h-3 items-center">
                                      {[1, 2, 3, 4, 5].map(i => (
                                        <motion.div
                                          key={`wave-${i}`}
                                          animate={{ height: [4, 12, 4] }}
                                          transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.1 }}
                                          className="w-1 bg-purple-500 rounded-full"
                                        />
                                      ))}
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <p className="text-sm font-bold text-white">
                                      {playerApplicationData.voiceUrl ? 'Greeting Recorded' : 'Record your greeting'}
                                    </p>
                                    <p className="text-[10px] text-gray-500"><SourceLabel text={"Max 30 seconds"} /></p>
                                  </>
                                )}
                              </div>

                              <div className="flex flex-col w-full gap-3">
                                {!isRecording && !playerApplicationData.voiceUrl && (
                                  <button
                                    onClick={unavailable}
                                    className="w-full py-4 bg-purple-600 rounded-2xl font-black text-white text-xs uppercase tracking-widest shadow-lg active:scale-95 transition-all"
                                  ><SourceLabel text={"Start Recording"} /></button>
                                )}

                                {isRecording && (
                                  <div className="flex gap-3">
                                    <button
                                      onClick={() => {
                                        clearInterval((window as any).recordingTimer);
                                        setIsRecording(false);
                                        setRecordingTime(0);
                                      }}
                                      className="flex-1 py-4 bg-white/5 border border-white/10 rounded-2xl font-black text-gray-400 text-[10px] uppercase tracking-widest active:scale-95 transition-all"
                                    ><SourceLabel text={"Cancel"} /></button>
                                    <button
                                      onClick={unavailable}
                                      className="flex-1 py-4 bg-purple-600 rounded-2xl font-black text-white text-[10px] uppercase tracking-widest shadow-lg active:scale-95 transition-all"
                                    >
                                      <SourceLabel text={"Done"} /></button>
                                  </div>
                                )}

                                {!isRecording && playerApplicationData.voiceUrl && (
                                  <div className="flex gap-3">
                                    <button
                                      onClick={unavailable}
                                      className="flex-1 py-4 bg-white/5 border border-white/10 rounded-2xl font-black text-purple-400 text-[10px] uppercase tracking-widest active:scale-95 transition-all"
                                    >
                                      <SourceLabel text={"Re-record"} /></button>
                                    <div className="flex-1 py-4 bg-purple-600/20 border border-purple-500/30 rounded-2xl flex items-center justify-center gap-2">
                                      <CheckCircle2 className="w-4 h-4 text-purple-500" />
                                      <span className="text-[10px] font-black text-purple-500 uppercase tracking-widest"><SourceLabel text={"Saved"} /></span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-4">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Cover Image"} /></p>
                            <button
                              onClick={unavailable}
                              className="w-full aspect-[3/4] bg-white/5 border border-dashed border-white/20 rounded-[32px] overflow-hidden flex flex-col items-center justify-center gap-3 group relative"
                            >
                              {playerApplicationData.coverUrl ? (
                                <>
                                  <ResilientImage src={playerApplicationData.coverUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                    <Camera className="w-8 h-8 text-white" />
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
                                    <Camera className="w-6 h-6 text-gray-500" />
                                  </div>
                                  <div className="text-center">
                                    <p className="text-xs font-bold text-white"><SourceLabel text={"Upload Cover"} /></p>
                                    <p className="text-[10px] text-gray-500"><SourceLabel text={"Portrait recommended"} /></p>
                                  </div>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="space-y-3">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Cover Intro"} /></p>
                            <input
                              type="text"
                              placeholder={localizeStatic("A short catchy intro for your cover...")}
                              value={playerApplicationData.coverIntro}
                              onChange={(e) => setPlayerApplicationData(prev => ({ ...prev, coverIntro: e.target.value }))}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Step 4: Service & Promotion */}
                    {playerApplicationStep === 4 && (
                      <div className="space-y-8">
                        <div className="space-y-2">
                          <h2 className="text-2xl font-black text-white"><SourceLabel text={"Service & Pricing"} /></h2>
                          <p className="text-sm text-gray-500"><SourceLabel text={"Set the hourly price for your selected game. Extra services and promotions are not supported yet."} /></p>
                        </div>

                        <div className="grid grid-cols-1 gap-4">
                          {(playerApplicationData.services || []).map((service, index) => (
                            <GlassCard key={`apply-service-card-${index}`} className="p-5 flex items-center justify-between border-white/10 hover:border-purple-500/30 transition-all group">
                              <div className="flex items-center gap-4">
                                <div className="w-12 h-12 rounded-2xl bg-purple-600/10 flex items-center justify-center text-purple-400 group-hover:scale-110 transition-transform">
                                  <Gamepad2 className="w-6 h-6" />
                                </div>
                                <div className="space-y-1">
                                  <p className="text-white font-black text-sm normal-case tracking-tight">{service.serviceName}</p>
                                  <div className="flex items-center gap-1">
                                    <span className="text-lg font-black text-white">{<LocalizedNumber value={service.price} />}</span>
                                    <CoinIcon className="w-3.5 h-3.5" />
                                    <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest ml-1">/ {localizeServiceUnit(service.unit, displayLocale)}</span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => {
                                    setServiceForm(service);
                                    setEditingServiceIndex(index);
                                    navigateTo('APPLY_PLAYER_SERVICE_FORM');
                                  }}
                                  className="p-3 bg-white/5 border border-white/10 rounded-2xl text-gray-400 hover:text-white hover:bg-white/10 transition-all active:scale-95"
                                >
                                  <Settings className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => {
                                    if (confirm('Are you sure you want to delete this service?')) {
                                      setPlayerApplicationData(prev => ({
                                        ...prev,
                                        services: prev.services.filter((_, i) => i !== index)
                                      }));
                                    }
                                  }}
                                  className="p-3 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 hover:bg-red-500/20 transition-all active:scale-95"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </GlassCard>
                          ))}
                        </div>

                        <button
                          onClick={() => {
                            setServiceForm({
                              serviceName: '',
                              price: 0,
                              unit: 'hour',
                              promotion: {
                                type: 'NONE',
                                value: 0,
                                buyX: 0,
                                getY: 0,
                                limitType: 'NONE',
                                startDate: '',
                                endDate: '',
                                limitValue: 0
                              }
                            });
                            setEditingServiceIndex(null);
                            navigateTo('APPLY_PLAYER_SERVICE_FORM');
                          }}
                          className="w-full p-5 bg-white/5 border border-dashed border-white/20 rounded-2xl text-gray-500 font-bold hover:border-purple-500/50 hover:text-purple-400 transition-all flex items-center justify-center gap-2"
                        >
                          <Plus className="w-5 h-5" />
                          <span><SourceLabel text={"Add Service"} /></span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Fixed Footer */}
              {playerApplicationStatus !== 'PENDING' && (
                <div className="fixed bottom-0 left-0 right-0 p-6 bg-[#0f071a]/80 backdrop-blur-xl border-t border-white/10 z-50">
                  {playerApplicationStep < 4 ? (
                    <button
                      onClick={() => setPlayerApplicationStep(prev => prev + 1)}
                      disabled={(() => {
                        if (playerApplicationStep === 1) return !playerApplicationData.gameId;
                        if (playerApplicationStep === 2) {
                          if (!playerApplicationData.intro.trim()) return true;

                          return false;
                        }
                        if (playerApplicationStep === 3) {
                          return false;
                        }
                        return false;
                      })()}
                      className="w-full py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_40px_rgba(168,85,247,0.4)] active:scale-95 disabled:opacity-50 disabled:active:scale-100 transition-all uppercase tracking-widest text-xs"
                    ><SourceLabel text={"Next Step"} /></button>
                  ) : (
                    <button
                      onClick={() => submitApplication()}
                      disabled={(() => {
                        if (playerApplicationStep === 4) {
                          return playerApplicationData.services.length === 0;
                        }
                        if (!playerApplicationData.serviceName || !playerApplicationData.price) return true;
                        if (playerApplicationData.promotion.type !== 'NONE') {
                          if (playerApplicationData.promotion.type === 'BUY_X_GET_Y') {
                            if (!playerApplicationData.promotion.buyX || !playerApplicationData.promotion.getY) return true;
                          } else {
                            if (!playerApplicationData.promotion.value) return true;
                          }
                          if (playerApplicationData.promotion.limitType !== 'NONE' && !playerApplicationData.promotion.limitValue) return true;
                        }
                        return false;
                      })()}
                      className="w-full py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_40px_rgba(168,85,247,0.4)] active:scale-95 disabled:opacity-50 disabled:active:scale-100 transition-all uppercase tracking-widest text-xs"
                    >
                      <SourceLabel text={playerApplicationStatus === 'APPROVED' ? 'Update Service' : 'Submit Application'} />
                    </button>
                  )}
                </div>
              )}
            </motion.div>
  );
}
