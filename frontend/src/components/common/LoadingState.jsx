import { Inbox } from 'lucide-react';

export function SkeletonGrid({ rows = 4, cols = 4 }) {
  return (
    <div className="space-y-4 animate-pulse">
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-${Math.min(cols, 4)} gap-4`}>
        {Array.from({ length: cols }).map((_, idx) => (
          <div
            key={idx}
            className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70"
          />
        ))}
      </div>
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-10 rounded-xl bg-slate-200/60 dark:bg-slate-800/60" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title = 'No records found', description = '', action = null }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 p-10 text-center flex flex-col items-center justify-center">
      <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#64748B] dark:text-slate-400 mb-3">
        <Icon className="w-7 h-7" />
      </div>
      <h4 className="text-base font-semibold text-[#101828] dark:text-white">{title}</h4>
      {description && (
        <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1 max-w-md">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
