import { useCallback, useEffect, useState } from 'react';
import { publicCall, ApiError } from './api';
import type { PublicCampaign } from './types';

export function useCampaign(slug: string) {
  const [campaign, setCampaign] = useState<PublicCampaign | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    publicCall<{ campaign: PublicCampaign }>('get_campaign', { p_slug: slug }, 2)
      .then((r) => {
        setCampaign(r.campaign);
        document.title = `${r.campaign.title} | Al Manhal Interactive`;
      })
      .catch((e: ApiError) => setError(e))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(load, [load]);
  return { campaign, error, loading, reload: load };
}
