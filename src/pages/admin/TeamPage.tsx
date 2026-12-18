import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { formatDateTime } from '../../lib/format';
import { Button, ErrorState, LoadingState, Notice } from '../../components/ui';
import { useAdmin } from './AdminApp';
import { inputCls } from './widgets';

type Staff = { user_id: string; email: string; full_name: string | null; role: 'admin' | 'teacher'; is_active: boolean; created_at: string };
type Invite = { email: string; role: 'admin' | 'teacher'; full_name: string | null; created_at: string };

export function TeamPage() {
  const { me } = useAdmin();
  const [data, setData] = useState<{ staff: Staff[]; invites: Invite[] } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(() => {
    setError(null);
    staffCall<{ staff: Staff[]; invites: Invite[] }>('admin_list_staff').then(setData).catch(setError);
  }, []);
  useEffect(load, [load]);

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await staffCall<{ account_exists: boolean }>('admin_invite_staff', { p_email: email, p_role: role, p_full_name: name || null }, 0);
      setMsg({
        tone: 'success',
        text: r.account_exists
          ? 'أُضيفت الصلاحية للحساب الموجود.'
          : 'حُفظت الدعوة. تُفعَّل الصلاحية تلقائيًا عند إنشاء حساب بهذا البريد في Supabase (Authentication ← Users ← Add user).',
      });
      setEmail('');
      setName('');
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: errorMessage((err as ApiError).code) });
    } finally {
      setBusy(false);
    }
  }

  async function update(s: Staff, patch: { p_role?: string; p_active?: boolean }) {
    setMsg(null);
    try {
      await staffCall('admin_set_staff', { p_user_id: s.user_id, p_role: patch.p_role ?? null, p_active: patch.p_active ?? null }, 0);
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: errorMessage((err as ApiError).code) });
    }
  }

  if (error) return <ErrorState message={errorMessage(error.code)} onRetry={load} />;
  if (!data) return <LoadingState />;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">فريق الإدارة</h1>
      <ul className="space-y-2">
        {data.staff.map((s) => (
          <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-navy-100">
            <div>
              <p className="font-semibold">{s.full_name ?? s.email}</p>
              <p className="text-sm text-navy-700" dir="ltr">
                {s.email}
              </p>
              <p className="text-xs text-navy-700">منذ {formatDateTime(s.created_at)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${s.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-navy-100 text-navy-700'}`}>
                {s.is_active ? (s.role === 'admin' ? 'مسؤولة النشاط' : 'معلمة') : 'موقوف'}
              </span>
              {s.user_id !== me.user_id && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => update(s, { p_role: s.role === 'admin' ? 'teacher' : 'admin' })}>
                    {s.role === 'admin' ? 'تحويل إلى معلمة' : 'ترقية إلى مسؤولة'}
                  </Button>
                  <Button size="sm" variant={s.is_active ? 'danger' : 'secondary'} onClick={() => update(s, { p_active: !s.is_active })}>
                    {s.is_active ? 'إيقاف' : 'تفعيل'}
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      {data.invites.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold">دعوات بانتظار إنشاء الحساب</h2>
          <ul className="space-y-1 text-sm">
            {data.invites.map((i) => (
              <li key={i.email} className="rounded-xl bg-white px-3 py-2 ring-1 ring-navy-100" dir="ltr">
                {i.email} — {i.role}
              </li>
            ))}
          </ul>
        </section>
      )}

      <form onSubmit={invite} className="grid gap-3 rounded-3xl bg-white p-5 ring-1 ring-navy-100 sm:grid-cols-4">
        <h2 className="font-bold sm:col-span-4">إضافة معلمة أو مسؤولة</h2>
        <input aria-label="البريد الإلكتروني" type="email" dir="ltr" required className={inputCls} placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input aria-label="الاسم" className={inputCls} placeholder="الاسم (اختياري)" value={name} onChange={(e) => setName(e.target.value)} />
        <select aria-label="الدور" className={inputCls} value={role} onChange={(e) => setRole(e.target.value as 'teacher' | 'admin')}>
          <option value="teacher">معلمة (عرض وتصدير)</option>
          <option value="admin">مسؤولة (صلاحيات كاملة)</option>
        </select>
        <Button type="submit" loading={busy}>
          إضافة
        </Button>
      </form>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
