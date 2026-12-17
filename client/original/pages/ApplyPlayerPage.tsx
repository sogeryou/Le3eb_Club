import React, { useState } from 'react';
import { Camera, Check, ChevronDown, Gamepad2, History, Image as ImageIcon, Mic, Pencil, Plus, Search, X } from 'lucide-react';
import { motion } from 'motion/react';
import { gameFields, gameLabel } from '@shared/gameOptions';
import { Game } from '@shared/types';

import { matchesGame } from '../../app/gameSearch';
import { PageHeader } from '../../components/PageHeader';
import { ResilientImage } from '../../components/ResilientImage';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { applyArabic, applyCopy } from '../applyCopy';
import { clampPlayStyle } from '../playStyleInput';
import { CoinIcon } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';
import { ApplyPlatformSheet } from './ApplyPlatformSheet';

const sectionLabel = 'px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-gray-400';
const fieldRow = 'flex min-h-[54px] w-full items-center gap-3 px-4';
const fieldInput = 'w-full rounded-xl border-[1.5px] border-transparent bg-white/5 px-3.5 text-white outline-none transition-colors placeholder:text-gray-500 focus:border-purple-500';
const dashedBox = 'flex w-full flex-col items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-white/20 text-gray-400';

export function ApplyPlayerPage() {
  const { locale, t } = useI18n();
  const localizeStatic = useSourceCopy();
  /** Authored interface copy in the current language. */
  const label = (text: string, vars?: Record<string, string | number>) => localizeStatic(text, applyArabic[text], vars);
  const copy = applyCopy(locale);
  const {
    myCompanion,
    playerApplicationStatus,
    playerApplicationStep,
    setPlayerApplicationStep,
    playerApplicationData,
    setPlayerApplicationData,
    applyGameSearchQuery,
    setApplyGameSearchQuery,
    selectedApplyGameCategory,
    setSelectedApplyGameCategory,
    navigateTo,
    handleBack,
    GAMES,
    unavailable,
    submitApplication,
    setEditingServiceIndex,
    setServiceForm,
  } = usePresentation();
  const [platformOpen, setPlatformOpen] = useState(false);
  const [serviceToDelete, setServiceToDelete] = useState<number | null>(null);

  const pending = playerApplicationStatus === 'PENDING';
  const step = playerApplicationStep;
  const game = GAMES.find(row => row.id === playerApplicationData.gameId);
  const services = playerApplicationData.services || [];
  const back = () => {
    if (!pending && step > 1) setPlayerApplicationStep(prev => prev - 1);
    else handleBack();
  };
  const blocked = step === 1 ? !playerApplicationData.gameId
    : step === 2 ? !playerApplicationData.intro.trim()
    : step === 4 ? services.length === 0
    : false;

  const gamesByLetter = Object.entries(
    GAMES
      .filter(row => row.category === selectedApplyGameCategory && matchesGame(row, applyGameSearchQuery, locale))
      .reduce((groups, row) => {
        const letter = row.name[0].toLocaleUpperCase(intlLocale(locale));
        (groups[letter] ||= []).push(row);
        return groups;
      }, {} as Record<string, Game[]>),
  ).sort(([a], [b]) => a.localeCompare(b, intlLocale(locale)));

  return (
    <motion.div key="apply_player" className="flex min-h-screen flex-col bg-[#0f071a]">
      <PageHeader
        sticky
        title={label(playerApplicationStatus === 'APPROVED' ? 'Edit Service' : 'Become a Player')}
        onBack={back}
        end={!pending && <span className="pe-2 text-[13px] text-gray-400">{t('apply.stepOf', { current: step, total: 4 })}</span>}
      />

      {pending ? (
        <div className="flex flex-1 flex-col items-center justify-center px-8 pb-24 text-center">
          <History aria-hidden="true" className="mb-3 size-6 text-gray-400" />
          <h2 className="font-bold text-white">{label('Application Pending')}</h2>
          <p className="mt-1 max-w-[280px] text-sm text-gray-400">{copy.pendingBody}</p>
          <button type="button" onClick={handleBack}
            className="mt-4 h-12 rounded-[14px] bg-white/10 px-6 font-bold text-white transition-transform active:scale-[0.97]">
            {label('Back to Profile')}
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-1 px-4 pb-2.5 pt-1.5">
            {[1, 2, 3, 4].map(bar => (
              <i key={bar} className={`h-1 flex-1 rounded-sm transition-colors duration-300 ${bar <= step ? 'bg-purple-500' : 'bg-white/10'}`} />
            ))}
          </div>

          <div className="flex-1 pb-28">
            {playerApplicationStatus === 'REJECTED' && (
              <div role="alert" className="mx-4 mb-3 space-y-1 rounded-xl bg-red-500/10 p-3">
                <p className="font-bold text-red-300">{label('Application not approved')}</p>
                {myCompanion?.rejectionReason && <p className="break-words text-sm text-gray-300">{myCompanion.rejectionReason}</p>}
                <p className="text-xs text-gray-400">{label('You can update your application and submit it again.')}</p>
              </div>
            )}

            {step === 1 && (
              <>
                <div className="px-4">
                  <h2 className="mb-0.5 mt-1.5 text-2xl font-bold text-white">{label('Choose Your Game')}</h2>
                  <p className="mb-2.5 text-sm text-gray-400">{label('Select the main game you want to provide services for.')}</p>
                  <div className="relative">
                    <Search aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-500" />
                    <input
                      type="text"
                      placeholder={t('apply.searchGamesPlaceholder')}
                      value={applyGameSearchQuery}
                      onChange={event => setApplyGameSearchQuery(event.target.value)}
                      className={`${fieldInput} h-11 ps-10`}
                    />
                  </div>
                </div>
                <div className="mx-4 mb-2 mt-3 flex rounded-xl bg-white/5 p-[3px]">
                  {([['GAMES', 'Games'], ['CHILLING', 'Chill']] as const).map(([id, name]) => (
                    <button key={id} type="button" aria-pressed={selectedApplyGameCategory === id}
                      onClick={() => setSelectedApplyGameCategory(id)}
                      className={`min-h-11 flex-1 rounded-[10px] text-sm font-semibold transition-colors ${
                        selectedApplyGameCategory === id ? 'bg-white/10 text-white' : 'text-gray-400'
                      }`}>
                      {label(name)}
                    </button>
                  ))}
                </div>
                {gamesByLetter.length === 0 && (
                  <p role="status" className="px-4 py-10 text-center text-sm text-gray-400">
                    {applyGameSearchQuery.trim() ? t('category.noGamesForQuery', { query: applyGameSearchQuery.trim() }) : copy.noGames}
                  </p>
                )}
                {gamesByLetter.map(([letter, rows]) => (
                  <div key={`apply-game-selector-letter-${letter}`}>
                    <p className={sectionLabel}>{letter}</p>
                    {rows.sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale))).map(row => {
                      const selected = playerApplicationData.gameId === row.id;
                      return (
                        <button key={`apply-game-selector-option-${row.id}`} type="button" aria-pressed={selected}
                          onClick={() => setPlayerApplicationData(prev => ({ ...prev, gameId: row.id, rank: '', mainPosition: '', server: '', platform: '', style: '' }))}
                          className={`flex min-h-14 w-full items-center gap-3 px-4 text-start transition-colors ${selected ? 'bg-white/5' : ''}`}>
                          <div className="size-10 shrink-0 overflow-hidden rounded-[10px]">
                            <ResilientImage src={row.imageUrl} className="h-full w-full object-cover" />
                          </div>
                          <p className="min-w-0 flex-1 truncate font-semibold text-white"><bdi>{row.name}</bdi></p>
                          {selected && <Check aria-hidden="true" className="size-5 shrink-0 text-purple-400" />}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </>
            )}

            {step === 2 && (
              <>
                <div className="px-4 pb-1.5">
                  <h2 className="mb-0.5 mt-1.5 text-2xl font-bold text-white">{label('Game Configuration')}</h2>
                  <p className="text-[13px] text-gray-400">{label('Configure your {gameName} details.', { gameName: game?.name ?? '' })}</p>
                  <p className="mt-1.5 text-xs text-gray-500">{localizeStatic('Currently only the game, introduction, price and pricing unit are saved. Other fields are optional and not stored yet.', 'يُحفظ حاليًا اسم اللعبة والنبذة والسعر ووحدة التسعير فقط. بقية الحقول اختيارية وغير محفوظة بعد.')}</p>
                </div>
                {gameFields.map(field => {
                  const options = game?.options?.[field];
                  if (!options?.length) return null;
                  const caption = gameLabel(field, locale);
                  if (field === 'platform') {
                    return (
                      <button key={field} type="button" id="application-platform" aria-haspopup="dialog"
                        onClick={() => setPlatformOpen(true)} className={`${fieldRow} text-start`}>
                        <span className="shrink-0 font-semibold text-white">{caption}</span>
                        <span className="min-w-0 flex-1 truncate text-end font-semibold text-white">
                          {playerApplicationData.platform ? gameLabel(playerApplicationData.platform, locale) : '—'}
                        </span>
                        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                      </button>
                    );
                  }
                  if (field === 'style') {
                    return (
                      <label key={field} className={fieldRow}>
                        <span className="shrink-0 font-semibold text-white">{caption}</span>
                        <input
                          id="application-style" type="text"
                          placeholder={copy.stylePlaceholder}
                          value={playerApplicationData.style}
                          onChange={event => setPlayerApplicationData(prev => ({ ...prev, style: clampPlayStyle(event.target.value) }))}
                          className="min-h-11 min-w-0 flex-1 bg-transparent text-end font-semibold text-white outline-none placeholder:font-medium placeholder:text-gray-500"
                        />
                      </label>
                    );
                  }
                  const key = field === 'role' ? 'mainPosition' : field;
                  return (
                    <label key={field} className={fieldRow}>
                      <span className="shrink-0 font-semibold text-white">{caption}</span>
                      <select
                        id={`application-${field}`}
                        value={playerApplicationData[key] || ''}
                        onChange={event => setPlayerApplicationData(prev => ({ ...prev, [key]: event.target.value }))}
                        className="min-h-11 min-w-0 flex-1 appearance-none bg-transparent text-end font-semibold text-white outline-none">
                        <option value="">—</option>
                        {options.map(value => <option key={value} value={value}>{gameLabel(value, locale)}</option>)}
                      </select>
                      <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                    </label>
                  );
                })}

                <p className={sectionLabel}>{label('Introduction')}</p>
                <div className="px-4">
                  <textarea
                    placeholder={label('Tell users about your skills and playstyle...')}
                    value={playerApplicationData.intro}
                    onChange={event => setPlayerApplicationData(prev => ({ ...prev, intro: event.target.value }))}
                    className={`${fieldInput} h-[110px] resize-none py-3 leading-snug`}
                  />
                </div>

                <p className={sectionLabel}>{label('Game Screenshot')}</p>
                <div className="px-4">
                  {playerApplicationData.screenshots.length > 0 ? (
                    <div className="relative h-[120px] w-full overflow-hidden rounded-[10px]">
                      <ResilientImage src={playerApplicationData.screenshots[0]} className="h-full w-full object-cover" />
                      <button type="button" aria-label={label('Delete')}
                        onClick={() => setPlayerApplicationData(prev => ({ ...prev, screenshots: [] }))}
                        className="absolute end-1 top-1 grid size-11 place-items-center rounded-full bg-black/50 text-white">
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={unavailable} className={`${dashedBox} h-[120px]`}>
                      <Camera aria-hidden="true" className="size-6" />
                      <span className="text-[13px]">{label('Add Game Screenshot')}</span>
                    </button>
                  )}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="px-4">
                  <h2 className="mb-0.5 mt-1.5 text-2xl font-bold text-white">{label('Voice & Cover')}</h2>
                  <p className="text-sm text-gray-400">{label('Make your profile stand out with a voice recording and a great cover.')}</p>
                </div>

                <p className={sectionLabel}>{label('Voice Recording')}</p>
                <div className="flex min-h-14 items-center gap-2 px-3">
                  <button type="button" aria-label={label('Start Recording')} onClick={unavailable}
                    className="grid size-11 shrink-0 place-items-center rounded-full">
                    <span className="grid size-9 place-items-center rounded-full bg-purple-500/15 text-purple-300">
                      <Mic aria-hidden="true" className="size-[18px]" />
                    </span>
                  </button>
                  <span className="min-w-0 flex-1 text-[13px] text-gray-400">{copy.recordGreeting}</span>
                </div>

                <p className={sectionLabel}>{label('Cover Image')}</p>
                <div className="px-4">
                  <button type="button" onClick={unavailable} className={`${dashedBox} relative h-[200px] overflow-hidden`}>
                    {playerApplicationData.coverUrl ? (
                      <ResilientImage src={playerApplicationData.coverUrl} alt={label('Cover Image')} className="absolute inset-0 h-full w-full object-cover" />
                    ) : (
                      <>
                        <ImageIcon aria-hidden="true" className="size-6" />
                        <span className="text-[13px]">{label('Upload Cover')}</span>
                        <span className="text-xs text-gray-500">{label('Portrait recommended')}</span>
                      </>
                    )}
                  </button>
                </div>

                <p className={sectionLabel}>{label('Cover Intro')}</p>
                <div className="px-4">
                  <input
                    type="text"
                    placeholder={copy.coverIntroPlaceholder}
                    value={playerApplicationData.coverIntro}
                    onChange={event => setPlayerApplicationData(prev => ({ ...prev, coverIntro: event.target.value }))}
                    className={`${fieldInput} h-[50px] text-ellipsis`}
                  />
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <div className="px-4 pb-2">
                  <h2 className="mb-0.5 mt-1.5 text-2xl font-bold text-white">{label('Service & Pricing')}</h2>
                  <p className="text-sm text-gray-400">{copy.pricingSubtitle}</p>
                </div>

                {services.map((service, index) => (
                  <div key={`apply-service-${service.id ?? index}`} className="flex min-h-[60px] items-center gap-3 ps-4 pe-2">
                    <Gamepad2 aria-hidden="true" className="size-6 shrink-0 text-white" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-white"><bdi>{service.serviceName}</bdi></p>
                      <p className="flex items-center gap-1 text-[13.5px] text-gray-400">
                        <CoinIcon className="size-3.5" />
                        <LocalizedNumber value={service.price} />
                        <span>/ {localizeServiceUnit(service.unit, locale)}</span>
                      </p>
                    </div>
                    <button type="button" aria-label={label('Edit Service')}
                      onClick={() => {
                        setServiceForm(service);
                        setEditingServiceIndex(index);
                        navigateTo('APPLY_PLAYER_SERVICE_FORM');
                      }}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-white active:bg-white/10">
                      <Pencil aria-hidden="true" className="size-[18px]" />
                    </button>
                    <button type="button" aria-label={copy.deleteService} onClick={() => setServiceToDelete(index)}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-red-400 active:bg-white/10">
                      <X aria-hidden="true" className="size-[18px]" />
                    </button>
                  </div>
                ))}

                <div className="px-4 pt-2">
                  <button type="button"
                    onClick={() => {
                      setServiceForm({
                        serviceName: '',
                        price: 0,
                        // A companion editing their service starts from the unit they already charge by.
                        unit: myCompanion?.serviceUnit ?? 'hour',
                        promotion: { type: 'NONE', value: 0, buyX: 0, getY: 0, limitType: 'NONE', startDate: '', endDate: '', limitValue: 0 },
                      });
                      setEditingServiceIndex(null);
                      navigateTo('APPLY_PLAYER_SERVICE_FORM');
                    }}
                    className={`${dashedBox} h-[50px] !flex-row`}>
                    <Plus aria-hidden="true" className="size-[18px]" />
                    <span>{label('Add Service')}</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#0f071a] px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">
            <button type="button" disabled={blocked}
              onClick={() => (step < 4 ? setPlayerApplicationStep(prev => prev + 1) : submitApplication())}
              className="h-12 w-full rounded-[14px] bg-purple-600 font-bold text-white transition-transform active:scale-[0.97] disabled:opacity-35 disabled:active:scale-100">
              {step < 4 ? label('Next Step')
                : playerApplicationStatus === 'APPROVED' ? label('Update Service') : label('Submit Application')}
            </button>
          </div>
        </>
      )}

      {platformOpen && game?.options?.platform && (
        <ApplyPlatformSheet
          title={gameLabel('platform', locale)}
          options={game.options.platform.map(value => ({ value, label: gameLabel(value, locale) }))}
          value={playerApplicationData.platform}
          cancelLabel={label('Cancel')}
          confirmLabel={label('Confirm')}
          onClose={() => setPlatformOpen(false)}
          onConfirm={platform => {
            setPlayerApplicationData(prev => ({ ...prev, platform }));
            setPlatformOpen(false);
          }}
        />
      )}

      {serviceToDelete !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-6" onClick={() => setServiceToDelete(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="apply-delete-service-title" aria-describedby="apply-delete-service-body"
            onClick={event => event.stopPropagation()}
            onKeyDown={event => { if (event.key === 'Escape') setServiceToDelete(null); }}
            className="w-full max-w-sm rounded-2xl bg-[#1a102a] p-4">
            <h3 id="apply-delete-service-title" className="text-lg font-bold text-white">{copy.deleteService}</h3>
            <p id="apply-delete-service-body" className="mt-1 text-sm text-gray-400">{copy.deleteServiceBody}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" autoFocus onClick={() => setServiceToDelete(null)}
                className="h-12 flex-1 rounded-[14px] bg-white/10 font-bold text-white">
                {label('Cancel')}
              </button>
              <button type="button"
                onClick={() => {
                  setPlayerApplicationData(prev => ({ ...prev, services: prev.services.filter((_, i) => i !== serviceToDelete) }));
                  setServiceToDelete(null);
                }}
                className="h-12 flex-1 rounded-[14px] bg-red-600 font-bold text-white">
                {label('Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
