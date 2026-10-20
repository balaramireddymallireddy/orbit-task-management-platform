import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import NotificationBell from '../components/notifications/NotificationBell.jsx';
import { api } from '../lib/api.js';

vi.mock('../lib/api.js', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

const notifications = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    type: 'comment.mention',
    title: 'Ana mentioned you on ORB-4',
    body: 'Please review the watcher flow.',
    link: '/tasks/33333333-3333-4333-8333-333333333333',
    readAt: null,
    createdAt: new Date().toISOString(),
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    type: 'task.assigned',
    title: 'You were assigned ORB-3',
    body: 'Old task',
    link: null,
    readAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  },
];

function renderBell() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.patch.mockReset();
  api.get.mockResolvedValue({ notifications, unreadCount: 1 });
  api.post.mockResolvedValue(null);
  api.patch.mockResolvedValue({});
});

describe('NotificationBell', () => {
  it('shows the unread count and notification details in the menu', async () => {
    renderBell();
    const trigger = await screen.findByLabelText('Notifications (1 unread)');
    expect(api.get).toHaveBeenCalledWith('/notifications');

    fireEvent.click(trigger);
    expect(screen.getByText('Ana mentioned you on ORB-4')).toBeInTheDocument();
    expect(screen.getByText('You were assigned ORB-3')).toBeInTheDocument();
    expect(screen.getByText('1 unread notifications')).toBeInTheDocument();
  });

  it('marks all notifications read and links to preferences', async () => {
    renderBell();
    const trigger = await screen.findByLabelText('Notifications (1 unread)');
    fireEvent.click(trigger);

    fireEvent.click(screen.getByText('Mark all read'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/notifications/read-all'));

    fireEvent.click(trigger);
    const settings = screen.getByText('Notification settings');
    expect(settings).toBeInTheDocument();
    fireEvent.click(settings);
  });

  it('marks an unread notification before opening it', async () => {
    renderBell();
    const trigger = await screen.findByLabelText('Notifications (1 unread)');
    fireEvent.click(trigger);

    fireEvent.click(screen.getByText('Ana mentioned you on ORB-4'));
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        `/notifications/${notifications[0].id}/read`
      );
    });
  });
});
