// Fails if anything that looks like a secret is about to be committed.
// Usage: node scripts/check-secrets.mjs   (also run in CI / before every push)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['node_modules', 'dist', '.git', '.local', '.netlify']);
const RULES = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'Supabase secret key'],
  [/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT (check it is not a service_role key)'],
  [/service_role["'\s]*[:=]\s*["'][^"']{20,}/i, 'service_role value'],
  [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key'],
  [/postgres(ql)?:\/\/[^:\s]+:[^@\s]{6,}@/, 'database URL with password'],
  [/SUPABASE_SERVICE_ROLE_KEY\s*=\s*\S{20,}/, 'service role env value'],
  [/ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/, 'GitHub token'],
  [/nfp_[A-Za-z0-9]{30,}/, 'Netlify token'],
];

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const problems = [];
for (const file of walk(root)) {
  const rel = relative(root, file);
  if (/^\.env(\.|$)/.test(rel.split('/').pop()) && !rel.endsWith('.env.example')) problems.push(`${rel}: .env file must not be committed`);
  if (/\.(png|jpg|jpeg|gif|webp|ico|woff2?|zip)$/i.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const [re, what] of RULES) if (re.test(text)) problems.push(`${rel}: ${what}`);
}
if (problems.length) {
  console.error('Possible secrets found:\n' + problems.map((p) => ' - ' + p).join('\n'));
  process.exit(1);
}
console.log('check-secrets: no secrets found');
