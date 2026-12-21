import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { errorMessage } from '../../lib/messages';
import { fromLocalInput, toLocalInput } from '../../lib/format';
import { downloadText } from '../../lib/csv';
import { SLUG_RE } from '../../lib/validation';
import { Link, navigate } from '../../lib/router';
import type { AdminCampaign } from '../../lib/types';
import { Button, ErrorState, Notice } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useAdmin } from './AdminApp';
import { Field, GRADES, inputCls } from './widgets';
import { publicLink } from './CampaignsPage';

type Form = {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  occasion: string;
  organizer_name: string;
  starts_at: string;
  ends_at: string;
  status: AdminCampaign['status'];
  registration_open: boolean;
  allowed_grades: string[];
  participation_policy: 'single' | 'multiple';
  max_attempts: number;
  certificate_enabled: boolean;
  certificate_upload_url: string;
  instructions: string;
};

const empty: Form = {
  slug: '',
  title: '',
  tagline: '',
  description: '',
  occasion: '',
  organizer_name: 'أ. شهانة زميع',
  starts_at: '',
  ends_at: '',
  status: 'draft',
  registration_open: false,
  allowed_grades: GRADES.map((g) => g.code),
  participation_policy: 'single',
  max_attempts: 1,
  certificate_enabled: true,
  certificate_upload_url: '',
  instructions: '',
};

export function CampaignEditPage({ id }: { id: string | null }) {
  const { campaigns, me, reloadCampaigns } = useAdmin();
  const existing = useMemo(() => campaigns.find((c) => c.id === id) ?? null, [campaigns, id]);
  const isAdmin = me.role === 'admin';
  const [f, setF] = useState<Form>(empty);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!existing) return;
    setF({
      slug: existing.slug,
      title: existing.title,
      tagline: existing.tagline ?? '',
      description: existing.description ?? '',
      occasion: existing.occasion ?? '',
      organizer_name: existing.organizer_name ?? '',
      starts_at: toLocalInput(existing.starts_at),
      ends_at: toLocalInput(existing.ends_at),
      status: existing.status,
      registration_open: existing.registration_open,
      allowed_grades: existing.allowed_grades,
      participation_policy: existing.participation_policy,
      max_attempts: existing.max_attempts,
      certificate_enabled: existing.certificate_enabled,
      certificate_upload_url: existing.certificate_upload_url ?? '',
      instructions: existing.instructions.join('\n'),
    });
  }, [existing]);

  if (id && !existing) return <ErrorState message="المبادرة غير موجودة." />;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (f.title.trim().length < 3) return setMsg({ tone: 'error', text: 'العنوان قصير جدًا.' });
    if (!SLUG_RE.test(f.slug) || f.slug.length < 3) return setMsg({ tone: 'error', text: 'الرابط المختصر: حروف إنجليزية صغيرة وأرقام وشرطات فقط، مثل stem-week.' });
    if (f.certificate_upload_url && !/^https:\/\//.test(f.certificate_upload_url)) return setMsg({ tone: 'error', text: 'رابط رفع الشهادة يجب أن يبدأ بـ https://' });
    if (f.allowed_grades.length === 0) return setMsg({ tone: 'error', text: 'اختاري صفًا واحدًا على الأقل.' });
    setSaving(true);
    try {
      const data = {
        slug: f.slug,
        title: f.title,
        tagline: f.tagline,
        description: f.description,
        occasion: f.occasion,
        organizer_name: f.organizer_name,
        starts_at: fromLocalInput(f.starts_at) ?? '',
        ends_at: fromLocalInput(f.ends_at) ?? '',
        status: f.status,
        registration_open: f.status === 'active' ? f.registration_open : false,
        allowed_grades: f.allowed_grades,
        participation_policy: f.participation_policy,
        max_attempts: f.participation_policy === 'single' ? 1 : f.max_attempts,
        certificate_enabled: f.certificate_enabled,
        certificate_upload_url: f.certificate_upload_url,
        instructions: f.instructions.split('\n'),
      };
      const saved = await staffCall<AdminCampaign>('admin_save_campaign', { p_id: id, p_data: data }, 0);
      await reloadCampaigns();
      setMsg({ tone: 'success', text: 'تم حفظ المبادرة.' });
      if (!id) navigate(`/admin/campaigns/${saved.id}`, { replace: true });
    } catch (err) {
      const e2 = err as ApiError;
      setMsg({ tone: 'error', text: errorMessage(e2.code, e2.detail) });
    } finally {
      setSaving(false);
    }
  }

  const ro = !isAdmin;
  return (
    <div className="space-y-5">
      <Link to="/admin/campaigns" className="inline-flex items-center gap-1 text-sm font-semibold text-turq-700">
        <Icon name="arrow-right" className="h-4 w-4" />
        المبادرات
      </Link>
      <h1 className="text-2xl font-bold">{id ? `تعديل: ${existing?.title}` : 'مبادرة جديدة'}</h1>

      {existing && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 text-sm ring-1 ring-navy-100">
          <span className="font-semibold">الرابط المستقل:</span>
          <a href={`/c/${existing.slug}`} target="_blank" rel="noopener" dir="ltr" className="font-mono text-turq-700 underline">
            {publicLink(existing.slug)}
          </a>
        </div>
      )}

      <form onSubmit={save} className="space-y-4 rounded-3xl bg-white p-5 ring-1 ring-navy-100">
        <fieldset disabled={ro || saving} className="grid gap-4 sm:grid-cols-2">
          <Field label="عنوان المبادرة" htmlFor="c-title">
            <input id="c-title" className={inputCls} value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={120} />
          </Field>
          <Field label="الرابط المختصر (إنجليزي)" hint={existing && existing.attempts > 0 ? 'لا يمكن تغييره بعد بدء المشاركات.' : 'يظهر في الرابط: /c/…'} htmlFor="c-slug">
            <input
              id="c-slug"
              dir="ltr"
              className={inputCls}
              value={f.slug}
              disabled={Boolean(existing && existing.attempts > 0)}
              onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              maxLength={60}
            />
          </Field>
          <Field label="الشعار" htmlFor="c-tagline">
            <input id="c-tagline" className={inputCls} value={f.tagline} onChange={(e) => set('tagline', e.target.value)} maxLength={160} />
          </Field>
          <Field label="المناسبة" htmlFor="c-occasion">
            <input id="c-occasion" className={inputCls} value={f.occasion} onChange={(e) => set('occasion', e.target.value)} maxLength={160} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="الوصف" htmlFor="c-desc">
              <textarea id="c-desc" className={`${inputCls} h-28 py-2`} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} />
            </Field>
          </div>
          <Field label="رائدة النشاط" htmlFor="c-org">
            <input id="c-org" className={inputCls} value={f.organizer_name} onChange={(e) => set('organizer_name', e.target.value)} maxLength={120} />
          </Field>
          <Field label="الحالة" htmlFor="c-status">
            <select id="c-status" className={inputCls} value={f.status} onChange={(e) => set('status', e.target.value as Form['status'])}>
              <option value="draft">مسودة (غير ظاهرة)</option>
              <option value="active">نشطة</option>
              <option value="closed">منتهية</option>
              <option value="archived">مؤرشفة (مخفية)</option>
            </select>
          </Field>
          <Field label="تاريخ البداية (توقيت الرياض)" htmlFor="c-start">
            <input id="c-start" type="datetime-local" className={inputCls} value={f.starts_at} onChange={(e) => set('starts_at', e.target.value)} />
          </Field>
          <Field label="تاريخ النهاية (اختياري)" htmlFor="c-end">
            <input id="c-end" type="datetime-local" className={inputCls} value={f.ends_at} onChange={(e) => set('ends_at', e.target.value)} />
          </Field>
          <label className="flex items-center gap-3 rounded-xl bg-navy-50 p-3 font-semibold sm:col-span-2">
            <input type="checkbox" className="h-5 w-5 accent-turq-600" checked={f.registration_open} onChange={(e) => set('registration_open', e.target.checked)} />
            التسجيل مفتوح (يعمل فقط عندما تكون المبادرة «نشطة»)
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1 text-sm font-semibold">الصفوف المسموح لها بالمشاركة</legend>
            <div className="flex flex-wrap gap-2">
              {GRADES.map((g) => (
                <label key={g.code} className="flex items-center gap-2 rounded-xl px-3 py-2 ring-1 ring-navy-200">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-turq-600"
                    checked={f.allowed_grades.includes(g.code)}
                    onChange={(e) => set('allowed_grades', e.target.checked ? [...f.allowed_grades, g.code] : f.allowed_grades.filter((x) => x !== g.code))}
                  />
                  {g.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="قاعدة المشاركة" htmlFor="c-policy" hint="«مرة واحدة» تمنع تكرار التسجيل بالاسم والصف نفسيهما.">
            <select id="c-policy" className={inputCls} value={f.participation_policy} onChange={(e) => set('participation_policy', e.target.value as Form['participation_policy'])}>
              <option value="single">مرة واحدة لكل طالبة</option>
              <option value="multiple">السماح بإعادة المحاولة</option>
            </select>
          </Field>
          {f.participation_policy === 'multiple' && (
            <Field label="الحد الأقصى للمحاولات" htmlFor="c-max">
              <input id="c-max" type="number" min={2} max={10} className={inputCls} value={f.max_attempts} onChange={(e) => set('max_attempts', Math.min(10, Math.max(2, Number(e.target.value) || 2)))} />
            </Field>
          )}
          <label className="flex items-center gap-3 rounded-xl bg-navy-50 p-3 font-semibold">
            <input type="checkbox" className="h-5 w-5 accent-turq-600" checked={f.certificate_enabled} onChange={(e) => set('certificate_enabled', e.target.checked)} />
            إصدار شهادة إلكترونية عند الإتمام
          </label>
          <Field label="رابط رفع الشهادة (اختياري)" hint="مثل رابط مجلد Google Drive أو نموذج الرفع؛ يظهر زر «رفع الشهادة» للطالبات." htmlFor="c-upload">
            <input id="c-upload" dir="ltr" className={inputCls} value={f.certificate_upload_url} onChange={(e) => set('certificate_upload_url', e.target.value.trim())} placeholder="https://" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="خطوات المشاركة (خطوة في كل سطر)" htmlFor="c-steps">
              <textarea id="c-steps" className={`${inputCls} h-32 py-2`} value={f.instructions} onChange={(e) => set('instructions', e.target.value)} />
            </Field>
          </div>
        </fieldset>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {isAdmin && (
          <Button type="submit" loading={saving} icon="check">
            حفظ
          </Button>
        )}
      </form>

      {existing && <ContentPanel campaign={existing} canEdit={isAdmin} onImported={reloadCampaigns} />}
    </div>
  );
}

function ContentPanel({ campaign, canEdit, onImported }: { campaign: AdminCampaign; canEdit: boolean; onImported: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const locked = campaign.attempts > 0;

  async function exportJson() {
    try {
      const c = await staffCall<unknown>('admin_get_content', { p_campaign_id: campaign.id });
      downloadText(`content-${campaign.slug}.json`, JSON.stringify(c, null, 2), 'application/json');
    } catch (e) {
      setMsg({ tone: 'error', text: errorMessage((e as ApiError).code) });
    }
  }

  async function importJson() {
    setMsg(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      setMsg({ tone: 'error', text: 'الملف ليس JSON صالحًا.' });
      return;
    }
    const content = (parsed as { content?: unknown })?.content ?? parsed;
    setBusy(true);
    try {
      const r = await staffCall<{ stations: number; challenges: number; rewards: number; total_points: number }>(
        'admin_import_content',
        { p_campaign_id: campaign.id, p_content: content },
        0,
      );
      await onImported();
      setText('');
      setMsg({ tone: 'success', text: `تم استيراد المحتوى: ${r.stations} محطات، ${r.challenges} تحديًا، ${r.total_points} نقطة، ${r.rewards} أوسمة.` });
    } catch (e) {
      const e2 = e as ApiError;
      setMsg({ tone: 'error', text: errorMessage(e2.code, e2.detail) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-3xl bg-white p-5 ring-1 ring-navy-100">
      <h2 className="font-bold">محتوى الرحلة (المحطات والتحديات والأوسمة)</h2>
      <p className="text-sm text-navy-700">
        {campaign.stats.stations} محطات · {campaign.stats.challenges} تحديًا · {campaign.stats.total_points} نقطة · {campaign.stats.rewards} أوسمة
      </p>
      <p className="text-sm leading-relaxed text-navy-700">
        المحتوى منفصل عن كود المنصة: صدّري ملف JSON لاستخدامه نموذجًا لمبادرة جديدة (STEM أو الذكاء الاصطناعي…)، ثم استوردي المحتوى الجديد هنا. يتحقق الخادم من صحة كل تحدٍّ ومفتاح إجابته قبل الحفظ.
      </p>
      <Button variant="secondary" size="sm" icon="download" onClick={exportJson}>
        تصدير المحتوى JSON
      </Button>
      {canEdit &&
        (locked ? (
          <Notice tone="warn">بدأت المشاركات في هذه المبادرة، لذلك أُقفل تعديل المحتوى حفاظًا على نتائج الطالبات.</Notice>
        ) : (
          <div className="space-y-2">
            <label className="block text-sm font-semibold" htmlFor="content-file">
              استيراد محتوى (يستبدل المحتوى الحالي)
            </label>
            <input
              id="content-file"
              type="file"
              accept="application/json,.json"
              className="block text-sm"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setText(await file.text());
              }}
            />
            <textarea dir="ltr" className={`${inputCls} h-40 py-2 font-mono text-xs`} placeholder='{"stations": [...], "rewards": [...]}' value={text} onChange={(e) => setText(e.target.value)} />
            <Button size="sm" icon="upload" loading={busy} disabled={!text.trim()} onClick={importJson}>
              تحقق واستيراد
            </Button>
          </div>
        ))}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </section>
  );
}
