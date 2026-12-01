import { useEffect, useState } from 'react';

// Client-side pagination for lists that are already fully loaded in the browser (e.g. report tables).
export function useClientPagination<T>(items: T[], resetKeys: unknown[]) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(25);

  // Go back to page 1 whenever the underlying data or sort order changes
  useEffect(() => {
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, resetKeys);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice((safePage - 1) * pageSize, safePage * pageSize);

  return {
    pageItems,
    page: safePage,
    pageSize,
    total,
    totalPages,
    offset: (safePage - 1) * pageSize,
    goToPage: (p: number) => setPage(Math.min(Math.max(1, p), totalPages)),
    changePageSize: (size: number) => {
      setPageSizeState(size);
      setPage(1);
    }
  };
}
