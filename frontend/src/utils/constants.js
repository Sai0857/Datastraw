export const WEEKDAYS = [
  { value: 0, short: 'Sun', label: 'Sunday' },
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
];

export const CALENDAR_RULE_LABELS = {
  OPERATE_365: '365-Day Operations',
  DAILY_EXCEPT_HOLIDAYS: 'Daily Except Holidays',
  SUNDAYS_AND_HOLIDAYS_OFF: 'Sundays & Holidays Off',
  CUSTOM_DAYS: 'Custom Operating Days',
  PROCESS_SPECIFIC: 'Process-Specific Calendar',
  SPECIAL_OVERRIDE: 'Special Date Override',
};

export const WEEKLY_OFF_PATTERNS = {
  SUNDAY_ONLY: 'Sunday Only',
  SATURDAY_SUNDAY: 'Sat & Sun Off',
  ROTATIONAL: 'Rotational Weekly Off',
  FRIDAY_SATURDAY: 'Fri & Sat Off',
  CUSTOM: 'Custom Off Pattern',
};

// Required Roster Color Legend (Section 15)
// Green: Working, Gray: Weekly off, Blue: Public holiday, Yellow: Planned leave,
// Red: Critical conflict, Purple: Comp-off, Orange: Coverage warning
export const ROSTER_CELL_STYLES = {
  WORKING: {
    bg: 'bg-emerald-100 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800',
    text: 'text-emerald-800 dark:text-emerald-300',
    dot: 'bg-[#16A34A]',
    label: 'Working',
  },
  WEEKLY_OFF: {
    bg: 'bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700',
    text: 'text-slate-600 dark:text-slate-300',
    dot: 'bg-[#64748B]',
    label: 'Weekly Off',
  },
  PUBLIC_HOLIDAY: {
    bg: 'bg-blue-100 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800',
    text: 'text-blue-800 dark:text-blue-300',
    dot: 'bg-[#2563EB]',
    label: 'Public Holiday',
  },
  PLANNED_LEAVE: {
    bg: 'bg-amber-100 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800',
    text: 'text-amber-800 dark:text-amber-300',
    dot: 'bg-amber-500',
    label: 'Planned Leave',
  },
  APPROVED_LEAVE: {
    bg: 'bg-yellow-100 dark:bg-yellow-950/60 border-yellow-300 dark:border-yellow-800',
    text: 'text-yellow-800 dark:text-yellow-300',
    dot: 'bg-yellow-500',
    label: 'Approved Leave',
  },
  COMP_OFF: {
    bg: 'bg-purple-100 dark:bg-purple-950/60 border-purple-300 dark:border-purple-800',
    text: 'text-purple-800 dark:text-purple-300',
    dot: 'bg-purple-600',
    label: 'Comp-Off',
  },
  UNAVAILABLE: {
    bg: 'bg-red-100 dark:bg-red-950/70 border-red-300 dark:border-red-800',
    text: 'text-red-800 dark:text-red-300',
    dot: 'bg-[#DC2626]',
    label: 'Unavailable / Critical',
  },
  CONFLICT: {
    bg: 'bg-red-100 dark:bg-red-950/80 border-red-400 dark:border-red-700',
    text: 'text-red-900 dark:text-red-200',
    dot: 'bg-[#DC2626]',
    label: 'Critical Conflict',
  },
  WARNING: {
    bg: 'bg-orange-100 dark:bg-orange-950/60 border-orange-300 dark:border-orange-800',
    text: 'text-orange-800 dark:text-orange-300',
    dot: 'bg-[#F59E0B]',
    label: 'Coverage Warning',
  },
};

export const ROLE_LABELS = {
  SUPER_ADMIN: 'Super Admin',
  OPERATIONS_MANAGER: 'Operations Manager',
  POD_LEAD: 'Pod Lead',
  TEAM_LEADER: 'Team Leader',
  EMPLOYEE: 'Employee',
};
