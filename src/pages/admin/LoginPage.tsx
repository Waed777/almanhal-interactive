import { useId, useState, type FormEvent } from 'react';
import { signIn, AuthError } from '../../lib/auth';
import { errorMessage } from '../../lib/messages';
import { navigate } from '../../lib/router';
import { SchoolLogo } from '../../components/Brand';
import { Button, Notice } from '../../components/ui';

export function LoginPage({ notice }: { notice: string | null }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErr('أدخلي البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await signIn(email, password);
      navigate('/admin', { replace: true });
    } catch (e2) {
      setErr(errorMessage((e2 as AuthError).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-navy-50 px-4 py-10">
      <form onSubmit={submit} noValidate className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-navy-100">
        <div className="flex flex-col items-center gap-2 text-center">
          <SchoolLogo className="h-16" />
          <h1 className="text-xl font-bold">دخول لوحة الإدارة</h1>
          <p className="text-sm text-navy-700">خاص بمسؤولة النشاط والمعلمات</p>
        </div>
        {notice && <Notice tone="error">{notice}</Notice>}
        <div>
          <label htmlFor={`${id}-email`} className="mb-1 block text-sm font-semibold">
            البريد الإلكتروني
          </label>
          <input
            id={`${id}-email`}
            type="email"
            dir="ltr"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 w-full rounded-2xl border-2 border-navy-200 px-4 outline-none focus:border-turq-500"
          />
        </div>
        <div>
          <label htmlFor={`${id}-password`} className="mb-1 block text-sm font-semibold">
            كلمة المرور
          </label>
          <input
            id={`${id}-password`}
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 w-full rounded-2xl border-2 border-navy-200 px-4 outline-none focus:border-turq-500"
          />
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        <Button type="submit" block loading={busy}>
          دخول
        </Button>
      </form>
    </div>
  );
}
