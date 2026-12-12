import { useState } from 'react';
import { ThumbsUp } from 'lucide-react';
import type { Post } from '@shared/types';
import { useCommunityCopy, type CommunityLanguage } from './communityCopy';

export function CommunityLike({ item, label, language, onChange }: {
  item: Pick<Post, 'likes' | 'isLiked'>;
  label?: string;
  language: CommunityLanguage;
  onChange: (liked: boolean) => Promise<void>;
}) {
  const copy = useCommunityCopy(language);
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const liked = pending ?? Boolean(item.isLiked);
  const count = item.likes + Number(liked) - Number(Boolean(item.isLiked));

  async function toggle() {
    if (pending !== null) return;
    setPending(!liked);
    setError(false);
    try { await onChange(!liked); }
    catch { setError(true); }
    finally { setPending(null); }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <button
        type="button"
        aria-label={`${label ?? copy.likes} ${count}`}
        aria-pressed={liked}
        disabled={pending !== null}
        onClick={toggle}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm focus-visible:outline-2 focus-visible:outline-purple-400 ${liked ? 'text-purple-300' : 'hover:text-purple-200'}`}
      >
        <ThumbsUp aria-hidden="true" className={`size-4 ${liked ? 'fill-current' : ''}`} />{count}
      </button>
      {error && <span role="alert" className="text-xs text-red-300">{copy.likeError}</span>}
    </div>
  );
}
