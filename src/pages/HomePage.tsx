import { useCallback, useEffect, useState } from 'react';
import { publicCall, ApiError } from '../lib/api';
import { errorMessage } from '../lib/messages';
import type { PublicCampaign } from '../lib/types';
import { PublicHeader, PublicFooter, SCHOOL, gamesTitle } from '../components/Brand';
import { CampaignHero } from '../components/CampaignHero';
import { Chip, ErrorState, LoadingState } from '../components/ui';
import { Icon } from '../components/Icon';
import { Link } from '../lib/router';

export function HomePage() {
  const [campaigns, setCampaigns] = useState<PublicCampaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setCampaigns(null);
    publicCall<{ campaigns: PublicCampaign[] }>('list_campaigns', {}, 2)
      .then((r) => setCampaigns(r.campaigns))
      .catch((e: ApiError) => setError(errorMessage(e.code)));
  }, []);

  useEffect(() => {
    document.title = `${SCHOOL.siteTitle} | Al Manhal Interactive`;
    load();
  }, [load]);

  const active = campaigns?.filter((c) => c.status === 'active') ?? [];
  const past = campaigns?.filter((c) => c.status === 'closed') ?? [];

  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-6 pt-4">
        <section className="mb-8 animate-rise text-center sm:mb-10">
          <p className="text-sm font-semibold text-turq-700">{SCHOOL.department}</p>
          <h1 className="mt-1 text-3xl font-bold text-navy-900 sm:text-4xl">{SCHOOL.siteTitle}</h1>
          <p className="mx-auto mt-3 max-w-xl leading-relaxed text-navy-700">
            منصة المبادرات والرحلات التعليمية التفاعلية في {SCHOOL.name}
          </p>
        </section>

        {error && <ErrorState message={error} onRetry={load} />}
        {!error && !campaigns && <LoadingState label="جارٍ تحميل المبادرات…" />}

        {campaigns && (
          <>
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy-900">
              <Icon name="sparkles" className="h-5 w-5 text-turq-600" />
              المبادرات النشطة
            </h2>
            {active.length === 0 && (
              <p className="rounded-3xl bg-white p-6 text-center text-navy-700 ring-1 ring-navy-100">لا توجد مبادرات نشطة حاليًا. تابعينا قريبًا.</p>
            )}
            <div className="grid gap-5">
              {active.map((c) => (
                <article key={c.slug} className="animate-rise">
                  <CampaignHero campaign={{ ...c, title: gamesTitle(c), occasion: gamesTitle(c) === c.title ? c.occasion : null }}>
                    <div className="mt-5 flex flex-wrap gap-2">
                      <Chip icon="route">{c.stats.stations} محطات</Chip>
                      <Chip icon="target">{c.stats.challenges} تحديًا</Chip>
                      <Chip icon="coins">{c.stats.total_points} نقطة</Chip>
                    </div>
                    <Link
                      to={`/c/${c.slug}`}
                      className="mt-6 inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white text-lg font-bold text-navy-900 shadow-lg transition hover:bg-turq-50 sm:w-auto sm:px-10"
                    >
                      ادخلي المبادرة
                      <Icon name="arrow-left" className="h-5 w-5" />
                    </Link>
                  </CampaignHero>
                </article>
              ))}
            </div>

            {past.length > 0 && (
              <>
                <h2 className="mb-3 mt-10 text-lg font-bold text-navy-900">مبادرات سابقة</h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {past.map((c) => (
                    <li key={c.slug}>
                      <Link to={`/c/${c.slug}`} className="block rounded-2xl bg-white p-4 ring-1 ring-navy-100 hover:ring-turq-400">
                        <p className="font-bold text-navy-900">{c.title}</p>
                        {c.tagline && <p className="text-sm text-navy-700">{c.tagline}</p>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
