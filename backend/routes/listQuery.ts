const parsePage = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
};
export const parseSortDir = (value: unknown) => (String(value || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc');
export const sortByKey = <T extends Record<string, unknown>>(items: T[], key: keyof T, dir: 'asc' | 'desc') => {
  const sign = dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sign;
    return String(av ?? '').localeCompare(String(bv ?? '')) * sign;
  });
};
export const paginate = <T,>(source: T[], pageRaw: unknown, pageSizeRaw: unknown) => {
  const page = parsePage(pageRaw, 1);
  const pageSize = Math.min(parsePage(pageSizeRaw, 20), 100);
  const start = (page - 1) * pageSize;
  const items = source.slice(start, start + pageSize);
  return {
    page,
    pageSize,
    total: source.length,
    items
  };
};
export const cursorPaginate = <T extends { id: string },>(
  source: T[],
  pageRaw: unknown,
  pageSizeRaw: unknown,
  cursorRaw: unknown
) => {
  const page = parsePage(pageRaw, 1);
  const pageSize = Math.min(parsePage(pageSizeRaw, 20), 100);
  const cursor = String(cursorRaw || '');
  if (!cursor) {
    const start = (page - 1) * pageSize;
    const items = source.slice(start, start + pageSize);
    const nextCursor = items.length > 0 && start + items.length < source.length ? items[items.length - 1].id : null;
    return { page, pageSize, total: source.length, items, nextCursor, mode: 'page' as const };
  }
  const cursorIndex = source.findIndex(item => item.id === cursor);
  const start = cursorIndex >= 0 ? cursorIndex + 1 : 0;
  const items = source.slice(start, start + pageSize);
  const nextCursor = items.length > 0 && start + items.length < source.length ? items[items.length - 1].id : null;
  return { page: 1, pageSize, total: source.length, items, nextCursor, mode: 'cursor' as const };
};
