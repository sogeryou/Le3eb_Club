import { SourceLabel } from './SourceLabel';
import { Smartphone, ChevronDown, X, Phone, Mail, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export const COUNTRY_CODES = [
  { code: '+1', name: 'USA' },
  { code: '+86', name: 'China' },
  { code: '+44', name: 'UK' },
  { code: '+81', name: 'Japan' },
  { code: '+971', name: 'UAE' },
];

export const AccountBindModal = ({
  isOpen,
  onClose,
  type,
  value,
  onValueChange,
  step,
  onSendCode,
  onVerify,
  code,
  onCodeChange,
  resendCooldown,
  selectedCountryCode,
  onSelectedCountryCodeChange,
  setVerificationStep,
  handleUnbind
}: {
  isOpen: boolean;
  onClose: () => void;
  type: 'EMAIL' | 'PHONE' | null;
  value: string;
  onValueChange: (val: string) => void;
  step: 'VIEW' | 'INPUT' | 'VERIFY' | null;
  onSendCode: () => void;
  onVerify: () => void;
  code: string;
  onCodeChange: (val: string) => void;
  resendCooldown: number;
  selectedCountryCode: string;
  onSelectedCountryCodeChange: (val: string) => void;
  setVerificationStep: (step: 'VIEW' | 'INPUT' | 'VERIFY') => void;
  handleUnbind: (type: 'EMAIL' | 'PHONE') => void;
}) => {
  if (!isOpen || !type) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[300] flex items-center justify-center p-6"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="w-full max-w-md bg-[#1a0b2e] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl relative z-[301]"
        >
          <div className="p-10 space-y-8">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-black text-white">
                {step === 'VIEW' ? (type === 'EMAIL' ? 'Email Binding' : 'Phone Binding') :
                 step === 'INPUT' ? `Bind ${type === 'EMAIL' ? 'Email' : 'Phone'}` : <SourceLabel text={"Verification"} />}
              </h2>
              <button
                onClick={onClose}
                className="p-2.5 bg-white/5 rounded-full text-gray-400 hover:text-white transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {step === 'VIEW' ? (
              <div className="space-y-10">
                <div className="space-y-4 flex flex-col items-center text-center">
                  <div className="w-20 h-20 rounded-[2.5rem] bg-purple-500/10 flex items-center justify-center border border-purple-500/20 mb-2">
                    {type === 'EMAIL' ? <Mail className="w-10 h-10 text-purple-400" /> : <Phone className="w-10 h-10 text-purple-400" />}
                  </div>
                  <div className="space-y-1">
                    <p className="text-gray-400 text-sm font-medium tracking-wideGray"><SourceLabel text={"Your current bound"} />{type.toLowerCase()} <SourceLabel text={"address is"} /></p>
                    <p className="text-2xl font-black text-white tracking-tight">{value}</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <button
                    onClick={() => setVerificationStep('INPUT')}
                    className="w-full py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_30px_rgba(168,85,247,0.3)] active:scale-95 transition-all uppercase tracking-[0.2em] text-xs"
                  >
                    <SourceLabel text={"Change"} />{type === 'EMAIL' ? 'Email' : 'Phone'}
                  </button>
                  <button
                    onClick={() => handleUnbind(type)}
                    className="w-full py-5 bg-white/5 border border-white/10 rounded-2xl font-black text-red-400 hover:bg-red-500/10 hover:border-red-500/20 active:scale-95 transition-all uppercase tracking-[0.2em] text-xs"
                  >
                    <SourceLabel text={"Unlink"} /></button>
                </div>
              </div>
            ) : step === 'INPUT' ? (
              <div className="space-y-6">
                <div className="space-y-4">
                  <label className="text-[11px] font-black text-gray-500 uppercase tracking-[0.3em] px-2 block">
                    {type === 'EMAIL' ? 'Email Address' : 'Phone Number'}
                  </label>
                  <div className="flex flex-col gap-4">
                    {type === 'PHONE' && (
                      <div className="relative">
                        <select
                          value={selectedCountryCode}
                          onChange={(e) => onSelectedCountryCodeChange(e.target.value)}
                          className="appearance-none w-full bg-white/5 border border-white/10 rounded-2xl py-5 px-6 text-white font-bold focus:outline-none focus:border-purple-500 transition-all cursor-pointer text-base"
                        >
                          {COUNTRY_CODES.map(c => (
                            <option key={c.code} value={c.code} className="bg-[#1a0b2e] text-white">
                              {c.name} ({c.code})
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-6 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
                      </div>
                    )}
                    <div className="relative">
                      <div className="absolute left-6 top-1/2 -translate-y-1/2 text-purple-400">
                        {type === 'EMAIL' ? <Mail className="w-6 h-6" /> : <Smartphone className="w-6 h-6" />}
                      </div>
                      <input
                        type={type === 'EMAIL' ? 'email' : 'tel'}
                        value={value}
                        onChange={(e) => onValueChange(e.target.value)}
                        placeholder={type === 'EMAIL' ? 'example@email.com' : 'Enter phone number'}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl py-5 pl-16 pr-6 text-white placeholder:text-gray-700 focus:outline-none focus:border-purple-500 transition-all font-bold text-base"
                      />
                    </div>
                  </div>
                </div>
                <button
                  onClick={onSendCode}
                  disabled={!value}
                  className="w-full py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_30px_rgba(168,85,247,0.3)] active:scale-95 transition-all uppercase tracking-[0.2em] text-xs disabled:opacity-50 disabled:scale-100 disabled:shadow-none mt-4"
                >
                  <SourceLabel text={"Send Verification Code"} /></button>
              </div>
            ) : (
              <div className="space-y-6 text-center">
                <div className="space-y-2">
                  <p className="text-gray-400 text-sm"><SourceLabel text={"We've sent a 6-digit code to"} /></p>
                  <p className="font-bold text-white tracking-wide">{type === 'PHONE' ? `${selectedCountryCode} ${value}` : value}</p>
                </div>

                <div className="flex justify-center gap-2">
                  <div className="relative w-full max-w-xs flex justify-center gap-2">
                    {/* Hidden input to capture numeric typing */}
                    <input
                      type="tel"
                      maxLength={6}
                      value={code}
                      autoFocus
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
                        onCodeChange(val);
                      }}
                      className="absolute inset-0 opacity-0 cursor-default"
                    />
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <div
                        key={`code-digit-${i}`}
                        className={`w-12 h-14 bg-white/5 border rounded-2xl flex items-center justify-center text-2xl font-black transition-all ${
                          code.length === i ? 'border-purple-500 shadow-[0_0_15px_rgba(168,85,247,0.3)] bg-purple-500/5' :
                          code[i] ? 'border-white/20 text-white' : 'border-white/10 text-gray-700'
                        }`}
                      >
                        {code[i] || ''}
                        {code.length === i && (
                          <motion.div
                            animate={{ opacity: [1, 0] }}
                            transition={{ repeat: Infinity, duration: 0.8 }}
                            className="w-0.5 h-6 bg-purple-500 rounded-full ml-0.5"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-4 pt-4">
                  <button
                    onClick={onVerify}
                    disabled={code.length !== 6}
                    className="w-full py-4 bg-purple-600 rounded-2xl font-black text-white shadow-lg shadow-purple-600/20 active:scale-95 transition-all uppercase tracking-widest text-xs disabled:opacity-50"
                  >
                    <SourceLabel text={"Verify & Bind"} /></button>

                  <button
                    onClick={onSendCode}
                    disabled={resendCooldown > 0}
                    className="flex items-center gap-2 mx-auto text-[10px] font-black uppercase tracking-widest text-purple-400 disabled:text-gray-600 transition-all"
                  >
                    {resendCooldown > 0 ? (
                      <><RefreshCw className="w-3 h-3 animate-spin" /> <SourceLabel text={"Resend in"} />{resendCooldown}s</>
                    ) : (
                      <><RefreshCw className="w-3 h-3" /> <SourceLabel text={"Resend Code"} /></>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
