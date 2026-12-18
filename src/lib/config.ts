// Public, browser-safe settings only. The publishable (anon) key is designed to be public:
// all protection comes from RLS and the server functions in supabase/migrations.
// The service_role key must NEVER appear in this project.
const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function looksLikeServiceRole(k: string): boolean {
  if (k.startsWith('sb_secret_')) return true;
  const parts = k.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

export const config = {
  supabaseUrl: url,
  supabaseKey: looksLikeServiceRole(key) ? '' : key,
  configured: Boolean(url && key && !looksLikeServiceRole(key)),
  unsafeKeyDetected: looksLikeServiceRole(key),
};
