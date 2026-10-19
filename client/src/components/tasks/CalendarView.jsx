import { useState } from 'react';
import { formatDate, isOverdue } from '../../lib/format.js';
import clsx from 'clsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function CalendarView({ tasks, onOpen }) {
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [mode, setMode] = useState('month');

  const withDue = tasks.filter((t) => t.dueDate);

  if (mode === 'week') {
    const start = new Date(today);
    start.setDate(today.getDate() - today.getDay());
    const days = [...Array(7)].map((_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
    return (
      <div>
        <CalendarToolbar mode={mode} setMode={setMode} cursor={cursor} setCursor={setCursor} month />
        <div className="overflow-x-auto pb-2"><div className="grid min-w-[640px] grid-cols-7 gap-2">
          {days.map((d) => {
            const key = d.toISOString().slice(0, 10);
            const dayTasks = withDue.filter((t) => t.dueDate.slice(0, 10) === key);
            return (
              <div key={key} className="min-h-40 rounded-lg border border-ink-200 p-2 dark:border-ink-800">
                <p className="mb-1 text-xs font-semibold text-ink-500">{WEEKDAYS[d.getDay()]} {d.getDate()}</p>
                {dayTasks.map((t) => <CalendarChip key={t.id} task={t} onOpen={onOpen} />)}
              </div>
            );
          })}
        </div></div>
      </div>
    );
  }

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  return (
    <div>
      <CalendarToolbar mode={mode} setMode={setMode} cursor={cursor} setCursor={setCursor} />
      <div className="overflow-x-auto pb-2"><div className="grid min-w-[640px] grid-cols-7 gap-px overflow-hidden rounded-xl border border-ink-200 bg-ink-200 dark:border-ink-800 dark:bg-ink-800">
        {WEEKDAYS.map((w) => <div key={w} className="bg-ink-50 px-2 py-1 text-center text-xs font-semibold text-ink-500 dark:bg-ink-900">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} className="min-h-24 bg-white dark:bg-ink-900" />;
          const key = d.toISOString().slice(0, 10);
          const dayTasks = withDue.filter((t) => t.dueDate.slice(0, 10) === key);
          const isToday = key === today.toISOString().slice(0, 10);
          return (
            <div key={key} className="min-h-24 bg-white p-1.5 dark:bg-ink-900">
              <p className={clsx('mb-1 text-xs', isToday ? 'font-bold text-brand-600' : 'text-ink-400')}>{d.getDate()}</p>
              {dayTasks.map((t) => <CalendarChip key={t.id} task={t} onOpen={onOpen} />)}
            </div>
          );
        })}
      </div></div>
    </div>
  );
}

function CalendarToolbar({ cursor, setCursor, mode, setMode, month }) {
  const label = month
    ? cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return (
    <div className="mb-3 flex items-center gap-2">
      <button aria-label="Previous" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="rounded border border-ink-300 px-2 py-1 dark:border-ink-700">‹</button>
      <span className="min-w-40 text-center text-sm font-semibold capitalize">{label}</span>
      <button aria-label="Next" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="rounded border border-ink-300 px-2 py-1 dark:border-ink-700">›</button>
      <div className="ml-auto flex gap-1">
        <button onClick={() => setMode('month')} className={clsx('rounded px-2 py-1 text-sm', mode === 'month' ? 'bg-brand-600 text-white' : 'border border-ink-300 dark:border-ink-700')}>Month</button>
        <button onClick={() => setMode('week')} className={clsx('rounded px-2 py-1 text-sm', mode === 'week' ? 'bg-brand-600 text-white' : 'border border-ink-300 dark:border-ink-700')}>Week</button>
      </div>
    </div>
  );
}

function CalendarChip({ task, onOpen }) {
  return (
    <button
      onClick={() => onOpen(task.id)}
      className={clsx('mb-1 block w-full truncate rounded px-1.5 py-0.5 text-left text-xs', isOverdue(task.dueDate, task.status) ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300' : task.status === 'DONE' ? 'bg-emerald-100 text-emerald-700 line-through' : 'bg-brand-100 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300')}
    >
      {task.identifier} {task.title}
    </button>
  );
}
