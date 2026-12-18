// Generates a re-runnable seed migration from a campaign content file.
// Usage: node scripts/build-seed.mjs content/campaigns/rihlat-aldad.json 20261218100500
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const [file, stamp] = process.argv.slice(2);
if (!file || !stamp) {
  console.error('usage: node scripts/build-seed.mjs <content.json> <timestamp>');
  process.exit(1);
}
const doc = JSON.parse(readFileSync(file, 'utf8'));
const c = doc.campaign;
const content = JSON.stringify(doc.content);
if (content.includes('$seed$')) throw new Error('content contains the dollar-quote tag');

const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replaceAll("'", "''")}'`);
const arr = (a) => `array[${(a ?? []).map(lit).join(', ')}]::text[]`;

const sql = `-- =====================================================================
-- Seed: ${c.title} (${c.slug}) — generated from ${basename(file)} by scripts/build-seed.mjs
-- Re-runnable: creates the campaign only if it does not exist yet, so edits made
-- later in the admin dashboard are never overwritten.
-- =====================================================================
do $seed_block$
declare v_id uuid; v_result jsonb;
begin
  insert into public.campaigns (slug, title, tagline, description, occasion, school_name, department, organizer_name,
                                starts_at, status, registration_open, allowed_grades, participation_policy, max_attempts,
                                instructions, theme)
  values (${lit(c.slug)}, ${lit(c.title)}, ${lit(c.tagline)}, ${lit(c.description)}, ${lit(c.occasion)},
          ${lit(c.school_name)}, ${lit(c.department)}, ${lit(c.organizer_name)},
          ${lit(c.starts_at)}::timestamptz, ${lit(c.status)}, ${c.registration_open ? 'true' : 'false'},
          ${arr(c.allowed_grades)}, ${lit(c.participation_policy)}, ${Number(c.max_attempts)},
          ${arr(c.instructions)}, ${lit(JSON.stringify(c.theme ?? {}))}::jsonb)
  on conflict (slug) do nothing
  returning id into v_id;

  if v_id is null then
    raise notice 'campaign % already exists; seed skipped', ${lit(c.slug)};
    return;
  end if;

  v_result := private.import_content(v_id, $seed$${content}$seed$::jsonb);
  raise notice 'seeded %: %', ${lit(c.slug)}, v_result;
end
$seed_block$;
`;
const out = `supabase/migrations/${stamp}_seed_${c.slug.replaceAll('-', '_')}.sql`;
writeFileSync(out, sql);
console.log('wrote', out, `(${sql.length} bytes)`);
