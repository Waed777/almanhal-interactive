import { useCallback, useEffect, useState } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { formatDateTime } from '../../lib/format';
import type { AuditEntry } from '../../lib/types';
import { ErrorState, LoadingState } from '../../components/ui';

const ACTIONS: Record<string, string> = {
  campaign_created: 'إنشاء مبادرة',
  campaign_updated: 'تعديل مبادرة',
  campaign_state_changed: 'تغيير حالة/تسجيل مبادرة',
  campaign_deleted: 'حذف مبادرة',
  content_imported: 'استيراد محتوى',
  results_exported: 'تصدير النتائج',
  resume_code_reissued: 'إصدار رمز متابعة',
  staff_invited: 'دعوة عضو فريق',
  staff_updated: 'تعديل صلاحية عضو',
};

export function AuditPage() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(() => {
    setError(null);
    staffCall<AuditEntry[]>('admin_audit_log', { p_limit: 200 }).then(setRows).catch(setError);
  }, []);
  useEffect(load, [load]);

  if (error) return <ErrorState message={errorMessage(error.code)} onRetry={load} />;
  if (!rows) return <LoadingState />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">سجل العمليات الإدارية</h1>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl bg-white p-4 text-sm ring-1 ring-navy-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">{ACTIONS[r.action] ?? r.action}</span>
              <span className="text-xs text-navy-700">{formatDateTime(r.created_at)}</span>
            </div>
            <p className="text-navy-700" dir="ltr">
              {r.actor_email ?? 'النظام'}
            </p>
            {r.details && Object.keys(r.details).length > 0 && (
              <pre dir="ltr" className="mt-2 max-h-40 overflow-auto rounded-xl bg-navy-50 p-2 text-[11px] leading-relaxed">
                {JSON.stringify(r.details, null, 1)}
              </pre>
            )}
          </li>
        ))}
        {rows.length === 0 && <li className="rounded-2xl bg-white p-6 text-center ring-1 ring-navy-100">لا توجد عمليات بعد.</li>}
      </ul>
    </div>
  );
}
