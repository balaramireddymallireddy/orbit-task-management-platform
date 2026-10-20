import { useEffect, useRef, useState } from 'react';
import Textarea from '../ui/Textarea.jsx';
import Avatar from '../ui/Avatar.jsx';
import { filterMentionCandidates, findActiveMention, mentionToken } from '../../lib/mentions.js';

export default function MentionTextarea({
  value,
  onChange,
  members = [],
  excludeId,
  onKeyDown,
  ...props
}) {
  const ref = useRef(null);
  const [candidates, setCandidates] = useState([]);
  const [active, setActive] = useState(null);
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    setSelected(0);
  }, [active?.query]);

  const refresh = (textarea) => {
    const mention = findActiveMention(textarea.value, textarea.selectionStart);
    if (!mention) {
      setActive(null);
      setCandidates([]);
      return;
    }
    const next = filterMentionCandidates(members, mention.query, excludeId);
    setActive(mention);
    setCandidates(next);
    setSelected((current) => Math.min(current, Math.max(next.length - 1, 0)));
  };

  const choose = (member) => {
    if (!member || !active) return;
    const token = mentionToken(member.name, member.id);
    const next = `${value.slice(0, active.start)}${token} ${value.slice(active.end)}`;
    onChange(next);
    setActive(null);
    setCandidates([]);
    requestAnimationFrame(() => {
      const caret = active.start + token.length + 1;
      ref.current?.focus();
      ref.current?.setSelectionRange(caret, caret);
    });
  };

  const handleKeyDown = (event) => {
    if (active && candidates.length) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelected((current) => (current + 1) % candidates.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelected((current) => (current - 1 + candidates.length) % candidates.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        choose(candidates[selected]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setActive(null);
        setCandidates([]);
        return;
      }
    }
    onKeyDown?.(event);
  };

  const open = !!active && candidates.length > 0;

  return (
    <div className="relative">
      <Textarea
        {...props}
        ref={ref}
        value={value}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? 'mention-suggestions' : undefined}
        onChange={(event) => {
          onChange(event.target.value);
          refresh(event.target);
        }}
        onClick={(event) => refresh(event.target)}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          window.setTimeout(() => {
            setActive(null);
            setCandidates([]);
          }, 100);
        }}
      />
      {open && (
        <div
          id="mention-suggestions"
          role="listbox"
          aria-label="Mention a workspace member"
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-56 overflow-y-auto rounded-xl border border-ink-200 bg-white py-1 shadow-lg dark:border-ink-700 dark:bg-ink-800"
        >
          {candidates.map((member, index) => (
            <button
              key={member.id}
              type="button"
              role="option"
              aria-selected={index === selected}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(member);
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${index === selected ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300' : 'text-ink-700 hover:bg-ink-50 dark:text-ink-200 dark:hover:bg-ink-700'}`}
            >
              <Avatar name={member.name} src={member.avatarUrl} size="xs" />
              <span className="min-w-0 flex-1 truncate">{member.name}</span>
              <span className="truncate text-xs text-ink-400">{member.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
