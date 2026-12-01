import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Users, Briefcase } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function PodsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [pods, setPods] = useState([]);
  const [selectedPod, setSelectedPod] = useState(null);

  useEffect(() => {
    organizationService
      .listPods()
      .then((res) => {
        const list = res.data || [];
        setPods(list);
        if (list[0]) {
          organizationService.getPod(list[0].id).then((d) => setSelectedPod(d.data)).catch(() => {});
        }
      })
      .catch((err) => toast.error(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const selectPod = async (podId) => {
    try {
      const res = await organizationService.getPod(podId);
      setSelectedPod(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading) return <SkeletonGrid rows={4} cols={4} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operational Pods"
        description="Pod-wise team directories, assigned brands, active workload, and readiness analytics."
        breadcrumbs={[{ label: 'Operational Pods' }]}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {pods.map((pod) => (
          <button
            key={pod.id}
            onClick={() => selectPod(pod.id)}
            className={`text-left rounded-2xl bg-white dark:bg-slate-900 border p-5 shadow-card transition ${
              selectedPod?.id === pod.id
                ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                : 'border-slate-200 dark:border-slate-800 hover:border-[#2563EB]/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-[#2563EB]">{pod.code}</span>
              <StatusBadge status={pod.status} />
            </div>
            <h3 className="text-base font-bold mt-1">{pod.name}</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Lead: {pod.podLead ? pod.podLead.fullName : 'Unassigned'}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-base font-bold">{pod.employeeCount}</p>
                <p className="text-[10px] text-[#64748B]">Members</p>
              </div>
              <div>
                <p className="text-base font-bold">{pod.brandCount}</p>
                <p className="text-[10px] text-[#64748B]">Brands</p>
              </div>
              <div>
                <p className="text-base font-bold">{pod.avgWorkloadPercent}%</p>
                <p className="text-[10px] text-[#64748B]">Avg Load</p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {selectedPod && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold flex items-center gap-2">
                <Users className="w-4 h-4 text-[#2563EB]" /> {selectedPod.name} Directory ({selectedPod.employees?.length || 0})
              </h3>
              <span className="text-xs font-semibold text-[#16A34A]">
                Readiness {selectedPod.stats?.readinessRatio ?? 100}%
              </span>
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {selectedPod.employees?.map((e) => (
                <Link
                  key={e.id}
                  to={`/employees/${e.id}`}
                  className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 flex items-center justify-between text-xs hover:bg-blue-50/50 dark:hover:bg-slate-800"
                >
                  <div>
                    <p className="font-semibold">{e.employeeCode} · {e.fullName}</p>
                    <p className="text-[#64748B]">{e.designation}</p>
                  </div>
                  <StatusBadge status={e.availabilityStatus} />
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-3">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#06B6D4]" /> Assigned Brands ({selectedPod.brands?.length || 0})
            </h3>
            <div className="space-y-2.5">
              {selectedPod.brands?.map((b) => (
                <Link
                  key={b.id}
                  to={`/brands/${b.id}`}
                  className="block p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 hover:bg-blue-50/50 dark:hover:bg-slate-800 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{b.brandCode} · {b.name}</span>
                    <StatusBadge status={b.priority} />
                  </div>
                  <p className="text-[#64748B] mt-1">
                    Processes: {b.brandProcesses?.map((bp) => bp.process?.code).join(', ')}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
