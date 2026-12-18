import type { ReactNode } from 'react';
import { useAdmin } from './AdminApp';
import { statusLabel } from '../../lib/format';

export const GRADES = [
  { code: 'M1', label: 'الصف الأول المتوسط' },
  { code: 'M2', label: 'الصف الثاني المتوسط' },
  { code: 'M3', label: 'الصف الثالث المتوسط' },
  { code: 'S1', label: 'الصف الأول الثانوي' },
  { code: 'S2', label: 'الصف الثاني الثانوي' },
  { code: 'S3', label: 'الصف الثالث الثانوي' },
];

const selectCls = 'h-11 rounded-xl border border-navy-200 bg-white px-3 text-sm font-semibold outline-none focus:border-turq-500';

export function CampaignSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { campaigns } = useAdmin();
  return (
    <select aria-label="المبادرة" value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
      <option value="">كل المبادرات</option>
      {campaigns.map((c) => (
        <option key={c.id} value={c.id}>
          {c.title}
        </option>
      ))}
    </select>
  );
}

export function GradeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label="الصف" value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
      <option value="">كل الصفوف</option>
      {GRADES.map((g) => (
        <option key={g.code} value={g.code}>
          {g.label}
        </option>
      ))}
    </select>
  );
}

export function StatusSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label="الحالة" value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
      <option value="">كل الحالات</option>
      <option value="completed">مكتملة</option>
      <option value="in_progress">قيد التقدم</option>
    </select>
  );
}

const badgeTones: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  draft: 'bg-navy-50 text-navy-700 ring-navy-200',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-200',
  closed: 'bg-rose-50 text-rose-700 ring-rose-200',
  archived: 'bg-navy-100 text-navy-700 ring-navy-200',
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${badgeTones[status] ?? badgeTones.draft}`}>{statusLabel[status] ?? status}</span>;
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-navy-700">{hint}</p>}
    </div>
  );
}

export const inputCls = 'h-11 w-full rounded-xl border border-navy-200 bg-white px-3 outline-none focus:border-turq-500';
