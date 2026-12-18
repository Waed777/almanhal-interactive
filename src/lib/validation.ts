// Mirrors private.clean_full_name / private.valid_full_name on the server.
// The server always re-checks; this only gives instant feedback.
const LETTERS = '\\u0621-\\u063A\\u0641-\\u064A\\u064B-\\u065F\\u0670A-Za-z';
const NAME_RE = new RegExp(`^[${LETTERS}]+( [${LETTERS}]+)+$`);
const DIACRITICS = /[\u064B-\u065F\u0670]/g;

export function cleanName(raw: string): string {
  return raw
    .replace(/[\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type NameCheck = { ok: true; value: string } | { ok: false; reason: 'empty' | 'short' | 'long' | 'chars' | 'words' };

export function checkName(raw: string): NameCheck {
  const v = cleanName(raw);
  if (!v) return { ok: false, reason: 'empty' };
  if (v.length > 60) return { ok: false, reason: 'long' };
  if (/[^\s\u0621-\u063A\u0641-\u064A\u064B-\u065F\u0670A-Za-z]/.test(v)) return { ok: false, reason: 'chars' };
  if (!NAME_RE.test(v) || v.split(' ').some((w) => w.replace(DIACRITICS, '').length < 2)) return { ok: false, reason: 'words' };
  if (v.length < 5) return { ok: false, reason: 'short' };
  return { ok: true, value: v };
}

export const nameHint: Record<Exclude<NameCheck, { ok: true }>['reason'], string> = {
  empty: 'اكتبي اسمك الكامل.',
  short: 'الاسم قصير جدًا.',
  long: 'الاسم طويل جدًا (60 حرفًا كحد أقصى).',
  chars: 'استخدمي الحروف فقط، دون أرقام أو رموز.',
  words: 'اكتبي اسمين على الأقل (الاسم واسم الأب).',
};

export function normalizeCode(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4, 8)}` : c;
}

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
