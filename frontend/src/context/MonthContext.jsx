import { createContext, useContext, useState } from 'react';

const MonthContext = createContext(null);

export function MonthProvider({ children }) {
  const [period, setPeriod] = useState({ year: 2026, month: 12 });

  const setMonthYear = (year, month) => setPeriod({ year: Number(year), month: Number(month) });

  const stepMonth = (delta) => {
    setPeriod((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      return { year: y, month: m };
    });
  };

  const monthLabel = new Date(Date.UTC(period.year, period.month - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return (
    <MonthContext.Provider value={{ ...period, monthLabel, setMonthYear, stepMonth }}>
      {children}
    </MonthContext.Provider>
  );
}

export function useMonth() {
  const ctx = useContext(MonthContext);
  if (!ctx) throw new Error('useMonth must be used inside MonthProvider');
  return ctx;
}
