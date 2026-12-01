import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MonthProvider } from './context/MonthContext';
import { ToastProvider } from './context/ToastContext';

import AppShell from './components/layout/AppShell';
import LoginPage from './pages/LoginPage';
import OverviewDashboardPage from './pages/OverviewDashboardPage';
import RosterManagementPage from './pages/RosterManagementPage';
import EmployeesPage from './pages/EmployeesPage';
import EmployeeDetailPage from './pages/EmployeeDetailPage';
import BrandsPage from './pages/BrandsPage';
import BrandDetailPage from './pages/BrandDetailPage';
import ProcessesPage from './pages/ProcessesPage';
import PodsPage from './pages/PodsPage';
import ResourceAssignmentsPage from './pages/ResourceAssignmentsPage';
import AvailabilityPage from './pages/AvailabilityPage';
import LeaveManagementPage from './pages/LeaveManagementPage';
import WeeklyOffsPage from './pages/WeeklyOffsPage';
import HolidaysPage from './pages/HolidaysPage';
import CoverageManagementPage from './pages/CoverageManagementPage';
import ConflictCenterPage from './pages/ConflictCenterPage';
import AiAssistantPage from './pages/AiAssistantPage';
import ReportsPage from './pages/ReportsPage';
import NotificationsPage from './pages/NotificationsPage';
import ApprovalCenterPage from './pages/ApprovalCenterPage';
import AuditLogsPage from './pages/AuditLogsPage';
import SettingsPage from './pages/SettingsPage';

function ProtectedRoute({ children, roles = null }) {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
        <div className="text-sm font-semibold text-[#64748B] animate-pulse">
          Loading DataStraw Workforce...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user?.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}

function AppRoutes() {
  const { isAuthenticated } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<OverviewDashboardPage />} />
        <Route path="roster" element={<RosterManagementPage />} />
        <Route path="employees" element={<EmployeesPage />} />
        <Route path="employees/:id" element={<EmployeeDetailPage />} />
        <Route path="brands" element={<BrandsPage />} />
        <Route path="brands/:id" element={<BrandDetailPage />} />
        <Route path="processes" element={<ProcessesPage />} />
        <Route path="pods" element={<PodsPage />} />
        <Route path="assignments" element={<ResourceAssignmentsPage />} />
        <Route path="availability" element={<AvailabilityPage />} />
        <Route path="leaves" element={<LeaveManagementPage />} />
        <Route path="weekly-offs" element={<WeeklyOffsPage />} />
        <Route path="holidays" element={<HolidaysPage />} />
        <Route path="coverage" element={<CoverageManagementPage />} />
        <Route path="conflicts" element={<ConflictCenterPage />} />
        <Route path="ai-assistant" element={<AiAssistantPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="approvals" element={<ApprovalCenterPage />} />
        <Route
          path="audit-logs"
          element={
            <ProtectedRoute roles={['SUPER_ADMIN', 'OPERATIONS_MANAGER']}>
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MonthProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </MonthProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
