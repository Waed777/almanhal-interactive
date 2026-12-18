import type { ExportRow } from './types';
import { statusLabel } from './format';

// Neutralise spreadsheet formulas (=, +, -, @) so exported names can never execute in Excel.
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function riyadh(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 3 * 3600 * 1000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

export function attemptsToCsv(rows: ExportRow[]): string {
  const stationKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r.station_points ?? {})))).sort((a, b) => Number(a) - Number(b));
  const header = [
    'الاسم الكامل',
    'الصف',
    'المبادرة',
    'رقم المشاركة',
    'الحالة',
    'النقاط',
    'من أصل',
    'الإجابات الصحيحة',
    'التحديات المجابة',
    ...stationKeys.map((k) => `نقاط المحطة ${k}`),
    'الأوسمة',
    'تاريخ التسجيل (الرياض)',
    'تاريخ الإكمال (الرياض)',
    'رمز الشهادة',
  ];
  const lines = rows.map((r) =>
    [
      r.full_name,
      r.grade_label,
      r.campaign_title,
      r.attempt_no,
      statusLabel[r.status] ?? r.status,
      r.score,
      r.max_score,
      r.correct_count,
      r.answered_count,
      ...stationKeys.map((k) => r.station_points?.[k] ?? 0),
      r.rewards ?? '',
      riyadh(r.started_at),
      riyadh(r.completed_at),
      r.certificate_code ?? '',
    ]
      .map(cell)
      .join(','),
  );
  // BOM so Excel opens Arabic text correctly
  return '\uFEFF' + [header.map(cell).join(','), ...lines].join('\r\n');
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
