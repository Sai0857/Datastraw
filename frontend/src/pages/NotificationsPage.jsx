import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Mail } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { governanceService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { EmptyState, SkeletonGrid } from '../components/common/LoadingState';

export default function NotificationsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await governanceService.listNotifications({ unreadOnly });
      setNotifications(res.data?.notifications || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [unreadOnly]);

  const markRead = async (id) => {
    try {
      await governanceService.markRead(id);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const markAll = async () => {
    try {
      await governanceService.markAllRead();
      toast.success('All notifications marked as read');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications Center"
        description="Real-time alerts for leave decisions, roster publications, availability changes, and coverage conflicts."
        breadcrumbs={[{ label: 'Notifications' }]}
        actions={
          <>
            <button
              onClick={() => setUnreadOnly((u) => !u)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl border ${
                unreadOnly ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              {unreadOnly ? 'Showing Unread Only' : 'Show Unread Only'}
            </button>
            <button
              onClick={markAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#101828] dark:bg-[#2563EB] text-white"
            >
              <CheckCheck className="w-4 h-4" /> Mark All Read
            </button>
          </>
        }
      />

      {loading ? (
        <SkeletonGrid rows={4} cols={2} />
      ) : notifications.length === 0 ? (
        <EmptyState icon={Bell} title="You are all caught up" description="No notifications match the current filter." />
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.isRead
                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-80'
                  : 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge status={n.type} />
                  <span className="text-sm font-bold">{n.title}</span>
                  {n.emailSent && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#16A34A]">
                      <Mail className="w-3 h-3" /> Emailed
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                <p className="text-[11px] text-[#64748B]">{new Date(n.createdAt).toLocaleString()}</p>
              </div>
              {!n.isRead && (
                <button
                  onClick={() => markRead(n.id)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
