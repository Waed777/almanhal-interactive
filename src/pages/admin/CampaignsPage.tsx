import { useState } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { formatDate } from '../../lib/format';
import { Link } from '../../lib/router';
import type { AdminCampaign } from '../../lib/types';
import { Button, Notice } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useAdmin } from './AdminApp';
import { StatusBadge } from './widgets';

export function publicLink(slug: string) {
  return `${window.location.origin}/c/${slug}`;
}

export function CampaignsPage() {
  const { campaigns, me, reloadCampaigns } = useAdmin();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const isAdmin = me.role === 'admin';

  async function setState(c: AdminCampaign, patch: { p_status?: string; p_registration_open?: boolean }) {
    setBusyId(c.id);
    setMsg(null);
    try {
      await staffCall('admin_set_campaign_state', { p_id: c.id, p_status: patch.p_status ?? null, p_registration_open: patch.p_registration_open ?? null }, 0);
      await reloadCampaigns();
      setMsg({ tone: 'success', text: 'تم الحفظ.' });
    } catch (e) {
      setMsg({ tone: 'error', text: errorMessage((e as ApiError).code) });
    } finally {
      setBusyId(null);
    }
  }

  async function copy(slug: string) {
    try {
      await navigator.clipboard.writeText(publicLink(slug));
      setMsg({ tone: 'success', text: 'تم نسخ رابط المبادرة.' });
    } catch {
      setMsg({ tone: 'error', text: publicLink(slug) });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">المبادرات</h1>
        {isAdmin && (
          <Link to="/admin/campaigns/new" className="inline-flex h-11 items-center gap-2 rounded-2xl bg-turq-600 px-4 font-semibold text-white hover:bg-turq-700">
            <Icon name="plus" />
            مبادرة جديدة
          </Link>
        )}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {campaigns.length === 0 && <p className="rounded-3xl bg-white p-8 text-center ring-1 ring-navy-100">لا توجد مبادرات بعد.</p>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {campaigns.map((c) => (
          <li key={c.id} className="flex flex-col gap-3 rounded-3xl bg-white p-5 ring-1 ring-navy-100">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">{c.title}</h2>
                {c.tagline && <p className="text-sm text-navy-700">{c.tagline}</p>}
              </div>
              <StatusBadge status={c.status} />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-navy-700">
              <span>
                {c.stats.stations} محطات · {c.stats.challenges} تحديًا · {c.stats.total_points} نقطة
              </span>
              <span>
                {c.attempts} مشاركة · {c.completed} مكتملة
              </span>
              {c.starts_at && <span>{formatDate(c.starts_at)}</span>}
            </div>
            <div className={`flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold ${c.registration_is_open ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
              <Icon name={c.registration_is_open ? 'play' : 'pause'} className="h-4 w-4" />
              {c.registration_is_open ? 'التسجيل مفتوح' : 'التسجيل متوقف'}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon="copy" onClick={() => copy(c.slug)}>
                نسخ الرابط
              </Button>
              <a href={`/c/${c.slug}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-navy-800 ring-1 ring-navy-200 hover:bg-navy-50">
                <Icon name="external" className="h-4 w-4" />
                فتح
              </a>
              {isAdmin && (
                <>
                  {c.status === 'active' ? (
                    <Button size="sm" variant="secondary" icon={c.registration_open ? 'pause' : 'play'} loading={busyId === c.id} onClick={() => setState(c, { p_registration_open: !c.registration_open })}>
                      {c.registration_open ? 'إيقاف التسجيل' : 'تفعيل التسجيل'}
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" icon="play" loading={busyId === c.id} onClick={() => setState(c, { p_status: 'active', p_registration_open: true })}>
                      تفعيل المبادرة
                    </Button>
                  )}
                  <Link to={`/admin/campaigns/${c.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-navy-900 px-3 text-sm font-semibold text-white">
                    <Icon name="edit" className="h-4 w-4" />
                    تعديل
                  </Link>
                </>
              )}
              {!isAdmin && (
                <Link to={`/admin/campaigns/${c.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-navy-800 ring-1 ring-navy-200">
                  التفاصيل
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
