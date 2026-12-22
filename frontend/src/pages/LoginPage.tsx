import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { ErrorBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, IS_DEMO_MODE } from '../lib/api';

export function LoginPage() {
  const { user, activeWorkspace, login, register, isLoading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  if (!isLoading && user) {
    return <Navigate to={activeWorkspace ? '/' : '/workspaces'} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldError(null);

    if (!email.trim() || !email.includes('@')) {
      setFieldError('Enter a valid work email address.');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      setFieldError('Enter your full name (at least 2 characters).');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setFieldError('Password must be at least 8 characters.');
      return;
    }
    if (!password) {
      setFieldError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const wsList =
        mode === 'login'
          ? await login(email, password)
          : await register({
              name,
              email,
              password,
              workspaceName: workspaceName.trim() || undefined,
            });
      if (wsList.length === 1) {
        navigate('/', { replace: true });
      } else {
        navigate('/workspaces', { replace: true });
      }
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-card border border-border bg-surface">
            <BrandMark className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">OrbitOps</h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            Invoice verification, policy enforcement &amp; Stellar Testnet settlement
          </p>
        </div>

        <div className="card p-6">
          {IS_DEMO_MODE && (
            <div className="mb-4 rounded-control border border-[#D99B26]/30 bg-[#D99B26]/10 px-3 py-2 text-[12px] text-[#E8B44B]">
              <span className="font-mono font-semibold">DEMO MODE</span> — In-memory preview active.
              Sign in with any email &amp; password (e.g.,{' '}
              <span className="font-mono">khushi@company.in</span>) to inspect all screens.
            </div>
          )}
          <div className="mb-5 grid grid-cols-2 rounded-control border border-border bg-canvas p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setFieldError(null);
              }}
              className={`rounded-[5px] py-1.5 text-[12.5px] font-medium transition-colors duration-fast ${
                mode === 'login' ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setFieldError(null);
              }}
              className={`rounded-[5px] py-1.5 text-[12.5px] font-medium transition-colors duration-fast ${
                mode === 'register' ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Create Account
            </button>
          </div>

          {error !== null && <ErrorBanner error={error} className="mb-4" />}
          {fieldError && (
            <div className="mb-4 rounded-control border border-[#D99B26]/30 bg-[#D99B26]/10 px-3 py-2 text-[12.5px] text-[#E8B44B]">
              {fieldError}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="full-name" className="label-xs mb-1.5 block">
                    Full Name
                  </label>
                  <input
                    id="full-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Khushi Rathore"
                    className="input-base"
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label htmlFor="workspace-name" className="label-xs mb-1.5 block">
                    Workspace Name <span className="normal-case text-ink-dim">(optional)</span>
                  </label>
                  <input
                    id="workspace-name"
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="e.g., Kaveri Cloud Finance Team"
                    className="input-base"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="email" className="label-xs mb-1.5 block">
                Work Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g., khushi@company.in"
                className="input-base"
                autoComplete="email"
              />
            </div>

            <div>
              <label htmlFor="password" className="label-xs mb-1.5 block">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="input-base pr-10"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-dim hover:text-ink-muted"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating workspace…'
                : mode === 'login'
                  ? 'Sign In to Workspace'
                  : 'Create Account & Workspace'}
              <ArrowRight className="h-4 w-4" strokeWidth={1.7} />
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-[11.5px] text-ink-dim">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} />
              Non-custodial signing
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[#6EBE8E]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
              Testnet Only
            </span>
          </div>
        </div>

        <p className="mt-4 text-center font-mono text-[11px] text-ink-dim">
          API target: {API_BASE_URL}
        </p>
      </div>
    </div>
  );
}
