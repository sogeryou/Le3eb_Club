import { useSourceCopy } from '../i18n/sourceCopy';
import { RelativeEventTime } from '../components/RelativeEventTime';

/** One grey line under a post author: "Game · 5h · Edited". Without a game it starts at the time. */
export function CommunityPostMeta({ timestamp, gameName, editedAt }: {
  timestamp: number;
  gameName?: string;
  editedAt?: number;
}) {
  const localizeStatic = useSourceCopy();
  return (
    <span className="flex max-w-full flex-wrap items-baseline gap-x-1.5 text-xs text-gray-400">
      {gameName && (
        <span className="inline-flex min-w-0 max-w-full items-baseline gap-1.5">
          <bdi className="[overflow-wrap:anywhere]">{gameName}</bdi>
          <span aria-hidden="true">·</span>
        </span>
      )}
      <RelativeEventTime timestamp={timestamp} className="whitespace-nowrap" />
      {editedAt && <span>· {localizeStatic("Edited", "تم التعديل")}</span>}
    </span>
  );
}
