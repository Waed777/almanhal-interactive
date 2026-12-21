import { useCallback, useEffect, useMemo, useState } from 'react';
import { publicCall, ApiError } from '../lib/api';
import { errorMessage } from '../lib/messages';
import { loadAttempt, forgetAttempt } from '../lib/session';
import { Link, navigate } from '../lib/router';
import type { AttemptState } from '../lib/types';
import { renderCertificate, saveCertificate } from '../lib/certificate';
import { PublicHeader, PublicFooter, gamesTitle } from '../components/Brand';
import { Button, ErrorState, LoadingState, Notice } from '../components/ui';
import { Icon } from '../components/Icon';

function ScoreRing({ score, max }: { score: number; max: number }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? score / max : 0;
  return (
    <div className="relative mx-auto h-40 w-40">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} stroke="currentColor" strokeWidth="10" fill="none" className="text-white/20" />
        <circle
          cx="60"
          cy="60"
          r={r}
          stroke="currentColor"
          strokeWidth="10"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="text-turq-400 transition-[stroke-dashoffset] duration-1000"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold">{score}</span>
        <span className="text-sm text-white/80">من {max} نقطة</span>
      </div>
    </div>
  );
}

export function ResultPage({ slug }: { slug: string }) {
  const saved = useMemo(() => loadAttempt(slug), [slug]);
  const [state, setState] = useState<AttemptState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [certUrl, setCertUrl] = useState<string | null>(null);
  const [certCanvas, setCertCanvas] = useState<HTMLCanvasElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!saved) {
      navigate(`/c/${slug}`, { replace: true });
      return;
    }
    setError(null);
    publicCall<AttemptState>('get_attempt', { p_token: saved.token }, 2)
      .then((st) => {
        if (st.attempt.status !== 'completed') {
          navigate(`/c/${slug}/journey`, { replace: true });
          return;
        }
        document.title = `نتيجتي — ${st.campaign.title}`;
        setState(st);
      })
      .catch((e: ApiError) => {
        if (e.code === 'invalid_token') forgetAttempt(slug);
        setError(e);
      });
  }, [saved, slug]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!state?.certificate) return;
    let alive = true;
    renderCertificate({ ...state.certificate, games_title: gamesTitle(state.campaign) })
      .then((canvas) => {
        if (!alive) return;
        setCertCanvas(canvas);
        setCertUrl(canvas.toDataURL('image/png'));
      })
      .catch(() => setCertUrl(null));
    return () => {
      alive = false;
    };
  }, [state?.certificate]);

  async function onSave() {
    if (!certCanvas || !state?.certificate) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await saveCertificate(certCanvas, `شهادة-${state.certificate.student_name.replace(/\s+/g, '-')}.png`);
      if (res === 'downloaded') setSavedMsg('تم تنزيل الشهادة على جهازك.');
    } catch {
      setSavedMsg('تعذّر حفظ الصورة تلقائيًا. اضغطي مطولًا على الشهادة واختاري «حفظ الصورة»، أو التقطي صورة للشاشة.');
    } finally {
      setSaving(false);
    }
  }

  if (error) {
    return (
      <div className="flex min-h-dvh items-center px-4">
        <ErrorState
          message={errorMessage(error.code)}
          onRetry={error.code === 'invalid_token' ? undefined : load}
          action={
            error.code === 'invalid_token' ? (
              <Link to={`/c/${slug}/register?resume=1`} className="inline-flex h-12 items-center rounded-2xl bg-turq-600 px-5 font-semibold text-white">
                لديّ رمز متابعة
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  }
  if (!state) return <LoadingState label="جارٍ إعداد نتيجتك…" />;

  const { attempt, student, campaign, rewards, certificate } = state;
  const firstName = student.full_name.split(' ')[0];
  const pct = attempt.max_score ? Math.round((attempt.score / attempt.max_score) * 100) : 0;
  const headline = pct >= 90 ? 'أداءٌ مذهل!' : pct >= 70 ? 'أحسنتِ صنعًا!' : pct >= 50 ? 'رحلة موفّقة!' : 'شكرًا لمشاركتك!';

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="no-print">
        <PublicHeader />
      </div>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 pb-10 pt-2">
        <section className="no-print animate-rise rounded-[2rem] bg-gradient-to-bl from-navy-900 via-navy-800 to-turq-700 p-6 text-center text-white sm:p-8">
          <p className="text-sm font-semibold text-turq-200">{gamesTitle(campaign)}</p>
          <h1 className="mt-1 text-3xl font-bold">
            {headline} يا {firstName}
          </h1>
          <p className="mt-1 text-white/80">أتممتِ المحطات كلها</p>
          <div className="mt-6">
            <ScoreRing score={attempt.score} max={attempt.max_score} />
          </div>
          <p className="mt-4 text-white/90">
            {attempt.correct_count} إجابات صحيحة من {attempt.total_challenges}
          </p>
        </section>

        <section className="no-print" aria-labelledby="badges">
          <h2 id="badges" className="mb-3 text-lg font-bold">
            أوسمتك
          </h2>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {rewards.map((r) => (
              <li
                key={r.code}
                className={`flex flex-col items-center gap-2 rounded-2xl p-3 text-center ring-1 ${r.earned ? 'bg-amber-50 ring-amber-200' : 'bg-white ring-navy-100 opacity-50 grayscale'}`}
              >
                <span className={`flex h-12 w-12 items-center justify-center rounded-full text-xl ${r.earned ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-white' : 'bg-navy-100 text-navy-700'}`}>
                  <Icon name={r.icon ?? 'medal'} className="h-6 w-6 text-xl" />
                </span>
                <span className="text-xs font-bold leading-tight">{r.title}</span>
              </li>
            ))}
          </ul>
        </section>

        {certificate ? (
          <section aria-labelledby="cert" className="space-y-3">
            <h2 id="cert" className="no-print text-lg font-bold">
              شهادتك الإلكترونية
            </h2>
            {certUrl ? (
              <img src={certUrl} alt={`شهادة إتمام ${gamesTitle(campaign)} — ${student.full_name}`} className="w-full rounded-2xl shadow-lg ring-1 ring-navy-100" />
            ) : (
              <LoadingState label="جارٍ رسم الشهادة…" />
            )}
            <div className="no-print grid gap-2 sm:grid-cols-2">
              <Button size="lg" icon="download" loading={saving} disabled={!certCanvas} onClick={onSave}>
                حفظ الشهادة صورةً
              </Button>
              <Button size="lg" variant="secondary" icon="printer" onClick={() => window.print()}>
                طباعة / PDF
              </Button>
              {campaign.certificate_upload_url && (
                <a
                  href={campaign.certificate_upload_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-navy-900 text-lg font-semibold text-white sm:col-span-2"
                >
                  <Icon name="upload" />
                  رفع الشهادة
                </a>
              )}
            </div>
            {savedMsg && <Notice tone="info">{savedMsg}</Notice>}
          </section>
        ) : (
          <Notice tone="info">لا تتوفر شهادة لهذه المبادرة.</Notice>
        )}

        <div className="no-print text-center">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-turq-700">
            <Icon name="home" className="h-4 w-4" />
            العودة إلى المبادرات
          </Link>
        </div>
      </main>
      <div className="no-print">
        <PublicFooter />
      </div>
    </div>
  );
}
