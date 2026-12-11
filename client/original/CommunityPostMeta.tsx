import { useSourceCopy } from '../i18n/sourceCopy';
import { RelativeEventTime } from '../components/RelativeEventTime';

export function CommunityPostMeta({ timestamp, gameName, editedAt }: {
  timestamp: number;
  gameName?: string;
  editedAt?: number;
}) {
  const localizeStatic = useSourceCopy();
  return (
    <span className="flex max-w-full flex-wrap items-baseline gap-x-1.5 text-xs text-gray-400">
      <RelativeEventTime timestamp={timestamp} className="whitespace-nowrap" />
      {editedAt && <span>· {localizeStatic("Edited", "تم التعديل")}</span>}
      {gameName && (
        <span className="inline-flex min-w-0 max-w-full items-baseline gap-1.5">
          <span aria-hidden="true">·</span>
          <bdi className="[overflow-wrap:anywhere]">{gameName}</bdi>
        </span>
      )}
    </span>
  );
}
