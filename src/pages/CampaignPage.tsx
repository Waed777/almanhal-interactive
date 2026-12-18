import { useCampaign } from '../lib/useCampaign';
import { loadAttempt } from '../lib/session';
import { errorMessage } from '../lib/messages';
import { Link } from '../lib/router';
import { PublicHeader, PublicFooter } from '../components/Brand';
import { CampaignHero } from '../components/CampaignHero';
import { ErrorState, LoadingState, Notice } from '../components/ui';
import { Icon } from '../components/Icon';

const FEATURES = (s: { stations: number; challenges: number; total_points: number }) => [
  { icon: 'route', label: `${s.stations} محطات تفاعلية` },
  { icon: 'target', label: `${s.challenges} تحديًا` },
  { icon: 'coins', label: `${s.total_points} نقطة` },
  { icon: 'game', label: 'أسئلة وألعاب لغوية' },
  { icon: 'bulb', label: 'تلميحات مساعدة' },
  { icon: 'zap', label: 'تصحيح فوري' },
  { icon: 'medal', label: 'أوسمة تشجيعية' },
  { icon: 'award', label: 'شهادة إلكترونية' },
];

export function CampaignPage({ slug }: { slug: string }) {
  const { campaign, error, loading, reload } = useCampaign(slug);
  const saved = loadAttempt(slug);

  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-2 sm:pb-10">
        {loading && <LoadingState />}
        {error && (
          <ErrorState
            message={errorMessage(error.code)}
            onRetry={error.code === 'campaign_not_found' ? undefined : reload}
            action={
              <Link to="/" className="inline-flex h-12 items-center rounded-2xl px-5 font-semibold text-turq-700 hover:bg-turq-50">
                المبادرات
              </Link>
            }
          />
        )}
        {campaign && (
          <div className="animate-rise space-y-6">
            <CampaignHero campaign={campaign} />

            <div className="rounded-3xl bg-white p-5 ring-1 ring-navy-100">
              <p className="text-sm text-navy-700">{campaign.school_name}</p>
              <p className="text-sm text-navy-700">
                {campaign.department}
                {campaign.organizer_name ? ` · رائدة النشاط: ${campaign.organizer_name}` : ''}
              </p>
              {campaign.description && <p className="mt-3 leading-loose text-navy-900">{campaign.description}</p>}
            </div>

            <section aria-labelledby="features">
              <h2 id="features" className="mb-3 text-lg font-bold">ماذا تتضمن المبادرة؟</h2>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {FEATURES(campaign.stats).map((f) => (
                  <li key={f.label} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-3 text-sm font-semibold ring-1 ring-navy-100">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-turq-50 text-turq-700">
                      <Icon name={f.icon} />
                    </span>
                    {f.label}
                  </li>
                ))}
              </ul>
            </section>

            {campaign.instructions.length > 0 && (
              <section aria-labelledby="steps">
                <h2 id="steps" className="mb-3 text-lg font-bold">خطوات المشاركة</h2>
                <ol className="space-y-2">
                  {campaign.instructions.map((s, i) => (
                    <li key={i} className="flex gap-3 rounded-2xl bg-white p-4 ring-1 ring-navy-100">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-900 text-sm font-bold text-white">{i + 1}</span>
                      <span className="leading-relaxed">{s}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {!campaign.registration_open && !saved && (
              <Notice tone="warn">{campaign.status === 'closed' ? 'انتهت هذه المبادرة.' : 'التسجيل في هذه المبادرة متوقف حاليًا.'}</Notice>
            )}

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-navy-100 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0">
              <div className="mx-auto flex max-w-3xl flex-col gap-2 sm:flex-row">
                {saved ? (
                  <Link
                    to={`/c/${slug}/journey`}
                    className="inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-turq-600 text-lg font-bold text-white shadow-lg shadow-turq-700/20 hover:bg-turq-700"
                  >
                    تابعي رحلتك{saved.name ? ` يا ${saved.name.split(' ')[0]}` : ''}
                    <Icon name="arrow-left" />
                  </Link>
                ) : campaign.registration_open ? (
                  <Link
                    to={`/c/${slug}/register`}
                    className="inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-turq-600 text-lg font-bold text-white shadow-lg shadow-turq-700/20 hover:bg-turq-700"
                  >
                    ابدئي المشاركة
                    <Icon name="arrow-left" />
                  </Link>
                ) : null}
                {!saved && (
                  <Link
                    to={`/c/${slug}/register?resume=1`}
                    className="inline-flex h-12 items-center justify-center rounded-2xl px-4 text-sm font-semibold text-navy-800 hover:bg-navy-100"
                  >
                    لديّ رمز متابعة
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
