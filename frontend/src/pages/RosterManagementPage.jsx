import { useEffect, useMemo, useState } from 'react';
import {
  Play,
  RefreshCw,
  Download,
  UserX,
  History,
  Send,
  Search,
  Sparkles,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import {
  employeeService,
  organizationService,
  reportService,
  rosterService,
} from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import { ROSTER_CELL_STYLES } from '../utils/constants';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { EmptyState, SkeletonGrid } from '../components/common/LoadingState';

const PERSPECTIVES = [
  { id: 'company', label: 'Company-Wide' },
  { id: 'pod', label: 'Pod-Wise' },
  { id: 'brand', label: 'Brand-Wise' },
  { id: 'process', label: 'Process-Wise' },
  { id: 'employee', label: 'Employee-Wise' },
];

const DISPLAY_MODES = [
  { id: 'monthly', label: 'Monthly Grid' },
  { id: 'weekly', label: 'Weekly View' },
  { id: 'daily', label: 'Daily View' },
  { id: 'table', label: 'Table View' },
];

export default function RosterManagementPage() {
  const { hasRole, user } = useAuth();
  const { year, month, monthLabel } = useMonth();
  const toast = useToast();

  const canManageRoster = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD');
  const canGenerate = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [rosters, setRosters] = useState([]);
  const [selectedRosterId, setSelectedRosterId] = useState('');
  const [rosterDetail, setRosterDetail] = useState(null);

  const [pods, setPods] = useState([]);
  const [brands, setBrands] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [employees, setEmployees] = useState([]);

  // View & Filter state
  const [perspective, setPerspective] = useState('company');
  const [displayMode, setDisplayMode] = useState('monthly');
  const [filterPodId, setFilterPodId] = useState('');
  const [filterBrandId, setFilterBrandId] = useState('');
  const [filterProcessId, setFilterProcessId] = useState('');
  const [filterEmployeeId, setFilterEmployeeId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [weekIndex, setWeekIndex] = useState(0);
  const [selectedDay, setSelectedDay] = useState('');

  // Generate Modal
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genPodId, setGenPodId] = useState('');
  const [genTitle, setGenTitle] = useState('');
  const [generating, setGenerating] = useState(false);

  // Manual Cell Edit Modal
  const [editModal, setEditModal] = useState(null);
  const [editForm, setEditForm] = useState({
    status: 'WORKING',
    brandId: '',
    processId: '',
    shiftId: '',
    notes: '',
    confirmRevision: false,
  });
  const [cellBackups, setCellBackups] = useState([]);
  const [savingCell, setSavingCell] = useState(false);

  // Dynamic Unavailability Simulator Modal
  const [unavailOpen, setUnavailOpen] = useState(false);
  const [unavailForm, setUnavailForm] = useState({
    employeeId: '',
    startDate: `${year}-${String(month).padStart(2, '0')}-10`,
    endDate: `${year}-${String(month).padStart(2, '0')}-11`,
    reason: 'Medical / unplanned absence',
    markAvailabilityType: 'UNAVAILABLE',
  });
  const [unavailImpact, setUnavailImpact] = useState(null);
  const [selectedBackupsMap, setSelectedBackupsMap] = useState({});
  const [analyzingImpact, setAnalyzingImpact] = useState(false);

  // Versions & Partial Regenerate Modal
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versionsData, setVersionsData] = useState({ versions: [], comparison: null });
  const [compareV1, setCompareV1] = useState('');
  const [compareV2, setCompareV2] = useState('');

  useEffect(() => {
    Promise.all([
      organizationService.listPods(),
      organizationService.listBrands({ limit: 50 }),
      organizationService.listProcesses(),
      organizationService.listShifts(),
      employeeService.list({ limit: 100 }),
    ])
      .then(([p, b, pr, s, e]) => {
        setPods(p.data || []);
        setBrands(b.data || []);
        setProcesses(pr.data || []);
        setShifts(s.data || []);
        setEmployees(e.data || []);
      })
      .catch(() => {});
  }, []);

  const loadRosterList = async () => {
    setLoading(true);
    try {
      const res = await rosterService.list({ year, month });
      const list = res.data || [];
      setRosters(list);
      if (list.length > 0) {
        const target = list.find((r) => r.id === selectedRosterId) || list[0];
        setSelectedRosterId(target.id);
      } else {
        setSelectedRosterId('');
        setRosterDetail(null);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRosterList();
  }, [year, month]);

  const loadRosterDetail = async (id) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await rosterService.getById(id, {
        ...(perspective === 'pod' && filterPodId ? { podId: filterPodId } : {}),
        ...(perspective === 'brand' && filterBrandId ? { brandId: filterBrandId } : {}),
        ...(perspective === 'process' && filterProcessId ? { processId: filterProcessId } : {}),
        ...(perspective === 'employee' && filterEmployeeId ? { employeeId: filterEmployeeId } : {}),
      });
      setRosterDetail(res.data);
      if (res.data?.dates?.length && !selectedDay) {
        setSelectedDay(res.data.dates[0]);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRosterId) {
      loadRosterDetail(selectedRosterId);
    }
  }, [selectedRosterId, perspective, filterPodId, filterBrandId, filterProcessId, filterEmployeeId]);

  const handleGenerateRoster = async () => {
    setGenerating(true);
    try {
      const res = await rosterService.generate({
        month,
        year,
        podId: genPodId || null,
        title: genTitle || null,
      });
      toast.success(
        `Roster generated! Coverage ${res.data.validation.coveragePercent}%, Hard conflicts: ${res.data.validation.hardConflictCount}`
      );
      setGenModalOpen(false);
      await loadRosterList();
      setSelectedRosterId(res.data.roster.id);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleRevalidate = async () => {
    if (!selectedRosterId) return;
    try {
      const res = await rosterService.revalidate(selectedRosterId);
      toast.info(
        `Revalidated: Coverage ${res.data.coveragePercent}%, Open Hard Conflicts: ${res.data.hardConflictCount}`
      );
      loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleSubmitForReview = async () => {
    if (!selectedRosterId) return;
    try {
      await rosterService.processApprovalAction(selectedRosterId, {
        action: 'SUBMIT',
        comments: 'Submitted from Roster Management workspace',
      });
      toast.success('Roster submitted for Pod Lead review');
      loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  // Group assignments into Employee rows -> Date -> Assignment list
  const gridData = useMemo(() => {
    if (!rosterDetail) return { rows: [], visibleDates: [] };
    const dates = rosterDetail.dates || [];

    let visibleDates = dates;
    if (displayMode === 'weekly') {
      const start = weekIndex * 7;
      visibleDates = dates.slice(start, start + 7);
    } else if (displayMode === 'daily') {
      visibleDates = selectedDay ? [selectedDay] : dates.slice(0, 1);
    }

    const conflictMap = new Map();
    for (const c of rosterDetail.conflicts || []) {
      if (c.status === 'RESOLVED' || c.status === 'IGNORED') continue;
      if (c.employeeId && c.date) {
        const dk = c.date.slice(0, 10);
        conflictMap.set(`${c.employeeId}|${dk}`, c);
      }
    }

    const byEmp = new Map();
    for (const item of rosterDetail.assignments || []) {
      const emp = item.employee;
      if (!emp) continue;
      if (
        searchTerm &&
        !`${emp.employeeCode} ${emp.fullName} ${item.brand?.name || ''} ${item.process?.code || ''}`
          .toLowerCase()
          .includes(searchTerm.toLowerCase())
      ) {
        continue;
      }

      if (!byEmp.has(emp.id)) {
        byEmp.set(emp.id, {
          employee: emp,
          cells: new Map(),
          workingCount: 0,
          offCount: 0,
        });
      }
      const entry = byEmp.get(emp.id);
      const dk = item.date.slice(0, 10);
      if (!entry.cells.has(dk)) entry.cells.set(dk, []);
      entry.cells.get(dk).push(item);
      if (item.status === 'WORKING') entry.workingCount += 1;
      if (item.status === 'WEEKLY_OFF' || item.status === 'COMP_OFF') entry.offCount += 1;
    }

    return {
      rows: [...byEmp.values()],
      visibleDates,
      conflictMap,
    };
  }, [rosterDetail, displayMode, weekIndex, selectedDay, searchTerm]);

  const openCellEditor = async (empRow, dateStr, cellItems) => {
    if (!canManageRoster) return;
    const primaryItem = cellItems?.[0] || null;
    setEditModal({ employee: empRow.employee, date: dateStr, existing: cellItems });
    setEditForm({
      status: primaryItem?.status || 'WORKING',
      brandId: primaryItem?.brandId || brands[0]?.id || '',
      processId: primaryItem?.processId || processes[0]?.id || '',
      shiftId: primaryItem?.shiftId || shifts[0]?.id || '',
      notes: primaryItem?.notes || '',
      confirmRevision: rosterDetail?.status === 'PUBLISHED',
    });
    setCellBackups([]);
    if (primaryItem?.brandId && primaryItem?.processId) {
      try {
        const rec = await rosterService.getBackupRecommendations(selectedRosterId, {
          brandId: primaryItem.brandId,
          processId: primaryItem.processId,
          date: dateStr,
          excludeEmployeeId: empRow.employee.id,
        });
        setCellBackups(rec.data?.recommendations || []);
      } catch {
        // ignore optional backup fetch error
      }
    }
  };

  const saveCellEdit = async () => {
    if (!editModal) return;
    setSavingCell(true);
    try {
      await rosterService.editCell(selectedRosterId, {
        employeeId: editModal.employee.id,
        date: editModal.date,
        status: editForm.status,
        brandId: editForm.status === 'WORKING' ? editForm.brandId : null,
        processId: editForm.status === 'WORKING' ? editForm.processId : null,
        shiftId: editForm.status === 'WORKING' ? editForm.shiftId : null,
        notes: editForm.notes,
        confirmRevision: editForm.confirmRevision,
      });
      toast.success('Roster cell updated and schedule revalidated');
      setEditModal(null);
      loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingCell(false);
    }
  };

  const analyzeUnavailability = async () => {
    if (!unavailForm.employeeId) {
      toast.warning('Select an employee first');
      return;
    }
    setAnalyzingImpact(true);
    try {
      const res = await rosterService.getUnavailabilityImpact(selectedRosterId, {
        employeeId: unavailForm.employeeId,
        startDate: unavailForm.startDate,
        endDate: unavailForm.endDate,
      });
      setUnavailImpact(res.data);
      const defaults = {};
      for (const slot of res.data.slotEvaluations || []) {
        if (slot.backupOptions?.[0]) {
          defaults[slot.rosterAssignmentId] = slot.backupOptions[0].employeeId;
        }
      }
      setSelectedBackupsMap(defaults);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setAnalyzingImpact(false);
    }
  };

  const applyDynamicChanges = async () => {
    if (!unavailImpact) return;
    setAnalyzingImpact(true);
    try {
      const replacements = (unavailImpact.slotEvaluations || [])
        .filter((s) => selectedBackupsMap[s.rosterAssignmentId])
        .map((s) => ({
          rosterAssignmentId: s.rosterAssignmentId,
          date: s.date,
          brandId: s.brand.id,
          processId: s.process.id,
          shiftId: s.shift?.id || null,
          backupEmployeeId: selectedBackupsMap[s.rosterAssignmentId],
        }));

      const res = await rosterService.applyDynamicReassignment(selectedRosterId, {
        ...unavailForm,
        confirmRevision: rosterDetail?.status === 'PUBLISHED',
        replacements,
      });
      toast.success(
        `Applied ${replacements.length} backup reassignment(s). Remaining hard conflicts: ${res.data.validation.hardConflictCount}`
      );
      setUnavailOpen(false);
      setUnavailImpact(null);
      loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setAnalyzingImpact(false);
    }
  };

  const openVersionsDrawer = async () => {
    if (!selectedRosterId) return;
    try {
      const res = await rosterService.getVersions(selectedRosterId);
      setVersionsData(res.data);
      setVersionsOpen(true);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCompareVersions = async () => {
    if (!compareV1 || !compareV2) return;
    try {
      const res = await rosterService.getVersions(selectedRosterId, { v1: compareV1, v2: compareV2 });
      setVersionsData(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleRollback = async (versionNumber) => {
    try {
      await rosterService.rollback(selectedRosterId, {
        versionNumber,
        reason: `Rolled back to v${versionNumber} from Roster Version History`,
      });
      toast.success(`Rolled back schedule to v${versionNumber}`);
      setVersionsOpen(false);
      loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Smart Roster Management"
        description={`Constraint-based scheduling matrix, live validation & dynamic backup simulation for ${monthLabel}`}
        breadcrumbs={[{ label: 'Roster Management' }]}
        actions={
          <>
            {canManageRoster && selectedRosterId && (
              <>
                <button
                  onClick={() => {
                    setUnavailForm((f) => ({
                      ...f,
                      employeeId: employees[4]?.id || employees[0]?.id || '',
                      startDate: `${year}-${String(month).padStart(2, '0')}-10`,
                      endDate: `${year}-${String(month).padStart(2, '0')}-11`,
                    }));
                    setUnavailImpact(null);
                    setUnavailOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300 hover:bg-amber-100"
                >
                  <UserX className="w-4 h-4" /> Simulate Unavailability
                </button>
                <button
                  onClick={openVersionsDrawer}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50"
                >
                  <History className="w-4 h-4" /> Versions (v{rosterDetail?.currentVersionNumber || 1})
                </button>
                <button
                  onClick={handleRevalidate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50"
                >
                  <RefreshCw className="w-4 h-4" /> Revalidate
                </button>
              </>
            )}
            {canGenerate && (
              <button
                onClick={() => setGenModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white shadow-sm"
              >
                <Play className="w-4 h-4" /> Generate Roster
              </button>
            )}
          </>
        }
      />

      {/* Roster Selector & Status Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedRosterId}
              onChange={(e) => setSelectedRosterId(e.target.value)}
              className="px-3 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 min-w-[260px]"
            >
              {rosters.length === 0 && <option value="">No rosters generated for {monthLabel}</option>}
              {rosters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.status}) — {r.coveragePercent}% cov
                </option>
              ))}
            </select>

            {rosterDetail && (
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={rosterDetail.status} />
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800">
                  Coverage: {rosterDetail.coveragePercent}%
                </span>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    rosterDetail.hardConstraintPassed
                      ? 'bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/50'
                      : 'bg-red-50 text-[#DC2626] dark:bg-red-950/50'
                  }`}
                >
                  {rosterDetail.hardConstraintPassed
                    ? 'Hard Constraints Passed'
                    : `${rosterDetail.conflicts?.filter((c) => c.isHardConstraint && c.status === 'OPEN').length || 0} Hard Conflicts`}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {rosterDetail && canManageRoster && ['DRAFT', 'REVISED'].includes(rosterDetail.status) && (
              <button
                onClick={handleSubmitForReview}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#16A34A] text-white hover:bg-emerald-700"
              >
                <Send className="w-3.5 h-3.5" /> Submit for Approval
              </button>
            )}
            {selectedRosterId && (
              <button
                onClick={() =>
                  reportService.downloadBlob(
                    { type: 'monthly-company-roster', year, month, format: 'xlsx' },
                    `datastraw-roster-${year}-${month}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
            )}
          </div>
        </div>

        {/* Perspectives, Display Modes & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {PERSPECTIVES.map((p) => (
              <button
                key={p.id}
                onClick={() => setPerspective(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  perspective === p.id
                    ? 'bg-[#101828] text-white dark:bg-[#2563EB]'
                    : 'bg-slate-100 dark:bg-slate-800 text-[#64748B] hover:text-[#101828] dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {perspective === 'pod' && (
              <select
                value={filterPodId}
                onChange={(e) => setFilterPodId(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">All Pods</option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
            {perspective === 'brand' && (
              <select
                value={filterBrandId}
                onChange={(e) => setFilterBrandId(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">All Brands</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            )}
            {perspective === 'process' && (
              <select
                value={filterProcessId}
                onChange={(e) => setFilterProcessId(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">All Processes</option>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
            {perspective === 'employee' && (
              <select
                value={filterEmployeeId}
                onChange={(e) => setFilterEmployeeId(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">All Employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter rows..."
                className="pl-8 pr-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>

            <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
              {DISPLAY_MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setDisplayMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                    displayMode === m.id
                      ? 'bg-white dark:bg-slate-900 shadow-sm text-[#101828] dark:text-white'
                      : 'text-[#64748B]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Color Legend & Weekly/Daily Subcontrols */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            {['WORKING', 'WEEKLY_OFF', 'PUBLIC_HOLIDAY', 'PLANNED_LEAVE', 'CONFLICT', 'COMP_OFF', 'WARNING'].map(
              (key) => {
                const st = ROSTER_CELL_STYLES[key];
                return (
                  <span key={key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className={`w-2.5 h-2.5 rounded-full ${st.dot}`} />
                    {st.label}
                  </span>
                );
              }
            )}
          </div>
          {displayMode === 'weekly' && (
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3, 4].map((wk) => (
                <button
                  key={wk}
                  onClick={() => setWeekIndex(wk)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                    weekIndex === wk ? 'bg-[#2563EB] text-white' : 'bg-slate-100 dark:bg-slate-800'
                  }`}
                >
                  Wk {wk + 1}
                </button>
              ))}
            </div>
          )}
          {displayMode === 'daily' && (
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {(rosterDetail?.dates || []).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Roster Viewport */}
      {loading && !rosterDetail ? (
        <SkeletonGrid rows={8} cols={4} />
      ) : !rosterDetail ? (
        <EmptyState
          title={`No roster generated for ${monthLabel}`}
          description="Click Generate Roster above to execute the deterministic constraint-based scheduling engine."
          action={
            canGenerate && (
              <button
                onClick={() => setGenModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-sm font-semibold"
              >
                Generate {monthLabel} Roster
              </button>
            )
          }
        />
      ) : displayMode === 'table' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-4 font-semibold">Employee</th>
                <th className="py-3 px-4 font-semibold">Pod</th>
                <th className="py-3 px-4 font-semibold">Brand</th>
                <th className="py-3 px-4 font-semibold">Process</th>
                <th className="py-3 px-4 font-semibold">Shift</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(rosterDetail.assignments || [])
                .filter((a) => a.status === 'WORKING')
                .slice(0, 250)
                .map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono">{a.date.slice(0, 10)}</td>
                    <td className="py-2.5 px-4 font-medium">
                      {a.employee?.employeeCode} — {a.employee?.fullName}
                    </td>
                    <td className="py-2.5 px-4">{a.employee?.pod?.name || '-'}</td>
                    <td className="py-2.5 px-4">{a.brand?.name || '-'}</td>
                    <td className="py-2.5 px-4 font-semibold">{a.process?.code || '-'}</td>
                    <td className="py-2.5 px-4">{a.shift?.name || '-'}</td>
                    <td className="py-2.5 px-4">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="py-2.5 px-4 text-[#64748B] truncate max-w-[200px]">{a.notes || a.softConstraintNotes || ''}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2.5 px-3 text-left font-semibold sticky left-0 z-20 bg-[#F8FAFC] dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 min-w-[210px]">
                  Employee ({gridData.rows.length})
                </th>
                <th className="py-2.5 px-2 text-center font-semibold border-r border-slate-200 dark:border-slate-800 min-w-[56px]">
                  W / O
                </th>
                {gridData.visibleDates.map((dateStr) => {
                  const dt = new Date(`${dateStr}T00:00:00Z`);
                  const dayShort = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
                  const isSunday = dt.getUTCDay() === 0;
                  const isHoliday = rosterDetail.holidays?.some((h) => h.date.slice(0, 10) === dateStr);
                  return (
                    <th
                      key={dateStr}
                      className={`py-2 px-1 text-center font-medium min-w-[54px] border-r border-slate-100 dark:border-slate-800 ${
                        isHoliday
                          ? 'bg-blue-50 dark:bg-blue-950/40 text-[#2563EB]'
                          : isSunday
                          ? 'bg-slate-100 dark:bg-slate-800/70'
                          : ''
                      }`}
                    >
                      <div className="font-mono font-bold">{dateStr.slice(-2)}</div>
                      <div className="text-[10px] text-[#64748B]">{dayShort}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {gridData.rows.map((row) => (
                <tr key={row.employee.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2 px-3 sticky left-0 z-10 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-[#101828] dark:text-white truncate max-w-[190px]">
                      {row.employee.employeeCode} · {row.employee.fullName}
                    </div>
                    <div className="text-[10px] text-[#64748B] truncate">{row.employee.pod?.name || 'No Pod'}</div>
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-[10px] border-r border-slate-200 dark:border-slate-800">
                    <span className="text-[#16A34A] font-semibold">{row.workingCount}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-[#64748B]">{row.offCount}</span>
                  </td>
                  {gridData.visibleDates.map((dateStr) => {
                    const items = row.cells.get(dateStr) || [];
                    const primary = items[0];
                    const conflict = gridData.conflictMap?.get(`${row.employee.id}|${dateStr}`);
                    const statusKey = conflict
                      ? conflict.severity === 'CRITICAL' || conflict.isHardConstraint
                        ? 'CONFLICT'
                        : 'WARNING'
                      : primary?.status || 'WEEKLY_OFF';
                    const style = ROSTER_CELL_STYLES[statusKey] || ROSTER_CELL_STYLES.WEEKLY_OFF;

                    const label =
                      primary?.status === 'WORKING'
                        ? items.map((i) => `${i.brand?.brandCode?.replace('BRD-', 'B') || ''}:${i.process?.code || ''}`).join('+')
                        : primary?.status === 'PUBLIC_HOLIDAY'
                        ? 'HOL'
                        : primary?.status === 'APPROVED_LEAVE'
                        ? 'LVE'
                        : primary?.status === 'PLANNED_LEAVE'
                        ? 'PLN'
                        : primary?.status === 'COMP_OFF'
                        ? 'CMP'
                        : primary?.status === 'UNAVAILABLE'
                        ? 'UNA'
                        : 'OFF';

                    return (
                      <td key={dateStr} className="p-0.5 border-r border-slate-100 dark:border-slate-800/50">
                        <button
                          type="button"
                          onClick={() => openCellEditor(row, dateStr, items)}
                          title={`${row.employee.fullName} | ${dateStr} | ${primary?.status || 'OFF'}${
                            primary?.brand ? ` | ${primary.brand.name} (${primary.process?.name})` : ''
                          }${conflict ? ` | CONFLICT: ${conflict.description}` : ''}`}
                          className={`w-full h-9 rounded-md border px-1 flex flex-col items-center justify-center leading-tight transition hover:ring-2 hover:ring-[#2563EB]/40 ${style.bg} ${style.text}`}
                        >
                          <span className="font-bold text-[10px] truncate max-w-[48px]">{label}</span>
                          {primary?.isBackupAssignment && (
                            <span className="text-[8px] uppercase tracking-tight font-semibold opacity-80">BK</span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Generate Monthly Roster Modal */}
      <Modal
        open={genModalOpen}
        onClose={() => setGenModalOpen(false)}
        title={`Generate Monthly Roster — ${monthLabel}`}
        subtitle="Runs the deterministic constraint-based solver, checks calendars, and validates coverage."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Scope (Company-Wide or Single Pod)</label>
            <select
              value={genPodId}
              onChange={(e) => setGenPodId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
            >
              <option value="">Company-Wide (All Pods &amp; Brands)</option>
              {pods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Roster Title (Optional)</label>
            <input
              type="text"
              value={genTitle}
              onChange={(e) => setGenTitle(e.target.value)}
              placeholder={`e.g. Company-Wide ${monthLabel} Draft`}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setGenModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerateRoster}
              disabled={generating}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {generating ? 'Running Scheduling Engine...' : 'Generate & Validate'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Manual Cell Edit Modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={`Edit Schedule Cell — ${editModal?.employee?.employeeCode} (${editModal?.date})`}
        subtitle="Changes automatically trigger full schedule revalidation and create a new version."
      >
        {editModal && (
          <div className="space-y-4">
            {rosterDetail?.status === 'PUBLISHED' && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Published Roster Revision Required</p>
                  <label className="flex items-center gap-2 mt-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.confirmRevision}
                      onChange={(e) => setEditForm((f) => ({ ...f, confirmRevision: e.target.checked }))}
                    />
                    Confirm authorized revision (moves roster to REVISED &amp; creates new version)
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Cell Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                >
                  {['WORKING', 'WEEKLY_OFF', 'PUBLIC_HOLIDAY', 'PLANNED_LEAVE', 'APPROVED_LEAVE', 'COMP_OFF', 'UNAVAILABLE'].map(
                    (s) => (
                      <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                    )
                  )}
                </select>
              </div>
              {editForm.status === 'WORKING' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Brand</label>
                    <select
                      value={editForm.brandId}
                      onChange={(e) => setEditForm((f) => ({ ...f, brandId: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                    >
                      {brands.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Process</label>
                    <select
                      value={editForm.processId}
                      onChange={(e) => setEditForm((f) => ({ ...f, processId: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                    >
                      {processes.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Shift</label>
                    <select
                      value={editForm.shiftId}
                      onChange={(e) => setEditForm((f) => ({ ...f, shiftId: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                    >
                      {shifts.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.startTime}-{s.endTime})</option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Manager Notes</label>
              <input
                type="text"
                value={editForm.notes}
                onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                placeholder="Reason for manual edit"
              />
            </div>

            {cellBackups.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <p className="text-xs font-semibold flex items-center gap-1.5 mb-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#06B6D4]" /> Eligible Backup Recommendations for This Slot
                </p>
                <div className="space-y-1.5">
                  {cellBackups.slice(0, 4).map((b) => (
                    <div key={b.employeeId} className="flex items-center justify-between text-xs">
                      <span>
                        <strong>{b.employeeCode}</strong> ({b.fullName}) — {b.reasons[0]}
                      </span>
                      <span className="font-mono font-semibold text-[#2563EB]">Score {b.suitabilityScore}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button onClick={() => setEditModal(null)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">
                Cancel
              </button>
              <button
                onClick={saveCellEdit}
                disabled={savingCell}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
              >
                {savingCell ? 'Saving & Revalidating...' : 'Save & Revalidate'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Dynamic Unavailability & Backup Simulator Modal */}
      <Modal
        open={unavailOpen}
        onClose={() => setUnavailOpen(false)}
        title="Dynamic Unavailability & Backup Reassignment"
        subtitle="Detect coverage gaps when an employee becomes unavailable and evaluate eligible backups."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Affected Employee</label>
              <select
                value={unavailForm.employeeId}
                onChange={(e) => setUnavailForm((f) => ({ ...f, employeeId: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employeeCode} — {e.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Availability Type</label>
              <select
                value={unavailForm.markAvailabilityType}
                onChange={(e) => setUnavailForm((f) => ({ ...f, markAvailabilityType: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              >
                <option value="UNAVAILABLE">Unavailable</option>
                <option value="EMERGENCY_ABSENCE">Emergency Absence</option>
                <option value="APPROVED_LEAVE">Approved Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Start Date</label>
              <input
                type="date"
                value={unavailForm.startDate}
                onChange={(e) => setUnavailForm((f) => ({ ...f, startDate: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">End Date</label>
              <input
                type="date"
                value={unavailForm.endDate}
                onChange={(e) => setUnavailForm((f) => ({ ...f, endDate: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              onClick={analyzeUnavailability}
              disabled={analyzingImpact}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#101828] dark:bg-[#2563EB] text-white"
            >
              {analyzingImpact ? 'Evaluating Impact...' : 'Analyze Coverage Impact & Backups'}
            </button>
          </div>

          {unavailImpact && (
            <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-xs">
                <strong>{unavailImpact.employee.employeeCode}</strong> affects{' '}
                <strong>{unavailImpact.affectedShiftCount}</strong> working slot(s) across{' '}
                <strong>{unavailImpact.affectedBrands.join(', ') || 'No brands'}</strong>.
              </div>

              {(unavailImpact.slotEvaluations || []).map((slot) => (
                <div
                  key={slot.rosterAssignmentId}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">
                      {slot.date} · {slot.brand.name} ({slot.process.code})
                    </span>
                    {slot.brand.isSingleResource && <StatusBadge status="CRITICAL" label="Single-Resource Brand" />}
                  </div>
                  {slot.backupOptions.length === 0 ? (
                    <p className="text-xs text-[#DC2626]">
                      No eligible backup available — applying without manual intervention will log a critical gap.
                    </p>
                  ) : (
                    <select
                      value={selectedBackupsMap[slot.rosterAssignmentId] || ''}
                      onChange={(e) =>
                        setSelectedBackupsMap((m) => ({ ...m, [slot.rosterAssignmentId]: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="">-- Leave uncovered (flags gap) --</option>
                      {slot.backupOptions.map((opt) => (
                        <option key={opt.employeeId} value={opt.employeeId}>
                          {opt.employeeCode} ({opt.fullName}) — Score {opt.suitabilityScore}/100 · {opt.impactSummary}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={applyDynamicChanges}
                  disabled={analyzingImpact}
                  className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#16A34A] text-white hover:bg-emerald-700"
                >
                  Apply Reassignments, Save Version &amp; Revalidate
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Version History & Compare / Rollback Modal */}
      <Modal
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        title="Roster Version History & Rollback"
        subtitle="Compare snapshots before & after changes or restore a prior draft version."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
            <select
              value={compareV1}
              onChange={(e) => setCompareV1(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">From Version</option>
              {versionsData.versions.map((v) => (
                <option key={v.id} value={v.versionNumber}>v{v.versionNumber} — {v.label}</option>
              ))}
            </select>
            <select
              value={compareV2}
              onChange={(e) => setCompareV2(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">To Version</option>
              {versionsData.versions.map((v) => (
                <option key={v.id} value={v.versionNumber}>v{v.versionNumber} — {v.label}</option>
              ))}
            </select>
            <button
              onClick={handleCompareVersions}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              Compare
            </button>
          </div>

          {versionsData.comparison && (
            <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 dark:bg-blue-950/30 dark:border-blue-800 text-xs space-y-1">
              <p className="font-semibold">
                Diff v{versionsData.comparison.fromVersion} → v{versionsData.comparison.toVersion}:{' '}
                +{versionsData.comparison.addedCount} added / -{versionsData.comparison.removedCount} removed assignments
              </p>
            </div>
          )}

          <div className="space-y-2">
            {versionsData.versions.map((v) => (
              <div
                key={v.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold">
                    v{v.versionNumber} · {v.label}
                  </p>
                  <p className="text-xs text-[#64748B]">{v.changeSummary}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    By {v.createdBy?.fullName} on {new Date(v.createdAt).toLocaleString()}
                  </p>
                </div>
                {rosterDetail?.status !== 'PUBLISHED' && v.versionNumber !== rosterDetail?.currentVersionNumber && (
                  <button
                    onClick={() => handleRollback(v.versionNumber)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Rollback
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
