-- Official event names (already applied to production on 2026-12-19; recorded here so the
-- repository matches the live database). Text only: no schema, student or result changes.
update public.campaigns
set title = 'اليوم العالمي للغة العربية',
    school_name = 'متوسطة وثانوية المنهل',
    occasion = 'ضمن رحلة الضاد',
    organizer_name = 'أ. شهانة زميع',
    theme = coalesce(theme, '{}'::jsonb) || jsonb_build_object('games_title', 'رحلة الضاد'),
    updated_at = now()
where slug = 'rihlat-aldad';
