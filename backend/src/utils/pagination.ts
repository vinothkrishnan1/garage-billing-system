import { dbAll, dbGet } from '../db/database';

export interface PageRequest {
  page: number;
  pageSize: number;
}

export interface PageInfo extends PageRequest {
  total: number;
  totalPages: number;
}

// Pagination is opt-in: returns null unless ?page= is supplied, so existing callers keep getting full lists.
export function readPageRequest(query: Record<string, any>, defaultPageSize = 25): PageRequest | null {
  if (query.page === undefined) return null;
  const page = Math.max(1, parseInt(String(query.page), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(String(query.pageSize), 10) || defaultPageSize));
  return { page, pageSize };
}

export function buildPageInfo(req: PageRequest, total: number): PageInfo {
  return { ...req, total, totalPages: Math.max(1, Math.ceil(total / req.pageSize)) };
}

// Runs a SELECT (which must already include its ORDER BY) as one page plus a total count, concurrently.
export async function runPaged<T = any>(sql: string, params: any[], req: PageRequest): Promise<{ rows: T[]; info: PageInfo }> {
  const [rows, countRow] = await Promise.all([
    dbAll<T>(`${sql} LIMIT ? OFFSET ?`, [...params, req.pageSize, (req.page - 1) * req.pageSize]),
    dbGet<{ total: number }>(`SELECT COUNT(*) as total FROM (${sql}) AS counted`, params)
  ]);
  return { rows, info: buildPageInfo(req, countRow ? Number(countRow.total) : 0) };
}
