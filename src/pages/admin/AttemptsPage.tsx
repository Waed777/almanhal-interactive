import { useCallback, useEffect, useState } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { formatDateTime } from '../../lib/format';
import { attemptsToCsv, downloadText } from '../../lib/csv';
import type { AttemptRow, ExportRow } from '../../lib/types';
import { Link, navigate } from '../../lib/router';
import { Button, ErrorState, LoadingState, Notice } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { CampaignSelect, GradeSelect, StatusBadge, StatusSelect } from './widgets';
import { useAdmin } from './AdminApp';

const PAGE = 25;

export function AttemptsPage() {
  const { campaigns } = useAdmin();
  const [campaignId, setCampaignId] = useState('');
  const [grade, setGrade] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AttemptRow[] } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => setPage(0), [campaignId, grade, status, debounced]);

  const filters = {
    p_campaign_id: campaignId || null,
    p_grade: grade || null,
    p_status: status || null,
    p_search: debounced || null,
  };

  const load = useCallback(() => {
    setError(null);
    staffCall<{ total: number; rows: AttemptRow[] }>('admin_list_attempts', { ...filters, p_limit: PAGE, p_offset: page * PAGE })
      .then(setData)
      .catch(setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, grade, status, debounced, page]);
  useEffect(load, [load]);

  async function exportCsv() {
    setExporting(true);
    setExportMsg(null);
    try {
      const r = await staffCall<{ rows: ExportRow[] }>('admin_export_attempts', filters, 0);
      const name = campaigns.find((c) => c.id === campaignId)?.slug ?? 'all';
      const stamp = new Date().toISOString().slice(0, 10);
      downloadText(`results-${name}-${stamp}.csv`, attemptsToCsv(r.rows));
      setExportMsg(`تم تصدير ${r.rows.length} صفًا.`);
    } catch (e) {
      setExportMsg(errorMessage((e as ApiError).code));
    } finally {
      setExporting(false);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">المشاركات</h1>
        <Button variant="secondary" icon="download" loading={exporting} onClick={exportCsv}>
          تصدير CSV
        </Button>
      </div>
      {exportMsg && <Notice tone="info">{exportMsg}</Notice>}

      <div className="grid gap-2 rounded-3xl bg-white p-3 ring-1 ring-navy-100 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative sm:col-span-2 lg:col-span-1">
          <span className="sr-only">بحث بالاسم أو رمز الشهادة</span>
          <Icon name="search" className="pointer-events-none absolute right-3 top-3 h-5 w-5 text-navy-700/60" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث بالاسم أو رمز الشهادة"
            className="h-11 w-full rounded-xl border border-navy-200 bg-white pr-10 pl-3 outline-none focus:border-turq-500"
          />
        </label>
        <GradeSelect value={grade} onChange={setGrade} />
        <CampaignSelect value={campaignId} onChange={setCampaignId} />
        <StatusSelect value={status} onChange={setStatus} />
      </div>

      {error && <ErrorState message={errorMessage(error.code)} onRetry={load} />}
      {!error && !data && <LoadingState />}
      {data && (
        <>
          <p className="text-sm text-navy-700">{data.total} نتيجة</p>
          {data.rows.length === 0 ? (
            <p className="rounded-3xl bg-white p-8 text-center text-navy-700 ring-1 ring-navy-100">لا توجد مشاركات مطابقة.</p>
          ) : (
            <>
              {/* phones: cards */}
              <ul className="space-y-2 md:hidden">
                {data.rows.map((r) => (
                  <li key={r.id}>
                    <Link to={`/admin/attempts/${r.id}`} className="block rounded-2xl bg-white p-4 ring-1 ring-navy-100">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold">{r.full_name}</p>
                          <p className="text-sm text-navy-700">
                            {r.grade_label} · {r.campaign_title}
                          </p>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-sm">
                        <span className="font-bold text-turq-700">
                          {r.score} / {r.max_score}
                        </span>
                        <span className="text-xs text-navy-700">{formatDateTime(r.started_at)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              {/* desktop: table */}
              <div className="hidden overflow-x-auto rounded-3xl bg-white ring-1 ring-navy-100 md:block">
                <table className="w-full text-sm">
                  <thead className="bg-navy-50 text-right text-navy-700">
                    <tr>
                      <th className="px-4 py-3 font-semibold">الاسم الكامل</th>
                      <th className="px-4 py-3 font-semibold">الصف</th>
                      <th className="px-4 py-3 font-semibold">المبادرة</th>
                      <th className="px-4 py-3 font-semibold">الحالة</th>
                      <th className="px-4 py-3 font-semibold">النقاط</th>
                      <th className="px-4 py-3 font-semibold">التسجيل</th>
                      <th className="px-4 py-3 font-semibold">الإكمال</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr
                        key={r.id}
                        className="cursor-pointer border-t border-navy-100 hover:bg-turq-50/50"
                        onClick={() => navigate(`/admin/attempts/${r.id}`)}
                      >
                        <td className="px-4 py-3 font-semibold">
                          <Link to={`/admin/attempts/${r.id}`}>{r.full_name}</Link>
                          {r.attempt_no > 1 && <span className="mr-1 text-xs text-navy-700">(محاولة {r.attempt_no})</span>}
                        </td>
                        <td className="px-4 py-3">{r.grade_label}</td>
                        <td className="px-4 py-3">{r.campaign_title}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-4 py-3 font-bold text-turq-700">
                          {r.score} / {r.max_score}
                        </td>
                        <td className="px-4 py-3 text-navy-700">{formatDateTime(r.started_at)}</td>
                        <td className="px-4 py-3 text-navy-700">{formatDateTime(r.completed_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pages > 1 && (
                <div className="flex items-center justify-center gap-3">
                  <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                    السابق
                  </Button>
                  <span className="text-sm">
                    صفحة {page + 1} من {pages}
                  </span>
                  <Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                    التالي
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
