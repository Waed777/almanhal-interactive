import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import { useOnline } from '../lib/useOnline';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'light';

const variants: Record<Variant, string> = {
  primary: 'bg-turq-600 text-white hover:bg-turq-700 shadow-sm shadow-turq-700/20 disabled:bg-turq-600/50',
  secondary: 'bg-white text-navy-900 ring-1 ring-navy-200 hover:bg-navy-50 disabled:text-navy-900/40',
  ghost: 'bg-transparent text-navy-800 hover:bg-navy-100 disabled:text-navy-800/40',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-600/50',
  light: 'bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25',
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  loading?: boolean;
  icon?: string;
  block?: boolean;
  size?: 'md' | 'lg' | 'sm';
};

export function Button({ variant = 'primary', loading, icon, block, size = 'md', className = '', children, disabled, ...rest }: ButtonProps) {
  const sizes = { sm: 'h-9 px-3 text-sm rounded-xl', md: 'h-12 px-5 text-base rounded-2xl', lg: 'h-14 px-6 text-lg rounded-2xl' };
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${block ? 'w-full' : ''} ${className}`}
    >
      {loading ? <Spinner className="h-5 w-5" /> : icon ? <Icon name={icon} className="h-5 w-5" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Spinner({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.25" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function LoadingState({ label = 'جارٍ التحميل…' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-20 text-navy-700">
      <Spinner className="h-8 w-8 text-turq-600" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry, action }: { message: string; onRetry?: () => void; action?: ReactNode }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-navy-100">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <Icon name="alert" className="h-6 w-6" />
      </span>
      <p className="leading-relaxed text-navy-800">{message}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {onRetry && (
          <Button variant="secondary" icon="refresh" onClick={onRetry}>
            إعادة المحاولة
          </Button>
        )}
        {action}
      </div>
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success' | 'warn'; children: ReactNode }) {
  const tones = {
    info: 'bg-turq-50 text-turq-700 ring-turq-200',
    error: 'bg-rose-50 text-rose-700 ring-rose-200',
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    warn: 'bg-amber-50 text-amber-800 ring-amber-200',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ring-1 ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="no-print sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-sm font-semibold text-navy-950">
      <Icon name="wifi-off" className="h-4 w-4" />
      لا يوجد اتصال بالإنترنت — ستُحفظ إجاباتك عند عودة الاتصال.
    </div>
  );
}

export function Chip({ icon, children }: { icon?: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-sm font-medium text-navy-800 ring-1 ring-navy-100">
      {icon && <Icon name={icon} className="h-4 w-4 text-turq-600" />}
      {children}
    </span>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="w-full">
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-navy-100"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className="h-full rounded-full bg-gradient-to-l from-turq-400 to-turq-600 transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
