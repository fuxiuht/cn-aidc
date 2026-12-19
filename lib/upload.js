const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadDir = path.join(__dirname, '../public/uploads');
const FILE_LIMIT = 10 * 1024 * 1024;

function useBlobStorage() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function ensureUploadDir() {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      ensureUploadDir();
      cb(null, uploadDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '');
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + ext);
  }
});

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: FILE_LIMIT }
});

const diskUpload = multer({
  storage: diskStorage,
  limits: { fileSize: FILE_LIMIT }
});

function uploadSingle(fieldName) {
  return (req, res, next) => {
    const uploader = useBlobStorage() ? memoryUpload : diskUpload;
    uploader.single(fieldName)(req, res, next);
  };
}

async function saveUploadedFile(file, deps = {}) {
  if (!file) return '';
  if (useBlobStorage()) {
    const put = deps.put || require('@vercel/blob').put;
    const ext = path.extname(file.originalname || '');
    const pathname = `uploads/${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
    const blob = await put(pathname, file.buffer, {
      access: 'public',
      addRandomSuffix: true,
      contentType: file.mimetype
    });
    return blob.url;
  }
  if (file.filename) return '/uploads/' + file.filename;
  return '';
}

module.exports = {
  uploadDir,
  useBlobStorage,
  uploadSingle,
  saveUploadedFile
};
