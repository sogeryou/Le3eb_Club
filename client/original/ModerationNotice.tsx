import { useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { APPEAL_REASON_MAX_LENGTH, type ContentModerationView, type ModerationTargetType } from '@shared/moderation';
import { CommunityImage } from './CommunityImage';
import { CommunityDialog } from './CommunityPostMenu';
import { useModerationCopy } from './moderationCopy';

const control = 'min-h-11 rounded-xl px-4 text-sm font-semibold transition-colors';
const field = 'w-full rounded-xl border border-white/15 bg-[#11091d] p-3 text-sm text-white placeholder:text-gray-500 focus:border-purple-400 focus:outline-none';

export function ModerationAppealDialog({
  targetType,
  targetId,
  postId,
  existingAppeal,
  onSubmit,
  onClose,
}: {
  targetType: ModerationTargetType;
  targetId: string;
  postId: string;
  existingAppeal?: ContentModerationView['appeal'];
  onSubmit: (input: { targetType: ModerationTargetType; targetId: string; postId: string; reason: string }) => Promise<void>;
  onClose: () => void;
}) {
  const copy = useModerationCopy();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function handleSubmit() {
    const trimmed = reason.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(false);
    try {
      await onSubmit({ targetType, targetId, postId, reason: trimmed });
      onClose();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <CommunityDialog title={existingAppeal ? copy.viewAppeal : copy.appealDialogTitle} onClose={() => { if (!busy) onClose(); }}>
      {existingAppeal ? (
        <div className="space-y-4">
          <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${
            existingAppeal.status === 'PENDING'
              ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
              : existingAppeal.status === 'REJECTED'
                ? 'border-red-400/35 bg-red-500/15 text-red-200'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
          }`}>
            {existingAppeal.status === 'PENDING' && <Clock aria-hidden="true" className="size-3.5" />}
            {existingAppeal.status === 'REJECTED' && <XCircle aria-hidden="true" className="size-3.5" />}
            {existingAppeal.status === 'APPROVED' && <CheckCircle2 aria-hidden="true" className="size-3.5" />}
            <span>
              {existingAppeal.status === 'PENDING'
                ? copy.appealStatusPending
                : existingAppeal.status === 'REJECTED'
                  ? copy.appealStatusRejected
                  : copy.appealStatusApproved}
            </span>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-semibold text-gray-400">{copy.appealYourReason}</div>
            <p dir="auto" className="whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-[#11091d] p-3 text-sm text-gray-100">
              {existingAppeal.reason}
            </p>
          </div>
          {existingAppeal.reviewNote && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-gray-400">{copy.supportNoteLabel}</div>
              <p dir="auto" className="whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-[#11091d] p-3 text-sm text-gray-200">
                {existingAppeal.reviewNote}
              </p>
            </div>
          )}
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={`${control} border border-white/15 hover:bg-white/10`}>
              {copy.appealClose}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <p className="text-sm leading-relaxed text-gray-300">{copy.appealDialogHint}</p>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-gray-300">{copy.appealReasonLabel}</span>
            <textarea
              dir="auto"
              rows={4}
              maxLength={APPEAL_REASON_MAX_LENGTH}
              value={reason}
              onChange={event => setReason(event.target.value)}
              placeholder={copy.appealReasonPlaceholder}
              disabled={busy}
              className={field}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {copy.appealError}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className={`${control} border border-white/15 hover:bg-white/10`}
            >
              {copy.appealCancel}
            </button>
            <button
              type="submit"
              disabled={busy || !reason.trim()}
              className={`${control} bg-purple-700 text-white enabled:hover:bg-purple-600 disabled:opacity-45`}
            >
              {busy ? copy.appealSubmitting : copy.appealSubmitAction}
            </button>
          </div>
        </form>
      )}
    </CommunityDialog>
  );
}

export function ModerationBanner({
  targetType,
  targetId,
  postId,
  moderation,
  originalContent,
  originalImages,
  compact = false,
  onAppeal,
}: {
  targetType: ModerationTargetType;
  targetId: string;
  postId: string;
  moderation: ContentModerationView;
  originalContent?: string;
  originalImages?: string[];
  compact?: boolean;
  onAppeal?: (input: { targetType: ModerationTargetType; targetId: string; postId: string; reason: string }) => Promise<void>;
}) {
  const copy = useModerationCopy();
  const [dialogOpen, setDialogOpen] = useState(false);

  // Restored content shows as a normal post: no badge (owner rule, 2026-12-12).
  if (moderation.status === 'RESTORED') return null;

  const appeal = moderation.appeal;
  const title = targetType === 'COMMUNITY_POST' ? copy.postRemovedTitle : copy.commentRemovedTitle;
  const originalLabel = targetType === 'COMMUNITY_POST' ? copy.originalPostLabel : copy.originalCommentLabel;
  const reasonLabel = copy.takedownReasons[moderation.reasonCode ?? 'OTHER'] ?? copy.takedownReasons.OTHER;
  const hasOriginalPreview = Boolean(originalContent?.trim() || originalImages?.length);
  const appealStatus = appeal?.status === 'PENDING'
    ? copy.appealStatusPending
    : appeal?.status === 'REJECTED' ? copy.appealStatusRejected : copy.appealStatusApproved;

  // One line of notice where the content is, the content itself, and an appeal text link. No boxes.
  return (
    <div
      data-testid={`moderation-takedown-${targetId}`}
      onClick={event => event.stopPropagation()}
      className={compact ? 'space-y-1' : 'space-y-2'}
    >
      <p className="text-sm text-amber-300">
        <span className="font-semibold">{title}</span>
        <span aria-hidden="true"> · </span>
        <span data-testid={`moderation-reason-${targetId}`}>{copy.reasonLabel}: {reasonLabel}</span>
      </p>
      {moderation.supportNote && (
        <p data-testid={`moderation-support-note-${targetId}`} className="text-xs text-gray-400">
          {copy.supportNoteLabel}: <bdi dir="auto">{moderation.supportNote}</bdi>
        </p>
      )}
      {hasOriginalPreview && (
        <div data-testid={`moderation-original-preview-${targetId}`} className="space-y-2 opacity-60">
          <span className="sr-only">{originalLabel}</span>
          {originalContent && (
            <p dir="auto" className={`whitespace-pre-wrap break-words leading-relaxed text-gray-200 ${compact ? 'text-sm' : 'text-base'}`}>
              {originalContent}
            </p>
          )}
          {originalImages && originalImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {originalImages.slice(0, 4).map((src, index) => (
                <div key={`${src}-${index}`} className="size-20 overflow-hidden rounded-lg bg-white/5">
                  <CommunityImage src={src} alt="" className="size-full object-cover" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {(appeal || onAppeal) && (
        <div className="flex flex-wrap items-center gap-x-3 text-sm">
          {appeal && (
            <span
              data-testid={`moderation-appeal-status-${targetId}`}
              className={appeal.status === 'PENDING' ? 'text-amber-300' : appeal.status === 'REJECTED' ? 'text-red-300' : 'text-emerald-300'}
            >
              {appealStatus}
            </span>
          )}
          {onAppeal && (
            <button
              type="button"
              data-testid={`moderation-appeal-btn-${targetId}`}
              onClick={() => setDialogOpen(true)}
              className="min-h-11 font-semibold text-purple-300 hover:text-purple-200"
            >
              {appeal ? copy.viewAppeal : copy.submitAppeal}
            </button>
          )}
        </div>
      )}
      {appeal?.reviewNote && (
        <p data-testid={`moderation-appeal-note-${targetId}`} className="text-xs text-gray-400">
          {copy.supportNoteLabel}: <bdi dir="auto">{appeal.reviewNote}</bdi>
        </p>
      )}

      {dialogOpen && onAppeal && (
        <ModerationAppealDialog
          targetType={targetType}
          targetId={targetId}
          postId={postId}
          existingAppeal={appeal}
          onSubmit={onAppeal}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </div>
  );
}
