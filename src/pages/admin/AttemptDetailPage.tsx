import { useCallback, useEffect, useState } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { formatDateTime } from '../../lib/format';
import type { AttemptState, Challenge } from '../../lib/types';
import { Link } from '../../lib/router';
import { Button, ErrorState, LoadingState, Notice } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { StatusBadge } from './widgets';

type Detail = AttemptState & { attempt_id: string; certificate_code: string | null; last_activity_at: string };

function describe(ch: Challenge, response: Record<string, unknown> | undefined, key: Record<string, unknown> | undefined) {
  const items = [...(ch.payload.options ?? []), ...(ch.payload.tokens ?? []), ...(ch.payload.left ?? []), ...(ch.payload.right ?? [])];
  const t = (id: unknown) => items.find((i) => i.id === id)?.text ?? String(id ?? '');
  const r = response ?? {};
  const k = key ?? {};
  switch (ch.kind) {
    case 'choice':
    case 'complete':
      return { given: t(r.choice), correct: t(k.correct) };
    case 'true_false':
      return { given: r.value === undefined ? '—' : r.value ? 'صواب' : 'خطأ', correct: k.correct ? 'صواب' : 'خطأ' };
    case 'order':
      return {
        given: Array.isArray(r.sequence) ? (r.sequence as string[]).map(t).join(' ') : '—',
        correct: Array.isArray(k.accepted) ? ((k.accepted as string[][])[0] ?? []).map(t).join(' ') : '',
      };
    case 'spot_error':
      return { given: t(r.token), correct: `${t(k.error)} ← ${String(k.correction ?? '')}` };
    case 'match': {
      const pairs = (r.pairs ?? {}) as Record<string, string>;
      const kp = (k.pairs ?? {}) as Record<string, string>;
      return {
        given: Object.entries(pairs)
          .map(([l, rr]) => `${t(l)} ← ${t(rr)}${kp[l] === rr ? ' ✓' : ' ✗'}`)
          .join('، '),
        correct: Object.entries(kp)
          .map(([l, rr]) => `${t(l)} ← ${t(rr)}`)
          .join('، '),
      };
    }
  }
}

export function AttemptDetailPage({ id }: { id: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    staffCall<Detail>('admin_attempt_detail', { p_attempt_id: id }).then(setD).catch(setError);
  }, [id]);
  useEffect(load, [load]);

  async function reissue() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await staffCall<{ resume_code: string }>('admin_reissue_resume_code', { p_attempt_id: id }, 0);
      setCode(r.resume_code);
    } catch (e) {
      setMsg(errorMessage((e as ApiError).code));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorState message={errorMessage(error.code)} onRetry={load} />;
  if (!d) return <LoadingState />;

  return (
    <div className="space-y-4">
      <Link to="/admin/attempts" className="inline-flex items-center gap-1 text-sm font-semibold text-turq-700">
        <Icon name="arrow-right" className="h-4 w-4" />
        المشاركات
      </Link>

      <section className="rounded-3xl bg-white p-5 ring-1 ring-navy-100">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{d.student.full_name}</h1>
            <p className="text-navy-700">
              {d.student.grade_label} · {d.campaign.title}
              {d.attempt.attempt_no > 1 ? ` · المحاولة ${d.attempt.attempt_no}` : ''}
            </p>
          </div>
          <StatusBadge status={d.attempt.status} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-2xl bg-turq-50 p-3">
            <dt className="text-turq-700">النقاط</dt>
            <dd className="text-2xl font-bold text-turq-700">
              {d.attempt.score} <span className="text-sm">/ {d.attempt.max_score}</span>
            </dd>
          </div>
          <div className="rounded-2xl bg-navy-50 p-3">
            <dt className="text-navy-700">الإجابات الصحيحة</dt>
            <dd className="text-2xl font-bold">
              {d.attempt.correct_count} <span className="text-sm">/ {d.attempt.total_challenges}</span>
            </dd>
          </div>
          <div className="rounded-2xl bg-navy-50 p-3">
            <dt className="text-navy-700">التسجيل</dt>
            <dd className="font-semibold">{formatDateTime(d.attempt.started_at)}</dd>
          </div>
          <div className="rounded-2xl bg-navy-50 p-3">
            <dt className="text-navy-700">الإكمال</dt>
            <dd className="font-semibold">{formatDateTime(d.attempt.completed_at)}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          {d.certificate_code && (
            <span className="rounded-full bg-navy-50 px-3 py-1">
              رمز الشهادة: <span dir="ltr" className="font-mono font-bold">{d.certificate_code}</span>
            </span>
          )}
          <span className="text-navy-700">الأوسمة: {d.rewards.filter((r) => r.earned).map((r) => r.title).join('، ') || '—'}</span>
        </div>
        <div className="mt-4 space-y-2">
          <Button variant="secondary" size="sm" icon="key" loading={busy} onClick={reissue}>
            إصدار رمز متابعة جديد للطالبة
          </Button>
          {code && (
            <Notice tone="success">
              الرمز الجديد: <span dir="ltr" className="font-mono text-lg font-bold tracking-widest">{code}</span> — يُستخدم من صفحة المبادرة «لديّ رمز متابعة». أُلغي الرمز السابق.
            </Notice>
          )}
          {msg && <Notice tone="error">{msg}</Notice>}
        </div>
      </section>

      {d.stations.map((st) => (
        <section key={st.id} className="rounded-3xl bg-white p-5 ring-1 ring-navy-100">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">
              المحطة {st.position}: {st.title}
            </h2>
            <span className="text-sm font-semibold text-turq-700">
              {st.points_earned} / {st.points_total}
            </span>
          </div>
          <ol className="space-y-2">
            {st.challenges.map((ch) => {
              const info = describe(ch, ch.answer?.response, ch.answer_key);
              return (
                <li key={ch.id} className="rounded-2xl bg-navy-50 p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{ch.prompt}</p>
                    {ch.answer ? (
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${ch.answer.is_correct ? 'bg-emerald-100 text-emerald-800' : ch.answer.points_awarded > 0 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'}`}>
                        {ch.answer.points_awarded} / {ch.points}
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs text-navy-700">لم تُجب</span>
                    )}
                  </div>
                  {ch.answer && (
                    <p className="mt-1">
                      <span className="text-navy-700">إجابتها: </span>
                      {info?.given}
                    </p>
                  )}
                  <p className="mt-0.5">
                    <span className="text-navy-700">الصحيح: </span>
                    {info?.correct}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
