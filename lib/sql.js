function toPostgresPlaceholders(sql) {
  let index = 0;
  return String(sql).replace(/\?/g, () => `$${++index}`);
}

function toPostgresSql(sql) {
  return toPostgresPlaceholders(sql).replace(/\bLIKE\b/gi, 'ILIKE');
}

function normalizeCount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizeRow(row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  ['id', 'category_id', 'sort_order', 'views', 'is_featured', 'is_hot', 'is_active', 'article_count', 'count'].forEach((key) => {
    if (out[key] !== undefined && out[key] !== null && out[key] !== '') {
      const n = Number(out[key]);
      if (Number.isFinite(n)) out[key] = n;
    }
  });
  if (Object.prototype.hasOwnProperty.call(out, 'published_at') || Object.prototype.hasOwnProperty.call(out, 'created_at')) {
    if (!out.published_at) out.published_at = out.created_at || '';
  }
  return out;
}

function normalizeRows(rows) {
  return (rows || []).map(normalizeRow);
}

module.exports = {
  toPostgresPlaceholders,
  toPostgresSql,
  normalizeCount,
  normalizeRow,
  normalizeRows
};
