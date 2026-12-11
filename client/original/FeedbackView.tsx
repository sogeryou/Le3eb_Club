import { useSourceCopy } from '../i18n/sourceCopy';
import { SourceLabel } from './SourceLabel';
import { useBackLabel } from './backLabel';
import { businessApi } from '../services/businessApi';
import { useActiveSessionGuard } from './useActiveSessionGuard';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';
import { useState } from 'react';
import { ArrowLeft, Send, Calendar, X, RefreshCw, Camera } from 'lucide-react';

export const FeedbackView = ({
  onBack,
  onOpenDatePicker,
  selectedTime,
}: {
  onBack: () => void,
  onOpenDatePicker: (id: string, value: string, title: string) => void,
  selectedTime: string
}) => {
  const localizeStatic = useSourceCopy();
  const backLabel = useBackLabel();
  const { authToken, notify } = useApp();
  const captureSession = useActiveSessionGuard();
  const [feedbackType, setFeedbackType] = useState('');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Feedback categories
  const feedbackTypes = [
    { id: 'RECHARGE', label: 'Recharge' },
    { id: 'WITHDRAWAL', label: 'Withdrawal' },
    { id: 'ORDER', label: 'Order' },
    { id: 'REGISTRATION', label: 'Registration' },
    { id: 'PRIVATE_MESSAGE', label: 'Private Msg' },
    { id: 'GIFTING', label: 'Gifting' },
    { id: 'LAG', label: 'Lag/Performance' }
  ];

  const handleSubmit = async () => {
    if (!feedbackType || !description || !authToken) return;
    setIsSubmitting(true);
    const stillCurrent = captureSession();
    try { await businessApi.createTicket(authToken, feedbackType, description + (selectedTime ? '\n' + selectedTime : '')); if (stillCurrent()) { notify(localizeStatic('Feedback submitted')); onBack(); } } catch (error) { if (stillCurrent()) notify((error as Error).message); } finally { if (stillCurrent()) setIsSubmitting(false); }
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#0a0514] pb-24">
      <div className="p-4 flex items-center justify-between border-b border-white/5 sticky top-0 bg-[#0a0514]/80 backdrop-blur-md z-30">
        <div className="flex items-center gap-4">
          <button aria-label={backLabel} onClick={onBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/5 rounded-full transition-colors">
            <ArrowLeft className="w-6 h-6 text-white rtl:rotate-180" />
          </button>
          <h2 className="text-xl font-bold text-white"><SourceLabel text={"Submit Feedback"} /></h2>
        </div>
      </div>

      <div className="p-6 space-y-8">
        {/* Type Selection */}
        <div className="space-y-4">
          <label className="text-xs font-black text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Feedback Type"} /></label>
          <div className="grid grid-cols-2 gap-3">
            {feedbackTypes.map(type => (
              <button
                key={type.id}
                onClick={() => setFeedbackType(type.id)}
                className={`px-4 py-3 rounded-2xl text-[11px] font-bold transition-all border ${
                  feedbackType === type.id
                    ? 'bg-purple-600 border-purple-400 text-white shadow-[0_0_15px_rgba(168,85,247,0.4)]'
                    : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                }`}
              >
                <SourceLabel text={type.label} />
              </button>
            ))}
          </div>
        </div>

        {/* Time Selection */}
        <div className="space-y-4">
          <label className="text-xs font-black text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Time of Occurrence"} /></label>
          <button
            onClick={() => onOpenDatePicker('FEEDBACK_TIME', selectedTime, 'Occurrence Time')}
            className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-4 text-start group hover:bg-white/10 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className={`text-sm font-bold ${selectedTime ? 'text-white' : 'text-gray-500'}`}>
                {selectedTime || 'Select the time problem occurred'}
              </span>
              <Calendar className="w-5 h-5 text-gray-500 group-hover:text-purple-400 transition-colors" />
            </div>
          </button>
        </div>

        {/* Description */}
        <div className="space-y-4">
          <label className="text-xs font-black text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Problem Description (Required)"} /></label>
          <div className="relative">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={localizeStatic("Please describe the issue in detail...")}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-5 text-sm text-white placeholder:text-gray-600 focus:ring-2 focus:ring-purple-500/50 min-h-[150px] outline-none transition-all resize-none shadow-inner"
            />
            <div className="absolute bottom-4 right-4 text-[10px] font-bold text-gray-600">
              {description.length} / 500
            </div>
          </div>
        </div>

        {/* Image Upload */}
        <div className="space-y-4">
          <label className="text-xs font-black text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Screenshot (Optional)"} /></label>
          <div className="flex flex-col gap-4">
            {image ? (
              <div className="relative w-full h-[200px] md:h-[240px] rounded-2xl overflow-hidden border border-white/20 group">
                <ResilientImage src={image} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                <button
                  onClick={() => setImage(null)}
                  className="absolute top-4 right-4 p-2 bg-black/60 backdrop-blur-md rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => notify(localizeStatic('Feedback attachments are not supported yet.'))}
                className="w-full h-[200px] md:h-[240px] rounded-2xl bg-white/5 border-2 border-dashed border-white/10 flex flex-col items-center justify-center gap-3 text-gray-500 hover:bg-white/10 hover:border-purple-500/30 transition-all group"
              >
                <Camera className="w-10 h-10 group-hover:text-purple-400 transition-colors" />
              </button>
            )}
          </div>
        </div>

      </div>

      {/* Submit Button */}
      <div className="fixed bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#0a0514] via-[#0a0514] to-transparent z-40">
        <button
          disabled={!feedbackType || !description || !selectedTime || isSubmitting}
          onClick={handleSubmit}
          className={`w-full max-w-md mx-auto py-4 rounded-2xl font-black uppercase tracking-widest text-sm transition-all flex items-center justify-center gap-3 ${
            !feedbackType || !description || !selectedTime || isSubmitting
              ? 'bg-white/5 text-gray-600 border border-white/5 cursor-not-allowed'
              : 'bg-purple-600 text-white shadow-[0_0_30px_rgba(168,85,247,0.4)] active:scale-95 hover:brightness-110'
          }`}
        >
          {isSubmitting ? (
            <>
              <RefreshCw className="w-5 h-5 animate-spin" />
              <SourceLabel text={"Submitting..."} /></>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <SourceLabel text={"Submit Feedback"} /></>
          )}
        </button>
      </div>
    </div>
  );
};
