import { splitMentions } from '../../lib/mentions.js';

export default function MentionText({ children = '', className }) {
  const parts = splitMentions(children);
  return (
    <span className={className}>
      {parts.map((part, index) => (
        part.type === 'mention'
          ? (
            <span
              key={`${part.userId}-${index}`}
              className="rounded bg-brand-50 px-1 font-medium text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"
            >
              @{part.value}
            </span>
            )
          : <span key={`text-${index}`}>{part.value}</span>
      ))}
    </span>
  );
}
