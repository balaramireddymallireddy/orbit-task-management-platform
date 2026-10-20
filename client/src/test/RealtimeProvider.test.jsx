import { useEffect } from 'react';
import { render, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RealtimeProvider, useRealtime } from '../features/realtime/RealtimeProvider.jsx';
import { api } from '../lib/api.js';

const state = vi.hoisted(() => ({
  auth: { user: { id: 'user-1' }, setUser: vi.fn() },
  currentId: '11111111-1111-4111-8111-111111111111',
  sockets: [],
}));

vi.mock('../features/auth/AuthContext.jsx', () => ({
  useAuth: () => state.auth,
}));

vi.mock('../features/workspaces/WorkspaceContext.jsx', () => ({
  useWorkspaces: () => ({ currentId: state.currentId }),
}));

vi.mock('../lib/api.js', () => ({ api: { get: vi.fn() } }));

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => {
    const handlers = new Map();
    const emitted = [];
    const offCalls = [];
    const socket = {
      connected: false,
      emitted,
      offCalls,
      on(name, handler) {
        if (!handlers.has(name)) handlers.set(name, new Set());
        handlers.get(name).add(handler);
      },
      off(name, handler) {
        offCalls.push(name);
        handlers.get(name)?.delete(handler);
      },
      emit(name, ...args) {
        emitted.push([name, ...args]);
        const ack = args.at(-1);
        if (name === 'workspace:subscribe' && typeof ack === 'function') ack({ ok: true });
      },
      connect() {
        socket.connected = true;
        for (const handler of handlers.get('connect') || []) handler();
      },
      disconnect() {
        socket.connected = false;
        for (const handler of handlers.get('disconnect') || []) handler('io client disconnect');
      },
      serverDisconnect() {
        socket.connected = false;
        for (const handler of handlers.get('disconnect') || []) handler('io server disconnect');
      },
      fire(name, ...args) {
        for (const handler of handlers.get(name) || []) handler(...args);
      },
      handlerCount(name) {
        return handlers.get(name)?.size || 0;
      },
    };
    state.sockets.push(socket);
    return socket;
  }),
}));

function Probe({ onEvent, onStatus }) {
  const realtime = useRealtime();
  useEffect(() => onStatus(realtime.status), [onStatus, realtime.status]);
  useEffect(() => realtime.subscribe(onEvent), [onEvent, realtime.subscribe]);
  return null;
}

const taskEvent = {
  type: 'task:created',
  workspaceId: state.currentId,
  task: {
    id: '22222222-2222-4222-8222-222222222222',
    identifier: 'RTM-1',
    title: 'Live task',
    status: 'BACKLOG',
    priority: 'LOW',
    projectId: '33333333-3333-4333-8333-333333333333',
    assigneeId: null,
    version: 0,
    updatedAt: '2026-10-20T12:00:00.000Z',
  },
};

beforeEach(() => {
  state.auth.setUser.mockClear();
  api.get.mockReset();
  state.currentId = '11111111-1111-4111-8111-111111111111';
  state.sockets.length = 0;
});

describe('RealtimeProvider', () => {
  it('registers one handler set, subscribes to the workspace and cleans up on unmount', async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const onEvent = vi.fn();
    let status = null;
    const tree = (
      <QueryClientProvider client={queryClient}>
        <RealtimeProvider>
          <Probe onEvent={onEvent} onStatus={(next) => { status = next; }} />
        </RealtimeProvider>
      </QueryClientProvider>
    );

    const view = render(tree);
    await waitFor(() => expect(status).toBe('connected'));
    const socket = state.sockets[0];
    expect(socket).toBeTruthy();
    expect(socket.handlerCount('task:created')).toBe(1);
    expect(socket.handlerCount('task:updated')).toBe(1);
    expect(socket.emitted.some(([name]) => name === 'workspace:subscribe')).toBe(true);

    view.rerender(tree);
    expect(state.sockets).toHaveLength(1);
    expect(socket.handlerCount('task:created')).toBe(1);

    act(() => socket.fire('task:created', taskEvent));
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0][0]).toMatchObject({ type: 'task:created', task: { title: 'Live task' } });
    expect(invalidate).toHaveBeenCalled();

    view.unmount();
    expect(socket.connected).toBe(false);
    expect(socket.offCalls).toEqual(expect.arrayContaining(['task:created', 'task:updated', 'task:deleted', 'connect', 'disconnect']));
    expect(socket.handlerCount('task:created')).toBe(0);
  });

  it('unsubscribes the old workspace and subscribes the new one', async () => {
    const queryClient = new QueryClient();
    let status = null;
    const tree = (
      <QueryClientProvider client={queryClient}>
        <RealtimeProvider>
          <Probe onEvent={vi.fn()} onStatus={(next) => { status = next; }} />
        </RealtimeProvider>
      </QueryClientProvider>
    );
    const view = render(tree);
    await waitFor(() => expect(status).toBe('connected'));
    const socket = state.sockets[0];

    state.currentId = '44444444-4444-4444-8444-444444444444';
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <RealtimeProvider>
          <Probe onEvent={vi.fn()} onStatus={(next) => { status = next; }} />
        </RealtimeProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(socket.emitted).toEqual(expect.arrayContaining([
        ['workspace:unsubscribe', '11111111-1111-4111-8111-111111111111'],
        ['workspace:subscribe', '44444444-4444-4444-8444-444444444444', expect.any(Function)],
      ]));
    });
    view.unmount();
  });

  it('re-authenticates and resubscribes after a server-initiated disconnect', async () => {
    api.get.mockResolvedValue({ user: { id: 'user-1' } });
    const queryClient = new QueryClient();
    let status = null;
    const view = render(
      <QueryClientProvider client={queryClient}>
        <RealtimeProvider>
          <Probe onEvent={vi.fn()} onStatus={(next) => { status = next; }} />
        </RealtimeProvider>
      </QueryClientProvider>
    );
    await waitFor(() => expect(status).toBe('connected'));
    const socket = state.sockets[0];

    act(() => socket.serverDisconnect());
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/auth/me'));
    await waitFor(() => expect(socket.connected).toBe(true));
    expect(socket.handlerCount('task:created')).toBe(1);
    const subscribeCalls = socket.emitted.filter(([name]) => name === 'workspace:subscribe');
    expect(subscribeCalls.length).toBeGreaterThanOrEqual(2);
    view.unmount();
  });

  it('ignores malformed events and ends the session on server expiry', async () => {
    const queryClient = new QueryClient();
    const clear = vi.spyOn(queryClient, 'clear');
    const onEvent = vi.fn();
    let status = null;
    const view = render(
      <QueryClientProvider client={queryClient}>
        <RealtimeProvider>
          <Probe onEvent={onEvent} onStatus={(next) => { status = next; }} />
        </RealtimeProvider>
      </QueryClientProvider>
    );
    await waitFor(() => expect(status).toBe('connected'));
    const socket = state.sockets[0];

    act(() => socket.fire('task:created', { type: 'task:created', task: { title: 'not valid' } }));
    expect(onEvent).not.toHaveBeenCalled();

    act(() => socket.fire('session:expired'));
    expect(state.auth.setUser).toHaveBeenCalledWith(null);
    expect(clear).toHaveBeenCalled();
    expect(socket.connected).toBe(false);
    view.unmount();
  });
});
