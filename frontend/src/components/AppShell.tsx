import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronsUpDown,
  FileText,
  History,
  LogOut,
  Plus,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, API_DOCS_URL, IS_DEMO_MODE } from '../lib/api';
import { BrandMark } from './BrandMark';
import { GlobalSearchModal } from './GlobalSearchModal';

function getInitials(name: string | undefined): string {
  if (!name) return 'OP';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return (parts[0] ?? 'O').slice(0, 2).toUpperCase();
  return `${(parts[0] ?? '')[0] ?? ''}${(parts[parts.length - 1] ?? '')[0] ?? ''}`.toUpperCase();
}

function getBreadcrumb(pathname: string): { section: string; page: string } {
  if (pathname === '/') return { section: 'Invoices', page: 'Operations Queue' };
  if (pathname === '/invoices/new') return { section: 'Invoices', page: 'Create Invoice' };
  if (pathname.startsWith('/invoices/')) return { section: 'Invoices', page: 'AI Extraction & Review' };
  if (pathname === '/approvals') return { section: 'Approvals', page: 'Review Queue' };
  if (pathname === '/vendors') return { section: 'Vendors', page: 'Registry' };
  if (pathname === '/policies') return { section: 'Policies', page: 'Rules & Limits' };
  if (pathname === '/payments') return { section: 'Stellar Payments', page: 'Executions' };
  if (pathname.startsWith('/payments/')) return { section: 'Stellar Payments', page: 'Execution & Receipt' };
  if (pathname === '/audit') return { section: 'Audit Trail', page: 'Event Ledger' };
  if (pathname === '/settings') return { section: 'Settings', page: 'Workspace & Members' };
  return { section: 'OrbitOps', page: 'Workspace' };
}

export function AppShell({
  children,
  fullBleed = false,
}: {
  children: ReactNode;
  fullBleed?: boolean;
}) {
  const { user, workspaces, activeWorkspace, selectWorkspace, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const pendingApprovalsQuery = useQuery({
    queryKey: ['approvals', 'pending', activeWorkspace?.id],
    queryFn: () => api.approvals.pending(),
    enabled: Boolean(activeWorkspace),
    staleTime: 20_000,
  });

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => api.health.check(),
    refetchInterval: 60_000,
    retry: 1,
  });

  const pendingCount = pendingApprovalsQuery.data?.length ?? 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const crumb = getBreadcrumb(location.pathname);

  const navItems = [
    { to: '/', label: 'Invoices', icon: FileText, end: true },
    {
      to: '/approvals',
      label: 'Approvals',
      icon: CheckCircle2,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    { to: '/vendors', label: 'Vendors', icon: Store },
    { to: '/policies', label: 'Policies', icon: ShieldCheck },
    { to: '/payments', label: 'Stellar Payments', icon: Rocket },
    { to: '/audit', label: 'Audit Trail', icon: History },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const apiHealthy = healthQuery.data?.status === 'ok';

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Persistent Left Sidebar */}
      <aside className="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col border-r border-border bg-surface-sunken">
        <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <BrandMark className="h-6 w-6 shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight text-ink">OrbitOps</span>
          </Link>
        </div>

        {/* Workspace Switcher */}
        <div className="relative px-3 pt-3 pb-2">
          <button
            type="button"
            onClick={() => setWsMenuOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 rounded-control border border-border bg-surface px-2.5 py-2 text-left transition-colors duration-fast hover:border-border-strong hover:bg-surface-hover"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.5} />
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-medium text-ink">
                  {activeWorkspace?.name ?? 'Select Workspace'}
                </div>
              </div>
            </div>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.5} />
          </button>

          {wsMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setWsMenuOpen(false)} />
              <div className="absolute left-3 right-3 top-[52px] z-40 rounded-card border border-border-strong bg-surface p-1">
                <div className="label-xs px-2 py-1">Workspaces</div>
                <div className="max-h-52 overflow-y-auto">
                  {workspaces.map((ws) => {
                    const isActive = ws.id === activeWorkspace?.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => {
                          selectWorkspace(ws.id);
                          setWsMenuOpen(false);
                          navigate('/');
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-[12.5px] transition-colors duration-fast ${
                          isActive
                            ? 'bg-terracotta/12 text-ink'
                            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <span className="truncate">{ws.name}</span>
                        <span className="font-mono text-[10px] uppercase text-ink-dim">
                          {ws.role}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 border-t border-border pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setWsMenuOpen(false);
                      navigate('/workspaces');
                    }}
                    className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-[12px] text-ink-muted transition-colors duration-fast hover:bg-surface-hover hover:text-ink"
                  >
                    <Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Manage workspaces
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `group relative flex items-center justify-between gap-2 rounded-control px-2.5 py-2 text-[13px] font-medium transition-colors duration-fast ${
                    isActive
                      ? 'bg-terracotta/12 text-ink'
                      : 'text-ink-muted hover:bg-surface hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-terracotta"
                        aria-hidden="true"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-terracotta' : 'text-ink-muted group-hover:text-ink'
                        }`}
                        strokeWidth={1.5}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full border border-[#D99B26]/30 bg-[#D99B26]/15 px-1.5 font-mono text-[10px] font-medium text-[#E8B44B] tabular">
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom Signed-in User Card */}
        <div className="border-t border-border p-3">
          <div className="rounded-card border border-border bg-surface p-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-strong bg-surface-raised font-mono text-[11px] font-semibold text-ink">
                {getInitials(user?.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium text-ink">
                  {user?.name ?? 'Signed in'}
                </div>
                <div className="truncate font-mono text-[10.5px] text-ink-muted uppercase">
                  {activeWorkspace?.role ?? 'MEMBER'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-control p-1.5 text-ink-muted transition-colors duration-fast hover:bg-surface-hover hover:text-ink"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-border-subtle pt-2 text-[10.5px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-[#6EBE8E]">
                <span className={`h-1.5 w-1.5 rounded-full ${apiHealthy ? 'bg-sage' : 'bg-ochre'}`} />
                {apiHealthy ? 'API Connected' : 'API Checking'}
              </span>
              <span className="text-ink-dim">TESTNET</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-border bg-canvas/95 px-5 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-[13px] min-w-0">
            <span className="text-ink font-medium truncate">{crumb.section}</span>
            <span className="text-ink-dim">/</span>
            <span className="text-ink-muted truncate">{crumb.page}</span>
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden md:flex w-full max-w-sm items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-1.5 text-[12.5px] text-ink-dim transition-colors duration-fast hover:border-border-strong hover:text-ink-muted"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Search invoices, vendors, GSTINs...</span>
            </span>
            <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
              Ctrl K
            </kbd>
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            {IS_DEMO_MODE && (
              <span
                title="Serving in-memory mock data because VITE_DEMO_MODE=true. Set VITE_DEMO_MODE=false to use the real backend API."
                className="inline-flex items-center gap-1.5 rounded-full border border-[#D99B26]/35 bg-[#D99B26]/12 px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#E8B44B] whitespace-nowrap"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-ochre" />
                DEMO MODE
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#4D9E6E]/25 bg-[#4D9E6E]/12 px-2.5 py-1 text-[11px] font-medium text-[#6EBE8E] whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-sage" />
              Stellar Testnet
            </span>

            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden lg:inline-flex items-center gap-1 rounded-control px-2 py-1.5 text-[12.5px] text-ink-muted transition-colors duration-fast hover:bg-surface hover:text-ink whitespace-nowrap"
            >
              API Docs
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </a>

            <button
              type="button"
              onClick={() => navigate('/invoices/new')}
              className="btn-primary py-1.5 px-3 text-[12.5px]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              Create Invoice
            </button>
          </div>
        </header>

        <main className={fullBleed ? 'flex-1 min-w-0' : 'flex-1 min-w-0 px-5 py-5'}>
          {children}
        </main>
      </div>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
