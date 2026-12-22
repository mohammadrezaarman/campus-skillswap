export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatLabel(value) {
  if (!value) return '';
  return String(value)
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function computeGroupCharge(minutes, count, rules) {
  const mins = Number(minutes) || 60;
  const n = Number(count) || 2;
  const rate = rules?.GROUP_DISCOUNT_RATE ?? 0.75;
  return Math.min(
    mins - 1,
    Math.max(Math.floor(mins / n) + 1, Math.round(mins * rate))
  );
}

export function buildCategoryOptions(categories = []) {
  const byId = new Map(categories.map((c) => [c.category_id, c]));
  const pathOf = (cat) => {
    const parts = [cat.name];
    const visited = new Set([cat.category_id]);
    let parentId = cat.parent_category_id;
    while (parentId && byId.has(parentId) && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = byId.get(parentId);
      parts.unshift(parent.name);
      parentId = parent.parent_category_id;
    }
    return parts.join(' › ');
  };

  return categories
    .map((cat) => ({
      ...cat,
      fullPath: pathOf(cat),
    }))
    .sort((a, b) => a.fullPath.localeCompare(b.fullPath));
}
