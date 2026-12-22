import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { BrandMark } from './components/BrandMark';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { DashboardPage } from './pages/DashboardPage';
import { InvoiceIntakePage } from './pages/InvoiceIntakePage';
import { InvoiceReviewPage } from './pages/InvoiceReviewPage';
import { LoginPage } from './pages/LoginPage';
import { PaymentExecutionPage } from './pages/PaymentExecutionPage';
import { PaymentsListPage } from './pages/PaymentsListPage';
import { PoliciesPage } from './pages/PoliciesPage';
import { SettingsPage } from './pages/SettingsPage';
import { VendorsPage } from './pages/VendorsPage';
import { WorkspacesPage } from './pages/WorkspacesPage';

function FullscreenLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas text-ink-muted gap-3">
      <BrandMark className="h-7 w-7 opacity-90" />
      <span className="font-mono text-xs">Loading OrbitOps workspace…</span>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullscreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireWorkspace({
  children,
  fullBleed = false,
}: {
  children: ReactNode;
  fullBleed?: boolean;
}) {
  const { user, activeWorkspace, isLoading } = useAuth();
  if (isLoading) return <FullscreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!activeWorkspace) return <Navigate to="/workspaces" replace />;
  return <AppShell fullBleed={fullBleed}>{children}</AppShell>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/workspaces"
        element={
          <RequireAuth>
            <WorkspacesPage />
          </RequireAuth>
        }
      />
      <Route
        path="/"
        element={
          <RequireWorkspace>
            <DashboardPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/invoices/new"
        element={
          <RequireWorkspace>
            <InvoiceIntakePage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/invoices/:id"
        element={
          <RequireWorkspace fullBleed>
            <InvoiceReviewPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/approvals"
        element={
          <RequireWorkspace>
            <ApprovalsPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/vendors"
        element={
          <RequireWorkspace>
            <VendorsPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/policies"
        element={
          <RequireWorkspace>
            <PoliciesPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/payments"
        element={
          <RequireWorkspace>
            <PaymentsListPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/payments/:id"
        element={
          <RequireWorkspace>
            <PaymentExecutionPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/audit"
        element={
          <RequireWorkspace>
            <AuditTrailPage />
          </RequireWorkspace>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireWorkspace>
            <SettingsPage />
          </RequireWorkspace>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
