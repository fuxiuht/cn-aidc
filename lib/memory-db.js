const { cloneSeed } = require('./seed-data');
const { nowUtc8String, parsePublishedAt, publishTimeOf } = require('./datetime');

function createMemoryDb() {
  const store = cloneSeed();

  function normalizeCategoryId(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function normalizeArticle(article) {
    if (!article) return null;
    const category = store.categories.find((item) => String(item.id) === String(article.category_id));
    return {
      ...article,
      published_at: article.published_at || article.created_at || '',
      category_name: category ? category.name : (article.category_name || null)
    };
  }

  function likeMatch(value, pattern) {
    const text = String(value || '');
    const source = String(pattern ?? '');
    const escaped = source.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    return new RegExp(`^${escaped}$`, 'i').test(text);
  }

  function consumeArticleParams(sql, params, rows) {
    let where = sql.toLowerCase();
    const rest = params.slice();

    if (/title\s+like\s+\?/.test(where) && /summary\s+like\s+\?/.test(where) && /tags\s+like\s+\?/.test(where)) {
      const titleLike = rest.shift();
      const summaryLike = rest.shift();
      const tagsLike = rest.shift();
      rows = rows.filter((article) => likeMatch(article.title, titleLike) || likeMatch(article.summary, summaryLike) || likeMatch(article.tags, tagsLike));
      where = where
        .replace(/(?:[a-z]+\.)?title\s+like\s+\?/, 'title like done')
        .replace(/(?:[a-z]+\.)?summary\s+like\s+\?/, 'summary like done')
        .replace(/(?:[a-z]+\.)?tags\s+like\s+\?/, 'tags like done');
    }

    const tokenRe = /(?:[a-z]+\.)?category_id\s*=\s*\?|(?:[a-z]+\.)?id\s*!=\s*\?|(?:[a-z]+\.)?published_at\s*>\s*\?|(?:[a-z]+\.)?published_at\s*<\s*\?|(?:[a-z]+\.)?created_at\s*>\s*\?|(?:[a-z]+\.)?created_at\s*<\s*\?|(?:[a-z]+\.)?tags\s+like\s+\?/g;
    let token;
    while ((token = tokenRe.exec(where))) {
      const kind = token[0];
      const value = rest.shift();
      if (/category_id/.test(kind)) {
        rows = rows.filter((article) => String(article.category_id) === String(value));
      } else if (/id\s*!=/.test(kind)) {
        rows = rows.filter((article) => String(article.id) !== String(value));
      } else if (/>/.test(kind)) {
        rows = rows.filter((article) => publishTimeOf(article) > String(value || ''));
      } else if (/</.test(kind)) {
        rows = rows.filter((article) => publishTimeOf(article) < String(value || ''));
      } else if (/tags\s+like/.test(kind)) {
        rows = rows.filter((article) => likeMatch(article.tags, value));
      }
    }

    return { rows, rest };
  }

  function sortArticles(rows, sql) {
    const orderIdx = sql.toLowerCase().indexOf('order by');
    const out = rows.slice();
    if (orderIdx === -1) return out;
    const order = sql.toLowerCase().slice(orderIdx);
    if (order.includes('views')) {
      out.sort((a, b) => (b.views || 0) - (a.views || 0) || b.id - a.id);
      return out;
    }
    if (order.includes('updated_at')) {
      const desc = order.includes('desc');
      out.sort((a, b) => {
        const cmp = String(a.updated_at || '').localeCompare(String(b.updated_at || ''));
        return (desc ? -cmp : cmp) || (desc ? b.id - a.id : a.id - b.id);
      });
      return out;
    }
    if (order.includes('published_at') || order.includes('created_at')) {
      const desc = order.includes('desc');
      out.sort((a, b) => {
        const cmp = publishTimeOf(a).localeCompare(publishTimeOf(b));
        return (desc ? -cmp : cmp) || (desc ? b.id - a.id : a.id - b.id);
      });
    }
    return out;
  }

  function applyLimit(sql, rows, rest) {
    const text = sql.toLowerCase();
    if (/limit\s+\?/.test(text)) {
      const limit = Number(rest.shift());
      const offset = /offset\s+\?/.test(text) ? (Number(rest.shift()) || 0) : 0;
      const size = Number.isFinite(limit) ? limit : rows.length;
      return rows.slice(offset, offset + size);
    }
    const literal = text.match(/limit\s+(\d+)/);
    if (literal) return rows.slice(0, parseInt(literal[1], 10));
    return rows;
  }

  function articleQueryAll(sql, params) {
    const text = sql.toLowerCase();
    let rows = store.articles.map(normalizeArticle);
    if (text.includes("status = 'published'") || text.includes("status='published'")) {
      rows = rows.filter((article) => article.status === 'published');
    }
    if (text.includes('is_featured = 1') || text.includes('is_featured=1')) {
      rows = rows.filter((article) => Number(article.is_featured) === 1);
    }
    if (text.includes("tags != ''")) {
      rows = rows.filter((article) => String(article.tags || '').trim() !== '');
    }
    const consumed = consumeArticleParams(sql, params, rows);
    return applyLimit(sql, sortArticles(consumed.rows, sql), consumed.rest);
  }

  function isArticleLookupById(sql) {
    const text = sql.toLowerCase();
    if (!text.includes('from articles')) return false;
    if (/id\s*!=/.test(text)) return false;
    return /where\s+(?:[a-z]+\.)?id\s*=/.test(text);
  }

  function sortBanners(rows, sql) {
    const text = sql.toLowerCase();
    const out = rows.slice();
    if (text.includes('order by')) {
      out.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || (Number(b.id) || 0) - (Number(a.id) || 0));
    }
    return out;
  }

  function nextId(rows) {
    return rows.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
  }

  function createQuery(sql) {
    const lowerSql = sql.toLowerCase().trim();

    return {
      all: async (...params) => {
        if (lowerSql.startsWith('select')) {
          if (lowerSql.includes('from categories')) {
            let rows = [...store.categories];
            if (lowerSql.includes('article_count')) {
              rows = rows.map((category) => ({
                ...category,
                article_count: store.articles.filter((article) => String(article.category_id) === String(category.id)).length
              }));
            }
            if (lowerSql.includes('order by')) {
              rows.sort((a, b) => a.sort_order - b.sort_order);
            }
            return rows;
          }
          if (lowerSql.includes('from articles')) {
            return articleQueryAll(sql, params);
          }
          if (lowerSql.includes('from banners')) {
            let rows = [...store.banners];
            if (lowerSql.includes('is_active = 1') || lowerSql.includes('is_active=1')) {
              rows = rows.filter((banner) => Number(banner.is_active) === 1);
            }
            return sortBanners(rows, sql);
          }
          if (lowerSql.includes('from guests')) {
            const rows = [...store.guests];
            if (lowerSql.includes('order by registered_at desc')) {
              rows.sort((a, b) => String(b.registered_at || '').localeCompare(String(a.registered_at || '')) || b.id - a.id);
            }
            return rows;
          }
          if (lowerSql.includes('count(*)') && lowerSql.includes('categories')) {
            return [{ count: store.categories.length }];
          }
          if (lowerSql.includes('count(*)') && lowerSql.includes('articles')) {
            return [{ count: articleQueryAll(sql, params).length }];
          }
        }
        return [];
      },
      get: async (...params) => {
        if (lowerSql.includes('count(*)')) {
          if (lowerSql.includes('categories')) return { count: store.categories.length };
          if (lowerSql.includes('articles')) return { count: articleQueryAll(sql, params).length };
          if (lowerSql.includes('admin_users')) return { count: store.adminUsers.length };
          if (lowerSql.includes('guests')) return { count: store.guests.length };
        }
        if (lowerSql.includes('from categories where id')) {
          return store.categories.find((item) => String(item.id) === String(params[0])) || null;
        }
        if (isArticleLookupById(sql)) {
          const found = store.articles.find((item) => String(item.id) === String(params[0]));
          return normalizeArticle(found);
        }
        if (lowerSql.includes('from articles')) {
          return articleQueryAll(sql, params)[0] || null;
        }
        if (lowerSql.includes('from admin_users where username')) {
          const [username, passwordHash] = params;
          return store.adminUsers.find((user) => user.username === username && (!passwordHash || user.password_hash === passwordHash)) || null;
        }
        if (lowerSql.includes('from banners where id')) {
          return store.banners.find((item) => String(item.id) === String(params[0])) || null;
        }
        return null;
      },
      run: async (...params) => {
        if (lowerSql.includes('insert into guests')) {
          const guest = {
            id: nextId(store.guests),
            name: params[0],
            company: params[1] || '',
            title: params[2] || '',
            phone: params[3] || '',
            email: params[4] || '',
            wechat: params[5] || '',
            event_name: params[6] || '',
            registered_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
          };
          store.guests.push(guest);
          return { changes: 1, lastInsertRowid: guest.id };
        }
        if (lowerSql.includes('update articles set views')) {
          const article = store.articles.find((item) => String(item.id) === String(params[0]));
          if (article) article.views = (article.views || 0) + 1;
          return { changes: article ? 1 : 0 };
        }
        if (lowerSql.includes('insert into articles')) {
          const [title, content, summary, cover_image, category_id, status, tags, is_featured, is_hot, published_at] = params;
          const now = nowUtc8String();
          const id = nextId(store.articles);
          store.articles.push({
            id,
            title: title || '',
            content: content || '',
            summary: summary || '',
            cover_image: cover_image || '',
            category_id: normalizeCategoryId(category_id),
            status: status || 'draft',
            tags: tags || '',
            is_featured: is_featured ? 1 : 0,
            is_hot: is_hot ? 1 : 0,
            views: 0,
            published_at: parsePublishedAt(published_at) || now,
            created_at: now,
            updated_at: now
          });
          return { changes: 1, lastInsertRowid: id };
        }
        if (lowerSql.includes('update articles set')) {
          const [title, content, summary, cover_image, category_id, status, tags, is_featured, is_hot, published_at, maybeUpdatedAt, maybeId] = params;
          const id = params.length >= 12 ? maybeId : maybeUpdatedAt;
          const article = store.articles.find((item) => String(item.id) === String(id));
          if (!article) return { changes: 0 };
          article.title = title ?? '';
          article.content = content ?? '';
          article.summary = summary ?? '';
          article.cover_image = cover_image ?? '';
          article.category_id = normalizeCategoryId(category_id);
          article.status = status || article.status || 'draft';
          article.tags = tags || '';
          article.is_featured = is_featured ? 1 : 0;
          article.is_hot = is_hot ? 1 : 0;
          article.published_at = parsePublishedAt(published_at) || article.published_at || article.created_at || nowUtc8String();
          article.updated_at = nowUtc8String();
          return { changes: 1 };
        }
        if (lowerSql.includes('delete from articles')) {
          const before = store.articles.length;
          store.articles = store.articles.filter((item) => String(item.id) !== String(params[0]));
          return { changes: before - store.articles.length };
        }
        if (lowerSql.includes('insert into categories')) {
          const id = nextId(store.categories);
          store.categories.push({
            id,
            name: params[0] || '',
            description: params[1] || '',
            sort_order: Number(params[2]) || 0,
            created_at: nowUtc8String()
          });
          return { changes: 1, lastInsertRowid: id };
        }
        if (lowerSql.includes('update categories set')) {
          const category = store.categories.find((item) => String(item.id) === String(params[3]));
          if (!category) return { changes: 0 };
          category.name = params[0] ?? category.name;
          category.description = params[1] ?? '';
          category.sort_order = Number(params[2]) || 0;
          return { changes: 1 };
        }
        if (lowerSql.includes('delete from categories')) {
          const id = params[0];
          store.articles.forEach((article) => {
            if (String(article.category_id) === String(id)) article.category_id = null;
          });
          const before = store.categories.length;
          store.categories = store.categories.filter((item) => String(item.id) !== String(id));
          return { changes: before - store.categories.length };
        }
        if (lowerSql.includes('insert into banners')) {
          const id = nextId(store.banners);
          store.banners.push({
            id,
            title: params[0] || '',
            image: params[1] || '',
            link: params[2] || '',
            sort_order: Number(params[3]) || 0,
            is_active: 1,
            created_at: nowUtc8String()
          });
          return { changes: 1, lastInsertRowid: id };
        }
        if (lowerSql.includes('update banners set is_active')) {
          const banner = store.banners.find((item) => String(item.id) === String(params[1]));
          if (!banner) return { changes: 0 };
          banner.is_active = params[0] ? 1 : 0;
          return { changes: 1 };
        }
        if (lowerSql.includes('delete from banners')) {
          const before = store.banners.length;
          store.banners = store.banners.filter((item) => String(item.id) !== String(params[0]));
          return { changes: before - store.banners.length };
        }
        return { changes: 0 };
      }
    };
  }

  return {
    store,
    prepare: createQuery,
    init: async () => {},
    mode: 'memory'
  };
}

module.exports = {
  createMemoryDb
};
