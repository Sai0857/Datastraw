import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { calendarService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function HolidaysPage() {
  const { hasRole } = useAuth();
  const { year } = useMonth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [holidays, setHolidays] = useState([]);
  const [brands, setBrands] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    date: `${year}-12-25`,
    holidayType: 'PUBLIC',
    brandId: '',
    isMandatoryOff: false,
    overrideWorking: false,
    description: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [hRes, bRes] = await Promise.all([
        calendarService.listHolidays(),
        organizationService.listBrands({ limit: 50 }),
      ]);
      setHolidays(hRes.data || []);
      setBrands(bRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await calendarService.createHoliday({
        ...form,
        brandId: form.holidayType === 'CLIENT_SPECIFIC' ? form.brandId || null : null,
      });
      toast.success('Holiday created');
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDelete = async (id) => {
    try {
      await calendarService.deleteHoliday(id);
      toast.success('Holiday deleted');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Holiday Calendar"
        description="Manage public, regional, company, and client-specific holidays across operating calendars."
        breadcrumbs={[{ label: 'Holiday Calendar' }]}
        actions={
          canEdit && (
            <button
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white"
            >
              <Plus className="w-4 h-4" /> Add Holiday
            </button>
          )
        }
      />

      {loading ? (
        <SkeletonGrid rows={5} cols={3} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-4 font-semibold">Holiday Name</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Brand Scope</th>
                <th className="py-3 px-4 font-semibold">Mandatory Off</th>
                <th className="py-3 px-4 font-semibold">Description</th>
                {canEdit && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {holidays.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 px-4 font-mono font-bold">{h.date.slice(0, 10)}</td>
                  <td className="py-2.5 px-4 font-semibold">{h.name}</td>
                  <td className="py-2.5 px-4"><StatusBadge status={h.holidayType} /></td>
                  <td className="py-2.5 px-4">{h.brand?.name || 'All Non-365 Brands'}</td>
                  <td className="py-2.5 px-4">{h.isMandatoryOff ? 'Yes (Hard Off)' : 'Per Brand Calendar'}</td>
                  <td className="py-2.5 px-4 text-[#64748B]">{h.description || '-'}</td>
                  {canEdit && (
                    <td className="py-2.5 px-4 text-right">
                      <button onClick={() => handleDelete(h.id)} className="p-1.5 rounded-lg border border-red-200 text-[#DC2626]">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Holiday">
        <form onSubmit={handleSave} className="space-y-4">
          <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Holiday Name" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <div className="grid grid-cols-2 gap-3">
            <input required type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            <select value={form.holidayType} onChange={(e) => setForm((f) => ({ ...f, holidayType: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
              {['PUBLIC', 'REGIONAL', 'CLIENT_SPECIFIC', 'COMPANY'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          {form.holidayType === 'CLIENT_SPECIFIC' && (
            <select value={form.brandId} onChange={(e) => setForm((f) => ({ ...f, brandId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
              <option value="">Select Brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={form.isMandatoryOff} onChange={(e) => setForm((f) => ({ ...f, isMandatoryOff: e.target.checked }))} />
            Mandatory Off (Applies even to 365-day operations)
          </label>
          <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Description" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <button type="submit" className="w-full py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Create Holiday</button>
        </form>
      </Modal>
    </div>
  );
}
