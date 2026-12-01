import { useCallback, useEffect, useRef, useState } from 'react';

export interface PagedResult<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

// Server-side paginated list with debounced search, stale-response protection and error state.
export function usePagedList<T>(
  fetchPage: (args: { search: string; page: number; pageSize: number }) => Promise<PagedResult<T>>,
  errorMessage: string,
  debounceMs = 300
) {
  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const requestId = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const load = useCallback(
    async (targetPage: number, opts?: { search?: string; pageSize?: number }, currentSearch?: string, currentSize?: number) => {
      const id = ++requestId.current;
      try {
        setLoading(true);
        setLoadError(null);
        const result = await fetchRef.current({
          search: opts?.search ?? currentSearch ?? '',
          page: targetPage,
          pageSize: opts?.pageSize ?? currentSize ?? 25
        });
        if (id !== requestId.current) return; // a newer request superseded this one
        setItems(result.data);
        setPage(result.page);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      } catch (err) {
        console.error(errorMessage, err);
        if (id === requestId.current) setLoadError(errorMessage);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [errorMessage]
  );

  // Initial load + debounced reload (back to page 1) whenever the search text changes
  const first = useRef(true);
  useEffect(() => {
    const delay = first.current ? 0 : debounceMs;
    first.current = false;
    const timer = setTimeout(() => load(1, undefined, search, pageSize), delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return {
    items,
    page,
    pageSize,
    total,
    totalPages,
    loading,
    loadError,
    search,
    setSearch,
    goToPage: (p: number) => load(p, undefined, search, pageSize),
    changePageSize: (size: number) => {
      setPageSize(size);
      load(1, { pageSize: size }, search, size);
    },
    // Reload the current page (steps back one page if the last row on it was removed)
    reload: (removedLastRowOnPage = false) =>
      load(removedLastRowOnPage && page > 1 ? page - 1 : page, undefined, search, pageSize)
  };
}
