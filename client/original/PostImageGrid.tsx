import { useSourceCopy } from '../i18n/sourceCopy';
import { CommunityImage } from './CommunityImage';

export const PostImageGrid = ({ images, postId }: { images: string[], postId?: string }) => {
  const localizeStatic = useSourceCopy();
  if (!images || images.length === 0) return null;

  if (images.length === 1) {
    return (
      <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-line bg-surface-1">
        <CommunityImage
          src={images[0]}
          alt={localizeStatic("Post content", "محتوى المنشور")}
          className="w-full max-h-[70vh] object-contain bg-black/20"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  const gridCols = (images.length === 2 || images.length === 4) ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <div className={`grid ${gridCols} gap-1 rounded-2xl overflow-hidden border border-line bg-canvas`}>
      {images.map((img, i) => (
        <div key={`post-grid-img-${postId || 'single'}-${i}`} className="aspect-square relative group overflow-hidden">
          <CommunityImage
            src={img}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            referrerPolicy="no-referrer"
          />
        </div>
      ))}
    </div>
  );
};
