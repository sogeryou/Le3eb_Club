import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { ArrowLeft, ChevronDown, Image as ImageIcon, X } from 'lucide-react';
import {
  communityImageTypes, communityMaxImageBytes, communityMaxImages, communityMaxTotalBytes, communityPostLimit,
} from '@shared/community';
import type { Game } from '@shared/types';
import { CommunityGamePicker } from './CommunityGamePicker';
import { useCommunityCopy, type CommunityLanguage } from './communityCopy';
import { useI18n } from '../i18n/I18nProvider';
import { restrictionMessage } from '../i18n/restrictionCopy';
import { wordlistBlock, wordlistMessage } from '../i18n/wordlistCopy';


type DraftImage = { file: File; url: string };

export function CommunityComposer({ open, onClose, games, initialGame, language, onPublish }: {
  open: boolean;
  onClose: () => void;
  games: Game[];
  initialGame: Game | null;
  language: CommunityLanguage;
  onPublish: (clientId: string, content: string, gameId: string | null, images: File[]) => Promise<void>;
}) {
  const copy = useCommunityCopy(language);
  const { locale } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const urls = useRef(new Set<string>());
  const [category, setCategory] = useState<Game | null>(null);
  const [showGamePicker, setShowGamePicker] = useState(false);
  const [content, setContent] = useState('');
  const [images, setImages] = useState<DraftImage[]>([]);
  const [imageError, setImageError] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | false>(false);
  // The server refused the wording: said under the text box until the text changes. Text and images stay.
  const [textBlocked, setTextBlocked] = useState(false);
  const requestId = useRef<string | null>(null);
  const hasDraft = content.length > 0 || images.length > 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) {
      if (!hasDraft) setCategory(initialGame);
      dialog.showModal();
    } else if (!open && dialog?.open) {
      dialog.close();
    }
  }, [open, initialGame, hasDraft]);

  useEffect(() => {
    const imageUrls = urls.current;
    return () => imageUrls.forEach(url => URL.revokeObjectURL(url));
  }, []);

  function addImages(event: ChangeEvent<HTMLInputElement>) {
    const input: HTMLInputElement = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;

    const totalBytes = [...images.map(image => image.file), ...files].reduce((total, file) => total + file.size, 0);
    if (images.length + files.length > communityMaxImages || totalBytes > communityMaxTotalBytes ||
      files.some(file => !communityImageTypes.some(type => type === file.type) || file.size === 0 || file.size > communityMaxImageBytes)) {
      setImageError(true);
      return;
    }

    const selected = files.map(file => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { file, url };
    });
    requestId.current = null;
    setImageError(false);
    setImages(previous => [...previous, ...selected]);
  }

  function removeImage(url: string) {
    requestId.current = null;
    URL.revokeObjectURL(url);
    urls.current.delete(url);
    setImageError(false);
    setImages(previous => previous.filter(image => image.url !== url));
  }

  async function publish() {
    if (publishing || (!content.trim() && !images.length)) return;
    setPublishing(true);
    setPublishError(false);
    setTextBlocked(false);
    requestId.current ??= crypto.randomUUID();
    try {
      await onPublish(requestId.current, content, category?.id ?? null, images.map(image => image.file));
      urls.current.forEach(url => URL.revokeObjectURL(url));
      urls.current.clear();
      requestId.current = null;
      setContent('');
      setImages([]);
      setImageError(false);
      onClose();
    } catch (failure) {
      if (wordlistBlock(failure)) setTextBlocked(true);
      else setPublishError(restrictionMessage(locale, failure) ?? copy.publishError);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="community-composer-title"
      onCancel={event => { event.preventDefault(); if (!publishing) onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-canvas text-ink backdrop:bg-canvas"
    >
      <div className="mx-auto flex min-h-full max-w-2xl flex-col">
        <header className="sticky top-0 z-10 flex min-h-[52px] items-center gap-1.5 bg-canvas px-1 pt-[env(safe-area-inset-top)] sm:px-4">
          <button type="button" aria-label={copy.back} disabled={publishing} onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40">
            <ArrowLeft aria-hidden="true" className="size-6 rtl:rotate-180" />
          </button>
          <h2 id="community-composer-title" className="min-w-0 truncate text-lg font-bold">{copy.newPost}</h2>
        </header>
        <div className="w-full px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6">
          <div className="mt-4">
            <span id="community-post-game-label" className="mb-1.5 block text-[13px] font-semibold text-ink-2">{copy.game}</span>
            <button
              type="button"
              aria-haspopup="dialog"
              disabled={publishing}
              aria-label={`${copy.chooseCategory}: ${category?.name ?? copy.general}`}
              onClick={() => setShowGamePicker(true)}
              className="flex h-[50px] w-full items-center gap-3 rounded-xl bg-surface-1 px-3.5 text-start hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink"
            >
              <bdi className="min-w-0 flex-1 truncate">{category?.name ?? copy.general}</bdi>
              <ChevronDown aria-hidden="true" className="size-[18px] shrink-0 text-ink-2" />
            </button>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px] font-semibold text-ink-2">
              <label htmlFor="community-post-text">{copy.body}</label>
              <bdi dir="ltr" className="shrink-0 font-medium tabular-nums">
                {images.length > 0 && `${images.length} / ${communityMaxImages} · `}{content.length} / {communityPostLimit}
              </bdi>
            </div>
            <textarea
              id="community-post-text"
              dir={content ? 'auto' : undefined}
              maxLength={communityPostLimit}
              value={content}
              disabled={publishing}
              onChange={event => { requestId.current = null; setTextBlocked(false); setContent(event.target.value); }}
              aria-invalid={textBlocked || undefined}
              aria-describedby={textBlocked ? 'community-post-text-error' : undefined}
              placeholder={copy.placeholder}
              className="block h-[120px] w-full resize-none rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 py-3 text-base leading-snug outline-none placeholder:text-ink-3 focus:border-brand"
            />
            {textBlocked && <p role="alert" id="community-post-text-error" className="mt-2 text-sm text-red-300">{wordlistMessage(locale, 'post')}</p>}
          </div>

          {images.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {images.map(({ file, url }, index) => (
                <li key={url} className="relative size-[72px]">
                  <img src={url} alt={file.name} className="size-full rounded-[10px] object-cover" />
                  {/* 44px touch target around a 22px badge on the corner. */}
                  <button type="button" aria-label={copy.removeImage(index + 1)} disabled={publishing} onClick={() => removeImage(url)} className="absolute -end-4 -top-4 grid size-11 place-items-center rounded-full">
                    <span className="grid size-[22px] place-items-center rounded-full bg-surface-3 text-ink"><X aria-hidden="true" className="size-3.5" /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {images.length < communityMaxImages && (
            <label className="relative mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg text-[14.5px] font-bold text-brand-ink hover:text-brand-ink focus-within:outline-2 focus-within:outline-brand-ink">
              <ImageIcon aria-hidden="true" className="size-6" />
              {copy.addImages}
              <input type="file" disabled={publishing} aria-label={copy.addImages} multiple accept={communityImageTypes.join(',')} onChange={addImages} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
          )}
          {publishError && <p role="alert" className="mt-2 text-sm text-red-300">{publishError}</p>}
          {imageError && <p role="alert" className="mt-2 text-sm text-red-300">{copy.imageError}</p>}

          <button type="button" onClick={publish} disabled={publishing || (!content.trim() && !images.length)} className="mt-5 h-12 w-full rounded-xl bg-brand text-base font-bold text-white enabled:hover:bg-brand/90 disabled:opacity-45">
            {publishing ? copy.publishing : copy.publish}
          </button>
        </div>
      </div>
      {showGamePicker && (
        <CommunityGamePicker
          games={games}
          selected={category}
          defaultLabel={copy.general}
          language={language}
          onClose={() => setShowGamePicker(false)}
          onSelect={game => { requestId.current = null; setCategory(game); }}
        />
      )}
    </dialog>
  );
}
