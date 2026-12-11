import { useSourceCopy } from '../../i18n/sourceCopy';




import { SourceLabel } from '../SourceLabel';






import React from 'react';
import { ArrowLeft, ChevronDown, HelpCircle } from 'lucide-react';
import { motion } from 'motion/react';



import { CoinIcon } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function PlayerServiceFormPage() {
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
    setPlayerApplicationData,
    handleBack,
    unavailable,
    editingServiceIndex,
    serviceForm,
    setServiceForm,
    onOpenDatePicker,
  } = usePresentation();
  return (
            <motion.div
              key="apply_player_service_form"
              className="min-h-screen pb-20 bg-[#0f071a] p-6 space-y-8"
            >
              <div className="flex items-center justify-between relative">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10 relative z-10">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h1 className="text-xl font-bold absolute left-1/2 -translate-x-1/2">
                  <SourceLabel text={editingServiceIndex !== null ? 'Edit Service' : 'New Service'} />
                </h1>
                <div className="w-10" />
              </div>

              <div className="space-y-6">
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Service Name"} /></p>
                  <input
                    type="text"
                    placeholder={localizeStatic("e.g. Pro Carry Service")}
                    value={serviceForm.serviceName}
                    onChange={(e) => setServiceForm(prev => ({ ...prev, serviceName: e.target.value }))}
                    className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                  />
                </div>

                <div className="flex items-end gap-4">
                  <div className="flex-1 space-y-3">
                    <div className="flex items-center gap-1 px-2">
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={"Price"} /></p>
                      <button
                        onClick={unavailable}
                        className="text-gray-600 hover:text-white transition-colors"
                      >
                        <HelpCircle className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        placeholder={localizeStatic("Hourly price in coins")} min={1}
                        value={serviceForm.price || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const [min, max] = [1, Number.MAX_SAFE_INTEGER];
                          if (val > max) {
                            setServiceForm(prev => ({ ...prev, price: max }));
                          } else {
                            setServiceForm(prev => ({ ...prev, price: val }));
                          }
                        }}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          const [min, max] = [1, Number.MAX_SAFE_INTEGER];
                          if (val < min) setServiceForm(prev => ({ ...prev, price: min }));
                        }}
                        className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all pr-12"
                      />
                      <div className="absolute right-5 top-1/2 -translate-y-1/2">
                        <CoinIcon />
                      </div>
                    </div>
                  </div>

                  <div className="pb-5 text-gray-600 font-black text-xl">/</div>

                  <div className="flex-1 space-y-3">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-2"><SourceLabel text={"Unit"} /></p>
                    <div className="relative">
                      <select
                        value={serviceForm.unit}
                        onChange={(e) => setServiceForm(prev => ({ ...prev, unit: e.target.value }))}
                        className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold focus:border-purple-500/50 outline-none transition-all appearance-none"
                      >
                        <option value="hour"><SourceLabel text={"hour"} /></option>
                      </select>
                      <ChevronDown className="absolute right-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 pt-4 border-t border-white/5">
                  <div className="flex items-center justify-between px-2">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest"><SourceLabel text={"Promotion (Optional)"} /></p>
                    <button
                      onClick={unavailable}
                      className={`text-[10px] font-black uppercase tracking-widest transition-all ${
                        serviceForm.promotion.type !== 'NONE' ? 'text-purple-400' : 'text-gray-600'
                      }`}
                    >
                      {serviceForm.promotion.type !== 'NONE' ? <SourceLabel text={"Remove"} /> : <SourceLabel text={"Add"} />}
                    </button>
                  </div>

                  {serviceForm.promotion.type !== 'NONE' && (
                    <div className="space-y-6 p-6 bg-white/5 border border-white/10 rounded-[32px]">
                      <div className="space-y-3">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest"><SourceLabel text={"Promotion Type"} /></p>
                        <div className="grid grid-cols-1 gap-2">
                          {[
                            { id: 'FIRST_ORDER_DISCOUNT', label: 'First Order Discount' },
                            { id: 'DISCOUNT', label: 'General Discount' },
                            { id: 'BUY_X_GET_Y', label: 'Buy X Get Y' }
                          ].map((type) => (
                            <button
                              key={`service-promotion-type-${type.id}`}
                              onClick={() => setServiceForm(prev => ({
                                ...prev,
                                promotion: { ...prev.promotion, type: type.id as any }
                              }))}
                              className={`p-4 rounded-2xl text-start border transition-all ${
                                serviceForm.promotion.type === type.id ? 'bg-purple-600/20 border-purple-500/50 text-white' : 'bg-white/5 border-white/10 text-gray-500'
                              }`}
                            >
                              <p className="text-xs font-bold"><SourceLabel text={type.label} /></p>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                          {serviceForm.promotion.type === 'BUY_X_GET_Y' ? <SourceLabel text={"Promotion Details"} /> : <SourceLabel text={"Discount Value (1-20%)"} />}
                        </p>
                        {serviceForm.promotion.type === 'BUY_X_GET_Y' ? (
                          <div className="flex items-center gap-4">
                            <div className="flex-1 space-y-1">
                              <p className="text-[8px] font-black text-gray-500 uppercase px-2"><SourceLabel text={"Buy X"} /></p>
                              <input
                                type="number"
                                placeholder="1-10"
                                min="1"
                                max="10"
                                value={serviceForm.promotion.buyX || ''}
                                onChange={(e) => {
                                  let val = Number(e.target.value);
                                  if (val > 10) val = 10;
                                  if (val < 1) val = 1;
                                  setServiceForm(prev => ({
                                    ...prev,
                                    promotion: { ...prev.promotion, buyX: val }
                                  }));
                                }}
                                className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold focus:border-purple-500/50 outline-none transition-all"
                              />
                            </div>
                            <div className="pt-6 text-gray-500 font-black"><SourceLabel text={"GET"} /></div>
                            <div className="flex-1 space-y-1">
                              <p className="text-[8px] font-black text-gray-500 uppercase px-2"><SourceLabel text={"Get Y"} /></p>
                              <input
                                type="number"
                                placeholder="1-10"
                                min="1"
                                max="10"
                                value={serviceForm.promotion.getY || ''}
                                onChange={(e) => {
                                  let val = Number(e.target.value);
                                  if (val > 10) val = 10;
                                  if (val < 1) val = 1;
                                  setServiceForm(prev => ({
                                    ...prev,
                                    promotion: { ...prev.promotion, getY: val }
                                  }));
                                }}
                                className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold focus:border-purple-500/50 outline-none transition-all"
                              />
                            </div>
                          </div>
                        ) : (
                          <input
                            type="number"
                            placeholder="1-20"
                            min="1"
                            max="20"
                            value={serviceForm.promotion.value || ''}
                            onChange={(e) => {
                              let val = Number(e.target.value);
                              if (val > 20) val = 20;
                              if (val < 1) val = 1;
                              setServiceForm(prev => ({
                                ...prev,
                                promotion: { ...prev.promotion, value: val }
                              }));
                            }}
                            className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                          />
                        )}
                      </div>

                      <div className="space-y-4">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest"><SourceLabel text={"Promotion Limit"} /></p>
                        <div className="flex gap-2">
                          {[
                            { id: 'NONE', label: 'None' },
                            { id: 'TIME', label: 'Time' },
                            { id: 'QUANTITY', label: 'Qty' }
                          ].map((limit) => (
                            <button
                              key={limit.id}
                              onClick={() => setServiceForm(prev => ({
                                ...prev,
                                promotion: { ...prev.promotion, limitType: limit.id as any }
                              }))}
                              className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                                serviceForm.promotion.limitType === limit.id ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-gray-500'
                              }`}
                            >
                              {limit.label}
                            </button>
                          ))}
                        </div>
                        {serviceForm.promotion.limitType === 'TIME' && (
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <p className="text-[8px] font-black text-gray-500 uppercase px-2"><SourceLabel text={"Start Date"} /></p>
                              <button
                                onClick={() => onOpenDatePicker('PROMO_START', serviceForm.promotion.startDate || '', 'Start Date')}
                                className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold text-start hover:bg-white/10 transition-all"
                              >
                                {serviceForm.promotion.startDate || 'Select'}
                              </button>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[8px] font-black text-gray-500 uppercase px-2"><SourceLabel text={"End Date"} /></p>
                              <button
                                onClick={() => onOpenDatePicker('PROMO_END', serviceForm.promotion.endDate || '', 'End Date')}
                                className="w-full p-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold text-start hover:bg-white/10 transition-all"
                              >
                                {serviceForm.promotion.endDate || 'Select'}
                              </button>
                            </div>
                          </div>
                        )}
                        {serviceForm.promotion.limitType === 'QUANTITY' && (
                          <div className="space-y-1">
                            <p className="text-[8px] font-black text-gray-500 uppercase px-2"><SourceLabel text={"Quantity (1-10)"} /></p>
                            <input
                              type="number"
                              placeholder="1-10"
                              min="1"
                              max="10"
                              value={serviceForm.promotion.limitValue || ''}
                              onChange={(e) => {
                                let val = Number(e.target.value);
                                if (val > 10) val = 10;
                                if (val < 1) val = 1;
                                setServiceForm(prev => ({
                                  ...prev,
                                  promotion: { ...prev.promotion, limitValue: val }
                                }));
                              }}
                              className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="fixed bottom-0 left-0 right-0 p-6 bg-[#0f071a]/80 backdrop-blur-xl border-t border-white/10 z-50">
                <button
                  onClick={() => {
                    if (!serviceForm.serviceName || !serviceForm.price) {
                      alert(localizeStatic('Please fill in all required fields'));
                      return;
                    }
                    setPlayerApplicationData(prev => {
                      const newServices = [...(prev.services || [])];
                      // New services had no id before, which the list uses as its key.
                      const saved = { ...serviceForm, id: serviceForm.id ?? crypto.randomUUID() };
                      if (editingServiceIndex !== null) {
                        newServices[editingServiceIndex] = saved;
                      } else {
                        newServices.push(saved);
                      }
                      return { ...prev, services: newServices };
                    });
                    handleBack();
                  }}
                  className="w-full p-5 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl font-black uppercase tracking-widest text-sm shadow-lg transition-all active:scale-[0.98]"
                >
                  <SourceLabel text={editingServiceIndex !== null ? 'Save Changes' : 'Add Service'} />
                </button>
              </div>
            </motion.div>
  );
}
