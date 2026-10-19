import clsx from 'clsx';
import { initials } from '../../lib/format.js';

const sizes = { xs: 'h-5 w-5 text-[9px]', sm: 'h-6 w-6 text-[10px]', md: 'h-8 w-8 text-xs', lg: 'h-10 w-10 text-sm', xl: 'h-14 w-14 text-lg' };

const palette = ['#6338e4', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];
function colorFor(name = '') {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

export default function Avatar({ name, src, size = 'md', className, title }) {
  return src ? (
    <img src={src} alt={name} title={title || name} className={clsx('rounded-full object-cover', sizes[size], className)} />
  ) : (
    <span
      title={title || name}
      className={clsx('inline-flex items-center justify-center rounded-full font-semibold text-white ring-2 ring-white dark:ring-ink-900', sizes[size], className)}
      style={{ backgroundColor: colorFor(name) }}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarGroup({ users = [], max = 4 }) {
  const shown = users.slice(0, max);
  const rest = users.length - shown.length;
  return (
    <div className="flex -space-x-2">
      {shown.map((u) => <Avatar key={u.id} name={u.name} src={u.avatarUrl} size="sm" />)}
      {rest > 0 && (
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink-200 text-[10px] font-semibold text-ink-600 ring-2 ring-white dark:bg-ink-700 dark:text-ink-300 dark:ring-ink-900">
          +{rest}
        </span>
      )}
    </div>
  );
}
