import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import React, { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { X, Camera } from 'lucide-react';
import { BottomSheet, SheetAction } from '../components/ui/BottomSheet';
import { FlatRow, FlatRows } from '../components/ui/FlatRows';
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
  /** true = sent, false = failed (already told the user), 'attachments-rejected' = the server refused the images. */
  onSubmit: (report: { type: ReportType; description: string; images: ReportAttachmentInput[] }) => Promise<boolean | 'attachments-rejected'>;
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
      if (submitted === 'attachments-rejected') setUploadError(modCopy.evidenceRejected);
      else if (submitted) { reset(); onClose(); }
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

  const typeLabel = (type: ReportType) => <SourceLabel text={REPORT_TYPE_LABELS[type]} />;

  return (
    <BottomSheet open={isOpen} onClose={handleClose} initialFocus="sheet"
      title={<SourceLabel text={context === 'USER' ? 'Report User' : 'Report Post'} />}>
      {step === 'TYPE' || !selectedType ? <>
        <p className="px-4 pb-1 text-[13px] text-ink-2"><SourceLabel text={"Please select report type (Required)"} /></p>
        <FlatRows>
          {types.map(type => <FlatRow key={type} title={typeLabel(type)} onClick={() => handleTypeSelect(type)} />)}
        </FlatRows>
      </> : (
        <div className="px-4">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <b className="min-w-0 text-[15px] font-bold [overflow-wrap:anywhere]">{typeLabel(selectedType)}</b>
            <button type="button" onClick={() => setStep('TYPE')} className="-me-2 min-h-11 shrink-0 px-2 text-sm font-semibold text-brand-ink">
              <SourceLabel text={"Change Type"} />
            </button>
          </div>

          <label className="mt-2 block">
            <span className="mb-1.5 block text-[13px] font-semibold text-ink-2"><SourceLabel text={"Description (Optional)"} /></span>
            <textarea
              dir="auto"
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={localizeStatic("Please provide details about the violation...")}
              className="block h-[110px] w-full resize-none rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 py-3 text-ink outline-none placeholder:text-ink-3 focus:border-brand"
            />
          </label>

          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-ink-2"><SourceLabel text={"Evidence Screenshots (Optional)"} /></span>
            <span className="shrink-0 text-xs text-ink-3">{modCopy.evidenceCount(images.length, REPORT_MAX_ATTACHMENTS)}</span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={images.length >= REPORT_MAX_ATTACHMENTS}
            aria-label={modCopy.evidenceAdd}
            className="sr-only"
            onChange={event => { void handleFileChange(event); }}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {images.map((item, i) => (
              <div key={item.key} className="relative size-[72px] overflow-hidden rounded-[10px]">
                <img src={item.previewUrl} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label={modCopy.evidenceRemove(i + 1)}
                  onClick={() => removeImage(i)}
                  className="absolute end-0 top-0 grid size-11 place-items-start justify-items-end p-1"
                >
                  <span className="grid size-5 place-items-center rounded-full bg-black/70"><X className="size-3 text-white" aria-hidden="true" /></span>
                </button>
              </div>
            ))}
            {images.length < REPORT_MAX_ATTACHMENTS && (
              <button
                type="button"
                aria-label={modCopy.evidenceAdd}
                disabled={isUploading || isSubmitting}
                onClick={() => fileInputRef.current?.click()}
                className="grid size-[72px] place-items-center rounded-[10px] border-[1.5px] border-dashed border-surface-3 text-ink-2 disabled:opacity-50"
              >
                <Camera className="size-6" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="pt-2 text-[12.5px] text-ink-3">{isUploading ? modCopy.evidenceUploading : modCopy.evidenceHint}</p>
          {uploadError && <p role="alert" className="pt-1 text-[13px] text-rose-300">{uploadError}</p>}

          <SheetAction className="mt-4" onClick={handleSubmit} disabled={isSubmitting || isUploading}>
            {isSubmitting ? (
              <>
                <span className="size-4 animate-spin rounded-full border-2 border-surface-3 border-t-white" aria-hidden="true" />
                <span>{modCopy.reportSubmitting}</span>
              </>
            ) : (
              <span>{modCopy.reportSubmit}</span>
            )}
          </SheetAction>
        </div>
      )}
    </BottomSheet>
  );
};
