import { useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCorners, useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import TaskCard from '../tasks/TaskCard.jsx';
import Button from '../ui/Button.jsx';
import { useToast } from '../ui/Toaster.jsx';
import { useTaskUI } from '../../features/tasks/TaskUI.jsx';
import { TASK_STATUSES } from '../../lib/constants.js';

function SortableTask({ task, onClick }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <TaskCard
      task={task}
      onClick={onClick}
      setNodeRef={setNodeRef}
      draggableProps={{ ...attributes }}
      listeners={listeners}
      isDragging={isDragging}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    />
  );
}

export default function KanbanBoard({ project, tasks, members }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { openTask, openQuickCreate } = useTaskUI();
  const [activeId, setActiveId] = useState(null);
  const [filters, setFilters] = useState({ assigneeId: '', priority: '', labelId: '', search: '' });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const labels = useMemo(() => {
    const map = new Map();
    for (const t of tasks) for (const l of t.labels || []) map.set(l.label.id, l.label);
    return [...map.values()];
  }, [tasks]);

  const filtered = tasks.filter((t) => {
    if (filters.assigneeId === 'unassigned' && t.assigneeId) return false;
    if (filters.assigneeId && filters.assigneeId !== 'unassigned' && t.assigneeId !== filters.assigneeId) return false;
    if (filters.priority && t.priority !== filters.priority) return false;
    if (filters.labelId && !(t.labels || []).some((l) => l.label.id === filters.labelId)) return false;
    if (filters.search && !`${t.title} ${t.identifier}`.toLowerCase().includes(filters.search.toLowerCase())) return false;
    return true;
  });

  const columns = TASK_STATUSES.map((s) => ({
    ...s,
    tasks: filtered.filter((t) => t.status === s.value).sort((a, b) => a.position - b.position),
  }));

  const reorder = useMutation({
    mutationFn: ({ id, status, beforeId, afterId }) => api.post(`/tasks/${id}/reorder`, { status, beforeId, afterId }),
    onError: (e) => { toast(e.message, 'error'); qc.invalidateQueries({ queryKey: ['tasks', project.id] }); },
  });

  const handleDragEnd = ({ active, over }) => {
    setActiveId(null);
    if (!over) return;
    const activeTask = filtered.find((t) => t.id === active.id);
    if (!activeTask) return;

    let targetStatus = activeTask.status;
    let overTask = null;
    const overColumn = columns.find((c) => c.value === over.id);
    if (overColumn) {
      targetStatus = overColumn.value;
    } else {
      overTask = filtered.find((t) => t.id === over.id);
      if (overTask) targetStatus = overTask.status;
    }

    const targetCol = columns.find((c) => c.value === targetStatus);
    let list = targetCol.tasks.filter((t) => t.id !== activeTask.id);
    let beforeId = null, afterId = null;
    if (overTask && overTask.id !== activeTask.id) {
      const idx = list.findIndex((t) => t.id === overTask.id);
      afterId = list[idx]?.id || null;
      beforeId = list[idx - 1]?.id || null;
    } else if (list.length) {
      afterId = list[list.length - 1].id;
    }

    // optimistic update
    qc.setQueryData(['tasks', project.id], (old) => {
      if (!old) return old;
      return {
        ...old,
        tasks: old.tasks.map((t) => (t.id === activeTask.id ? { ...t, status: targetStatus } : t)),
      };
    });
    reorder.mutate({ id: activeTask.id, status: targetStatus, beforeId, afterId });
  };

  const activeTask = filtered.find((t) => t.id === activeId);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          aria-label="Filter board"
          placeholder="Filter tasks…"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          className="h-9 min-w-0 flex-1 rounded-xl border border-ink-200 bg-white px-3 text-sm dark:border-ink-700 dark:bg-ink-800 sm:flex-none"
        />
        <select aria-label="Filter by assignee" value={filters.assigneeId} onChange={(e) => setFilters({ ...filters, assigneeId: e.target.value })} className="h-9 min-w-0 flex-1 rounded-xl border border-ink-200 bg-white px-3 text-sm dark:border-ink-700 dark:bg-ink-800 sm:flex-none">
          <option value="">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
        </select>
        <select aria-label="Filter by priority" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} className="h-9 min-w-0 flex-1 rounded-xl border border-ink-200 bg-white px-3 text-sm dark:border-ink-700 dark:bg-ink-800 sm:flex-none">
          <option value="">All priorities</option>
          {['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select aria-label="Filter by label" value={filters.labelId} onChange={(e) => setFilters({ ...filters, labelId: e.target.value })} className="h-9 min-w-0 flex-1 rounded-xl border border-ink-200 bg-white px-3 text-sm dark:border-ink-700 dark:bg-ink-800 sm:flex-none">
          <option value="">All labels</option>
          {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={({ active }) => setActiveId(active.id)} onDragEnd={handleDragEnd}>
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-4">
          {columns.map((col) => (
            <Column key={col.value} column={col} project={project} onAdd={() => openQuickCreate(project.id, { status: col.value })} onOpen={openTask} />
          ))}
        </div>
        <DragOverlay>{activeTask ? <div className="w-64"><TaskCard task={activeTask} /></div> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}

function Column({ column, project, onAdd, onOpen }) {
  const { setNodeRef } = useDroppableColumn(column.value);
  const dots = { BACKLOG: 'bg-ink-300', TODO: 'bg-sky-500', IN_PROGRESS: 'bg-brand-500', IN_REVIEW: 'bg-amber-500', DONE: 'bg-emerald-500' };
  return (
    <div ref={setNodeRef} className="flex w-[82vw] max-w-[300px] shrink-0 snap-start flex-col rounded-2xl border border-ink-200/70 bg-ink-100/60 p-2 dark:border-ink-800 dark:bg-ink-900/60 sm:w-72 sm:max-w-none">
      <div className="mb-2 flex items-center gap-2 px-1.5 pt-0.5">
        <span className={`h-2 w-2 rounded-full ${dots[column.value] || 'bg-ink-300'}`} />
        <span className="text-sm font-semibold tracking-tight text-ink-700 dark:text-ink-200">{column.label}</span>
        <span className="rounded-full bg-ink-200/80 px-1.5 text-[11px] font-semibold text-ink-600 dark:bg-ink-700 dark:text-ink-300">{column.tasks.length}</span>
        <button aria-label={`Add task to ${column.label}`} onClick={onAdd} className="ml-auto rounded-md p-0.5 text-ink-400 transition-colors hover:bg-ink-200/70 hover:text-brand-600 dark:hover:bg-ink-700">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </div>
      <SortableContext items={column.tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto" style={{ minHeight: 80 }}>
          {column.tasks.map((t) => <SortableTask key={t.id} task={t} onClick={() => onOpen(t.id)} />)}
        </div>
      </SortableContext>
      <Button variant="ghost" size="sm" className="mt-1 justify-start text-ink-400" onClick={onAdd}>+ Add task</Button>
    </div>
  );
}

function useDroppableColumn(id) {
  return useDroppable({ id });
}
