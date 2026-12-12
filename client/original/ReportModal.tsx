import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import React, { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Flag, Image as ImageIcon, ChevronRight } from 'lucide-react';
import { REPORT_ATTACHMENT_MAX_BYTES, REPORT_MAX_ATTACHMENTS, reportAttachmentMimes, type ReportAttachmentInput } from '@shared/moderation';
import { businessApi } from '../services/businessApi';
import { useApp } from '../app/AppContext';
import { useModerationCopy } from './moderationCopy';

export type ReportContext = 'USER' | 'POST';

export type ReportType =
  | 'PORNOGRAPHY'
  | 'HARASSMENT'
  | 'OFFLINE_TRANSACTION'
  | 'FRAUD'
  | 'OTHER'
  | 'FLAMEBAITING'
  | 'ADVERTISING'
  | 'SPAM';

const USER_REPORT_TYPES: ReportType[] = ['PORNOGRAPHY', 'HARASSMENT', 'OFFLINE_TRANSACTION', 'FRAUD', 'OTHER'];
const POST_REPORT_TYPES: ReportType[] = ['FLAMEBAITING', 'PORNOGRAPHY', 'ADVERTISING', 'SPAM', 'OTHER'];

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  PORNOGRAPHY: 'Pornography/Inappropriate',
  HARASSMENT: 'Harassment/Abuse',
  OFFLINE_TRANSACTION: 'Induced Offline Transaction',
  FRAUD: 'Fraudulent Behavior',
  OTHER: 'Other',
  FLAMEBAITING: 'Malicious Provocation',
  ADVERTISING: 'Advertising/Traffic Diversion',
  SPAM: 'Spam Content'
};

type UploadedReportImage = {
  key: string;
  name?: string;
  previewUrl: string;
};

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetName: string;
  context?: ReportContext;
  onSubmit: (report: { type: ReportType; description: string; images: ReportAttachmentInput[] }) => Promise<boolean>;
}

export const ReportModal = ({ isOpen, onClose, targetName: _targetName, context = 'USER', onSubmit }: ReportModalProps) => {
  const localizeStatic = useSourceCopy();
  const modCopy = useModerationCopy();
  const { authToken } = useApp();
  const [selectedType, setSelectedType] = useState<ReportType | null>(null);
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<UploadedReportImage[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState<'TYPE' | 'DETAILS'>('TYPE');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const types = context === 'USER' ? USER_REPORT_TYPES : POST_REPORT_TYPES;

  useEffect(() => {
    return () => {
      for (const item of images) URL.revokeObjectURL(item.previewUrl);
    };
  }, [images]);

  const handleTypeSelect = (type: ReportType) => {
    setSelectedType(type);
    setStep('DETAILS');
  };

  const reset = () => {
    for (const item of images) URL.revokeObjectURL(item.previewUrl);
    setSelectedType(null);
    setDescription('');
    setImages([]);
    setUploadError(null);
    setStep('TYPE');
  };

  const handleClose = () => {
    if (isSubmitting || isUploading) return;
    reset();
    onClose();
  };

  const handleSubmit = async () => {
    if (!selectedType || isUploading) return;
    setIsSubmitting(true);

    try {
      const submitted = await onSubmit({
        type: selectedType,
        description,
        images: images.map(item => ({ key: item.key, ...(item.name ? { name: item.name } : {}) })),
      });
      if (submitted) { reset(); onClose(); }
    } finally { setIsSubmitting(false); }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length || !authToken) return;
    setUploadError(null);
    if (images.length + files.length > REPORT_MAX_ATTACHMENTS) {
      setUploadError(modCopy.evidenceInvalidType);
      return;
    }
    for (const file of files) {
      if (!(reportAttachmentMimes as readonly string[]).includes(file.type) || !file.size || file.size > REPORT_ATTACHMENT_MAX_BYTES) {
        setUploadError(modCopy.evidenceInvalidType);
        return;
      }
    }
    setIsUploading(true);
    try {
      const next: UploadedReportImage[] = [];
      for (const file of files) {
        const uploaded = await businessApi.uploadReportAttachment(authToken, file);
        next.push({
          key: uploaded.key,
          name: uploaded.name,
          previewUrl: URL.createObjectURL(file),
        });
      }
      setImages(prev => [...prev, ...next]);
    } catch {
      setUploadError(modCopy.evidenceUploadError);
    } finally {
      setIsUploading(false);
    }
  };

  const removeImage = (index: number) => {
    setImages(prev => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
    setUploadError(null);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={handleClose}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            className="w-full max-w-md bg-[#1a0b2e] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-6 pb-0 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-500/20 flex items-center justify-center text-red-500">
                  <Flag className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white">{context === 'USER' ? <SourceLabel text={"Report User"} /> : <SourceLabel text={"Report Post"} />}</h3>
                </div>
              </div>
              <button
                type="button"
                aria-label={modCopy.appealClose}
                onClick={handleClose}
                className="p-2 hover:bg-white/5 rounded-full transition-colors"
              >
                <X className="w-6 h-6 text-gray-400" />
              </button>
            </div>

            <div className="p-6">
              {step === 'TYPE' ? (
                <div className="space-y-4">
                  <p className="text-xs font-bold text-gray-400 px-1"><SourceLabel text={"Please select report type (Required)"} /></p>
                  <div className="space-y-2">
                    {types.map((type) => (
                      <button
                        type="button"
                        key={type}
                        onClick={() => handleTypeSelect(type)}
                        className="w-full p-4 flex items-center justify-between bg-white/5 border border-white/5 rounded-2xl hover:bg-white/10 hover:border-white/10 transition-all active:scale-[0.98] group"
                      >
                        <span className="text-sm font-bold text-white group-hover:text-purple-400 transition-colors">
                          <SourceLabel text={REPORT_TYPE_LABELS[type]} />
                        </span>
                        <ChevronRight className="w-4 h-4 text-gray-600 group-hover:text-purple-400 transition-all rtl:rotate-180" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Selected Type Badge */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStep('TYPE')}
                      className="text-[10px] font-bold text-purple-400 uppercase tracking-widest hover:text-white transition-colors"
                    >
                      <SourceLabel text={"Change Type"} /></button>
                    <span className="px-3 py-1 bg-red-500/20 text-red-400 rounded-full text-[10px] font-black uppercase tracking-widest border border-red-500/20">
                      <SourceLabel text={REPORT_TYPE_LABELS[selectedType!]} />
                    </span>
                  </div>

                  {/* Description Input */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-400 px-1"><SourceLabel text={"Description (Optional)"} /></label>
                    <textarea
                      dir="auto"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={localizeStatic("Please provide details about the violation...")}
                      className="w-full min-h-[120px] p-4 bg-white/5 border border-white/5 rounded-2xl text-sm text-white placeholder:text-gray-600 focus:outline-none focus:border-purple-500/50 transition-all resize-none"
                    />
                  </div>

                  {/* Evidence Upload */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-xs font-bold text-gray-400"><SourceLabel text={"Evidence Screenshots (Optional)"} /></label>
                      <span className="text-[10px] font-medium text-gray-500">{modCopy.evidenceCount(images.length, REPORT_MAX_ATTACHMENTS)}</span>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      aria-label={modCopy.evidenceAdd}
                      className="sr-only"
                      onChange={event => { void handleFileChange(event); }}
                    />
                    <div className="grid grid-cols-4 gap-3">
                      {images.map((item, i) => (
                        <div key={item.key} className="relative aspect-square rounded-xl overflow-hidden border border-white/10 group">
                          <img src={item.previewUrl} alt="" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            aria-label={modCopy.evidenceRemove(i + 1)}
                            onClick={() => removeImage(i)}
                            className="absolute end-1 top-1 p-1 bg-black/70 backdrop-blur-md rounded-lg transition-opacity"
                          >
                            <X className="w-3 h-3 text-white" />
                          </button>
                        </div>
                      ))}
                      {images.length < REPORT_MAX_ATTACHMENTS && (
                        <button
                          type="button"
                          disabled={isUploading || isSubmitting}
                          onClick={() => fileInputRef.current?.click()}
                          className="aspect-square rounded-xl border-2 border-dashed border-white/10 hover:border-purple-500/50 hover:bg-purple-500/5 transition-all flex flex-col items-center justify-center gap-1 group disabled:opacity-50"
                        >
                          <ImageIcon className="w-5 h-5 text-gray-500 group-hover:text-purple-400 transition-colors" />
                          <span className="text-[10px] font-bold text-gray-500 group-hover:text-purple-400">{modCopy.evidenceAdd}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500 font-medium px-1">{isUploading ? modCopy.evidenceUploading : modCopy.evidenceHint}</p>
                    {uploadError && <p role="alert" className="px-1 text-xs text-red-300">{uploadError}</p>}
                  </div>

                  {/* Submit Button */}
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isSubmitting || isUploading}
                    className={`w-full py-4 rounded-2xl font-black transition-all active:scale-95 flex items-center justify-center gap-2 ${
                      isSubmitting || isUploading
                        ? 'bg-purple-600/50 text-white/50 cursor-not-allowed'
                        : 'bg-purple-600 text-white hover:bg-purple-500 shadow-lg shadow-purple-600/20'
                    }`}
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                        <span>{modCopy.reportSubmitting}</span>
                      </>
                    ) : (
                      <span>{modCopy.reportSubmit}</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
