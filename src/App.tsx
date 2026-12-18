import { Component, type ReactNode } from 'react';
import { config } from './lib/config';
import { match, usePath, Link } from './lib/router';
import { HomePage } from './pages/HomePage';
import { CampaignPage } from './pages/CampaignPage';
import { RegisterPage } from './pages/RegisterPage';
import { JourneyPage } from './pages/JourneyPage';
import { ResultPage } from './pages/ResultPage';
import { AdminApp } from './pages/admin/AdminApp';
import { ErrorState } from './components/ui';
import { errorMessage } from './lib/messages';

function NotFound() {
  return (
    <div className="flex min-h-dvh items-center px-4">
      <ErrorState
        message="الصفحة غير موجودة."
        action={
          <Link to="/" className="inline-flex h-12 items-center rounded-2xl bg-turq-600 px-5 font-semibold text-white">
            الصفحة الرئيسية
          </Link>
        }
      />
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="flex min-h-dvh items-center px-4">
          <ErrorState message="حدث خطأ غير متوقع في الصفحة. بياناتك محفوظة على الخادم." onRetry={() => window.location.reload()} />
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const path = usePath();

  if (!config.configured) {
    return (
      <div className="flex min-h-dvh items-center px-4">
        <ErrorState message={config.unsafeKeyDetected ? 'تم رفض مفتاح غير آمن في إعدادات الموقع.' : errorMessage('config')} />
      </div>
    );
  }

  let page: ReactNode;
  let m: Record<string, string> | null;
  if (path === '/' || path === '') page = <HomePage />;
  else if (path === '/admin' || path.startsWith('/admin/')) page = <AdminApp />;
  else if ((m = match('/c/:slug', path))) page = <CampaignPage key={m.slug} slug={m.slug} />;
  else if ((m = match('/c/:slug/register', path))) page = <RegisterPage key={m.slug} slug={m.slug} />;
  else if ((m = match('/c/:slug/journey', path))) page = <JourneyPage key={m.slug} slug={m.slug} />;
  else if ((m = match('/c/:slug/result', path))) page = <ResultPage key={m.slug} slug={m.slug} />;
  else page = <NotFound />;

  return <ErrorBoundary>{page}</ErrorBoundary>;
}
