import { useMemo, useState } from 'react';
import type { Challenge, ChallengeResponse, Item, Reveal } from '../lib/types';
import { Button } from '../components/ui';
import { Icon } from '../components/Icon';

export type Feedback = {
  is_correct: boolean;
  points_awarded: number;
  reveal: Reveal;
  explanation: string | null;
  message: string;
  detail?: { correct_pairs?: number; total_pairs?: number };
};

type Props = {
  challenge: Challenge;
  index: number;
  total: number;
  busy: boolean;
  feedback: Feedback | null;
  /** response restored from the server when the student returns */
  initialResponse?: Record<string, unknown> | null;
  onSubmit: (response: ChallengeResponse) => void;
  onNext: () => void;
  nextLabel: string;
};

const PAIR_COLORS = [
  'bg-turq-100 ring-turq-500 text-turq-700',
  'bg-amber-100 ring-amber-500 text-amber-800',
  'bg-violet-100 ring-violet-500 text-violet-800',
  'bg-rose-100 ring-rose-500 text-rose-800',
  'bg-emerald-100 ring-emerald-500 text-emerald-800',
  'bg-sky-100 ring-sky-500 text-sky-800',
];

const kindLabel: Record<string, string> = {
  choice: 'اختيار من متعدد',
  true_false: 'صواب أم خطأ',
  order: 'ترتيب الكلمات',
  spot_error: 'اكتشفي الخطأ',
  complete: 'أكملي الفراغ',
  match: 'توصيل',
};

export function ChallengeCard({ challenge, index, total, busy, feedback, initialResponse, onSubmit, onNext, nextLabel }: Props) {
  const p = challenge.payload;
  const init = initialResponse ?? {};
  const [choice, setChoice] = useState<string | null>(typeof init.choice === 'string' ? init.choice : null);
  const [value, setValue] = useState<boolean | null>(typeof init.value === 'boolean' ? init.value : null);
  const [sequence, setSequence] = useState<string[]>(Array.isArray(init.sequence) ? (init.sequence as string[]) : []);
  const [token, setToken] = useState<string | null>(typeof init.token === 'string' ? init.token : null);
  const [pairs, setPairs] = useState<Record<string, string>>(init.pairs && typeof init.pairs === 'object' ? (init.pairs as Record<string, string>) : {});
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  const locked = Boolean(feedback) || busy;
  const textOf = useMemo(() => {
    const m = new Map<string, string>();
    [...(p.options ?? []), ...(p.tokens ?? []), ...(p.left ?? []), ...(p.right ?? [])].forEach((i) => m.set(i.id, i.text));
    return (id: string | undefined) => (id ? m.get(id) ?? '' : '');
  }, [p]);

  let response: ChallengeResponse | null = null;
  switch (challenge.kind) {
    case 'choice':
    case 'complete':
      response = choice ? { choice } : null;
      break;
    case 'true_false':
      response = value === null ? null : { value };
      break;
    case 'order':
      response = sequence.length === (p.tokens?.length ?? 0) ? { sequence } : null;
      break;
    case 'spot_error':
      response = token ? { token } : null;
      break;
    case 'match':
      response = Object.keys(pairs).length === (p.left?.length ?? 0) ? { pairs } : null;
      break;
  }

  const reveal = feedback?.reveal;
  const optionState = (id: string, selected: boolean) => {
    if (!reveal) return selected ? 'bg-turq-50 ring-2 ring-turq-500 text-navy-900' : 'bg-white ring-1 ring-navy-200 hover:ring-turq-400';
    if (reveal.correct === id) return 'bg-emerald-50 ring-2 ring-emerald-500 text-emerald-900';
    if (selected) return 'bg-rose-50 ring-2 ring-rose-400 text-rose-900';
    return 'bg-white ring-1 ring-navy-100 opacity-60';
  };

  const pairIndex = (leftId: string) => (p.left ?? []).findIndex((l) => l.id === leftId);
  const leftForRight = (rightId: string) => Object.entries(pairs).find(([, r]) => r === rightId)?.[0];

  return (
    <article className={`rounded-3xl bg-white p-5 shadow-sm ring-1 ring-navy-100 sm:p-6 ${feedback && !feedback.is_correct && feedback.points_awarded === 0 ? 'animate-shake' : 'animate-rise'}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className="rounded-full bg-navy-900 px-2.5 py-1 text-white">
          التحدي {index} من {total}
        </span>
        <span className="rounded-full bg-turq-50 px-2.5 py-1 text-turq-700">{challenge.skill ?? kindLabel[challenge.kind]}</span>
        <span className="ms-auto inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">
          <Icon name="coins" className="h-3.5 w-3.5" />
          {challenge.points} نقطة
        </span>
      </div>

      <h2 className="text-xl font-bold leading-relaxed text-navy-900">{challenge.prompt}</h2>
      {challenge.instructions && <p className="mt-1 text-sm text-navy-700">{challenge.instructions}</p>}

      <div className="mt-5">
        {(challenge.kind === 'choice' || challenge.kind === 'complete') && (
          <>
            {challenge.kind === 'complete' && (
              <p className="mb-4 rounded-2xl bg-navy-50 p-4 text-xl leading-loose">
                {p.before}{' '}
                <span className={`inline-block min-w-20 border-b-2 px-2 text-center font-bold ${choice ? 'border-turq-500 text-turq-700' : 'border-navy-300 text-transparent'}`}>
                  {choice ? textOf(choice) : '—'}
                </span>{' '}
                {p.after}
              </p>
            )}
            <div className={challenge.kind === 'complete' ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
              {(p.options ?? []).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  disabled={locked}
                  aria-pressed={choice === o.id}
                  onClick={() => setChoice(o.id)}
                  className={`min-h-14 rounded-2xl px-4 py-3 text-start text-lg font-semibold transition ${optionState(o.id, choice === o.id)}`}
                >
                  {o.text}
                </button>
              ))}
            </div>
          </>
        )}

        {challenge.kind === 'true_false' && (
          <div className="grid grid-cols-2 gap-3">
            {[
              { v: true, label: 'صواب', icon: 'check' },
              { v: false, label: 'خطأ', icon: 'x' },
            ].map((o) => {
              const selected = value === o.v;
              let cls = selected ? 'bg-turq-50 ring-2 ring-turq-500' : 'bg-white ring-1 ring-navy-200 hover:ring-turq-400';
              if (reveal) cls = reveal.correct === o.v ? 'bg-emerald-50 ring-2 ring-emerald-500' : selected ? 'bg-rose-50 ring-2 ring-rose-400' : 'bg-white ring-1 ring-navy-100 opacity-60';
              return (
                <button
                  key={o.label}
                  type="button"
                  disabled={locked}
                  aria-pressed={selected}
                  onClick={() => setValue(o.v)}
                  className={`flex h-20 items-center justify-center gap-2 rounded-2xl text-xl font-bold transition ${cls}`}
                >
                  <Icon name={o.icon} className="h-6 w-6" />
                  {o.label}
                </button>
              );
            })}
          </div>
        )}

        {challenge.kind === 'order' && (
          <OrderInput tokens={p.tokens ?? []} sequence={sequence} setSequence={setSequence} locked={locked} correct={reveal?.sequence} />
        )}

        {challenge.kind === 'spot_error' && (
          <div className="flex flex-wrap gap-2 rounded-2xl bg-navy-50 p-4 text-xl" dir="rtl">
            {(p.tokens ?? []).map((t) => {
              const selected = token === t.id;
              let cls = selected ? 'bg-turq-100 ring-2 ring-turq-500' : 'bg-white ring-1 ring-navy-200 hover:ring-turq-400';
              if (reveal) cls = reveal.error === t.id ? 'bg-emerald-50 ring-2 ring-emerald-500' : selected ? 'bg-rose-50 ring-2 ring-rose-400 line-through' : 'bg-white ring-1 ring-navy-100';
              return (
                <button key={t.id} type="button" disabled={locked} aria-pressed={selected} onClick={() => setToken(t.id)} className={`rounded-xl px-3 py-2 font-semibold transition ${cls}`}>
                  {t.text}
                </button>
              );
            })}
          </div>
        )}

        {challenge.kind === 'match' && (
          <div className="grid grid-cols-2 gap-3">
            <ul className="space-y-2" aria-label="الكلمات">
              {(p.left ?? []).map((l, i) => {
                const paired = pairs[l.id];
                const color = paired ? PAIR_COLORS[i % PAIR_COLORS.length] : '';
                let cls = paired ? `${color} ring-2` : activeLeft === l.id ? 'bg-navy-900 text-white' : 'bg-white ring-1 ring-navy-200 hover:ring-turq-400';
                if (reveal?.pairs) cls = reveal.pairs[l.id] === pairs[l.id] ? 'bg-emerald-50 ring-2 ring-emerald-500 text-emerald-900' : 'bg-rose-50 ring-2 ring-rose-400 text-rose-900';
                return (
                  <li key={l.id}>
                    <button
                      type="button"
                      disabled={locked}
                      aria-pressed={activeLeft === l.id}
                      onClick={() => {
                        if (pairs[l.id]) {
                          const next = { ...pairs };
                          delete next[l.id];
                          setPairs(next);
                        }
                        setActiveLeft(activeLeft === l.id ? null : l.id);
                      }}
                      className={`flex min-h-14 w-full items-center justify-between gap-2 rounded-2xl px-3 py-2 text-start text-lg font-bold transition ${cls}`}
                    >
                      {l.text}
                      {paired && !reveal && <span className="text-xs font-bold">{i + 1}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <ul className="space-y-2" aria-label="المعاني">
              {(p.right ?? []).map((r) => {
                const owner = leftForRight(r.id);
                const color = owner ? PAIR_COLORS[pairIndex(owner) % PAIR_COLORS.length] : '';
                let cls = owner ? `${color} ring-2` : activeLeft ? 'bg-white ring-2 ring-dashed ring-turq-400' : 'bg-white ring-1 ring-navy-200';
                if (reveal?.pairs) {
                  const correctLeft = Object.entries(reveal.pairs).find(([, rr]) => rr === r.id)?.[0];
                  cls = 'bg-white ring-1 ring-navy-100';
                  return (
                    <li key={r.id} className={`min-h-14 rounded-2xl px-3 py-2 text-base ${cls}`}>
                      <span className="font-semibold">{r.text}</span>
                      <span className="block text-xs text-emerald-700">← {textOf(correctLeft)}</span>
                    </li>
                  );
                }
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      disabled={locked || (!activeLeft && !owner)}
                      onClick={() => {
                        const next = { ...pairs };
                        if (owner) delete next[owner];
                        if (activeLeft) next[activeLeft] = r.id;
                        setPairs(next);
                        setActiveLeft(null);
                      }}
                      className={`flex min-h-14 w-full items-center justify-between gap-2 rounded-2xl px-3 py-2 text-start text-base font-semibold transition ${cls}`}
                    >
                      {r.text}
                      {owner && <span className="text-xs font-bold">{pairIndex(owner) + 1}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!reveal && <p className="col-span-2 text-center text-sm text-navy-700">اختاري كلمة من اليمين ثم معناها من اليسار.</p>}
          </div>
        )}
      </div>

      {challenge.hint && !feedback && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            aria-expanded={showHint}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-800 ring-1 ring-amber-200"
          >
            <Icon name="bulb" className="h-4 w-4" />
            {showHint ? 'إخفاء التلميح' : 'تلميح'}
          </button>
          {showHint && <p className="mt-2 animate-rise rounded-2xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">{challenge.hint}</p>}
        </div>
      )}

      {feedback ? (
        <FeedbackPanel feedback={feedback} kind={challenge.kind} textOf={textOf} tokens={p.tokens ?? []} onNext={onNext} nextLabel={nextLabel} />
      ) : (
        <div className="mt-6">
          <Button block size="lg" disabled={!response} loading={busy} onClick={() => response && onSubmit(response)}>
            تحقّقي من إجابتي
          </Button>
        </div>
      )}
    </article>
  );
}

function OrderInput({
  tokens,
  sequence,
  setSequence,
  locked,
  correct,
}: {
  tokens: Item[];
  sequence: string[];
  setSequence: (s: string[]) => void;
  locked: boolean;
  correct?: string[];
}) {
  const byId = new Map(tokens.map((t) => [t.id, t.text]));
  const remaining = tokens.filter((t) => !sequence.includes(t.id));
  const isRight = correct ? correct.join() === sequence.join() : null;
  return (
    <div className="space-y-3">
      <div
        className={`flex min-h-20 flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed p-3 text-lg ${
          isRight === null ? 'border-turq-400 bg-turq-50/40' : isRight ? 'border-emerald-500 bg-emerald-50' : 'border-rose-400 bg-rose-50'
        }`}
        aria-label="جملتك"
      >
        {sequence.length === 0 && <span className="text-sm text-navy-700/70">اضغطي على الكلمات بالترتيب…</span>}
        {sequence.map((id, i) => (
          <button
            key={id}
            type="button"
            disabled={locked}
            onClick={() => setSequence(sequence.filter((x) => x !== id))}
            className="animate-pop rounded-xl bg-navy-900 px-3 py-2 font-bold text-white"
            aria-label={`إزالة ${byId.get(id)} (الموضع ${i + 1})`}
          >
            {byId.get(id)}
          </button>
        ))}
      </div>
      {!locked && remaining.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="الكلمات المتاحة">
          {remaining.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSequence([...sequence, t.id])}
              className="rounded-xl bg-white px-3 py-2 text-lg font-bold ring-1 ring-navy-200 transition hover:ring-turq-400 active:scale-95"
            >
              {t.text}
            </button>
          ))}
        </div>
      )}
      {!locked && sequence.length > 0 && (
        <button type="button" onClick={() => setSequence([])} className="text-sm font-semibold text-navy-700 underline underline-offset-4">
          إعادة الترتيب
        </button>
      )}
    </div>
  );
}

function FeedbackPanel({
  feedback,
  kind,
  textOf,
  tokens,
  onNext,
  nextLabel,
}: {
  feedback: Feedback;
  kind: string;
  textOf: (id?: string) => string;
  tokens: Item[];
  onNext: () => void;
  nextLabel: string;
}) {
  const r = feedback.reveal;
  let correctText = '';
  if (kind === 'choice' || kind === 'complete') correctText = textOf(r.correct as string);
  if (kind === 'true_false') correctText = r.correct ? 'صواب' : 'خطأ';
  if (kind === 'order') correctText = (r.sequence ?? []).map((id) => tokens.find((t) => t.id === id)?.text ?? '').join(' ');
  if (kind === 'spot_error') correctText = `«${textOf(r.error)}» ← «${r.correction ?? ''}»`;

  const good = feedback.is_correct;
  const partial = !good && feedback.points_awarded > 0;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-6 animate-pop rounded-2xl p-4 ring-1 ${good ? 'bg-emerald-50 ring-emerald-200' : partial ? 'bg-amber-50 ring-amber-200' : 'bg-rose-50 ring-rose-200'}`}
    >
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${good ? 'bg-emerald-500' : partial ? 'bg-amber-500' : 'bg-rose-500'} text-white`}>
          <Icon name={good ? 'check' : partial ? 'star' : 'x'} className="h-6 w-6" />
        </span>
        <div className="flex-1">
          <p className="text-lg font-bold">{feedback.message}</p>
          <p className="text-sm font-semibold">
            {feedback.points_awarded > 0 ? `+${feedback.points_awarded} نقطة` : 'لا نقاط هذه المرة'}
            {feedback.detail?.total_pairs ? ` · ${feedback.detail.correct_pairs} من ${feedback.detail.total_pairs} أزواج صحيحة` : ''}
          </p>
        </div>
      </div>
      {!good && correctText && (
        <p className="mt-3 text-base">
          <span className="font-semibold">الإجابة الصحيحة: </span>
          {correctText}
        </p>
      )}
      {feedback.explanation && <p className="mt-2 text-sm leading-relaxed text-navy-800">{feedback.explanation}</p>}
      <Button block size="lg" className="mt-4" icon="arrow-left" onClick={onNext}>
        {nextLabel}
      </Button>
    </div>
  );
}
