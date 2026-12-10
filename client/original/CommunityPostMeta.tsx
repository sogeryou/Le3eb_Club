import { RelativeEventTime } from '../components/RelativeEventTime';

export function CommunityPostMeta({ timestamp, gameName, editedAt, language }: {
  timestamp: number;
  gameName?: string;
  editedAt?: number;
  language: 'Arabic' | 'English';
}) {
  return (
    <span className="flex max-w-full flex-wrap items-baseline gap-x-1.5 text-xs text-gray-400">
      <RelativeEventTime timestamp={timestamp} language={language === 'Arabic' ? 'ar' : 'en'} className="whitespace-nowrap" />
      {editedAt && <span>· {language === 'Arabic' ? 'تم التعديل' : 'Edited'}</span>}
      {gameName && (
        <span className="inline-flex min-w-0 max-w-full items-baseline gap-1.5">
          <span aria-hidden="true">·</span>
          <bdi className="[overflow-wrap:anywhere]">{gameName}</bdi>
        </span>
      )}
    </span>
  );
}
