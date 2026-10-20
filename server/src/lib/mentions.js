const MENTION_TOKEN = /@\[([^\]\n]{1,80})\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/gi;

export function extractMentionIds(body) {
  if (typeof body !== 'string' || !body) return [];
  const ids = new Set();
  for (const match of body.matchAll(new RegExp(MENTION_TOKEN.source, 'gi'))) {
    ids.add(match[2].toLowerCase());
  }
  return [...ids];
}

export function mentionPlainText(body, max = 160) {
  if (typeof body !== 'string') return '';
  const text = body
    .replace(new RegExp(MENTION_TOKEN.source, 'gi'), (_, label) => `@${label}`)
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(max - 1, 0)).trimEnd()}…`;
}

function safeLabel(name) {
  return String(name).replace(/[\]\n]/g, ' ').trim().slice(0, 80);
}

export function normalizeMentionTokens(body, namesById) {
  if (typeof body !== 'string' || !body) return body;
  return body.replace(new RegExp(MENTION_TOKEN.source, 'gi'), (whole, label, id) => {
    const canonical = namesById instanceof Map ? namesById.get(id.toLowerCase()) : namesById?.[id.toLowerCase()];
    return canonical ? `@[${safeLabel(canonical)}](${id.toLowerCase()})` : `@${label}`;
  });
}
