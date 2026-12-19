const session = require('express-session');

class PostgresSessionStore extends session.Store {
  constructor(options = {}) {
    super(options);
    this.query = options.query;
    this.ttlMs = options.ttlMs || 24 * 60 * 60 * 1000;
  }

  async ensure() {
    if (typeof this.query !== 'function') {
      throw new Error('Postgres session store 需要 query 函数');
    }
  }

  get(sid, callback) {
    this.ensure()
      .then(() => this.query('SELECT sess, expire FROM sessions WHERE sid = $1', [sid]))
      .then(async (rows) => {
        const row = rows && rows[0];
        if (!row) return callback(null, null);
        if (row.expire && new Date(row.expire).getTime() <= Date.now()) {
          await this.query('DELETE FROM sessions WHERE sid = $1', [sid]);
          return callback(null, null);
        }
        const sess = typeof row.sess === 'string' ? JSON.parse(row.sess) : row.sess;
        callback(null, sess);
      })
      .catch((err) => callback(err));
  }

  set(sid, sess, callback) {
    const maxAge = sess && sess.cookie && sess.cookie.maxAge;
    const ttl = Number.isFinite(maxAge) ? maxAge : this.ttlMs;
    const expire = new Date(Date.now() + ttl).toISOString();
    this.ensure()
      .then(() => this.query(
        `INSERT INTO sessions (sid, sess, expire)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expire = EXCLUDED.expire`,
        [sid, JSON.stringify(sess), expire]
      ))
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  destroy(sid, callback) {
    this.ensure()
      .then(() => this.query('DELETE FROM sessions WHERE sid = $1', [sid]))
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  touch(sid, sess, callback) {
    this.set(sid, sess, callback);
  }
}

function createSessionStore(db) {
  if (!db || db.mode() !== 'postgres') return undefined;
  return new PostgresSessionStore({
    query: async (text, params) => {
      await db.init();
      return db.query(text, params);
    }
  });
}

module.exports = {
  PostgresSessionStore,
  createSessionStore
};
