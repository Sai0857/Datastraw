import { useEffect, useState } from 'react';
import { CheckCircle2, Send, ThumbsDown, ShieldCheck, MessageSquarePlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { rosterService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function ApprovalCenterPage() {
  const { hasRole } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ rosters: [], history: [] });
  const [actionModal, setActionModal] = useState(null);
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const res = await rosterService.listApprovals();
      setData(res.data || { rosters: [], history: [] });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, []);

  const triggerAction = async () => {
    if (!actionModal) return;
    setSubmitting(true);
    try {
      const res = await rosterService.processApprovalAction(actionModal.roster.id, {
        action: actionModal.action,
        comments,
      });
      toast.success(res.message);
      setActionModal(null);
      setComments('');
      loadApprovals();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div>
        <PageHeader title="Roster Approval Center" description="Loading roster workflow states..." />
        <SkeletonGrid rows={5} cols={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Center"
        description="Multi-stage governance from Draft -> Pod Lead Review -> Operations Manager Approval -> Publication"
        breadcrumbs={[{ label: 'Approval Center' }]}
      />

      {/* Roster Queue */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-[#64748B]">
          Active Roster Workflow Queue
        </h3>
        {data.rosters.map((r) => (
          <div
            key={r.id}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-bold text-[#101828] dark:text-white">{r.title}</h4>
                <StatusBadge status={r.status} />
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">
                  v{r.currentVersionNumber}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
                <span>Coverage: <strong>{r.coveragePercent}%</strong></span>
                <span>Open Conflicts: <strong>{r.conflictCount}</strong></span>
                <span>
                  Hard Gate:{' '}
                  <strong className={r.hardConstraintPassed ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                    {r.hardConstraintPassed ? 'PASS' : 'BLOCKED'}
                  </strong>
                </span>
                {r.pod && <span>Pod: <strong>{r.pod.name}</strong></span>}
              </div>
              {r.summaryNotes && <p className="text-xs text-slate-500">{r.summaryNotes}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {['DRAFT', 'REVISED', 'REJECTED'].includes(r.status) &&
                hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD') && (
                  <button
                    onClick={() => setActionModal({ roster: r, action: 'SUBMIT', label: 'Submit for Pod Review' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#2563EB] text-white"
                  >
                    <Send className="w-3.5 h-3.5" /> Submit
                  </button>
                )}

              {r.status === 'PENDING_POD_LEAD_REVIEW' &&
                hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD') && (
                  <button
                    onClick={() => setActionModal({ roster: r, action: 'POD_APPROVE', label: 'Complete Pod Lead Sign-Off' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#06B6D4] text-white"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Pod Sign-Off
                  </button>
                )}

              {hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD', 'TEAM_LEADER') &&
                ['PENDING_POD_LEAD_REVIEW', 'PENDING_OPS_MANAGER_APPROVAL'].includes(r.status) && (
                  <button
                    onClick={() => setActionModal({ roster: r, action: 'RECOMMEND_CHANGES', label: 'Recommend Changes' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-amber-300 bg-amber-50 text-amber-800"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" /> Recommend Changes
                  </button>
                )}

              {hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER') &&
                ['DRAFT', 'PENDING_POD_LEAD_REVIEW', 'PENDING_OPS_MANAGER_APPROVAL', 'REVISED'].includes(r.status) && (
                  <>
                    <button
                      onClick={() => setActionModal({ roster: r, action: 'APPROVE', label: 'Approve Roster' })}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#16A34A] text-white"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => setActionModal({ roster: r, action: 'REJECT', label: 'Reject Roster' })}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#DC2626] text-white"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" /> Reject
                    </button>
                  </>
                )}

              {r.status === 'APPROVED' && hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER') && (
                <button
                  onClick={() => setActionModal({ roster: r, action: 'PUBLISH', label: 'Publish Roster & Notify Team' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#172554] text-white"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Publish Roster
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Approval Audit History */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
        <h3 className="text-base font-semibold mb-4">Approval Decision History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Roster</th>
                <th className="py-2.5 px-3 font-semibold">Version</th>
                <th className="py-2.5 px-3 font-semibold">Stage</th>
                <th className="py-2.5 px-3 font-semibold">Action</th>
                <th className="py-2.5 px-3 font-semibold">Actor</th>
                <th className="py-2.5 px-3 font-semibold">Comments</th>
                <th className="py-2.5 px-3 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.history.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 px-3 font-medium">{h.roster?.title}</td>
                  <td className="py-2.5 px-3 font-mono">v{h.versionNumber}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={h.stage} /></td>
                  <td className="py-2.5 px-3 font-semibold">{h.action}</td>
                  <td className="py-2.5 px-3">{h.actor?.fullName} ({h.actor?.role})</td>
                  <td className="py-2.5 px-3 text-[#64748B]">{h.comments || '-'}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">{new Date(h.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={actionModal?.label || 'Roster Workflow Action'}
        subtitle={actionModal?.roster?.title}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Add review comments or approval note..."
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setActionModal(null)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button
              onClick={triggerAction}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white"
            >
              {submitting ? 'Submitting...' : 'Confirm'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
