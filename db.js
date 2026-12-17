const crypto = require('crypto');

// 内容数据保存在进程内存中（不是 SQLite，也不是对象存储）。
// 图片由 Multer 写到 public/uploads。published_at 使用北京时间（UTC+8）墙上时钟。
const store = {
  categories: [
    { id: 1, name: '行业资讯', description: 'AIDC行业最新动态与市场分析', sort_order: 1, created_at: '2026-04-01 00:00:00' },
    { id: 2, name: '技术前沿', description: 'AI基础设施、液冷、芯片等技术趋势', sort_order: 2, created_at: '2026-04-01 00:00:00' },
    { id: 3, name: '活动预告', description: '行业会议、论坛、展会信息', sort_order: 3, created_at: '2026-04-01 00:00:00' },
    { id: 4, name: '社群动态', description: '社群活动、交流互动', sort_order: 4, created_at: '2026-04-01 00:00:00' },
    { id: 5, name: '深度报告', description: '行业白皮书与深度研究', sort_order: 5, created_at: '2026-04-01 00:00:00' }
  ],
  articles: [
    { id: 1, title: 'Agent正杀入软件研发一线！全球超60位技术专家拆解AI落地困局，2026奇点智库大会即将召开', content: '<p>随着AI Agent技术的快速发展，软件研发领域正在经历前所未有的变革。全球超过60位顶尖技术专家齐聚一堂，深入探讨AI在实际业务场景中的落地挑战与解决方案。</p><p>2026奇点智库大会将于近期召开，届时将围绕Agent在代码生成、测试自动化、DevOps流程优化等核心议题展开讨论，为行业提供前沿视角与实践指南。</p>', summary: '全球超60位技术专家拆解AI落地困局，2026奇点智库大会即将召开', cover_image: '', category_id: 2, status: 'published', views: 328, is_featured: 1, is_hot: 1, tags: 'AI Agent,软件研发,智库大会', created_at: '2026-04-20 10:00:00', updated_at: '2026-04-20 10:00:00' },
    { id: 2, title: '【FAIR plus 2026】机器人全产业链接会重磅来袭 统一报名通道开启', content: '<p>FAIR plus 2026（Forum on Intelligent Robot Science and Technology）机器人全产业链接会即将盛大开幕。本次大会汇聚智能机器人学术产业前沿论坛及FIRST大会，覆盖全议程场次。</p><p>统一报名通道现已开启，欢迎产业链上下游企业、研究机构及技术爱好者踊跃参与。</p>', summary: 'FAIR plus 2026机器人全产业链接会统一报名通道开启，覆盖全议程场次', cover_image: '', category_id: 3, status: 'published', views: 215, is_featured: 1, is_hot: 0, tags: '机器人,FAIR,产业大会', created_at: '2026-04-18 09:00:00', updated_at: '2026-04-18 09:00:00' },
    { id: 3, title: '活动预告｜液冷 2.0：废热资产化与算电协同创新论坛', content: '<p>随着智算中心功率密度持续攀升，液冷技术已成为AIDC基础设施的标配。本次论坛聚焦"液冷2.0"时代的两大核心命题：</p><ul><li>废热资产化：如何将数据中心产生的大量废热转化为可利用的能源资产</li><li>算电协同：探索算力调度与电力系统的深度耦合机制</li></ul><p>诚邀产业界与学术界专家共同探讨下一代绿色智算解决方案。</p>', summary: '聚焦液冷2.0时代废热资产化与算电协同创新', cover_image: '', category_id: 3, status: 'published', views: 187, is_featured: 0, is_hot: 1, tags: '液冷,数据中心,绿色算力', created_at: '2026-04-14 08:30:00', updated_at: '2026-04-14 08:30:00' },
    { id: 4, title: '社群邀请｜TechWeek专业观众群开放，预登记常见问题Q&A', content: '<p>TechWeek专业观众社群现已正式开放！无论你是AIDC从业者、技术研究员还是行业投资人，都可以加入我们的专业交流群。</p><p>本文汇总了预登记过程中的常见问题，帮助你快速完成注册并获取最新活动资讯。</p>', summary: 'TechWeek专业观众群开放，预登记常见问题Q&A', cover_image: '', category_id: 4, status: 'published', views: 142, is_featured: 0, is_hot: 0, tags: 'TechWeek,社群,行业交流', created_at: '2026-04-10 14:00:00', updated_at: '2026-04-10 14:00:00' },
    { id: 5, title: '2026中国智算中心产业发展白皮书发布：算力需求年增超200%', content: '<p>近日，中国信通院联合多家机构发布《2026中国智算中心产业发展白皮书》。报告指出，受大模型训练和推理需求驱动，中国智算中心算力需求年增长率超过200%。</p><p>白皮书从政策环境、技术趋势、市场格局、投资动向等维度进行了全面分析，并对未来3-5年的产业发展趋势做出了前瞻性预测。</p>', summary: '中国智算中心算力需求年增超200%，白皮书深度解读产业趋势', cover_image: '', category_id: 5, status: 'published', views: 456, is_featured: 1, is_hot: 1, tags: '智算中心,白皮书,算力', created_at: '2026-04-08 10:00:00', updated_at: '2026-04-08 10:00:00' },
    { id: 6, title: '英伟达B300系列GPU全面解析：下一代AI训练芯片性能跃升', content: '<p>英伟达正式发布B300系列GPU，面向下一代AI大模型训练场景。相比上一代，B300在FP8算力上提升了60%，显存带宽提升了45%。</p><p>本文从架构创新、性能基准、功耗优化、生态适配等多个角度，全面解析B300系列的技术突破和产业影响。</p>', summary: '英伟达B300系列GPU性能跃升，全面解析下一代AI训练芯片', cover_image: '', category_id: 2, status: 'published', views: 523, is_featured: 0, is_hot: 1, tags: 'GPU,英伟达,AI芯片,算力', created_at: '2026-04-05 09:00:00', updated_at: '2026-04-05 09:00:00' },
    { id: 7, title: '数据中心液冷渗透率突破35%：2026年Q1行业数据盘点', content: '<p>据最新行业统计，2026年第一季度中国新建数据中心中液冷技术渗透率已突破35%，较去年同期增长近15个百分点。</p><p>液冷技术正从高端选配走向普惠标配，推动整个AIDC产业向更高密度、更低PUE的方向演进。</p>', summary: '2026年Q1液冷渗透率突破35%，行业全面拥抱液冷时代', cover_image: '', category_id: 1, status: 'published', views: 389, is_featured: 0, is_hot: 0, tags: '液冷,数据中心,PUE,行业数据', created_at: '2026-04-02 08:00:00', updated_at: '2026-04-02 08:00:00' },
    { id: 8, title: '算力调度平台技术演进：从资源管理到智能编排', content: '<p>随着多云、混合云架构成为主流，算力调度平台正经历从传统资源管理向智能编排的技术演进。</p><p>本文梳理了算力调度平台的三代技术路线，分析了当前主流方案的优劣势，并展望了AI驱动的智能调度技术发展方向。</p>', summary: '算力调度平台正经历从资源管理向智能编排的技术演进', cover_image: '', category_id: 2, status: 'published', views: 267, is_featured: 0, is_hot: 0, tags: '算力调度,云计算,智能编排', created_at: '2026-03-28 10:00:00', updated_at: '2026-03-28 10:00:00' }
  ],
  banners: [],
  adminUsers: [{ id: 1, username: 'admin', password_hash: hashPassword('admin123'), created_at: '2026-01-01 00:00:00' }],
  guests: []
};

// 历史数据没有 published_at 时，沿用 created_at（北京时间墙上时钟）。
store.articles.forEach((article) => {
  if (!article.published_at) article.published_at = article.created_at || '';
});

function nowUtc8String() {
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 19).replace('T', ' ');
}

function toDatetimeLocal(value) {
  const match = String(value || '').trim().replace(' ', 'T').match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return match ? match[1] : '';
}

function publishTimeOf(article) {
  if (!article) return '';
  return article.published_at || article.created_at || '';
}

function parsePublishedAt(input) {
  if (input == null) return '';
  const match = String(input).trim().replace('T', ' ').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || '0');
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${match[1]}-${match[2]}-${match[3]} ${pad(hour)}:${pad(minute)}:${pad(second)}`;
}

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

// Create a simple SQL-like query interface
function createQuery(sql) {
  const lowerSql = sql.toLowerCase().trim();

  return {
    all: (...params) => {
      // SELECT queries
      if (lowerSql.startsWith('select')) {
        if (lowerSql.includes('from categories')) {
          if (lowerSql.includes('order by')) {
            return [...store.categories].sort((a, b) => a.sort_order - b.sort_order);
          }
          return store.categories;
        }
        if (lowerSql.includes('from articles')) {
          return articleQueryAll(sql, params);
        }
        if (lowerSql.includes('from banners')) {
          return store.banners;
        }
        if (lowerSql.includes('from guests')) {
          return store.guests;
        }
        if (lowerSql.includes('count(*)') && lowerSql.includes('categories')) {
          return [{ count: store.categories.length }];
        }
        if (lowerSql.includes('count(*)') && lowerSql.includes('articles')) {
          return [{ count: store.articles.length }];
        }
      }
      return [];
    },
    get: (...params) => {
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
    run: (...params) => {
      if (lowerSql.includes('insert into guests')) {
        const guest = {
          id: store.guests.length + 1,
          name: params[0], company: params[1] || '', title: params[2] || '',
          phone: params[3] || '', email: params[4] || '', wechat: params[5] || '',
          event_name: params[6] || '',
          registered_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        store.guests.push(guest);
        return { changes: 1 };
      }
      if (lowerSql.includes('update articles set views')) {
        const article = store.articles.find((item) => String(item.id) === String(params[0]));
        if (article) article.views = (article.views || 0) + 1;
        return { changes: article ? 1 : 0 };
      }
      if (lowerSql.includes('insert into articles')) {
        const [title, content, summary, cover_image, category_id, status, tags, is_featured, is_hot, published_at] = params;
        const now = nowUtc8String();
        const id = store.articles.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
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
        const [title, content, summary, cover_image, category_id, status, tags, is_featured, is_hot, published_at, id] = params;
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
      return { changes: 0 };
    }
  };
}

const db = {
  prepare: createQuery
};

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

module.exports = {
  db,
  hashPassword,
  nowUtc8String,
  toDatetimeLocal,
  parsePublishedAt,
  publishTimeOf,
  store
};