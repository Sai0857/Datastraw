import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Briefcase,
  Workflow,
  Boxes,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  PlaneTakeoff,
  Clock,
  Activity,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { dashboardService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import KpiCard from '../components/common/KpiCard';
import StatusBadge from '../components/common/StatusBadge';
import { SkeletonGrid } from '../components/common/LoadingState';

const CHART_COLORS = ['#2563EB', '#06B6D4', '#16A34A', '#F59E0B', '#DC2626', '#7C3AED'];

export default function OverviewDashboardPage() {
  const { year, month, monthLabel } = useMonth();
  const toast = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [pods, setPods] = useState([]);
  const [brands, setBrands] = useState([]);
  const [podId, setPodId] = useState('');
  const [brandId, setBrandId] = useState('');

  useEffect(() => {
    Promise.all([organizationService.listPods(), organizationService.listBrands({ limit: 50 })])
      .then(([pRes, bRes]) => {
        setPods(pRes.data || []);
        setBrands(bRes.data || []);
      })
      .catch(() => {});
  }, []);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await dashboardService.getOverview({
        year,
        month,
        ...(podId ? { podId } : {}),
        ...(brandId ? { brandId } : {}),
      });
      setData(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load dashboard metrics'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [year, month, podId, brandId]);

  const exportDashboardJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `datastraw-analytics-${year}-${String(month).padStart(2, '0')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Dashboard analytics data exported');
  };

  if (loading && !data) {
    return (
      <div>
        <PageHeader title="Executive Workforce Overview" description={`Loading analytics for ${monthLabel}...`} />
        <SkeletonGrid rows={5} cols={4} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};
  const heatmap = data?.coverageHeatmap || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Workforce Overview"
        description={`Real-time operational coverage, staffing balance, and conflict telemetry for ${monthLabel}`}
        breadcrumbs={[{ label: 'Overview Dashboard' }]}
        actions={
          <>
            <select
              value={podId}
              onChange={(e) => setPodId(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">All Operational Pods</option>
              {pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              onClick={exportDashboardJson}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-4 h-4" /> Export Data
            </button>
            <button
              onClick={loadDashboard}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </>
        }
      />

      {/* Active Roster Banner */}
      {data?.activeRoster && (
        <div className="rounded-2xl bg-gradient-to-r from-[#101828] to-[#172554] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-card">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-[#06B6D4] shrink-0" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm">{data.activeRoster.title}</span>
                <StatusBadge status={data.activeRoster.status} />
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/10">
                  v{data.activeRoster.version}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {data.activeRoster.hardConstraintPassed
                  ? 'All mandatory scheduling constraints satisfied.'
                  : 'Action required: Open hard constraint conflicts detected.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/roster')}
              className="px-3.5 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-xs font-semibold"
            >
              Open Roster Grid
            </button>
            <button
              onClick={() => navigate('/conflicts')}
              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
            >
              Conflict Center
            </button>
          </div>
        </div>
      )}

      {/* 10 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard title="Total Employees" value={kpis.totalEmployees ?? 0} subtitle="Active workforce" icon={Users} accent="blue" onClick={() => navigate('/employees')} />
        <KpiCard title="Active Brands" value={kpis.activeBrands ?? 0} subtitle="Client accounts" icon={Briefcase} accent="cyan" onClick={() => navigate('/brands')} />
        <KpiCard title="Active Processes" value={kpis.activeProcesses ?? 0} subtitle="Operational queues" icon={Workflow} accent="navy" onClick={() => navigate('/processes')} />
        <KpiCard title="Operational Pods" value={kpis.operationalPods ?? 0} subtitle="Delivery pods" icon={Boxes} accent="blue" onClick={() => navigate('/pods')} />
        <KpiCard title="Roster Completion" value={`${kpis.currentRosterCompletion ?? 0}%`} subtitle="Workflow readiness" icon={CheckCircle2} accent="green" onClick={() => navigate('/roster')} />
        <KpiCard title="Overall Coverage" value={`${kpis.overallCoveragePercent ?? 0}%`} subtitle="Required slots filled" icon={ShieldCheck} accent="green" onClick={() => navigate('/coverage')} />
        <KpiCard title="Open Conflicts" value={kpis.openConflicts ?? 0} subtitle="Require triage" icon={AlertTriangle} accent={kpis.openConflicts > 0 ? 'red' : 'green'} onClick={() => navigate('/conflicts')} />
        <KpiCard title="Employees on Leave" value={kpis.employeesOnLeave ?? 0} subtitle={`Approved in ${monthLabel}`} icon={PlaneTakeoff} accent="amber" onClick={() => navigate('/leaves')} />
        <KpiCard title="Pending Approvals" value={kpis.pendingApprovals ?? 0} subtitle="Rosters & leaves" icon={Clock} accent="amber" onClick={() => navigate('/approvals')} />
        <KpiCard title="Understaffed Processes" value={kpis.understaffedProcesses ?? 0} subtitle="Staffing risk queues" icon={Activity} accent={kpis.understaffedProcesses > 0 ? 'red' : 'cyan'} onClick={() => navigate('/processes')} />
      </div>

      {/* Charts Grid (All 10 Real Recharts Visualizations) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Workforce distribution by pod */}
        <ChartCard title="1. Workforce Distribution by Pod" subtitle="Employees & managed brands per pod">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={charts.workforceByPod || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="employees" name="Total Staff" fill="#2563EB" radius={[6, 6, 0, 0]} />
              <Bar dataKey="available" name="Available" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              <Bar dataKey="brands" name="Brands" fill="#172554" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 2. Employee allocation by brand */}
        <ChartCard title="2. Employee Allocation by Brand" subtitle="Primary vs backup specialists vs min required">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={charts.allocationByBrand || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="code" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="primary" stackId="a" name="Primary" fill="#2563EB" />
              <Bar dataKey="backup" stackId="a" name="Backup" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              <Bar dataKey="requiredMin" name="Min Required" fill="#F59E0B" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 3. Brand coverage percentage */}
        <ChartCard title="3. Brand Coverage Percentage" subtitle="Calculated coverage across active brand-process operating days">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={charts.brandCoverage || []} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
              <YAxis dataKey="name" type="category" width={125} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="coveragePercent" name="Coverage %" fill="#16A34A" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 4. Process-wise staffing */}
        <ChartCard title="4. Process-Wise Staffing" subtitle="Assigned specialists vs required operational seats">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={charts.processStaffing || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="code" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="assignedStaff" name="Assigned Staff" fill="#2563EB" radius={[6, 6, 0, 0]} />
              <Bar dataKey="requiredStaff" name="Required Seats" fill="#06B6D4" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 5. Weekly employee availability */}
        <ChartCard title="5. Weekly Employee Availability" subtitle="Available vs leave vs weekly-off person-days by week">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={charts.weeklyAvailability || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Area type="monotone" dataKey="available" name="Available" stroke="#16A34A" fill="#16A34A" fillOpacity={0.25} />
              <Area type="monotone" dataKey="weeklyOff" name="Weekly Off" stroke="#64748B" fill="#64748B" fillOpacity={0.2} />
              <Area type="monotone" dataKey="onLeave" name="On Leave" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.3} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 6. Leave trends */}
        <ChartCard title="6. Leave Trends by Category" subtitle="Approved, pending, and rejected leave requests">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={charts.leaveTrends || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="type" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="approved" name="Approved" fill="#16A34A" radius={[4, 4, 0, 0]} />
              <Bar dataKey="pending" name="Pending" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              <Bar dataKey="rejected" name="Rejected" fill="#DC2626" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 7. Conflict distribution by severity */}
        <ChartCard title="7. Conflict Distribution by Severity" subtitle="Open & under-review scheduling conflicts">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={charts.conflictsBySeverity || []}
                dataKey="count"
                nameKey="severity"
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={90}
                paddingAngle={3}
                label
              >
                {(charts.conflictsBySeverity || []).map((entry, idx) => {
                  const color =
                    entry.severity === 'CRITICAL'
                      ? '#DC2626'
                      : entry.severity === 'HIGH'
                      ? '#F59E0B'
                      : entry.severity === 'MEDIUM'
                      ? '#2563EB'
                      : '#64748B';
                  return <Cell key={entry.severity || idx} fill={color || CHART_COLORS[idx % CHART_COLORS.length]} />;
                })}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 8. Monthly roster completion */}
        <ChartCard title={`8. Annual Roster Completion & Coverage (${year})`} subtitle="Monthly lifecycle completion vs coverage %">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={charts.monthlyRosterCompletion || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="completionPercent" name="Completion %" stroke="#2563EB" strokeWidth={2.5} />
              <Line type="monotone" dataKey="coveragePercent" name="Coverage %" stroke="#16A34A" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 9. Workload distribution */}
        <ChartCard title="9. Workload Distribution & Allocation %" subtitle="Top 16 employees — working days vs allocation percentage">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={(charts.workloadDistribution || []).slice(0, 16)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="employeeCode" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="workingDays" name="Working Days" fill="#2563EB" radius={[4, 4, 0, 0]} />
              <Bar dataKey="allocationPercent" name="Allocation %" fill="#06B6D4" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 10. Weekly-off fairness analysis */}
        <ChartCard title="10. Weekly-Off Fairness Analysis" subtitle="Weekly offs vs working shifts across workforce">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={charts.weeklyOffFairness || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="employeeCode" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="weeklyOffs" name="Weekly Offs" fill="#16A34A" radius={[4, 4, 0, 0]} />
              <Bar dataKey="workingDays" name="Working Days" fill="#64748B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Coverage Heatmap (Brands x Dates) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#101828] dark:text-white">
              Brand Coverage Heatmap — {monthLabel}
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Daily required vs scheduled coverage across active brand calendars
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#16A34A]" /> Covered</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#F59E0B]" /> Partial</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#DC2626]" /> Gap</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-200 dark:bg-slate-700" /> Non-Operating</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="text-left py-2 px-2 font-semibold sticky left-0 bg-white dark:bg-slate-900 min-w-[160px]">
                  Brand
                </th>
                <th className="py-2 px-2 font-semibold text-right min-w-[60px]">Cov %</th>
                {(heatmap[0]?.days || []).map((d) => (
                  <th key={d.date} className="py-2 px-1 text-center font-mono text-[10px] text-[#64748B]">
                    {d.date.slice(-2)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatmap.map((row) => (
                <tr key={row.brandId} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2 px-2 font-medium sticky left-0 bg-white dark:bg-slate-900 whitespace-nowrap">
                    {row.brandName}
                  </td>
                  <td className="py-2 px-2 text-right font-semibold">{row.coveragePercent}%</td>
                  {row.days.map((d) => {
                    const cls =
                      d.status === 'COVERED'
                        ? 'bg-[#16A34A]/85 text-white'
                        : d.status === 'PARTIAL'
                        ? 'bg-[#F59E0B] text-white'
                        : d.status === 'GAP'
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400';
                    return (
                      <td key={d.date} className="p-0.5 text-center">
                        <div
                          title={`${row.brandName} on ${d.date}: ${d.covered}/${d.required} (${d.status})`}
                          className={`w-6 h-6 mx-auto rounded flex items-center justify-center text-[10px] font-semibold ${cls}`}
                        >
                          {d.required > 0 ? d.covered : '·'}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Workload Utilization Indicators */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
        <h3 className="text-base font-semibold text-[#101828] dark:text-white mb-3">
          Workforce Capacity &amp; Utilization Indicators
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(charts.workloadDistribution || []).slice(0, 12).map((emp) => (
            <div
              key={emp.employeeId}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/40"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-bold text-[#101828] dark:text-white truncate">
                  {emp.employeeCode} — {emp.fullName}
                </span>
                <StatusBadge status={emp.indicator} />
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    emp.indicator === 'OVER_ALLOCATED'
                      ? 'bg-[#DC2626]'
                      : emp.indicator === 'UNDER_UTILIZED'
                      ? 'bg-[#2563EB]'
                      : 'bg-[#16A34A]'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(8, emp.allocationPercent))}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-[#64748B] mt-1.5">
                <span>{emp.allocationPercent}% assigned</span>
                <span>{emp.workingDays} shifts / {emp.weeklyOffs} offs</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ChartCard({ title, subtitle, children }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-[#101828] dark:text-white">{title}</h3>
        {subtitle && <p className="text-xs text-[#64748B] dark:text-slate-400">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
