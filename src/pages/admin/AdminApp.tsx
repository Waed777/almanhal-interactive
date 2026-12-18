import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { staffCall, ApiError } from '../../lib/api';
import { onAuthChange, readSession, signOut } from '../../lib/auth';
import { errorMessage } from '../../lib/messages';
import { Link, match, navigate, usePath } from '../../lib/router';
import type { AdminCampaign, StaffProfile } from '../../lib/types';
import { SchoolLogo } from '../../components/Brand';
import { Button, ErrorState, LoadingState, OfflineBanner } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { LoginPage } from './LoginPage';
import { OverviewPage } from './OverviewPage';
import { AttemptsPage } from './AttemptsPage';
import { AttemptDetailPage } from './AttemptDetailPage';
import { CampaignsPage } from './CampaignsPage';
import { CampaignEditPage } from './CampaignEditPage';
import { TeamPage } from './TeamPage';
import { AuditPage } from './AuditPage';

type Ctx = { me: StaffProfile; campaigns: AdminCampaign[]; reloadCampaigns: () => Promise<void> };
const AdminContext = createContext<Ctx | null>(null);
export function useAdmin(): Ctx {
  const c = useContext(AdminContext);
  if (!c) throw new Error('AdminContext missing');
  return c;
}

export function AdminApp() {
  const path = usePath();
  const [hasSession, setHasSession] = useState(() => Boolean(readSession()));
  const [me, setMe] = useState<StaffProfile | null>(null);
  const [campaigns, setCampaigns] = useState<AdminCampaign[]>([]);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => onAuthChange(() => setHasSession(Boolean(readSession()))), []);
  useEffect(() => {
    document.title = 'لوحة الإدارة | Al Manhal Interactive';
  }, []);

  const reloadCampaigns = useCallback(async () => {
    const list = await staffCall<AdminCampaign[]>('admin_list_campaigns');
    setCampaigns(list ?? []);
  }, []);

  const verify = useCallback(() => {
    setError(null);
    setMe(null);
    // The server decides: admin_me fails unless this user is active staff in admin_profiles.
    staffCall<StaffProfile>('admin_me')
      .then(async (p) => {
        await reloadCampaigns().catch(() => undefined);
        setMe(p);
      })
      .catch(async (e: ApiError) => {
        if (e.code === 'forbidden' || e.code === 'not_authenticated') await signOut();
        setError(e);
      });
  }, [reloadCampaigns]);

  useEffect(() => {
    if (hasSession) verify();
    else setMe(null);
  }, [hasSession, verify]);

  useEffect(() => {
    // keep the address bar honest: visitors only ever see /admin/login
    if (!hasSession && path !== '/admin/login') window.history.replaceState(null, '', '/admin/login');
    if (hasSession && me && path === '/admin/login') window.history.replaceState(null, '', '/admin');
  }, [hasSession, me, path]);

  if (!hasSession) {
    return <LoginPage notice={error ? errorMessage(error.code) : null} />;
  }
  if (error) {
    return (
      <div className="flex min-h-dvh items-center px-4">
        <ErrorState message={errorMessage(error.code)} onRetry={error.code === 'forbidden' ? undefined : verify} />
      </div>
    );
  }
  if (!me) return <LoadingState label="جارٍ التحقق من الصلاحية…" />;

  let page: ReactNode = null;
  let m: Record<string, string> | null;
  if (path === '/admin' || path === '/admin/' || path === '/admin/login') page = <OverviewPage />;
  else if (path === '/admin/attempts') page = <AttemptsPage />;
  else if ((m = match('/admin/attempts/:id', path))) page = <AttemptDetailPage id={m.id} />;
  else if (path === '/admin/campaigns') page = <CampaignsPage />;
  else if (path === '/admin/campaigns/new') page = me.role === 'admin' ? <CampaignEditPage id={null} /> : <Forbidden />;
  else if ((m = match('/admin/campaigns/:id', path))) page = <CampaignEditPage id={m.id} />;
  else if (path === '/admin/team') page = me.role === 'admin' ? <TeamPage /> : <Forbidden />;
  else if (path === '/admin/audit') page = me.role === 'admin' ? <AuditPage /> : <Forbidden />;
  else page = <ErrorState message="الصفحة غير موجودة." />;

  const nav = [
    { to: '/admin', label: 'الرئيسية', icon: 'chart', show: true, active: path === '/admin' || path === '/admin/' || path === '/admin/login' },
    { to: '/admin/attempts', label: 'المشاركات', icon: 'users', show: true, active: path.startsWith('/admin/attempts') },
    { to: '/admin/campaigns', label: 'المبادرات', icon: 'flag', show: true, active: path.startsWith('/admin/campaigns') },
    { to: '/admin/team', label: 'الفريق', icon: 'key', show: me.role === 'admin', active: path === '/admin/team' },
    { to: '/admin/audit', label: 'السجل', icon: 'clock', show: me.role === 'admin', active: path === '/admin/audit' },
  ].filter((n) => n.show);

  return (
    <AdminContext.Provider value={{ me, campaigns, reloadCampaigns }}>
      <OfflineBanner />
      <div className="min-h-dvh bg-navy-50">
        <header className="sticky top-0 z-20 border-b border-navy-100 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex items-center gap-3">
              <SchoolLogo className="h-10" />
              <div className="hidden leading-tight sm:block">
                <p className="text-sm font-bold">لوحة الإدارة</p>
                <p className="text-xs text-navy-700" dir="ltr">
                  Al Manhal Interactive
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden text-left text-xs leading-tight sm:block">
                <p className="font-semibold">{me.full_name ?? me.email}</p>
                <p className="text-navy-700">{me.role === 'admin' ? 'مسؤولة النشاط' : 'معلمة'}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon="logout"
                onClick={async () => {
                  await signOut();
                  navigate('/admin/login', { replace: true });
                }}
              >
                خروج
              </Button>
            </div>
          </div>
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2" aria-label="أقسام لوحة الإدارة">
            {nav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ${n.active ? 'bg-navy-900 text-white' : 'text-navy-800 hover:bg-navy-100'}`}
              >
                <Icon name={n.icon} className="h-4 w-4" />
                {n.label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-5">{page}</main>
      </div>
    </AdminContext.Provider>
  );
}

function Forbidden() {
  return <ErrorState message="هذا القسم متاح لمسؤولة النشاط فقط." />;
}
