import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import { useToast } from '../ui/Toaster.jsx';
import Avatar from '../ui/Avatar.jsx';
import Button from '../ui/Button.jsx';
import MentionTextarea from './MentionTextarea.jsx';
import MentionText from './MentionText.jsx';
import { relativeTime } from '../../lib/format.js';

export default function TaskComments({ task, members = [], onChanged }) {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editBody, setEditBody] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['comments', task.id],
    queryFn: () => api.get(`/tasks/${task.id}/comments`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['comments', task.id] });
    onChanged?.();
  };

  const add = useMutation({
    mutationFn: () => api.post(`/tasks/${task.id}/comments`, { body }),
    onSuccess: () => { setBody(''); invalidate(); },
    onError: (e) => toast(e.message, 'error'),
  });

  const edit = useMutation({
    mutationFn: ({ id, body: b }) => api.patch(`/tasks/${task.id}/comments/${id}`, { body: b }),
    onSuccess: () => { setEditingId(null); invalidate(); },
    onError: (e) => toast(e.message, 'error'),
  });

  const del = useMutation({
    mutationFn: (id) => api.delete(`/tasks/${task.id}/comments/${id}`),
    onSuccess: invalidate,
    onError: (e) => toast(e.message, 'error'),
  });

  const comments = data?.comments || [];

  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-ink-700 dark:text-ink-300">Comments</h3>
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-ink-400">Loading comments…</p>}
        {!isLoading && comments.length === 0 && <p className="text-sm text-ink-400">No comments yet.</p>}
        {comments.map((c) => (
          <div key={c.id} className="flex gap-2">
            <Avatar name={c.author.name} src={c.author.avatarUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-ink-800 dark:text-ink-100">{c.author.name}</span>
                <span className="text-xs text-ink-400">{relativeTime(c.createdAt)}{c.editedAt ? ' (edited)' : ''}</span>
              </div>
              {editingId === c.id ? (
                <div className="mt-1">
                  <MentionTextarea
                    rows={2}
                    value={editBody}
                    onChange={setEditBody}
                    members={members}
                    excludeId={user.id}
                    aria-label="Edit comment"
                  />
                  <div className="mt-1 flex gap-2">
                    <Button size="sm" onClick={() => edit.mutate({ id: c.id, body: editBody })}>Save</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <>
                  <MentionText className="whitespace-pre-wrap text-sm text-ink-700 dark:text-ink-300">{c.body}</MentionText>
                  {c.author.id === user.id && (
                    <div className="mt-1 flex gap-3 text-xs text-ink-400">
                      <button className="hover:text-brand-600" onClick={() => { setEditingId(c.id); setEditBody(c.body); }}>Edit</button>
                      <button className="hover:text-red-500" onClick={() => del.mutate(c.id)}>Delete</button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) add.mutate(); }}>
        <MentionTextarea
          rows={2}
          placeholder="Write a comment… Use @ to mention a teammate"
          value={body}
          onChange={setBody}
          members={members}
          excludeId={user.id}
          aria-label="Comment"
        />
        <div className="mt-2 flex justify-end">
          <Button size="sm" type="submit" disabled={!body.trim() || add.isPending}>{add.isPending ? 'Posting…' : 'Comment'}</Button>
        </div>
      </form>
    </div>
  );
}
