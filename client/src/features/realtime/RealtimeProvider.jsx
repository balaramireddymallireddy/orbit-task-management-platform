import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useWorkspaces } from '../workspaces/WorkspaceContext.jsx';
import { parseRealtimeEvent, REALTIME_EVENTS } from './events.js';

const RealtimeContext = createContext(null);
const TASK_EVENTS = [
  REALTIME_EVENTS.TASK_CREATED,
  REALTIME_EVENTS.TASK_UPDATED,
  REALTIME_EVENTS.TASK_DELETED,
  REALTIME_EVENTS.TASKS_BULK_UPDATED,
];
const CACHE_KEYS = [
  ['tasks'],
  ['task'],
  ['project'],
  ['projects'],
  ['dashboard'],
  ['activity'],
  ['my-tasks'],
  ['reports-overview'],
  ['search'],
  ['search-page'],
  ['comments'],
];

function invalidateRealtimeCaches(queryClient) {
  for (const queryKey of CACHE_KEYS) {
    queryClient.invalidateQueries({ queryKey });
  }
}

export function RealtimeProvider({ children }) {
  const { user, setUser } = useAuth();
  const { currentId } = useWorkspaces();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('idle');
  const socketRef = useRef(null);
  const currentIdRef = useRef(currentId);
  const subscribedRef = useRef(null);
  const listenersRef = useRef(new Set());
  currentIdRef.current = currentId;

  const subscribe = useCallback((listener) => {
    listenersRef.current.add(listener);
    return () => listenersRef.current.delete(listener);
  }, []);

  const publish = useCallback((event) => {
    for (const listener of listenersRef.current) {
      try {
        listener(event);
      } catch {
        // A broken UI listener must not stop other subscribers.
      }
    }
  }, []);

  const expireSession = useCallback(() => {
    socketRef.current?.disconnect();
    setUser(null);
    queryClient.clear();
    setStatus('expired');
  }, [queryClient, setUser]);

  useEffect(() => {
    if (!user) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      subscribedRef.current = null;
      setStatus('idle');
      return undefined;
    }

    const socket = io({
      autoConnect: false,
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelayMax: 10_000,
    });
    socketRef.current = socket;
    let reauthAttempted = false;
    setStatus('connecting');

    const handleTaskEvent = (raw) => {
      const event = parseRealtimeEvent(raw);
      if (!event) return;
      invalidateRealtimeCaches(queryClient);
      if (event.type === REALTIME_EVENTS.TASK_DELETED) {
        queryClient.removeQueries({ queryKey: ['task', event.taskId] });
      }
      publish(event);
    };

    const handleComment = (payload) => {
      if (typeof payload?.taskId !== 'string') return;
      queryClient.invalidateQueries({ queryKey: ['comments', payload.taskId] });
      queryClient.invalidateQueries({ queryKey: ['task', payload.taskId] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      publish({ type: REALTIME_EVENTS.COMMENT_CREATED, taskId: payload.taskId });
    };

    const handleNotification = () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      publish({ type: REALTIME_EVENTS.NOTIFICATION_NEW });
    };

    const subscribeCurrentWorkspace = () => {
      const workspaceId = currentIdRef.current;
      if (!workspaceId) return;
      subscribedRef.current = workspaceId;
      socket.emit('workspace:subscribe', workspaceId, (result) => {
        if (result?.ok) return;
        if (result?.code === 'UNAUTHORIZED') expireSession();
      });
    };

    const handleConnect = () => {
      reauthAttempted = false;
      setStatus('connected');
      subscribedRef.current = null;
      subscribeCurrentWorkspace();
      invalidateRealtimeCaches(queryClient);
    };

    const handleConnectError = (error) => {
      setStatus('error');
      if (error?.data?.code !== 'UNAUTHORIZED') return;
      api.get('/auth/me').catch(() => expireSession());
    };

    const handleDisconnect = (reason) => {
      subscribedRef.current = null;
      if (reason === 'io server disconnect' && !reauthAttempted) {
        reauthAttempted = true;
        api.get('/auth/me')
          .then(() => {
            if (socketRef.current === socket) socket.connect();
          })
          .catch(() => expireSession());
        return;
      }
      setStatus(reason === 'io client disconnect' ? 'idle' : 'disconnected');
    };

    const handleSessionExpired = () => expireSession();

    for (const eventName of TASK_EVENTS) socket.on(eventName, handleTaskEvent);
    socket.on(REALTIME_EVENTS.COMMENT_CREATED, handleComment);
    socket.on(REALTIME_EVENTS.NOTIFICATION_NEW, handleNotification);
    socket.on('connect', handleConnect);
    socket.on('connect_error', handleConnectError);
    socket.on('disconnect', handleDisconnect);
    socket.on(REALTIME_EVENTS.SESSION_EXPIRED, handleSessionExpired);

    socket.connect();

    return () => {
      for (const eventName of TASK_EVENTS) socket.off(eventName, handleTaskEvent);
      socket.off(REALTIME_EVENTS.COMMENT_CREATED, handleComment);
      socket.off(REALTIME_EVENTS.NOTIFICATION_NEW, handleNotification);
      socket.off('connect', handleConnect);
      socket.off('connect_error', handleConnectError);
      socket.off('disconnect', handleDisconnect);
      socket.off(REALTIME_EVENTS.SESSION_EXPIRED, handleSessionExpired);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      subscribedRef.current = null;
    };
  }, [user?.id, queryClient, expireSession, publish]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    const previous = subscribedRef.current;
    if (previous === currentId) return;
    if (previous) socket.emit('workspace:unsubscribe', previous);
    subscribedRef.current = currentId || null;
    if (!currentId) return;
    socket.emit('workspace:subscribe', currentId, (result) => {
      if (result?.code === 'UNAUTHORIZED') expireSession();
    });
    invalidateRealtimeCaches(queryClient);
  }, [currentId, queryClient, expireSession]);

  const value = useMemo(() => ({
    status,
    connected: status === 'connected',
    subscribe,
  }), [status, subscribe]);

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error('useRealtime must be used within RealtimeProvider');
  return context;
}
