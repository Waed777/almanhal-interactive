// The browser keeps only the KEY to a student's journey (a random token and the
// continue-code). All progress, answers and points live in Supabase.
export type SavedAttempt = { token: string; resumeCode?: string; name?: string; savedAt: number };

const key = (slug: string) => `ami.attempt.${slug}`;

export function loadAttempt(slug: string): SavedAttempt | null {
  try {
    const raw = localStorage.getItem(key(slug));
    if (!raw) return null;
    const v = JSON.parse(raw) as SavedAttempt;
    return typeof v?.token === 'string' && v.token.length >= 20 ? v : null;
  } catch {
    return null;
  }
}

export function saveAttempt(slug: string, v: Omit<SavedAttempt, 'savedAt'>) {
  try {
    localStorage.setItem(key(slug), JSON.stringify({ ...v, savedAt: Date.now() }));
  } catch {
    /* private browsing: the continue-code still works */
  }
}

export function forgetAttempt(slug: string) {
  try {
    localStorage.removeItem(key(slug));
  } catch {
    /* ignore */
  }
}
