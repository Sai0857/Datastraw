import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Download, Printer } from 'lucide-react';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { organizationService, reportService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import { EmptyState, SkeletonGrid } from '../components/common/LoadingState';

const REPORT_OPTIONS = [
  { id: 'monthly-company-roster', label: 'Monthly Company Roster' },
  { id: 'employee-roster', label: 'Employee-Wise Roster' },
  { id: 'pod-roster', label: 'Pod-Wise Roster' },
  { id: 'brand-coverage', label: 'Brand Coverage Report' },
  { id: 'process-staffing', label: 'Process Staffing Report' },
  { id: 'leave-report', label: 'Leave Management Report' },
  { id: 'weekly-off-report', label: 'Weekly-Off Fairness Report' },
  { id: 'conflict-report', label: 'Conflict Report' },
  { id: 'workload-report', label: 'Workload Report' },
  { id: 'roster-change-history', label: 'Roster Change History' },
  { id: 'approval-report', label: 'Approval Audit Report' },
];

export default function ReportsPage() {
  const { year, month, monthLabel } = useMonth();
  const toast = useToast();

  const [reportType, setReportType] = useState('brand-coverage');
  const [podId, setPodId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [pods, setPods] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataset, setDataset] = useState({ title: '', columns: [], rows: [] });

  useEffect(() => {
    Promise.all([organizationService.listPods(), organizationService.listBrands({ limit: 50 })])
      .then(([p, b]) => {
        setPods(p.data || []);
        setBrands(b.data || []);
      })
      .catch(() => {});
  }, []);

  const loadPreview = async () => {
    setLoading(true);
    try {
      const res = await reportService.fetchJson({
        type: reportType,
        year,
        month,
        ...(podId ? { podId } : {}),
        ...(brandId ? { brandId } : {}),
      });
      setDataset(res.data || { title: '', columns: [], rows: [] });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview();
  }, [reportType, year, month, podId, brandId]);

  const exportFile = async (format) => {
    try {
      await reportService.downloadBlob(
        {
          type: reportType,
          year,
          month,
          format,
          ...(podId ? { podId } : {}),
          ...(brandId ? { brandId } : {}),
        },
        `datastraw-${reportType}-${year}-${month}.${format}`
      );
      toast.success(`Exported ${format.toUpperCase()} report`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Exports"
        description={`Generate printable operational reports and download CSV, Excel (.xlsx), or PDF files for ${monthLabel}`}
        breadcrumbs={[{ label: 'Reports and Analytics' }]}
        actions={
          <div className="flex flex-wrap gap-2 no-print">
            <button
              onClick={() => exportFile('csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              onClick={() => exportFile('xlsx')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#16A34A] text-white"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
            </button>
            <button
              onClick={() => exportFile('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#DC2626] text-white"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#101828] text-white"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        }
      />

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <select
          value={reportType}
          onChange={(e) => setReportType(e.target.value)}
          className="px-3 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          {REPORT_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>{opt.label}</option>
          ))}
        </select>
        <select
          value={podId}
          onChange={(e) => setPodId(e.target.value)}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Operational Pods</option>
          {pods.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          value={brandId}
          onChange={(e) => setBrandId(e.target.value)}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold">{dataset.title}</h3>
            <p className="text-xs text-[#64748B]">Period: {monthLabel} · Total Records: {dataset.rows.length}</p>
          </div>
        </div>

        {loading ? (
          <SkeletonGrid rows={5} cols={3} />
        ) : dataset.rows.length === 0 ? (
          <EmptyState title="No report records for selected filters" />
        ) : (
          <div className="overflow-x-auto max-h-[550px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                <tr>
                  {dataset.columns.map((col) => (
                    <th key={col} className="py-2.5 px-3 font-semibold whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dataset.rows.slice(0, 300).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    {dataset.columns.map((col) => (
                      <td key={col} className="py-2 px-3 whitespace-nowrap">{String(row[col] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
