export type DirectorySort = 'default' | 'rating' | 'orders';

export const onlineCopy = {
  en: { title: 'Available Companions', game: 'All games', sort: 'Sort by', default: 'Recommended', rating: 'Top rated', orders: 'Most orders', empty: 'No companions online for this selection.', reset: 'Clear filters', retry: 'Refresh' },
  ar: { title: 'رفقاء متاحون', game: 'كل الألعاب', sort: 'ترتيب حسب', default: 'مقترح', rating: 'الأعلى تقييمًا', orders: 'الأكثر طلبًا', empty: 'لا يوجد رفقاء متصلون لهذه الخيارات.', reset: 'مسح عوامل التصفية', retry: 'تحديث' },
  tr: { title: 'Müsait oyuncular', game: 'Tüm oyunlar', sort: 'Sırala', default: 'Önerilen', rating: 'En yüksek puan', orders: 'En çok sipariş', empty: 'Bu seçim için çevrimiçi oyuncu yok.', reset: 'Filtreleri temizle', retry: 'Yenile' },
};

export function sortedDirectory<T extends { rating: number | null }>(
  rows: T[], sort: DirectorySort, count: (item: T) => number,
) {
  if (sort === 'default') return rows;
  const score = (item: T) => sort === 'rating' ? item.rating ?? 0 : count(item);
  return [...rows].sort((a, b) => score(b) - score(a));
}
