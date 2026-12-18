const dateFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Riyadh',
});
const dateTimeFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Riyadh',
});

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dateFmt.format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFmt.format(d);
}

/** ISO → value for <input type="datetime-local"> in Riyadh time. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const riyadh = new Date(d.getTime() + 3 * 3600 * 1000);
  return riyadh.toISOString().slice(0, 16);
}

/** <input type="datetime-local"> (Riyadh time) → ISO with +03:00 offset. */
export function fromLocalInput(v: string): string | null {
  return v ? `${v}:00+03:00` : null;
}

export const statusLabel: Record<string, string> = {
  draft: 'مسودة',
  active: 'نشطة',
  closed: 'منتهية',
  archived: 'مؤرشفة',
  in_progress: 'قيد التقدم',
  completed: 'مكتملة',
};
