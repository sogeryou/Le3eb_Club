import React from 'react';
import { ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';

import { useApp } from '../../app/AppContext';
import { PageHeader } from '../../components/PageHeader';
import { useI18n } from '../../i18n/I18nProvider';
import { localizeServiceUnit, servicePricePlaceholder } from '../../i18n/serviceUnit';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { normalizeServiceUnit, serviceUnits } from '@shared/serviceUnits';
import { applyArabic, applyCopy } from '../applyCopy';
import { usePresentation } from '../presentationModel';

const fieldLabel = 'mb-1.5 block text-[13px] font-semibold text-gray-400';
const fieldInput = 'h-[50px] w-full rounded-xl border-[1.5px] border-transparent bg-white/5 px-3.5 text-white outline-none transition-colors placeholder:text-gray-500 focus:border-purple-500';

export function PlayerServiceFormPage() {
  const { locale } = useI18n();
  const { notify } = useApp();
  const localizeStatic = useSourceCopy();
  /** Authored interface copy in the current language. */
  const label = (text: string, vars?: Record<string, string | number>) => localizeStatic(text, applyArabic[text], vars);
  const copy = applyCopy(locale);
  const {
    setPlayerApplicationData,
    handleBack,
    editingServiceIndex,
    serviceForm,
    setServiceForm,
  } = usePresentation();
  // Per hour or per match. Like the server, a draft with any other unit reads as per hour.
  const unit = normalizeServiceUnit(serviceForm.unit);
  const save = () => {
    if (!serviceForm.serviceName.trim() || !serviceForm.price) {
      notify(copy.requiredFields);
      return;
    }
    setPlayerApplicationData(prev => {
      const next = [...(prev.services || [])];
      // New services had no id before, which the list uses as its key.
      const saved = { ...serviceForm, unit, serviceName: serviceForm.serviceName.trim(), id: serviceForm.id ?? crypto.randomUUID() };
      if (editingServiceIndex !== null) next[editingServiceIndex] = saved;
      else next.push(saved);
      return { ...prev, services: next };
    });
    handleBack();
  };
  return (
    <motion.div key="apply_player_service_form" className="flex min-h-screen flex-col bg-[#0f071a]">
      <PageHeader sticky title={label(editingServiceIndex !== null ? 'Edit Service' : 'New Service')} onBack={handleBack} />

      <div className="flex-1 space-y-3.5 px-4 pb-28 pt-3.5">
        <div>
          <p className={fieldLabel}>{label('Service Name')}</p>
          <input
            type="text"
            placeholder={label('e.g. Pro Carry Service')}
            value={serviceForm.serviceName}
            onChange={event => setServiceForm(prev => ({ ...prev, serviceName: event.target.value }))}
            className={fieldInput}
          />
        </div>

        <div>
          <p className={fieldLabel}>{label('Price')}</p>
          <div className="flex items-center gap-2">
            <input
              type="number" inputMode="numeric" min={1}
              placeholder={servicePricePlaceholder(unit, locale)}
              value={serviceForm.price || ''}
              onChange={event => setServiceForm(prev => ({ ...prev, price: Math.min(Number(event.target.value), Number.MAX_SAFE_INTEGER) }))}
              onBlur={event => { if (Number(event.target.value) < 1) setServiceForm(prev => ({ ...prev, price: 1 })); }}
              className={`${fieldInput} min-w-0 flex-1`}
            />
            {/* The slash and the chevron sit on top of the picker's padding, so the whole group is the touch target. */}
            <div className="relative shrink-0 text-gray-400">
              <span aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2">/</span>
              <select
                aria-label={label('Unit')}
                value={unit}
                onChange={event => setServiceForm(prev => ({ ...prev, unit: normalizeServiceUnit(event.target.value) }))}
                className="min-h-11 min-w-11 appearance-none rounded-xl bg-transparent pe-6 ps-[22px] font-semibold text-white outline-none focus-visible:outline-2 focus-visible:outline-purple-400">
                {serviceUnits.map(option => <option key={option} value={option}>{localizeServiceUnit(option, locale)}</option>)}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-0.5 top-1/2 size-4 -translate-y-1/2" />
            </div>
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#0f071a] px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">
        <button type="button" onClick={save}
          className="h-12 w-full rounded-[14px] bg-purple-600 font-bold text-white transition-transform active:scale-[0.97]">
          {label(editingServiceIndex !== null ? 'Save Changes' : 'Add Service')}
        </button>
      </div>
    </motion.div>
  );
}
