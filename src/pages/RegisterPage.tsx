import { useId, useState, type FormEvent } from 'react';
import { useCampaign } from '../lib/useCampaign';
import { publicCall, ApiError } from '../lib/api';
import { errorMessage } from '../lib/messages';
import { checkName, nameHint, normalizeCode } from '../lib/validation';
import { loadAttempt, saveAttempt, forgetAttempt } from '../lib/session';
import { Link, navigate } from '../lib/router';
import { PublicHeader } from '../components/Brand';
import { Button, ErrorState, LoadingState, Notice } from '../components/ui';
import { Icon } from '../components/Icon';

type Registered = { token: string; resume_code: string; student_name: string };

export function RegisterPage({ slug }: { slug: string }) {
  const { campaign, error, loading, reload } = useCampaign(slug);
  const [mode, setMode] = useState<'register' | 'resume'>(() => (new URLSearchParams(window.location.search).get('resume') ? 'resume' : 'register'));
  const [saved, setSaved] = useState(() => loadAttempt(slug));
  const [done, setDone] = useState<Registered | null>(null);

  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-2">
        {loading && <LoadingState />}
        {error && <ErrorState message={errorMessage(error.code)} onRetry={error.code === 'campaign_not_found' ? undefined : reload} />}
        {campaign && (
          <div className="animate-rise">
            <Link to={`/c/${slug}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-turq-700">
              <Icon name="arrow-right" className="h-4 w-4" />
              {campaign.title}
            </Link>
            <div className="mb-5 text-center">
              <h1 className="font-display text-5xl font-bold text-navy-900">{campaign.title}</h1>
              {campaign.tagline && <p className="mt-2 text-lg text-navy-700">{campaign.tagline}</p>}
            </div>

            {done ? (
              <Welcome slug={slug} data={done} />
            ) : saved && mode === 'register' ? (
              <div className="space-y-3 rounded-3xl bg-white p-6 text-center ring-1 ring-navy-100">
                <p className="font-semibold">لديكِ رحلة محفوظة على هذا الجهاز{saved.name ? ` باسم ${saved.name}` : ''}.</p>
                <Button block size="lg" icon="arrow-left" onClick={() => navigate(`/c/${slug}/journey`)}>
                  تابعي رحلتك
                </Button>
                <button
                  type="button"
                  className="text-sm text-navy-700 underline underline-offset-4"
                  onClick={() => {
                    forgetAttempt(slug);
                    setSaved(null);
                  }}
                >
                  ليست رحلتي — التسجيل باسم آخر
                </button>
              </div>
            ) : mode === 'register' ? (
              campaign.registration_open ? (
                <RegisterForm slug={slug} grades={campaign.grades} onDone={setDone} onResume={() => setMode('resume')} />
              ) : (
                <Notice tone="warn">{campaign.status === 'closed' ? 'انتهت هذه المبادرة.' : 'التسجيل في هذه المبادرة متوقف حاليًا.'}</Notice>
              )
            ) : (
              <ResumeForm slug={slug} onBack={() => setMode('register')} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function RegisterForm({
  slug,
  grades,
  onDone,
  onResume,
}: {
  slug: string;
  grades: { code: string; label: string }[];
  onDone: (r: Registered) => void;
  onResume: () => void;
}) {
  const id = useId();
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [hp, setHp] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameCheck = checkName(name);
  const nameError = touched && !nameCheck.ok ? nameHint[nameCheck.reason] : null;
  const gradeError = touched && !grade ? 'اختاري صفك.' : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setServerError(null);
    if (!nameCheck.ok || !grade) return;
    setSubmitting(true);
    try {
      const r = await publicCall<Registered>('register_student', { p_slug: slug, p_full_name: nameCheck.value, p_grade: grade, p_hp: hp });
      saveAttempt(slug, { token: r.token, resumeCode: r.resume_code, name: r.student_name });
      onDone(r);
    } catch (err) {
      setServerError(errorMessage((err as ApiError).code));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-navy-100 sm:p-6">
      <div>
        <label htmlFor={`${id}-name`} className="mb-1.5 block font-semibold">
          الاسم الكامل
        </label>
        <input
          id={`${id}-name`}
          name="full_name"
          autoComplete="name"
          inputMode="text"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={Boolean(nameError)}
          aria-describedby={`${id}-name-help`}
          placeholder="مثال: نورة أحمد العتيبي"
          className={`h-14 w-full rounded-2xl border-2 bg-white px-4 text-lg outline-none transition focus:border-turq-500 ${nameError ? 'border-rose-400' : 'border-navy-200'}`}
        />
        <p id={`${id}-name-help`} className={`mt-1.5 text-sm ${nameError ? 'text-rose-600' : 'text-navy-700/80'}`}>
          {nameError ?? 'اكتبيه كما تريدينه أن يظهر في الشهادة.'}
        </p>
      </div>

      <div>
        <label htmlFor={`${id}-grade`} className="mb-1.5 block font-semibold">
          الصف
        </label>
        <select
          id={`${id}-grade`}
          name="grade"
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          aria-invalid={Boolean(gradeError)}
          className={`h-14 w-full appearance-none rounded-2xl border-2 bg-white px-4 text-lg outline-none transition focus:border-turq-500 ${gradeError ? 'border-rose-400' : 'border-navy-200'}`}
        >
          <option value="">اختاري صفك</option>
          {grades.map((g) => (
            <option key={g.code} value={g.code}>
              {g.label}
            </option>
          ))}
        </select>
        {gradeError && <p className="mt-1.5 text-sm text-rose-600">{gradeError}</p>}
      </div>

      {/* Honeypot: hidden from people and screen readers; bots that fill it are rejected by the server. */}
      <div aria-hidden="true" className="sr-only pointer-events-none opacity-0">
        <label htmlFor={`${id}-website`}>الموقع</label>
        <input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
      </div>

      {serverError && <Notice tone="error">{serverError}</Notice>}

      <Button type="submit" block size="lg" loading={submitting} icon={submitting ? undefined : 'arrow-left'}>
        ابدئي الرحلة
      </Button>
      <button type="button" onClick={onResume} className="block w-full text-center text-sm font-semibold text-turq-700">
        بدأتِ من قبل؟ استخدمي رمز المتابعة
      </button>
    </form>
  );
}

function Welcome({ slug, data }: { slug: string; data: Registered }) {
  const first = data.student_name.split(' ')[0];
  return (
    <div className="animate-pop space-y-4 rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-navy-100">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-turq-50 text-turq-700">
        <Icon name="sparkles" className="h-7 w-7" />
      </span>
      <h2 className="text-2xl font-bold">أهلًا بكِ يا {first}!</h2>
      <p className="leading-relaxed text-navy-700">رمز المتابعة الخاص بك — احتفظي به لتكملي رحلتك من جهاز آخر:</p>
      <p dir="ltr" className="select-all rounded-2xl bg-navy-50 py-3 font-mono text-2xl font-bold tracking-[0.2em] text-navy-900">
        {data.resume_code}
      </p>
      <Button block size="lg" icon="arrow-left" onClick={() => navigate(`/c/${slug}/journey`, { replace: true })}>
        انطلقي إلى المحطة الأولى
      </Button>
    </div>
  );
}

function ResumeForm({ slug, onBack }: { slug: string; onBack: () => void }) {
  const id = useId();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const c = normalizeCode(code);
    if (c.replace('-', '').length !== 8) {
      setErr('رمز المتابعة يتكون من 8 أحرف وأرقام.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const r = await publicCall<{ token: string }>('resume_attempt', { p_slug: slug, p_code: c });
      saveAttempt(slug, { token: r.token, resumeCode: c });
      navigate(`/c/${slug}/journey`, { replace: true });
    } catch (e2) {
      setErr(errorMessage((e2 as ApiError).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-navy-100 sm:p-6">
      <label htmlFor={`${id}-code`} className="block font-semibold">
        رمز المتابعة
      </label>
      <input
        id={`${id}-code`}
        dir="ltr"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(normalizeCode(e.target.value))}
        placeholder="XXXX-XXXX"
        maxLength={9}
        className="h-14 w-full rounded-2xl border-2 border-navy-200 bg-white px-4 text-center font-mono text-2xl tracking-[0.2em] outline-none focus:border-turq-500"
      />
      {err && <Notice tone="error">{err}</Notice>}
      <Button type="submit" block size="lg" loading={busy}>
        متابعة رحلتي
      </Button>
      <button type="button" onClick={onBack} className="block w-full text-center text-sm font-semibold text-turq-700">
        تسجيل جديد
      </button>
    </form>
  );
}
