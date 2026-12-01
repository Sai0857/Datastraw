import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { governanceService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function AuditLogsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await governanceService.listAuditLogs({
        limit: 100,
        ...(search ? { search } : {}),
        ...(entityType ? { entityType } : {}),
      });
      setLogs(res.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [search, entityType]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security & Compliance Audit Logs"
        description="Immutable activity history tracking authentication, employee edits, assignments, roster mutations, and approvals."
        breadcrumbs={[{ label: 'Audit Logs' }]}
      />

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, entity, or actor email..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
          />
        </div>
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Entities</option>
          {['User', 'Employee', 'Brand', 'EmployeeAssignment', 'LeaveRequest', 'Roster', 'RosterConflict'].map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <SkeletonGrid rows={6} cols={3} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Timestamp</th>
                <th className="py-3 px-4 font-semibold">Actor</th>
                <th className="py-3 px-4 font-semibold">Action</th>
                <th className="py-3 px-4 font-semibold">Entity</th>
                <th className="py-3 px-4 font-semibold">Payload Snapshot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((log) => (
                <tr key={log.id} className="align-top">
                  <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold">{log.actorEmail || 'System'}</p>
                    <p className="text-[10px] text-[#64748B]">{log.actorRole || '-'}</p>
                  </td>
                  <td className="py-2.5 px-4"><StatusBadge status="ACTIVE" label={log.action} /></td>
                  <td className="py-2.5 px-4 font-medium">{log.entityType}</td>
                  <td className="py-2.5 px-4 font-mono text-[10px] max-w-md overflow-x-auto text-[#64748B]">
                    {JSON.stringify(log.afterValue || log.beforeValue || {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
