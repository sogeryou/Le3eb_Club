import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Paperclip,
  RefreshCw,
  Send,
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
import { SheetAction } from '../components/ui/BottomSheet';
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

// Small grey caption above each field (prototype `.lbl`).
const fieldLabel = 'px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2';

const STATUS_TEXT_STYLES: Record<TicketStatus, string> = {
  OPEN: 'text-amber-300',
  ASSIGNED: 'text-brand-ink',
  RESOLVED: 'text-emerald-300',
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

  return (
    <div className="flex flex-col min-h-screen bg-canvas pb-10">
      {/* Header */}
      <div className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-2 bg-canvas/90 px-1 backdrop-blur-md">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            aria-label={backLabel}
            onClick={handleHeaderBack}
            className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-surface-1 rounded-full transition-colors"
          >
            <ArrowLeft className="w-6 h-6 text-ink rtl:rotate-180" />
          </button>
          <h2 className="text-lg font-bold text-ink truncate">
            {selectedTicketId ? copy.detailTitle : copy.pageTitle}
          </h2>
        </div>
        {(selectedTicketId || activeTab === 'MY_TICKETS') && (
          <button
            type="button"
            aria-label={copy.refresh}
            onClick={() => void (selectedTicketId ? loadTicketDetail(selectedTicketId) : loadTickets())}
            disabled={selectedTicketId ? detailLoading : ticketsLoading}
            className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-1 hover:text-white transition-colors disabled:opacity-40"
          >
            <RefreshCw className={`w-5 h-5 ${(selectedTicketId ? detailLoading : ticketsLoading) ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      {/* Top Tabs */}
      {!selectedTicketId && (
        <div role="tablist" className="mx-4 mb-2 mt-1 flex rounded-xl bg-surface-1 p-[3px]">
          {(['SUBMIT', 'MY_TICKETS'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => {
                setActiveTab(tab);
                if (tab === 'MY_TICKETS') void loadTickets();
              }}
              className={`flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[9px] px-2 text-center text-sm font-semibold leading-tight ${
                activeTab === tab ? 'bg-surface-3 text-ink' : 'text-ink-2'
              }`}
            >
              <span>{tab === 'SUBMIT' ? copy.submitTab : copy.myTicketsTab}</span>
              {tab === 'MY_TICKETS' && tickets.length > 0 && (
                <span className={`rounded-lg px-1.5 text-[11px] text-ink-2 ${activeTab === tab ? 'bg-surface-2' : 'bg-surface-3'}`}>{tickets.length}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Submit Feedback Tab */}
      {!selectedTicketId && activeTab === 'SUBMIT' && (
        <div>
          {/* Type Selection */}
          <h3 className={fieldLabel}>{copy.feedbackType}</h3>
          <div className="grid grid-cols-2 gap-x-2.5 px-4">
            {TICKET_CATEGORIES.map(typeId => (
              <button
                key={typeId}
                type="button"
                aria-pressed={feedbackType === typeId}
                onClick={() => setFeedbackType(typeId)}
                className="group grid min-h-11 min-w-0 items-center"
              >
                <span className={`flex min-h-[34px] items-center justify-center rounded-[17px] px-3.5 py-1 text-center text-sm font-semibold leading-tight transition-colors ${
                  feedbackType === typeId ? 'bg-white text-canvas' : 'bg-surface-1 text-ink-2'
                }`}>
                  {copy.categories[typeId]}
                </span>
              </button>
            ))}
          </div>

          {/* Time Selection */}
          <h3 className={fieldLabel}>{copy.occurrenceTime}</h3>
          <div className="mx-4 flex min-h-[50px] items-center rounded-xl bg-surface-1">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => onOpenDatePicker('FEEDBACK_TIME', selectedTime, copy.occurrenceTimeTitle)}
              className="flex min-h-[50px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-3.5 text-start"
            >
              <span className={selectedTime ? 'text-ink' : 'text-ink-3'}>
                {selectedTime || copy.occurrenceTimePlaceholder}
              </span>
              {!(selectedTime && onClearTime) && <Calendar className="size-5 shrink-0 text-ink-3" aria-hidden="true" />}
            </button>
            {selectedTime && onClearTime && (
              <button
                type="button"
                aria-label={copy.removeImage}
                onClick={onClearTime}
                className="inline-grid size-11 shrink-0 place-items-center rounded-full text-ink-2"
              >
                <X className="size-5" />
              </button>
            )}
          </div>

          {/* Description */}
          <div className={`flex items-baseline justify-between gap-2 ${fieldLabel}`}>
            <label htmlFor="ticket-description-input">{copy.descriptionLabel}</label>
            <span dir="ltr" className="shrink-0 font-medium text-ink-3">{description.length} / {TICKET_BODY_MAX}</span>
          </div>
          <div className="px-4">
            <textarea
              id="ticket-description-input"
              value={description}
              maxLength={TICKET_BODY_MAX}
              onChange={e => setDescription(e.target.value)}
              placeholder={copy.descriptionPlaceholder}
              className="block h-[110px] w-full resize-none rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 py-3 text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:bg-canvas"
            />
          </div>

          {/* Image Upload */}
          <div className={`flex items-baseline justify-between gap-2 ${fieldLabel}`}>
            <label htmlFor={submitInputId}>{copy.screenshotsLabel}</label>
            <span dir="ltr" className="shrink-0 font-medium text-ink-3">{submitImages.length} / {TICKET_ATTACHMENT_LIMIT}</span>
          </div>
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
          <div className="flex flex-wrap gap-2 px-4">
            {submitImages.map(item => (
              <div key={item.id} className="relative size-[72px] overflow-hidden rounded-[10px] bg-surface-1">
                <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label={copy.removeImage}
                  onClick={() => removePendingImage(item.id, setSubmitImages, setSubmitFileError)}
                  className="absolute end-0 top-0 grid size-11 place-items-start justify-items-end p-1"
                >
                  <span className="grid size-[22px] place-items-center rounded-full bg-surface-3 text-ink"><X className="size-3.5" aria-hidden="true" /></span>
                </button>
              </div>
            ))}
            {submitImages.length < TICKET_ATTACHMENT_LIMIT && (
              <button
                type="button"
                aria-label={copy.addScreenshot}
                onClick={() => submitFileInputRef.current?.click()}
                className="grid size-[72px] place-items-center rounded-[10px] border-[1.5px] border-dashed border-surface-3 text-ink-2"
              >
                <Camera className="size-6" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="px-4 pt-1.5 text-[12.5px] text-ink-3">{copy.screenshotsHint}</p>
          {submitFileError && (
            <p role="alert" className="px-4 pt-1 text-[13px] text-rose-300">
              {submitFileError}
            </p>
          )}

          {/* Submit Button */}
          <div className="px-4 pb-6 pt-3">
            <SheetAction
              disabled={!feedbackType || !description.trim() || isSubmitting}
              onClick={() => void handleSubmit()}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="size-5 animate-spin" aria-hidden="true" />
                  <span>{copy.submitting}</span>
                </>
              ) : (
                <>
                  <Send className="size-[18px] rtl:rotate-180" aria-hidden="true" />
                  <span>{copy.submitButton}</span>
                </>
              )}
            </SheetAction>
          </div>
        </div>
      )}

      {/* My Feedback List Tab */}
      {!selectedTicketId && activeTab === 'MY_TICKETS' && (
        <section aria-label={copy.myTicketsTab} className="px-4">
          {ticketsError ? (
            <div role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-center space-y-3">
              <p className="text-sm text-rose-200">{copy.loadTicketsFailed}</p>
              <button
                type="button"
                onClick={() => void loadTickets()}
                className="min-h-11 px-5 rounded-xl bg-surface-2 text-sm font-bold text-ink hover:bg-surface-3"
              >
                {copy.retry}
              </button>
            </div>
          ) : ticketsLoading && tickets.length === 0 ? (
            <p role="status" className="py-12 text-center text-sm text-ink-2">
              {copy.loadingTickets}
            </p>
          ) : tickets.length === 0 ? (
            <div className="px-3 py-14 text-center text-ink-2">
              <h3 className="pb-1 text-base font-bold text-ink">{copy.emptyTicketsTitle}</h3>
              <p>{copy.emptyTicketsBody}</p>
              <SheetAction className="mt-4" onClick={() => setActiveTab('SUBMIT')}>{copy.submitTab}</SheetAction>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {tickets.map(ticket => (
                <li key={ticket.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedTicketId(ticket.id)}
                    className="w-full py-3.5 text-start space-y-1 hover:bg-surface-1 transition-colors"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-bold text-ink truncate">
                        <bdi>{formatTicketSubject(ticket.subject, copy)}</bdi>
                      </span>
                      <RelativeEventTime timestamp={ticket.updatedAt} className="shrink-0 text-[11px] text-ink-3" />
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 truncate text-xs text-ink-2">
                        <bdi>{ticket.body}</bdi>
                      </p>
                      <span className={`shrink-0 text-[11px] font-semibold ${STATUS_TEXT_STYLES[ticket.status]}`}>
                        {copy.statuses[ticket.status]}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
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
                className="min-h-11 px-5 rounded-xl bg-surface-2 text-sm font-bold text-ink hover:bg-surface-3"
              >
                {copy.retry}
              </button>
            </div>
          ) : detailLoading && !ticketDetail ? (
            <p role="status" className="py-12 text-center text-sm text-ink-2">
              {copy.loadingTickets}
            </p>
          ) : ticketDetail && (
            <>
              {/* Category and status only; the conversation reads like a chat. */}
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-ink">
                  <bdi>{formatTicketSubject(ticketDetail.subject, copy)}</bdi>
                </h3>
                <span className={`text-xs font-semibold ${STATUS_TEXT_STYLES[ticketDetail.status]}`}>
                  {copy.statuses[ticketDetail.status]}
                </span>
              </div>

              <ul className="space-y-3">
                {[
                  { id: ticketDetail.id, authorRole: 'USER' as const, body: ticketDetail.body, createdAt: ticketDetail.createdAt, attachments: ticketDetail.attachments },
                  ...ticketDetail.responses,
                ].map(message => {
                  const isSupport = message.authorRole === 'ADMIN';
                  return (
                    <li key={message.id} className={`flex flex-col gap-1 ${isSupport ? 'items-start' : 'items-end'}`}>
                      <span className="px-1 text-[11px] text-ink-3">
                        <span>{isSupport ? copy.supportBadge : copy.youBadge}</span>
                        <span aria-hidden="true"> · </span>
                        <RelativeEventTime timestamp={message.createdAt} />
                      </span>
                      {message.body && (
                        <p className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words leading-relaxed ${
                          isSupport ? 'bg-surface-2 text-ink rounded-ss-md' : 'bg-brand text-white rounded-se-md'
                        }`}>
                          <bdi>{message.body}</bdi>
                        </p>
                      )}
                      {message.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {message.attachments.map(att => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => setPreviewSrc(att.url)}
                              className="overflow-hidden rounded-xl"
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

              {/* Follow-up Composer OR Resolved Lock Notice */}
              {ticketDetail.status === 'RESOLVED' ? (
                <p role="status" className="pt-2 text-center text-sm text-ink-2">
                  {copy.resolvedTitle}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(null);
                      setActiveTab('SUBMIT');
                    }}
                    className="min-h-11 font-semibold text-brand-ink hover:text-brand-ink"
                  >
                    {copy.resubmit}
                  </button>
                </p>
              ) : (
                <div className="space-y-3 border-t border-line pt-4">
                  <label htmlFor="ticket-reply-input" className="block text-xs font-black text-ink-2">
                    {copy.replyLabel}
                  </label>
                  <textarea
                    id="ticket-reply-input"
                    value={replyBody}
                    maxLength={TICKET_BODY_MAX}
                    onChange={e => setReplyBody(e.target.value)}
                    placeholder={copy.replyPlaceholder}
                    className="w-full bg-canvas/70 border border-line rounded-xl p-3.5 text-sm text-ink placeholder:text-ink-3 focus:ring-2 focus:ring-brand/50 min-h-[96px] outline-none resize-none"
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
                        <div key={item.id} className="relative size-16 rounded-xl overflow-hidden border border-line">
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
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface-1 px-3.5 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-40"
                    >
                      <Paperclip className="size-4" />
                      <span>{copy.attachImage}</span>
                    </button>
                    <button
                      type="button"
                      disabled={(!replyBody.trim() && replyImages.length === 0) || isReplying}
                      onClick={() => void handleSendReply()}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-xs font-bold text-white hover:bg-brand/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
            className="absolute top-4 end-4 inline-grid size-11 place-items-center rounded-full bg-surface-3 text-ink hover:bg-surface-3"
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
