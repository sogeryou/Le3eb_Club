import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { ChevronDown, Gamepad2, ImagePlus, X } from 'lucide-react';
import {
  communityImageTypes, communityMaxImageBytes, communityMaxImages, communityMaxTotalBytes, communityPostLimit,
} from '@shared/community';
import type { Game } from '@shared/types';
import { CommunityGamePicker } from './CommunityGamePicker';
import { useCommunityCopy, type CommunityLanguage } from './communityCopy';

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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const urls = useRef(new Set<string>());
  const [category, setCategory] = useState<Game | null>(null);
  const [showGamePicker, setShowGamePicker] = useState(false);
  const [content, setContent] = useState('');
  const [images, setImages] = useState<DraftImage[]>([]);
  const [imageError, setImageError] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState(false);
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
    } catch {
      setPublishError(true);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="community-composer-title"
      onCancel={event => { event.preventDefault(); if (!publishing) onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-[#0f071a] text-white backdrop:bg-[#0f071a]"
    >
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-10 border-b border-white/10 bg-[#0f071a] pt-[env(safe-area-inset-top)]">
          <div className="mx-auto grid min-h-16 max-w-2xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:px-5">
            <button type="button" aria-label={copy.close} disabled={publishing} onClick={onClose} className="grid size-11 place-items-center justify-self-start rounded-xl text-gray-300 hover:bg-white/5">
              <X aria-hidden="true" className="size-5" />
            </button>
            <h2 id="community-composer-title" className="text-lg font-bold">{copy.newPost}</h2>
            <button type="button" onClick={publish} disabled={publishing || (!content.trim() && !images.length)} className="min-h-11 justify-self-end rounded-xl bg-purple-700 px-3 text-sm font-bold text-white disabled:opacity-45">
              {publishing ? copy.publishing : copy.publish}
            </button>
          </div>
        </header>
        <div className="mx-auto w-full max-w-2xl space-y-5 px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6">
          <button
            type="button"
            aria-haspopup="dialog"
            disabled={publishing}
            aria-label={`${copy.chooseCategory}: ${category?.name ?? copy.general}`}
            onClick={() => setShowGamePicker(true)}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-white/10 bg-[#1b1127] px-3 text-start text-sm font-semibold hover:border-purple-400/50 focus-visible:outline-2 focus-visible:outline-purple-400"
          >
            <Gamepad2 aria-hidden="true" className="size-5 shrink-0 text-purple-300" />
            <bdi className="min-w-0 flex-1 truncate">{category?.name ?? copy.general}</bdi>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
          </button>

          <div>
            <label htmlFor="community-post-text" className="text-sm font-semibold text-gray-300">{copy.body}</label>
            <div className="mt-2 rounded-2xl border border-white/10 bg-white/[0.035] focus-within:border-purple-400">
              <textarea
                id="community-post-text"
                dir={content ? 'auto' : undefined}
                maxLength={communityPostLimit}
                value={content}
                disabled={publishing}
                onChange={event => { requestId.current = null; setContent(event.target.value); }}
                placeholder={copy.placeholder}
                className="block min-h-36 w-full resize-y bg-transparent px-4 pt-4 text-base leading-relaxed outline-none placeholder:text-gray-400"
              />
              {images.length > 0 && (
                <ul className="grid grid-cols-3 gap-2 px-3 py-2 sm:grid-cols-4">
                  {images.map(({ file, url }, index) => (
                    <li key={url} className="relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-white/5">
                      <img src={url} alt={file.name} className="size-full object-cover" />
                      <button type="button" aria-label={copy.removeImage(index + 1)} disabled={publishing} onClick={() => removeImage(url)} className="absolute end-1 top-1 grid size-11 place-items-center rounded-lg bg-black/70 text-white hover:bg-black">
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex min-h-12 items-center justify-between gap-3 px-3 pb-1">
                <div className="flex items-center gap-2">
                  {images.length < communityMaxImages && (
                    <label className="relative grid size-11 cursor-pointer place-items-center rounded-lg text-purple-200 hover:bg-purple-500/15 focus-within:outline-2 focus-within:outline-purple-400">
                      <ImagePlus aria-hidden="true" className="size-5" />
                      <input type="file" disabled={publishing} aria-label={copy.addImages} multiple accept={communityImageTypes.join(',')} onChange={addImages} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                    </label>
                  )}
                  {images.length > 0 && <bdi dir="ltr" className="text-xs tabular-nums text-gray-400">{images.length} / {communityMaxImages}</bdi>}
                </div>
                <bdi dir="ltr" className="px-1 text-xs tabular-nums text-gray-400">{content.length} / {communityPostLimit}</bdi>
              </div>
            </div>
            {publishError && <p role="alert" className="mt-2 text-sm text-red-300">{copy.publishError}</p>}
            {imageError && <p role="alert" className="mt-2 text-sm text-red-300">{copy.imageError}</p>}
          </div>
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
