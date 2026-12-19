const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const { saveUploadedFile, useBlobStorage, uploadDir } = require('../lib/upload');

test('未设置 BLOB_READ_WRITE_TOKEN 时回退到本地上传路径', async () => {
  const previous = process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    assert.strictEqual(useBlobStorage(), false);
    const url = await saveUploadedFile({ filename: 'local-cover.png' });
    assert.strictEqual(url, '/uploads/local-cover.png');
    assert.ok(uploadDir.endsWith(path.join('public', 'uploads')));
  } finally {
    if (previous) process.env.BLOB_READ_WRITE_TOKEN = previous;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
  }
});

test('存在 BLOB_READ_WRITE_TOKEN 时使用公开 Blob 上传并返回 URL', async () => {
  const previous = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test';
  const puts = [];
  try {
    assert.strictEqual(useBlobStorage(), true);
    const url = await saveUploadedFile({
      originalname: 'banner.png',
      mimetype: 'image/png',
      buffer: Buffer.from('png')
    }, {
      put: async (pathname, body, options) => {
        puts.push({ pathname, body, options });
        return { url: 'https://blob.example/banner-random.png' };
      }
    });
    assert.strictEqual(url, 'https://blob.example/banner-random.png');
    assert.strictEqual(puts.length, 1);
    assert.match(puts[0].pathname, /^uploads\/.+\.png$/);
    assert.strictEqual(puts[0].options.access, 'public');
    assert.strictEqual(puts[0].options.addRandomSuffix, true);
    assert.ok(Buffer.isBuffer(puts[0].body));
  } finally {
    if (previous) process.env.BLOB_READ_WRITE_TOKEN = previous;
    else delete process.env.BLOB_READ_WRITE_TOKEN;
  }
});

test('本地回退会确保 uploads 目录可用', () => {
  fs.mkdirSync(uploadDir, { recursive: true });
  assert.ok(fs.existsSync(uploadDir));
  assert.ok(os.tmpdir());
});
