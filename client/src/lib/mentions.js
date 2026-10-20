const MENTION_TOKEN = /@\[([^\]\n]{1,80})\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/gi;

export function splitMentions(text = '') {
  const parts = [];
  let lastIndex = 0;
  for (const match of text.matchAll(new RegExp(MENTION_TOKEN.source, 'gi'))) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    parts.push({ type: 'mention', value: match[1], userId: match[2].toLowerCase() });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push({ type: 'text', value: text.slice(lastIndex) });
  return parts;
}

export function mentionToken(name, userId) {
  const safeName = String(name).replace(/[\]\n]/g, ' ').trim().slice(0, 80);
  return `@[${safeName}](${userId})`;
}

export function findActiveMention(value, caret) {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/(?:^|[\s(])@([^\s@\[\]()]*)$/);
  if (!match) return null;
  return {
    start: caret - match[1].length - 1,
    end: caret,
    query: match[1],
  };
}

export function filterMentionCandidates(members, query, excludeId) {
  const needle = query.toLowerCase();
  return members
    .map((member) => member.user || member)
    .filter((user) => user && user.id !== excludeId)
    .filter((user) => !needle
      || user.name.toLowerCase().includes(needle)
      || String(user.email || '').toLowerCase().includes(needle))
    .slice(0, 6);
}
