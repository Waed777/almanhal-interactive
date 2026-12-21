import { useState } from 'react';
import { Link } from '../lib/router';

export const SCHOOL = {
  name: 'متوسطة وثانوية المنهل',
  department: 'النشاط الطلابي',
  organizer: 'أ. شهانة زميع',
  departmentHead: 'أ. نورة الصويلح',
  /** issuing body printed on completion certificates */
  certificateIssuer: 'متوسطة وثانوية المنهل – القسم المتوسط والثانوي',
  /** main title of the site */
  siteTitle: 'اليوم العالمي للغة العربية',
  platform: 'Al Manhal Interactive',
};

/** Name of the games section (the journey), e.g. «رحلة الضاد»; falls back to the initiative title. */
export function gamesTitle(c: { title: string; theme?: Record<string, unknown> | null }): string {
  const g = c.theme?.games_title;
  return typeof g === 'string' && g.trim() ? g.trim() : c.title;
}

/** The original Al Manhal Schools logo, unchanged. Falls back to the school name if the file is missing. */
export function SchoolLogo({ className = 'h-16' }: { className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <span className="text-center text-sm font-bold text-navy-900">{SCHOOL.name} — {SCHOOL.department}</span>;
  }
  return (
    <img
      src="/brand/almanhal-logo.png"
      alt="شعار مدارس المنهل — النشاط الطلابي"
      className={`w-auto ${className}`}
      onError={() => setFailed(true)}
      decoding="async"
    />
  );
}

export function PublicHeader() {
  return (
    <header className="no-print bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <Link to="/" ariaLabel="الصفحة الرئيسية">
          <SchoolLogo className="h-12 sm:h-14" />
        </Link>
        <div className="text-left leading-tight">
          <p className="text-xs font-semibold tracking-wide text-turq-700" dir="ltr">
            {SCHOOL.platform}
          </p>
          <p className="text-[11px] text-navy-700/80">{SCHOOL.department}</p>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="no-print mt-12 border-t border-navy-100 bg-white">
      <div className="mx-auto max-w-5xl space-y-1 px-4 py-6 text-center text-sm text-navy-700">
        <p className="font-semibold text-navy-900">{SCHOOL.name}</p>
        <p>{SCHOOL.department}</p>
        <p>
          <span className="font-semibold text-navy-900">مديرة القسم:</span> {SCHOOL.departmentHead}
        </p>
        <p>
          <span className="font-semibold text-navy-900">رائدة النشاط:</span> {SCHOOL.organizer}
        </p>
      </div>
    </footer>
  );
}
