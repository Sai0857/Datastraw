import { motion } from 'framer-motion';

const ACCENTS = {
  blue: 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/50 dark:text-blue-400',
  cyan: 'bg-cyan-50 text-[#06B6D4] dark:bg-cyan-950/50 dark:text-cyan-400',
  green: 'bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/50 dark:text-emerald-400',
  amber: 'bg-amber-50 text-[#F59E0B] dark:bg-amber-950/50 dark:text-amber-400',
  red: 'bg-red-50 text-[#DC2626] dark:bg-red-950/50 dark:text-red-400',
  navy: 'bg-slate-100 text-[#101828] dark:bg-slate-800 dark:text-slate-200',
};

export default function KpiCard({ title, value, subtitle, icon: Icon, accent = 'blue', onClick = null }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClick}
      className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-card p-4 transition-all ${
        onClick ? 'cursor-pointer hover:border-[#2563EB]/40 hover:shadow-elevated' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-[#64748B] dark:text-slate-400 truncate">
            {title}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#101828] dark:text-white tracking-tight">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400 truncate">{subtitle}</p>
          )}
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-xl shrink-0 ${ACCENTS[accent] || ACCENTS.blue}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </motion.div>
  );
}
