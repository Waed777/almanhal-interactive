import type { ReactNode } from 'react';
import type { PublicCampaign } from '../lib/types';
import { formatDate } from '../lib/format';

type Props = {
  campaign: Pick<PublicCampaign, 'title' | 'tagline' | 'occasion' | 'starts_at' | 'theme' | 'cover_url'>;
  compact?: boolean;
  children?: ReactNode;
};

/** Typographic cover: large hero letter, title in calligraphy, slogan and occasion. */
export function CampaignHero({ campaign, compact, children }: Props) {
  const letter = campaign.theme?.hero_letter || campaign.title.trim().charAt(0);
  return (
    <section className={`relative overflow-hidden rounded-[2rem] bg-gradient-to-bl from-navy-900 via-navy-800 to-turq-700 text-white ${compact ? 'p-6' : 'p-7 sm:p-10'}`}>
      {campaign.cover_url && (
        <img src={campaign.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" aria-hidden="true" />
      )}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-10 left-2 select-none font-display leading-none text-turq-400/25 ${compact ? 'text-[9rem]' : 'text-[12rem] sm:text-[15rem]'}`}
      >
        {letter}
      </span>
      <div className="relative">
        {campaign.occasion && <p className="mb-2 text-sm font-medium text-turq-200">{campaign.occasion}</p>}
        <h1 className={`font-display font-bold leading-tight ${compact ? 'text-4xl' : 'text-5xl sm:text-6xl'}`}>{campaign.title}</h1>
        {campaign.tagline && <p className={`mt-3 font-semibold text-white/90 ${compact ? 'text-lg' : 'text-xl sm:text-2xl'}`}>{campaign.tagline}</p>}
        {campaign.starts_at && <p className="mt-3 text-sm text-white/70">{formatDate(campaign.starts_at)}</p>}
        {children}
      </div>
    </section>
  );
}
