import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MentionTextarea from '../components/tasks/MentionTextarea.jsx';
import MentionText from '../components/tasks/MentionText.jsx';
import { splitMentions, findActiveMention, filterMentionCandidates } from '../lib/mentions.js';

const member = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Jo Member',
  email: 'jo@example.com',
};
const other = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Sam Other',
  email: 'sam@example.com',
};

function Harness({ onChange = vi.fn() }) {
  const [value, setValue] = useState('');
  return (
    <MentionTextarea
      aria-label="Comment"
      value={value}
      onChange={(next) => { setValue(next); onChange(next); }}
      members={[{ user: member }, { user: other }]}
      excludeId={other.id}
    />
  );
}

describe('mention helpers', () => {
  it('splits mention tokens without leaking the raw token syntax', () => {
    expect(splitMentions(`Hi @[Jo Member](${member.id}), done`)).toEqual([
      { type: 'text', value: 'Hi ' },
      { type: 'mention', value: 'Jo Member', userId: member.id },
      { type: 'text', value: ', done' },
    ]);
  });

  it('finds the active @ query and filters by name or email', () => {
    expect(findActiveMention('Hello @jo', 9)).toEqual({ start: 6, end: 9, query: 'jo' });
    expect(findActiveMention('Hello jo', 8)).toBeNull();
    expect(filterMentionCandidates([{ user: member }, { user: other }], 'jo', other.id)).toEqual([member]);
    expect(filterMentionCandidates([{ user: member }, { user: other }], 'sam', member.id)).toEqual([other]);
  });
});

describe('MentionText', () => {
  it('renders a token as a readable mention chip', () => {
    render(<MentionText>{`Hi @[Jo Member](${member.id})`}</MentionText>);
    expect(screen.getByText('@Jo Member')).toBeInTheDocument();
    expect(screen.queryByText(/\]\(/)).toBeNull();
  });
});

describe('MentionTextarea', () => {
  it('suggests workspace members and inserts an unambiguous token', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const textarea = screen.getByLabelText('Comment');

    fireEvent.change(textarea, { target: { value: 'Hi @jo' } });
    textarea.setSelectionRange(6, 6);
    fireEvent.click(textarea);

    const option = await screen.findByRole('option', { name: /Jo Member/ });
    fireEvent.mouseDown(option);

    await waitFor(() => {
      expect(textarea.value).toBe(`Hi @[Jo Member](${member.id}) `);
    });
    expect(onChange).toHaveBeenCalledWith(`Hi @[Jo Member](${member.id}) `);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('excludes the current user from suggestions', async () => {
    render(<Harness />);
    const textarea = screen.getByLabelText('Comment');
    fireEvent.change(textarea, { target: { value: '@' } });
    textarea.setSelectionRange(1, 1);
    fireEvent.click(textarea);

    expect(await screen.findByRole('option', { name: /Jo Member/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Sam Other/ })).toBeNull();
  });

  it('supports keyboard selection of a suggestion', async () => {
    render(<Harness />);
    const textarea = screen.getByLabelText('Comment');
    fireEvent.change(textarea, { target: { value: '@jo' } });
    textarea.setSelectionRange(3, 3);
    fireEvent.click(textarea);
    await screen.findByRole('option', { name: /Jo Member/ });

    fireEvent.keyDown(textarea, { key: 'Enter' });
    await waitFor(() => {
      expect(textarea.value).toBe(`@[Jo Member](${member.id}) `);
    });
  });
});
