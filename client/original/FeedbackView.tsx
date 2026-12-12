import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  TICKET_ATTACHMENT_LIMIT,
  TICKET_BODY_MAX,
  TICKET_CATEGORIES,
  TICKET_IMAGE_MAX_BYTES,
  TICKET_IMAGE_MIMES,
  type SupportTicketView,
  type TicketStatus,
} from '@shared/tickets';
import { useApp } from '../app/AppContext';
import { RelativeEventTime } from '../components/RelativeEventTime';
import { businessApi } from '../services/businessApi';
import { useBackLabel } from './backLabel';
import { TicketAttachmentImage } from './TicketAttachmentImage';
import { formatTicketSubject, localizeTicketError, useTicketCopy } from './ticketCopy';
import { useActiveSessionGuard } from './useActiveSessionGuard';

type PendingImage = {
  id: string;
  file: File;
  previewUrl: string;
};

type FeedbackTarget = {
  tab?: 'SUBMIT' | 'MY_TICKETS';
  ticketId?: string;
} | null;

const STATUS_BADGE_STYLES: Record<TicketStatus, string> = {
  OPEN: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
  ASSIGNED: 'border-purple-400/40 bg-purple-500/20 text-purple-200',
  RESOLVED: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
};

function isValidTicketImage(file: File): boolean {
  return (TICKET_IMAGE_MIMES as readonly string[]).includes(file.type) &&
    file.size > 0 &&
    file.size <= TICKET_IMAGE_MAX_BYTES;
}

export const FeedbackView = ({
  onBack,
  onOpenDatePicker,
  selectedTime,
  onClearTime,
  initialTarget,
}: {
  onBack: () => void;
  onOpenDatePicker: (id: string, value: string, title: string) => void;
  selectedTime: string;
  onClearTime?: () => void;
  initialTarget?: FeedbackTarget;
}) => {
  const copy = useTicketCopy();
  const backLabel = useBackLabel();
  const { authToken, notify } = useApp();
  const captureSession = useActiveSessionGuard();

  const [activeTab, setActiveTab] = useState<'SUBMIT' | 'MY_TICKETS'>(
    initialTarget?.ticketId || initialTarget?.tab === 'MY_TICKETS' ? 'MY_TICKETS' : 'SUBMIT',
  );
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTarget?.ticketId ?? null);

  // Submit form state
  const [feedbackType, setFeedbackType] = useState('');
  const [description, setDescription] = useState('');
  const [submitImages, setSubmitImages] = useState<PendingImage[]>([]);
  const [submitFileError, setSubmitFileError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // My tickets state
  const [tickets, setTickets] = useState<SupportTicketView[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState(false);

  // Ticket detail state
  const [ticketDetail, setTicketDetail] = useState<SupportTicketView | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyImages, setReplyImages] = useState<PendingImage[]>([]);
  const [replyFileError, setReplyFileError] = useState('');
  const [isReplying, setIsReplying] = useState(false);

  // Lightbox preview
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  const submitFileInputRef = useRef<HTMLInputElement | null>(null);
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);
  const submitImagesRef = useRef<PendingImage[]>([]);
  const replyImagesRef = useRef<PendingImage[]>([]);
  const submitInputId = useId();
  const replyInputId = useId();

  useEffect(() => {
    submitImagesRef.current = submitImages;
  }, [submitImages]);

  useEffect(() => {
    replyImagesRef.current = replyImages;
  }, [replyImages]);

  useEffect(() => () => {
    submitImagesRef.current.forEach(item => URL.revokeObjectURL(item.previewUrl));
    replyImagesRef.current.forEach(item => URL.revokeObjectURL(item.previewUrl));
  }, []);

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.ticketId) {
      setActiveTab('MY_TICKETS');
      setSelectedTicketId(initialTarget.ticketId);
    } else if (initialTarget.tab) {
      setActiveTab(initialTarget.tab);
      setSelectedTicketId(null);
    }
  }, [initialTarget]);

  const loadTickets = useCallback(async () => {
    if (!authToken) return;
    const stillCurrent = captureSession();
    setTicketsLoading(true);
    setTicketsError(false);
    try {
      const list = await businessApi.listMyTickets(authToken);
      if (stillCurrent()) setTickets(list);
    } catch {
      if (stillCurrent()) setTicketsError(true);
    } finally {
      if (stillCurrent()) setTicketsLoading(false);
    }
  }, [authToken, captureSession]);

  const loadTicketDetail = useCallback(async (ticketId: string) => {
    if (!authToken) return;
    const stillCurrent = captureSession();
    setDetailLoading(true);
    setDetailError(false);
    try {
      const detail = await businessApi.getMyTicket(authToken, ticketId);
      if (stillCurrent()) {
        setTicketDetail(detail);
        setTickets(prev => {
          const exists = prev.some(row => row.id === detail.id);
          return exists ? prev.map(row => (row.id === detail.id ? detail : row)) : [detail, ...prev];
        });
      }
    } catch {
      if (stillCurrent()) setDetailError(true);
    } finally {
      if (stillCurrent()) setDetailLoading(false);
    }
  }, [authToken, captureSession]);

  useEffect(() => {
    if (!authToken) return;
    void loadTickets();
  }, [authToken, loadTickets]);

  useEffect(() => {
    if (!authToken || !selectedTicketId) {
      setTicketDetail(null);
      setDetailError(false);
      return;
    }
    const cached = tickets.find(row => row.id === selectedTicketId);
    if (cached) setTicketDetail(cached);
    void loadTicketDetail(selectedTicketId);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only fetch detail when ticketId or token changes
  }, [authToken, selectedTicketId]);

  const appendPendingImages = (
    incoming: FileList | null,
    current: PendingImage[],
    setImages: React.Dispatch<React.SetStateAction<PendingImage[]>>,
    setError: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    if (!incoming || incoming.length === 0) return;
    setError('');
    const files = Array.from(incoming);
    if (current.length + files.length > TICKET_ATTACHMENT_LIMIT) {
      setError(copy.tooManyFilesError);
      return;
    }
    const invalid = files.find(file => !isValidTicketImage(file));
    if (invalid) {
      setError(copy.invalidFileError);
      return;
    }
    const next = files.map(file => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImages(prev => [...prev, ...next]);
  };

  const removePendingImage = (
    id: string,
    setImages: React.Dispatch<React.SetStateAction<PendingImage[]>>,
    setError: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    setError('');
    setImages(prev => {
      const target = prev.find(item => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter(item => item.id !== id);
    });
  };

  const handleSubmit = async () => {
    if (!feedbackType || !description.trim() || !authToken || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitFileError('');
    const stillCurrent = captureSession();
    try {
      const uploaded: Array<{ key: string; name?: string }> = [];
      for (const item of submitImages) {
        uploaded.push(await businessApi.uploadTicketAttachment(authToken, item.file));
      }
      const composedBody = selectedTime
        ? `${description.trim()}\n${selectedTime}`
        : description.trim();
      const created = await businessApi.createTicket(authToken, feedbackType, composedBody, uploaded);
      if (!stillCurrent()) return;
      submitImages.forEach(item => URL.revokeObjectURL(item.previewUrl));
      setSubmitImages([]);
      setFeedbackType('');
      setDescription('');
      onClearTime?.();
      setTickets(prev => [created, ...prev.filter(row => row.id !== created.id)]);
      setActiveTab('MY_TICKETS');
      setSelectedTicketId(null);
      notify(copy.submittedToast);
    } catch (error) {
      if (stillCurrent()) {
        const message = localizeTicketError(error, copy);
        setSubmitFileError(message);
        notify(message);
      }
    } finally {
      if (stillCurrent()) setIsSubmitting(false);
    }
  };

  const handleSendReply = async () => {
    if (!authToken || !ticketDetail || ticketDetail.status === 'RESOLVED' || isReplying) return;
    const trimmed = replyBody.trim();
    if (!trimmed && replyImages.length === 0) return;
    setIsReplying(true);
    setReplyFileError('');
    const stillCurrent = captureSession();
    try {
      const uploaded: Array<{ key: string; name?: string }> = [];
      for (const item of replyImages) {
        uploaded.push(await businessApi.uploadTicketAttachment(authToken, item.file));
      }
      const updated = await businessApi.replyToTicket(authToken, ticketDetail.id, trimmed, uploaded);
      if (!stillCurrent()) return;
      replyImages.forEach(item => URL.revokeObjectURL(item.previewUrl));
      setReplyImages([]);
      setReplyBody('');
      setTicketDetail(updated);
      setTickets(prev => [updated, ...prev.filter(row => row.id !== updated.id)]);
      notify(copy.replySentToast);
    } catch (error) {
      if (stillCurrent()) {
        const message = localizeTicketError(error, copy);
        setReplyFileError(message);
        notify(message);
        if (error instanceof Error && error.message.includes('TICKET_ALREADY_RESOLVED')) {
          void loadTicketDetail(ticketDetail.id);
        }
      }
    } finally {
      if (stillCurrent()) setIsReplying(false);
    }
  };

  const handleHeaderBack = () => {
    if (selectedTicketId) {
      setSelectedTicketId(null);
      setReplyBody('');
      setReplyFileError('');
      replyImages.forEach(item => URL.revokeObjectURL(item.previewUrl));
      setReplyImages([]);
      void loadTickets();
      return;
    }
    onBack();
  };

  const totalAttachmentCount = (ticket: SupportTicketView) =>
    ticket.attachments.length + ticket.responses.reduce((sum, item) => sum + item.attachments.length, 0);

  return (
    <div className="flex flex-col min-h-screen bg-[#0a0514] pb-28">
      {/* Header */}
      <div className="p-4 flex items-center justify-between border-b border-white/5 sticky top-0 bg-[#0a0514]/90 backdrop-blur-md z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label={backLabel}
            onClick={handleHeaderBack}
            className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/5 rounded-full transition-colors"
          >
            <ArrowLeft className="w-6 h-6 text-white rtl:rotate-180" />
          </button>
          <h2 className="text-lg font-bold text-white truncate">
            {selectedTicketId ? copy.detailTitle : copy.pageTitle}
          </h2>
        </div>
        {!selectedTicketId && activeTab === 'MY_TICKETS' && (
          <button
            type="button"
            aria-label={copy.refresh}
            onClick={() => void loadTickets()}
            disabled={ticketsLoading}
            className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-white/5 hover:text-white transition-colors disabled:opacity-40"
          >
            <RefreshCw className={`w-5 h-5 ${ticketsLoading ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      {/* Top Tabs */}
      {!selectedTicketId && (
        <div className="px-5 pt-4">
          <div role="tablist" className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/5 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'SUBMIT'}
              onClick={() => setActiveTab('SUBMIT')}
              className={`min-h-11 rounded-xl px-3 text-xs font-bold ${
                activeTab === 'SUBMIT'
                  ? 'bg-purple-600 text-white shadow-[0_0_16px_rgba(168,85,247,0.35)]'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {copy.submitTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'MY_TICKETS'}
              onClick={() => {
                setActiveTab('MY_TICKETS');
                void loadTickets();
              }}
              className={`min-h-11 rounded-xl px-3 text-xs font-bold flex items-center justify-center gap-2 ${
                activeTab === 'MY_TICKETS'
                  ? 'bg-purple-600 text-white shadow-[0_0_16px_rgba(168,85,247,0.35)]'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <span>{copy.myTicketsTab}</span>
              {tickets.length > 0 && (
                <span className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  activeTab === 'MY_TICKETS' ? 'bg-white/20 text-white' : 'bg-white/10 text-gray-300'
                }`}>
                  {tickets.length}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Submit Feedback Tab */}
      {!selectedTicketId && activeTab === 'SUBMIT' && (
        <>
          <div className="p-5 space-y-6">
            {/* Type Selection */}
            <div className="space-y-3">
              <label className="block text-xs font-black text-gray-400 uppercase tracking-wider px-1">
                {copy.feedbackType}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {TICKET_CATEGORIES.map(typeId => (
                  <button
                    key={typeId}
                    type="button"
                    onClick={() => setFeedbackType(typeId)}
                    className={`min-h-11 px-4 py-3 rounded-2xl text-xs font-bold transition-all border ${
                      feedbackType === typeId
                        ? 'bg-purple-600 border-purple-400 text-white shadow-[0_0_15px_rgba(168,85,247,0.4)]'
                        : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    {copy.categories[typeId]}
                  </button>
                ))}
              </div>
            </div>

            {/* Time Selection */}
            <div className="space-y-3">
              <label className="block text-xs font-black text-gray-400 uppercase tracking-wider px-1">
                {copy.occurrenceTime}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenDatePicker('FEEDBACK_TIME', selectedTime, copy.occurrenceTimeTitle)}
                  className="flex-1 bg-white/5 border border-white/10 rounded-2xl px-4 py-3.5 text-start group hover:bg-white/10 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-semibold ${selectedTime ? 'text-white' : 'text-gray-500'}`}>
                      {selectedTime || copy.occurrenceTimePlaceholder}
                    </span>
                    <Calendar className="w-5 h-5 shrink-0 text-gray-500 group-hover:text-purple-400 transition-colors" />
                  </div>
                </button>
                {selectedTime && onClearTime && (
                  <button
                    type="button"
                    aria-label={copy.removeImage}
                    onClick={onClearTime}
                    className="inline-grid size-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Description */}
            <div className="space-y-3">
              <label htmlFor="ticket-description-input" className="block text-xs font-black text-gray-400 uppercase tracking-wider px-1">
                {copy.descriptionLabel}
              </label>
              <div className="relative">
                <textarea
                  id="ticket-description-input"
                  value={description}
                  maxLength={TICKET_BODY_MAX}
                  onChange={e => setDescription(e.target.value)}
                  placeholder={copy.descriptionPlaceholder}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 pb-9 text-sm text-white placeholder:text-gray-500 focus:ring-2 focus:ring-purple-500/50 min-h-[140px] outline-none transition-all resize-none"
                />
                <div dir="ltr" className="absolute bottom-3 end-4 text-[11px] font-semibold text-gray-500">
                  {description.length} / {TICKET_BODY_MAX}
                </div>
              </div>
            </div>

            {/* Image Upload */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <label htmlFor={submitInputId} className="text-xs font-black text-gray-400 uppercase tracking-wider">
                  {copy.screenshotsLabel}
                </label>
                <span dir="ltr" className="text-[11px] text-gray-500">
                  {submitImages.length} / {TICKET_ATTACHMENT_LIMIT}
                </span>
              </div>
              <p className="text-xs text-gray-500 px-1">{copy.screenshotsHint}</p>
              <input
                id={submitInputId}
                ref={submitFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={e => {
                  appendPendingImages(e.target.files, submitImages, setSubmitImages, setSubmitFileError);
                  e.target.value = '';
                }}
              />
              {submitFileError && (
                <p role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
                  {submitFileError}
                </p>
              )}
              <div className="grid grid-cols-3 gap-3">
                {submitImages.map(item => (
                  <div key={item.id} className="relative aspect-square rounded-2xl overflow-hidden border border-white/15 bg-white/5">
                    <img src={item.previewUrl} alt={item.file.name} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      aria-label={copy.removeImage}
                      onClick={() => removePendingImage(item.id, setSubmitImages, setSubmitFileError)}
                      className="absolute top-1.5 end-1.5 inline-grid size-7 place-items-center rounded-full bg-black/75 text-white hover:bg-black"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {submitImages.length < TICKET_ATTACHMENT_LIMIT && (
                  <button
                    type="button"
                    onClick={() => submitFileInputRef.current?.click()}
                    className="aspect-square rounded-2xl bg-white/5 border-2 border-dashed border-white/15 flex flex-col items-center justify-center gap-2 text-gray-400 hover:bg-white/10 hover:border-purple-400/40 hover:text-purple-200 transition-all p-2 text-center"
                  >
                    <Camera className="w-6 h-6" />
                    <span className="text-[11px] font-semibold leading-tight">{copy.addScreenshot}</span>
                  </button>
                )}
              </div>
            </div>
            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="button"
                disabled={!feedbackType || !description.trim() || isSubmitting}
                onClick={() => void handleSubmit()}
                className={`w-full py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2.5 ${
                  !feedbackType || !description.trim() || isSubmitting
                    ? 'bg-white/5 text-gray-600 border border-white/5 cursor-not-allowed'
                    : 'bg-purple-600 text-white shadow-[0_0_25px_rgba(168,85,247,0.4)] active:scale-95 hover:brightness-110'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>{copy.submitting}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 rtl:rotate-180" />
                    <span>{copy.submitButton}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </>
      )}

      {/* My Feedback List Tab */}
      {!selectedTicketId && activeTab === 'MY_TICKETS' && (
        <section aria-label={copy.myTicketsTab} className="p-5 space-y-3">
          {ticketsError ? (
            <div role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-center space-y-3">
              <p className="text-sm text-rose-200">{copy.loadTicketsFailed}</p>
              <button
                type="button"
                onClick={() => void loadTickets()}
                className="min-h-11 px-5 rounded-xl bg-white/10 text-sm font-bold text-white hover:bg-white/15"
              >
                {copy.retry}
              </button>
            </div>
          ) : ticketsLoading && tickets.length === 0 ? (
            <p role="status" className="py-12 text-center text-sm text-gray-400">
              {copy.loadingTickets}
            </p>
          ) : tickets.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/5 px-6 py-12 text-center space-y-4">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-purple-500/15 text-purple-300">
                <MessageSquare className="size-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">{copy.emptyTicketsTitle}</h3>
                <p className="text-xs leading-relaxed text-gray-400">{copy.emptyTicketsBody}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('SUBMIT')}
                className="min-h-11 px-5 rounded-xl bg-purple-600 text-xs font-bold text-white hover:bg-purple-500 transition-colors"
              >
                {copy.submitTab}
              </button>
            </div>
          ) : (
            <ul className="space-y-3">
              {tickets.map(ticket => {
                const attachmentsCount = totalAttachmentCount(ticket);
                return (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketId(ticket.id)}
                      className="w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-start hover:bg-white/10 active:scale-[0.99] transition-all space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              <bdi>{formatTicketSubject(ticket.subject, copy)}</bdi>
                            </span>
                            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE_STYLES[ticket.status]}`}>
                              {copy.statuses[ticket.status]}
                            </span>
                          </div>
                          <p className="text-xs text-gray-400 line-clamp-2 break-words">
                            <bdi>{ticket.body}</bdi>
                          </p>
                        </div>
                        <ChevronRight className="size-5 shrink-0 text-gray-500 mt-0.5 rtl:rotate-180" />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5 text-[11px] text-gray-400">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="size-3.5" />
                            <span>{copy.replyCount(ticket.responses.length)}</span>
                          </span>
                          {attachmentsCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-purple-300">
                              <ImageIcon className="size-3.5" />
                              <span>{copy.imageCount(attachmentsCount)}</span>
                            </span>
                          )}
                        </div>
                        <RelativeEventTime timestamp={ticket.updatedAt} className="text-[11px] text-gray-500" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Ticket Detail View */}
      {selectedTicketId && (
        <section aria-label={copy.detailTitle} className="p-5 space-y-5">
          {detailError && !ticketDetail ? (
            <div role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-center space-y-3">
              <p className="text-sm text-rose-200">{copy.loadTicketDetailFailed}</p>
              <button
                type="button"
                onClick={() => void loadTicketDetail(selectedTicketId)}
                className="min-h-11 px-5 rounded-xl bg-white/10 text-sm font-bold text-white hover:bg-white/15"
              >
                {copy.retry}
              </button>
            </div>
          ) : detailLoading && !ticketDetail ? (
            <p role="status" className="py-12 text-center text-sm text-gray-400">
              {copy.loadingTickets}
            </p>
          ) : ticketDetail && (
            <>
              {/* Original Ticket Card */}
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-white">
                      <bdi>{formatTicketSubject(ticketDetail.subject, copy)}</bdi>
                    </h3>
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE_STYLES[ticketDetail.status]}`}>
                      {copy.statuses[ticketDetail.status]}
                    </span>
                  </div>
                  <RelativeEventTime timestamp={ticketDetail.createdAt} className="text-xs text-gray-400" />
                </div>
                <div className="text-[11px] text-gray-500">
                  {copy.ticketIdLabel}: <bdi className="font-mono text-gray-300">{ticketDetail.id}</bdi>
                </div>
                <p className="text-sm text-gray-100 whitespace-pre-wrap break-words leading-relaxed">
                  <bdi>{ticketDetail.body}</bdi>
                </p>
                {ticketDetail.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {ticketDetail.attachments.map(att => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => setPreviewSrc(att.url)}
                        className="overflow-hidden rounded-xl border border-white/15 bg-black/20 hover:border-purple-400/50 transition-colors"
                      >
                        <TicketAttachmentImage
                          src={att.url}
                          alt={att.name || copy.screenshotsLabel}
                          fallbackText={copy.imageUnavailable}
                          className="size-24 object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Replies Thread */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-black uppercase tracking-wider text-gray-400">
                    {copy.repliesHeading} ({ticketDetail.responses.length})
                  </h4>
                  <button
                    type="button"
                    aria-label={copy.refresh}
                    onClick={() => void loadTicketDetail(ticketDetail.id)}
                    className="inline-flex items-center gap-1 text-xs text-purple-300 hover:text-purple-200"
                  >
                    <RefreshCw className={`size-3.5 ${detailLoading ? 'animate-spin' : ''}`} />
                    <span>{copy.refresh}</span>
                  </button>
                </div>

                {ticketDetail.responses.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center text-xs text-gray-400 leading-relaxed">
                    {copy.noRepliesYet}
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {ticketDetail.responses.map(reply => {
                      const isSupport = reply.authorRole === 'ADMIN';
                      return (
                        <li
                          key={reply.id}
                          className={`rounded-2xl border p-4 space-y-2.5 ${
                            isSupport
                              ? 'border-purple-400/35 bg-purple-600/15'
                              : 'border-white/10 bg-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              isSupport
                                ? 'bg-purple-500/25 text-purple-200'
                                : 'bg-white/10 text-gray-200'
                            }`}>
                              {isSupport && <ShieldCheck className="size-3.5" />}
                              <span>{isSupport ? copy.supportBadge : copy.youBadge}</span>
                            </span>
                            <RelativeEventTime timestamp={reply.createdAt} className="text-[11px] text-gray-400" />
                          </div>
                          {reply.body && (
                            <p className="text-sm text-white whitespace-pre-wrap break-words leading-relaxed">
                              <bdi>{reply.body}</bdi>
                            </p>
                          )}
                          {reply.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {reply.attachments.map(att => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => setPreviewSrc(att.url)}
                                  className="overflow-hidden rounded-xl border border-white/15 bg-black/20 hover:border-purple-400/50 transition-colors"
                                >
                                  <TicketAttachmentImage
                                    src={att.url}
                                    alt={att.name || copy.screenshotsLabel}
                                    fallbackText={copy.imageUnavailable}
                                    className="size-24 object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Follow-up Composer OR Resolved Lock Notice */}
              {ticketDetail.status === 'RESOLVED' ? (
                <div
                  role="status"
                  className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="size-5 shrink-0 text-emerald-300 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-emerald-200">{copy.resolvedTitle}</h4>
                      <p className="text-xs leading-relaxed text-emerald-100/80">{copy.resolvedBody}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(null);
                      setActiveTab('SUBMIT');
                    }}
                    className="w-full min-h-11 rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-xs font-bold text-emerald-100 hover:bg-emerald-500/25 transition-colors"
                  >
                    {copy.submitNewTicket}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
                  <label htmlFor="ticket-reply-input" className="block text-xs font-black uppercase tracking-wider text-gray-400">
                    {copy.replyLabel}
                  </label>
                  <textarea
                    id="ticket-reply-input"
                    value={replyBody}
                    maxLength={TICKET_BODY_MAX}
                    onChange={e => setReplyBody(e.target.value)}
                    placeholder={copy.replyPlaceholder}
                    className="w-full bg-[#0a0514]/70 border border-white/10 rounded-xl p-3.5 text-sm text-white placeholder:text-gray-500 focus:ring-2 focus:ring-purple-500/50 min-h-[96px] outline-none resize-none"
                  />
                  <input
                    id={replyInputId}
                    ref={replyFileInputRef}
                    type="file"
                    aria-label={copy.attachImage}
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={e => {
                      appendPendingImages(e.target.files, replyImages, setReplyImages, setReplyFileError);
                      e.target.value = '';
                    }}
                  />
                  {replyFileError && (
                    <p role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                      {replyFileError}
                    </p>
                  )}
                  {replyImages.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {replyImages.map(item => (
                        <div key={item.id} className="relative size-16 rounded-xl overflow-hidden border border-white/15">
                          <img src={item.previewUrl} alt={item.file.name} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            aria-label={copy.removeImage}
                            onClick={() => removePendingImage(item.id, setReplyImages, setReplyFileError)}
                            className="absolute top-1 end-1 inline-grid size-5 place-items-center rounded-full bg-black/75 text-white"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      disabled={replyImages.length >= TICKET_ATTACHMENT_LIMIT || isReplying}
                      onClick={() => replyFileInputRef.current?.click()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 text-xs font-semibold text-gray-200 hover:bg-white/10 disabled:opacity-40"
                    >
                      <Paperclip className="size-4" />
                      <span>{copy.attachImage}</span>
                    </button>
                    <button
                      type="button"
                      disabled={(!replyBody.trim() && replyImages.length === 0) || isReplying}
                      onClick={() => void handleSendReply()}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      {isReplying ? (
                        <>
                          <RefreshCw className="size-4 animate-spin" />
                          <span>{copy.sendingReply}</span>
                        </>
                      ) : (
                        <>
                          <Send className="size-4 rtl:rotate-180" />
                          <span>{copy.sendReply}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Image Preview Lightbox */}
      {previewSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.screenshotsLabel}
          className="fixed inset-0 z-[250] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPreviewSrc(null)}
        >
          <button
            type="button"
            aria-label={copy.closePreview}
            onClick={() => setPreviewSrc(null)}
            className="absolute top-4 end-4 inline-grid size-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="size-6" />
          </button>
          <div className="max-h-[85vh] max-w-full overflow-hidden rounded-2xl" onClick={e => e.stopPropagation()}>
            <TicketAttachmentImage
              src={previewSrc}
              alt={copy.screenshotsLabel}
              fallbackText={copy.imageUnavailable}
              className="max-h-[85vh] max-w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
