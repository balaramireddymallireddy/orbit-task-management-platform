import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReportsPage from '../pages/ReportsPage.jsx';
import { api } from '../lib/api.js';

vi.mock('../lib/api.js', () => ({ api: { get: vi.fn() } }));

vi.mock('../features/workspaces/WorkspaceContext.jsx', () => ({
  useWorkspaces: () => ({ current: { id: 'ws-1', name: 'Meridian' }, loading: false }),
}));

vi.mock('../features/tasks/TaskUI.jsx', () => ({
  useTaskUI: () => ({ openTask: vi.fn() }),
}));

vi.mock('../components/ui/Toaster.jsx', () => ({ useToast: () => vi.fn() }));

vi.mock('recharts', () => {
  const Box = ({ children }) => <div>{children}</div>;
  const Empty = () => null;
  return {
    ResponsiveContainer: Box,
    BarChart: Box,
    LineChart: Box,
    PieChart: Box,
    Bar: Empty,
    Line: Empty,
    Pie: Empty,
    Cell: Empty,
    XAxis: Empty,
    YAxis: Empty,
    Tooltip: Empty,
    CartesianGrid: Empty,
  };
});

const projects = [
  { id: 'p-1', name: 'Website refresh', key: 'WEB', color: '#0d9488' },
  { id: 'p-2', name: 'Mobile app', key: 'MOB', color: '#6366f1' },
];

const task = {
  id: 't-1',
  identifier: 'WEB-4',
  title: 'Fix login redirect',
  status: 'IN_PROGRESS',
  priority: 'HIGH',
  dueDate: '2026-10-18T00:00:00.000Z',
  completedAt: null,
  project: { id: 'p-1', name: 'Website refresh', key: 'WEB', color: '#0d9488' },
  assignee: null,
};

const overview = {
  range: { days: 30 },
  filters: { projectId: null, status: null, priority: null },
  summary: { total: 5, completed: 2, inProgress: 1, overdue: 1, dueSoon: 1, dueToday: 0, completionRate: 40 },
  byStatus: { BACKLOG: 1, TODO: 1, IN_PROGRESS: 1, IN_REVIEW: 0, DONE: 2 },
  byPriority: { URGENT: 0, HIGH: 2, MEDIUM: 1, LOW: 1, NONE: 1 },
  completionTrend: [{ date: '2026-10-19', count: 2 }],
  projectProgress: [
    { id: 'p-1', name: 'Website refresh', key: 'WEB', color: '#0d9488', total: 3, completed: 1, overdue: 1, completionRate: 33 },
    { id: 'p-2', name: 'Mobile app', key: 'MOB', color: '#6366f1', total: 2, completed: 1, overdue: 0, completionRate: 50 },
  ],
  attention: [
    { id: 'p-1', name: 'Website refresh', key: 'WEB', color: '#0d9488', total: 3, completed: 1, overdue: 1, completionRate: 33 },
  ],
  lists: {
    overdue: [task],
    upcoming: [{ ...task, id: 't-2', identifier: 'MOB-2', title: 'Ship onboarding', status: 'TODO', dueDate: '2026-10-24T00:00:00.000Z', project: { id: 'p-2', name: 'Mobile app', key: 'MOB', color: '#6366f1' } }],
    recentlyCompleted: [{ ...task, id: 't-3', identifier: 'WEB-1', title: 'Set up analytics', status: 'DONE', completedAt: '2026-10-19T00:00:00.000Z' }],
  },
  counts: { overdue: 1, upcoming: 1, recentlyCompleted: 1 },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation((path) => {
    if (path.startsWith('/reports/overview')) return Promise.resolve(overview);
    if (path.startsWith('/workspaces/')) return Promise.resolve({ projects });
    return Promise.reject(new Error(`Unexpected path ${path}`));
  });
});

describe('ReportsPage', () => {
  it('renders metrics, charts and task lists from the overview endpoint', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText(/40% completion rate/)).toBeInTheDocument();
    expect(screen.getByText('Fix login redirect')).toBeInTheDocument();
    expect(screen.getByText('Ship onboarding')).toBeInTheDocument();
    expect(screen.getByText('Set up analytics')).toBeInTheDocument();
    expect(screen.getAllByText('1 overdue').length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: /Bar chart\. Tasks by status/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Donut chart\. Tasks by priority/ })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Overdue tasks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeEnabled();
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/reports/overview?workspaceId=ws-1'));
  });

  it('exports a CSV using the current filters', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '\uFEFFidentifier,title\r\nWEB-1,Fix login redirect\r\n',
    });
    vi.stubGlobal('fetch', fetchMock);
    const NativeURL = globalThis.URL;
    const createObjectURL = vi.fn(() => 'blob:csv');
    const revokeObjectURL = vi.fn();
    class TestURL extends NativeURL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = revokeObjectURL;
    }
    vi.stubGlobal('URL', TestURL);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderPage();
    await screen.findByRole('heading', { name: 'Reports' });
    fireEvent.change(screen.getByLabelText('Task status'), { target: { value: 'DONE' } });
    fireEvent.click(screen.getByRole('button', { name: /export csv/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/v1/reports/export?workspaceId=ws-1');
    expect(url).toContain('status=DONE');
    expect(options).toMatchObject({ credentials: 'include' });
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv');
  });

  it('shows an empty state instead of zeroed charts when no tasks match', async () => {
    api.get.mockImplementation((path) => {
      if (path.startsWith('/reports/overview')) {
        return Promise.resolve({
          ...overview,
          summary: { total: 0, completed: 0, inProgress: 0, overdue: 0, dueSoon: 0, dueToday: 0, completionRate: null },
          byStatus: { BACKLOG: 0, TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 },
          byPriority: { URGENT: 0, HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0 },
          completionTrend: [],
          projectProgress: [],
          attention: [],
          lists: { overdue: [], upcoming: [], recentlyCompleted: [] },
          counts: { overdue: 0, upcoming: 0, recentlyCompleted: 0 },
        });
      }
      return Promise.resolve({ projects });
    });

    renderPage();

    expect(await screen.findByText('No tasks in this view')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
