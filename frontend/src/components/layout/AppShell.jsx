import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarRange,
  Users,
  Briefcase,
  Workflow,
  Boxes,
  GitBranch,
  UserCheck,
  PlaneTakeoff,
  Clock,
  CalendarHeart,
  ShieldCheck,
  AlertTriangle,
  Bot,
  BarChart3,
  Bell,
  CheckSquare,
  FileClock,
  Settings,
  Search,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useMonth } from '../../context/MonthContext';
import { dashboardService, governanceService } from '../../services/workforceApi';
import { ROLE_LABELS } from '../../utils/constants';
import Modal from '../common/Modal';

const NAV_ITEMS = [
  { to: '/', label: 'Overview Dashboard', icon: LayoutDashboard, end: true },
  { to: '/roster', label: 'Roster Management', icon: CalendarRange },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/brands', label: 'Brands', icon: Briefcase },
  { to: '/processes', label: 'Processes', icon: Workflow },
  { to: '/pods', label: 'Operational Pods', icon: Boxes },
  { to: '/assignments', label: 'Resource Assignments', icon: GitBranch },
  { to: '/availability', label: 'Employee Availability', icon: UserCheck },
  { to: '/leaves', label: 'Leave Management', icon: PlaneTakeoff },
  { to: '/weekly-offs', label: 'Weekly Off Management', icon: Clock },
  { to: '/holidays', label: 'Holiday Calendar', icon: CalendarHeart },
  { to: '/coverage', label: 'Coverage Management', icon: ShieldCheck },
  { to: '/conflicts', label: 'Conflict Center', icon: AlertTriangle },
  { to: '/ai-assistant', label: 'AI Workforce Assistant', icon: Bot },
  { to: '/reports', label: 'Reports and Analytics', icon: BarChart3 },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/approvals', label: 'Approval Center', icon: CheckSquare },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileClock, roles: ['SUPER_ADMIN', 'OPERATIONS_MANAGER'] },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { monthLabel, stepMonth } = useMonth();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    let active = true;
    governanceService
      .listNotifications()
      .then((res) => {
        if (!active) return;
        setUnreadCount(res.data.unreadCount || 0);
        setRecentNotifs((res.data.notifications || []).slice(0, 5));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      dashboardService
        .globalSearch(trimmed)
        .then((res) => setSearchResults(res.data))
        .catch(() => setSearchResults(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderNavLinks = (onItemClick = null) => (
    <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => onItemClick?.()}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#101828] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#101828] text-white border-r border-slate-800 transition-all duration-200 no-print ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/90">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] flex items-center justify-center font-bold text-white shrink-0">
                DS
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold tracking-tight truncate">DataStraw</p>
                <p className="text-[11px] text-[#06B6D4] font-medium truncate">Workforce OS</p>
              </div>
            </div>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>
        {renderNavLinks()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-72 bg-[#101828] text-white flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] flex items-center justify-center font-bold">
                  DS
                </div>
                <span className="font-bold">DataStraw Workforce</span>
              </div>
              <button onClick={() => setMobileOpen(false)} className="p-1.5 text-slate-300">
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Search */}
            <div className="relative max-w-md w-full">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employees, brands, processes, pods..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
              {searchResults && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-elevated p-2 z-50 max-h-80 overflow-y-auto">
                  {[
                    { title: 'Employees', items: searchResults.employees, path: (e) => `/employees/${e.id}`, label: (e) => `${e.employeeCode} — ${e.fullName}` },
                    { title: 'Brands', items: searchResults.brands, path: (b) => `/brands/${b.id}`, label: (b) => `${b.brandCode} — ${b.name}` },
                    { title: 'Processes', items: searchResults.processes, path: () => '/processes', label: (p) => `${p.code} — ${p.name}` },
                    { title: 'Pods', items: searchResults.pods, path: () => '/pods', label: (p) => `${p.code} — ${p.name}` },
                    { title: 'Rosters', items: searchResults.rosters, path: () => '/roster', label: (r) => r.title },
                  ].map(
                    (group) =>
                      group.items?.length > 0 && (
                        <div key={group.title} className="mb-2 last:mb-0">
                          <p className="px-2 py-1 text-[11px] font-semibold uppercase text-[#64748B]">
                            {group.title}
                          </p>
                          {group.items.map((item) => (
                            <button
                              key={item.id}
                              onClick={() => {
                                navigate(group.path(item));
                                setSearchQuery('');
                                setSearchResults(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {group.label(item)}
                            </button>
                          ))}
                        </div>
                      )
                  )}
                  {!searchResults.employees?.length &&
                    !searchResults.brands?.length &&
                    !searchResults.processes?.length &&
                    !searchResults.pods?.length &&
                    !searchResults.rosters?.length && (
                      <p className="px-3 py-2 text-xs text-[#64748B]">No matches found for &ldquo;{searchQuery}&rdquo;</p>
                    )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Global Month Selector */}
            <div className="hidden sm:flex items-center bg-[#F8FAFC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-1.5 py-1">
              <button
                onClick={() => stepMonth(-1)}
                className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-[#64748B]"
                title="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 text-xs font-semibold text-[#101828] dark:text-slate-100 min-w-[116px] text-center">
                {monthLabel}
              </span>
              <button
                onClick={() => stepMonth(1)}
                className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-[#64748B]"
                title="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-xl text-[#64748B] hover:text-[#101828] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-elevated p-3 z-50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold uppercase text-[#64748B]">Recent Alerts</span>
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/notifications');
                      }}
                      className="text-xs font-medium text-[#2563EB] hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {recentNotifs.length === 0 ? (
                      <p className="text-xs text-[#64748B] py-3 text-center">No notifications</p>
                    ) : (
                      recentNotifs.map((n) => (
                        <div
                          key={n.id}
                          className={`p-2 rounded-xl text-xs border ${
                            n.isRead
                              ? 'border-slate-100 dark:border-slate-800 opacity-75'
                              : 'border-blue-100 bg-blue-50/50 dark:bg-blue-950/20 dark:border-blue-900'
                          }`}
                        >
                          <p className="font-semibold text-[#101828] dark:text-white">{n.title}</p>
                          <p className="text-[#64748B] dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Help Icon */}
            <button
              onClick={() => setHelpOpen(true)}
              className="p-2 rounded-xl text-[#64748B] hover:text-[#101828] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Scheduling Guide & Help"
            >
              <HelpCircle className="w-5 h-5" />
            </button>

            {/* Theme Switcher */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl text-[#64748B] hover:text-[#101828] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
            </button>

            {/* Profile & Logout */}
            <div className="relative">
              <button
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <div className="w-7 h-7 rounded-lg bg-[#172554] text-white text-xs font-bold flex items-center justify-center">
                  {user?.fullName?.slice(0, 2).toUpperCase() || 'DS'}
                </div>
                <div className="hidden md:block text-left">
                  <p className="text-xs font-semibold leading-tight max-w-[120px] truncate">{user?.fullName}</p>
                  <p className="text-[10px] text-[#64748B] dark:text-slate-400 leading-tight">
                    {ROLE_LABELS[user?.role] || user?.role}
                  </p>
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-elevated p-1.5 z-50">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-semibold truncate">{user?.email}</p>
                    <p className="text-[11px] text-[#64748B]">{ROLE_LABELS[user?.role]}</p>
                  </div>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Profile &amp; Settings
                  </button>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-3 py-2 text-sm rounded-lg text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" /> Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Help Modal */}
      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="DataStraw Workforce — Smart Roster Quick Guide"
        subtitle="Constraint-based deterministic scheduling, conflict center, and AI operations advisor"
      >
        <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <h4 className="font-semibold text-[#101828] dark:text-white mb-1">1. Independent Calendars</h4>
            <p>
              Brand operating calendars, per-process calendars (e.g. Sunday-on CS vs Sunday-off NDR), and personal
              employee weekly-off rules are evaluated independently.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <h4 className="font-semibold text-[#101828] dark:text-white mb-1">2. Hard vs Soft Constraints</h4>
            <p>
              Hard constraints (leave conflicts, double bookings, overlapping shifts, minimum brand/process staffing)
              are never silently broken. Any unresolved gap blocks publication in the Approval Center.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <h4 className="font-semibold text-[#101828] dark:text-white mb-1">3. Dynamic Unavailability &amp; Versioning</h4>
            <p>
              When a dedicated specialist becomes unavailable, use the Dynamic Change Simulator on the Roster page or
              Conflict Center to score eligible backups, apply replacements, compare versions, and revalidate.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
