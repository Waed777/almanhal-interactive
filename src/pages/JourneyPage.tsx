import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { publicCall, ApiError } from '../lib/api';
import { encouragement, errorMessage } from '../lib/messages';
import { loadAttempt, forgetAttempt } from '../lib/session';
import { Link, navigate } from '../lib/router';
import type { AttemptState, ChallengeResponse, Station, SubmitResult } from '../lib/types';
import { ChallengeCard, type Feedback } from '../challenges/ChallengeCard';
import { SchoolLogo, gamesTitle } from '../components/Brand';
import { Button, ErrorState, LoadingState, Notice, OfflineBanner, ProgressBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { useOnline } from '../lib/useOnline';

type Phase = 'intro' | 'challenge' | 'station_done';

function nextPosition(state: AttemptState): { s: number; c: number } | null {
  for (let s = 0; s < state.stations.length; s += 1) {
    const st = state.stations[s];
    const c = st.challenges.findIndex((ch) => !ch.answer);
    if (c >= 0) return { s, c };
  }
  return null;
}

export function JourneyPage({ slug }: { slug: string }) {
  const saved = useMemo(() => loadAttempt(slug), [slug]);
  const [state, setState] = useState<AttemptState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [pos, setPos] = useState<{ s: number; c: number } | null>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ChallengeResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [earned, setEarned] = useState<SubmitResult['new_rewards']>([]);
  const [stationDone, setStationDone] = useState<Station | null>(null);
  const online = useOnline();
  const topRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    if (!saved) {
      navigate(`/c/${slug}/register`, { replace: true });
      return;
    }
    setError(null);
    publicCall<AttemptState>('get_attempt', { p_token: saved.token }, 2)
      .then((st) => {
        document.title = `${st.campaign.title} | Al Manhal Interactive`;
        if (st.attempt.status === 'completed') {
          navigate(`/c/${slug}/result`, { replace: true });
          return;
        }
        setState(st);
        const np = nextPosition(st);
        setPos(np);
        setPhase(np && st.stations[np.s].answered === 0 ? 'intro' : 'challenge');
      })
      .catch((e: ApiError) => {
        if (e.code === 'invalid_token') forgetAttempt(slug);
        setError(e);
      });
  }, [saved, slug]);

  useEffect(load, [load]);

  const station = state && pos ? state.stations[pos.s] : null;
  const challenge = station && pos ? station.challenges[pos.c] : null;

  const submit = useCallback(
    async (response: ChallengeResponse) => {
      if (!saved || !challenge || !state || !pos) return;
      setBusy(true);
      setSubmitError(null);
      setPending(response);
      try {
        // Safe to retry: the server stores the first answer and returns the same result for repeats.
        const r = await publicCall<SubmitResult>('submit_answer', { p_token: saved.token, p_challenge_id: challenge.id, p_response: response }, 3);
        setPending(null);
        setFeedback({
          is_correct: r.is_correct,
          points_awarded: r.points_awarded,
          reveal: r.reveal,
          explanation: r.explanation,
          detail: r.detail,
          message: encouragement(r.is_correct, r.points_awarded),
        });
        setState((prev) => {
          if (!prev) return prev;
          const stations = prev.stations.map((st, si) => {
            if (si !== pos.s) return st;
            const challenges = st.challenges.map((ch, ci) =>
              ci === pos.c
                ? {
                    ...ch,
                    answer: {
                      response: response as Record<string, unknown>,
                      is_correct: r.is_correct,
                      points_awarded: r.points_awarded,
                      answered_at: new Date().toISOString(),
                      reveal: r.reveal,
                      explanation: r.explanation,
                    },
                  }
                : ch,
            );
            const answered = challenges.filter((c) => c.answer).length;
            return {
              ...st,
              challenges,
              answered,
              correct: challenges.filter((c) => c.answer?.is_correct).length,
              points_earned: challenges.reduce((a, c) => a + (c.answer?.points_awarded ?? 0), 0),
              completed: answered === st.total,
            };
          });
          // unlock the following station once this one is complete
          if (stations[pos.s].completed && stations[pos.s + 1]) stations[pos.s + 1] = { ...stations[pos.s + 1], unlocked: true };
          const newCodes = new Set(r.new_rewards.map((x) => x.code));
          return {
            ...prev,
            stations,
            attempt: { ...prev.attempt, score: r.score, answered_count: r.answered_count, status: r.attempt_completed ? 'completed' : prev.attempt.status },
            rewards: prev.rewards.map((rw) => (newCodes.has(rw.code) ? { ...rw, earned: true } : rw)),
          };
        });
        if (r.new_rewards.length) setEarned((e) => [...e, ...r.new_rewards]);
      } catch (e) {
        const code = (e as ApiError).code;
        if (code === 'invalid_token') {
          forgetAttempt(slug);
          setError(e as ApiError);
        } else {
          setSubmitError(errorMessage(code));
        }
      } finally {
        setBusy(false);
      }
    },
    [saved, challenge, state, pos, slug],
  );

  // Re-send automatically when the connection comes back (only on the offline → online transition).
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && pending && submitError && !busy) void submit(pending);
    wasOnline.current = online;
  }, [online, pending, submitError, busy, submit]);

  const goNext = () => {
    if (!state || !pos) return;
    setFeedback(null);
    const st = state.stations[pos.s];
    if (state.attempt.status === 'completed' && st.completed) {
      setStationDone(st);
      setPhase('station_done');
      return;
    }
    if (st.completed) {
      setStationDone(st);
      setPhase('station_done');
      return;
    }
    const np = nextPosition(state);
    setPos(np);
    setPhase('challenge');
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const afterStation = () => {
    if (!state) return;
    setEarned([]);
    setStationDone(null);
    if (state.attempt.status === 'completed') {
      navigate(`/c/${slug}/result`);
      return;
    }
    const np = nextPosition(state);
    setPos(np);
    setPhase('intro');
    window.scrollTo({ top: 0 });
  };

  if (error) {
    return (
      <div className="flex min-h-dvh items-center px-4">
        <ErrorState
          message={errorMessage(error.code)}
          onRetry={error.code === 'invalid_token' ? undefined : load}
          action={
            error.code === 'invalid_token' ? (
              <>
                <Link to={`/c/${slug}/register?resume=1`} className="inline-flex h-12 items-center rounded-2xl bg-turq-600 px-5 font-semibold text-white">
                  لديّ رمز متابعة
                </Link>
                <Link to={`/c/${slug}/register`} className="inline-flex h-12 items-center rounded-2xl px-5 font-semibold text-turq-700">
                  تسجيل جديد
                </Link>
              </>
            ) : undefined
          }
        />
      </div>
    );
  }
  if (!state) return <LoadingState label="جارٍ تجهيز رحلتك…" />;

  const total = state.attempt.total_challenges;
  const firstName = state.student.full_name.split(' ')[0];
  const globalIndex = pos ? state.stations.slice(0, pos.s).reduce((a, s) => a + s.total, 0) + pos.c + 1 : total;

  return (
    <div className="min-h-dvh pb-10">
      <OfflineBanner />
      <div ref={topRef} />
      <header className="sticky top-0 z-20 border-b border-navy-100 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 pb-3 pt-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <SchoolLogo className="h-9" />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold leading-none text-navy-900">{gamesTitle(state.campaign)}</p>
                <p className="truncate text-xs text-navy-700">رحلة {firstName}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800 ring-1 ring-amber-200" aria-live="polite">
              <Icon name="star" className="h-4 w-4" />
              <span>
                {state.attempt.score} <span className="font-medium text-amber-700">/ {state.attempt.max_score}</span>
              </span>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar value={state.attempt.answered_count} max={total} label="تقدّم الرحلة" />
            <span className="shrink-0 text-xs font-semibold text-navy-700">
              {state.attempt.answered_count}/{total}
            </span>
          </div>
          <ol className="mt-3 grid grid-cols-5 gap-1.5" aria-label="المحطات">
            {state.stations.map((st, i) => {
              const current = pos?.s === i;
              const cls = st.completed
                ? 'bg-turq-600 text-white'
                : current
                  ? 'bg-navy-900 text-white ring-2 ring-turq-400 ring-offset-2'
                  : st.unlocked
                    ? 'bg-white text-navy-800 ring-1 ring-navy-200'
                    : 'bg-navy-100 text-navy-700/50';
              return (
                <li key={st.id} className="flex flex-col items-center gap-1" aria-current={current ? 'step' : undefined}>
                  <span className={`flex h-10 w-10 items-center justify-center rounded-2xl text-lg transition ${cls}`}>
                    {st.completed ? <Icon name="check" /> : st.unlocked ? <Icon name={st.icon ?? 'star'} className="h-5 w-5 text-xl" /> : <Icon name="lock" className="h-4 w-4" />}
                  </span>
                  <span className="line-clamp-1 text-center text-[10px] font-semibold text-navy-700">{st.title}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {phase === 'intro' && station && (
          <section className="animate-rise overflow-hidden rounded-3xl bg-gradient-to-bl from-navy-900 to-turq-700 p-6 text-white sm:p-8">
            <p className="text-sm font-semibold text-turq-200">
              المحطة {station.position} من {state.stations.length}
            </p>
            <div className="mt-3 flex items-center gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-white/15 text-3xl">
                <Icon name={station.icon ?? 'star'} className="h-8 w-8 text-3xl" />
              </span>
              <div>
                <h1 className="font-display text-4xl font-bold">{station.title}</h1>
                {station.subtitle && <p className="text-white/85">{station.subtitle}</p>}
              </div>
            </div>
            {station.intro && <p className="mt-5 leading-loose text-white/90">{station.intro}</p>}
            <p className="mt-4 text-sm text-white/80">
              {station.total} تحديات · {station.points_total} نقطة
            </p>
            <Button variant="secondary" size="lg" block className="mt-6 !bg-white !text-navy-900" icon="arrow-left" onClick={() => setPhase('challenge')}>
              {station.position === 1 ? 'لنبدأ الرحلة' : 'ابدئي المحطة'}
            </Button>
          </section>
        )}

        {phase === 'challenge' && challenge && (
          <div className="space-y-3">
            <ChallengeCard
              key={challenge.id}
              challenge={challenge}
              index={globalIndex}
              total={total}
              busy={busy}
              feedback={feedback}
              onSubmit={submit}
              onNext={goNext}
              nextLabel={station && station.answered === station.total ? 'إنهاء المحطة' : 'التحدي التالي'}
            />
            {submitError && (
              <Notice tone="error">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{submitError}</span>
                  {pending && (
                    <Button size="sm" variant="secondary" icon="refresh" loading={busy} onClick={() => submit(pending)}>
                      إعادة الإرسال
                    </Button>
                  )}
                </div>
              </Notice>
            )}
          </div>
        )}

        {phase === 'station_done' && stationDone && (
          <section className="animate-pop space-y-5 rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-navy-100 sm:p-8">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-turq-50 text-turq-700">
              <Icon name="sparkles" className="h-8 w-8" />
            </span>
            <h2 className="text-2xl font-bold">أتممتِ محطة «{stationDone.title}»!</h2>
            <p className="text-lg">
              جمعتِ <span className="font-bold text-turq-700">{stationDone.points_earned}</span> من {stationDone.points_total} نقطة في هذه المحطة
            </p>
            {earned.length > 0 && (
              <ul className="flex flex-wrap justify-center gap-3" aria-label="أوسمة جديدة">
                {earned.map((b) => (
                  <li key={b.code} className="flex w-36 animate-pop flex-col items-center gap-2 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-2xl text-white shadow">
                      <Icon name={b.icon ?? 'medal'} className="h-7 w-7 text-2xl" />
                    </span>
                    <span className="text-sm font-bold text-amber-900">وسام {b.title}</span>
                  </li>
                ))}
              </ul>
            )}
            <Button block size="lg" icon="arrow-left" onClick={afterStation}>
              {state.attempt.status === 'completed' ? 'اعرضي نتيجتي وشهادتي' : 'المحطة التالية'}
            </Button>
          </section>
        )}

        {saved?.resumeCode && (
          <p className="mt-8 text-center text-xs text-navy-700">
            رمز المتابعة:{' '}
            <span dir="ltr" className="font-mono font-bold tracking-widest">
              {saved.resumeCode}
            </span>
          </p>
        )}
      </main>
    </div>
  );
}
