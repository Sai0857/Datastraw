import { useEffect, useState } from 'react';
import { CalendarPlus, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { calendarService, employeeService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import { WEEKDAYS } from '../utils/constants';
import PageHeader from '../components/common/PageHeader';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

const AVAIL_BADGE = {
  AVAILABLE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  WEEKLY_OFF: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  PUBLIC_HOLIDAY: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  APPROVED_LEAVE: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300',
  PLANNED_LEAVE: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  COMP_OFF: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300',
  UNAVAILABLE: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  EMERGENCY_ABSENCE: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  RESTRICTED: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
};

export default function AvailabilityPage() {
  const { user, hasRole } = useAuth();
  const { year, month, monthLabel } = useMonth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [entryModal, setEntryModal] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [prefOpen, setPrefOpen] = useState(false);

  const [entryForm, setEntryForm] = useState({ availabilityType: 'AVAILABLE', reason: '' });
  const [bulkForm, setBulkForm] = useState({
    employeeId: '',
    startDate: `${year}-${String(month).padStart(2, '0')}-05`,
    endDate: `${year}-${String(month).padStart(2, '0')}-06`,
    availabilityType: 'UNAVAILABLE',
    reason: '',
  });
  const [prefForm, setPrefForm] = useState({
    preferredShiftId: '',
    preferredOffDays: [0],
    maxShiftsPerWeek: 6,
    maxBrandsSimultaneous: 2,
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [availRes, empRes, shiftRes] = await Promise.all([
        calendarService.getAvailability({ year, month }),
        hasRole('EMPLOYEE') ? Promise.resolve({ data: [] }) : employeeService.list({ limit: 100 }),
        organizationService.listShifts(),
      ]);
      setData(availRes.data);
      setEmployees(empRes.data || []);
      setShifts(shiftRes.data || []);
      if (shiftRes.data?.[0]) {
        setPrefForm((p) => ({ ...p, preferredShiftId: p.preferredShiftId || shiftRes.data[0].id }));
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [year, month]);

  const saveEntry = async () => {
    if (!entryModal) return;
    try {
      const res = await calendarService.upsertAvailability({
        employeeId: entryModal.employeeId,
        date: entryModal.date,
        availabilityType: entryForm.availabilityType,
        reason: entryForm.reason,
      });
      if (res.data?.impact?.impactWarning) {
        toast.warning(res.data.impact.message);
      } else {
        toast.success('Availability updated');
      }
      setEntryModal(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const saveBulk = async (e) => {
    e.preventDefault();
    try {
      const res = await calendarService.bulkAvailability({
        ...bulkForm,
        employeeId: bulkForm.employeeId || user?.employeeId,
      });
      toast.success(`Updated ${res.data.count} day(s)`);
      setBulkOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const savePreferences = async (e) => {
    e.preventDefault();
    try {
      await calendarService.updatePreferences({
        ...prefForm,
        maxShiftsPerWeek: Number(prefForm.maxShiftsPerWeek),
        maxBrandsSimultaneous: Number(prefForm.maxBrandsSimultaneous),
      });
      toast.success('Scheduling preferences saved');
      setPrefOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading && !data) return <SkeletonGrid rows={6} cols={4} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employee Availability Calendar"
        description={`Personal employee calendars, availability submissions, and shift/weekly-off preferences for ${monthLabel}`}
        breadcrumbs={[{ label: 'Employee Availability' }]}
        actions={
          <>
            {user?.employeeId && (
              <button
                onClick={() => setPrefOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <SlidersHorizontal className="w-4 h-4" /> My Preferences
              </button>
            )}
            <button
              onClick={() => {
                setBulkForm((f) => ({
                  ...f,
                  employeeId: user?.employeeId || employees[0]?.id || '',
                  startDate: `${year}-${String(month).padStart(2, '0')}-05`,
                  endDate: `${year}-${String(month).padStart(2, '0')}-06`,
                }));
                setBulkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#2563EB] text-white"
            >
              <CalendarPlus className="w-4 h-4" /> Submit Availability
            </button>
          </>
        }
      />

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-3 text-left font-semibold sticky left-0 bg-[#F8FAFC] dark:bg-slate-900 min-w-[200px]">
                Employee ({data?.employees?.length || 0})
              </th>
              {(data?.dates || []).map((d) => (
                <th key={d} className="py-2 px-1 text-center font-mono min-w-[38px]">
                  {d.slice(-2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.employees || []).map((emp) => (
              <tr key={emp.employeeId}>
                <td className="py-2 px-3 sticky left-0 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 font-medium">
                  {emp.employeeCode} · {emp.fullName}
                </td>
                {emp.days.map((day) => {
                  const code =
                    day.status === 'AVAILABLE'
                      ? 'AV'
                      : day.status === 'WEEKLY_OFF'
                      ? 'WO'
                      : day.status === 'PUBLIC_HOLIDAY'
                      ? 'PH'
                      : day.status === 'APPROVED_LEAVE'
                      ? 'AL'
                      : day.status === 'PLANNED_LEAVE'
                      ? 'PL'
                      : day.status === 'COMP_OFF'
                      ? 'CO'
                      : day.status === 'RESTRICTED'
                      ? 'RS'
                      : 'UN';
                  return (
                    <td key={day.date} className="p-0.5 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setEntryModal({ employeeId: emp.employeeId, employeeCode: emp.employeeCode, date: day.date });
                          setEntryForm({ availabilityType: day.status === 'PUBLIC_HOLIDAY' ? 'AVAILABLE' : day.status, reason: day.reason || '' });
                        }}
                        title={`${emp.employeeCode} (${day.date}): ${day.status} — ${day.reason}`}
                        className={`w-8 h-7 rounded text-[10px] font-bold ${AVAIL_BADGE[day.status] || AVAIL_BADGE.AVAILABLE}`}
                      >
                        {code}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Single Day Entry Modal */}
      <Modal
        open={Boolean(entryModal)}
        onClose={() => setEntryModal(null)}
        title={`Update Availability — ${entryModal?.employeeCode} (${entryModal?.date})`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <select
            value={entryForm.availabilityType}
            onChange={(e) => setEntryForm((f) => ({ ...f, availabilityType: e.target.value }))}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
          >
            {['AVAILABLE', 'UNAVAILABLE', 'PLANNED_LEAVE', 'COMP_OFF', 'WEEKLY_OFF', 'EMERGENCY_ABSENCE', 'RESTRICTED'].map(
              (t) => (
                <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
              )
            )}
          </select>
          <input
            type="text"
            value={entryForm.reason}
            onChange={(e) => setEntryForm((f) => ({ ...f, reason: e.target.value }))}
            placeholder="Reason or shift note..."
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setEntryModal(null)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">Cancel</button>
            <button onClick={saveEntry} className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save</button>
          </div>
        </div>
      </Modal>

      {/* Bulk Availability Modal */}
      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Submit Availability Window" maxWidth="max-w-md">
        <form onSubmit={saveBulk} className="space-y-3">
          {!hasRole('EMPLOYEE') && (
            <select
              value={bulkForm.employeeId}
              onChange={(e) => setBulkForm((f) => ({ ...f, employeeId: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-2 gap-3">
            <input type="date" value={bulkForm.startDate} onChange={(e) => setBulkForm((f) => ({ ...f, startDate: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            <input type="date" value={bulkForm.endDate} onChange={(e) => setBulkForm((f) => ({ ...f, endDate: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          </div>
          <select value={bulkForm.availabilityType} onChange={(e) => setBulkForm((f) => ({ ...f, availabilityType: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
            {['AVAILABLE', 'UNAVAILABLE', 'PLANNED_LEAVE', 'COMP_OFF', 'RESTRICTED'].map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <input type="text" value={bulkForm.reason} onChange={(e) => setBulkForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Reason" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <button type="submit" className="w-full py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Submit Availability</button>
        </form>
      </Modal>

      {/* Preferences Modal */}
      <Modal open={prefOpen} onClose={() => setPrefOpen(false)} title="My Scheduling Preferences" maxWidth="max-w-md">
        <form onSubmit={savePreferences} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Preferred Shift</label>
            <select value={prefForm.preferredShiftId} onChange={(e) => setPrefForm((f) => ({ ...f, preferredShiftId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.startTime}-{s.endTime})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Preferred Weekly Off Days</label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((wd) => {
                const active = prefForm.preferredOffDays.includes(wd.value);
                return (
                  <button
                    type="button"
                    key={wd.value}
                    onClick={() =>
                      setPrefForm((f) => ({
                        ...f,
                        preferredOffDays: active ? f.preferredOffDays.filter((d) => d !== wd.value) : [...f.preferredOffDays, wd.value],
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      active ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {wd.short}
                  </button>
                );
              })}
            </div>
          </div>
          <button type="submit" className="w-full py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save Preferences</button>
        </form>
      </Modal>
    </div>
  );
}
