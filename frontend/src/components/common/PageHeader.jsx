import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export default function PageHeader({ title, description, breadcrumbs = [], actions = null }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
      <div>
        {breadcrumbs.length > 0 && (
          <nav className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400 mb-1.5">
            <Link to="/" className="hover:text-[#2563EB]">
              DataStraw Workforce
            </Link>
            {breadcrumbs.map((bc, idx) => (
              <span key={idx} className="flex items-center gap-1.5">
                <ChevronRight className="w-3.5 h-3.5" />
                {bc.to ? (
                  <Link to={bc.to} className="hover:text-[#2563EB]">
                    {bc.label}
                  </Link>
                ) : (
                  <span className="text-[#101828] dark:text-slate-200 font-medium">{bc.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-2xl font-bold text-[#101828] dark:text-white tracking-tight">{title}</h1>
        {description && (
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
