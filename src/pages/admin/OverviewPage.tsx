import { useCallback, useEffect, useState } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { formatDateTime } from '../../lib/format';
import type { Overview } from '../../lib/types';
import { ErrorState, LoadingState } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Link } from '../../lib/router';
import { useAdmin } from './AdminApp';
import { CampaignSelect } from './widgets';

export function OverviewPage() {
  const { campaigns } = useAdmin();
  const [campaignId, setCampaignId] = useState<string>(() => campaigns.find((c) => c.status === 'active')?.id ?? '');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(() => {
    setError(null);
    setData(null);
    staffCall<Overview>('admin_overview', { p_campaign_id: campaignId || null })
      .then(setData)
      .catch(setError);
  }, [campaignId]);
  useEffect(load, [load]);

  const maxGrade = Math.max(1, ...(data?.by_grade.map((g) => g.total) ?? [1]));
  const selected = campaigns.find((c) => c.id === campaignId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">نظرة عامة</h1>
          <p className="text-sm text-navy-700">{selected ? selected.title : 'كل المبادرات'}</p>
        </div>
        <div className="flex items-center gap-2">
          <CampaignSelect value={campaignId} onChange={setCampaignId} />
          <button type="button" onClick={load} className="rounded-xl p-2.5 text-navy-700 hover:bg-navy-100" aria-label="تحديث">
            <Icon name="refresh" />
          </button>
        </div>
      </div>

      {error && <ErrorState message={errorMessage(error.code)} onRetry={load} />}
      {!error && !data && <LoadingState />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon="users" label="إجمالي المشاركات" value={data.total} />
            <Stat icon="check" label="أكملن المبادرة" value={data.completed} tone="turq" />
            <Stat icon="star" label="متوسط النقاط (المكتملة)" value={data.avg_score_completed ?? '—'} suffix={selected ? `/ ${selected.stats.total_points}` : undefined} />
            <Stat icon="clock" label="قيد التقدم" value={data.in_progress} />
          </div>

          <section className="rounded-3xl bg-white p-5 ring-1 ring-navy-100">
            <h2 className="mb-4 font-bold">المشاركات حسب الصف</h2>
            <ul className="space-y-3">
              {data.by_grade.map((g) => (
                <li key={g.code} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[10rem_1fr_auto]">
                  <span className="truncate font-semibold">{g.label}</span>
                  <div className="h-6 overflow-hidden rounded-full bg-navy-50" aria-hidden="true">
                    <div className="flex h-full">
                      <div className="h-full bg-turq-500" style={{ width: `${(g.completed / maxGrade) * 100}%` }} />
                      <div className="h-full bg-turq-200" style={{ width: `${((g.total - g.completed) / maxGrade) * 100}%` }} />
                    </div>
                  </div>
                  <span className="w-28 text-left text-xs text-navy-700 sm:w-36">
                    {g.total} مشاركة · {g.completed} مكتملة{g.avg_score !== null ? ` · ${g.avg_score}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-4 text-xs text-navy-700">
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-turq-500" /> مكتملة
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-turq-200" /> قيد التقدم
              </span>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-navy-700">
            <span>آخر نشاط: {formatDateTime(data.last_activity)}</span>
            <Link to="/admin/attempts" className="inline-flex items-center gap-1 font-semibold text-turq-700">
              عرض جدول المشاركات
              <Icon name="arrow-left" className="h-4 w-4" />
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ icon, label, value, tone, suffix }: { icon: string; label: string; value: number | string; tone?: 'turq'; suffix?: string }) {
  return (
    <div className={`rounded-3xl p-4 ring-1 ${tone === 'turq' ? 'bg-turq-600 text-white ring-turq-600' : 'bg-white ring-navy-100'}`}>
      <Icon name={icon} className={`h-5 w-5 ${tone === 'turq' ? 'text-white' : 'text-turq-600'}`} />
      <p className="mt-2 text-3xl font-bold">
        {value}
        {suffix && <span className={`text-sm font-medium ${tone === 'turq' ? 'text-white/80' : 'text-navy-700'}`}> {suffix}</span>}
      </p>
      <p className={`text-sm ${tone === 'turq' ? 'text-white/90' : 'text-navy-700'}`}>{label}</p>
    </div>
  );
}
