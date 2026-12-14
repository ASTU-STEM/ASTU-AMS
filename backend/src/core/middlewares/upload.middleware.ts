import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

export type UploadCategory = 'image' | 'document' | 'spreadsheet' | 'text';

const UPLOADS_DIR = path.join(process.cwd(), 'uploads');

// Ensure base upload directories exist
const baseDirs = [
  'profiles',
  'resumes',
  'certifications',
  'VerificationDocument',
  'Support',
  'cms',
  'logos',
  'verification',
  'documents',
  'cvs',
];
baseDirs.forEach((sub) => {
  const full = path.join(UPLOADS_DIR, sub);
  if (!fs.existsSync(full)) {
    fs.mkdirSync(full, { recursive: true });
  }
});

const CATEGORY_RULES: Record<
  UploadCategory,
  { extensions: Set<string>; mimes: Set<string> }
> = {
  image: {
    extensions: new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']),
    mimes: new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']),
  },
  document: {
    extensions: new Set(['.pdf', '.doc', '.docx']),
    mimes: new Set([
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]),
  },
  spreadsheet: {
    extensions: new Set(['.csv', '.xlsx', '.xls']),
    mimes: new Set([
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
    ]),
  },
  text: {
    extensions: new Set(['.txt', '.md']),
    mimes: new Set(['text/plain', 'text/markdown', 'text/x-markdown']),
  },
};

function isAllowedByCategories(
  file: Express.Multer.File,
  categories: UploadCategory[]
): boolean {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();

  // Explicitly block dangerous active content extensions regardless of MIME
  const blockedExts = new Set([
    '.svg', '.html', '.htm', '.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx',
    '.exe', '.bat', '.cmd', '.sh', '.ps1', '.php', '.py', '.rb', '.pl', '.dll', '.jar',
  ]);
  if (blockedExts.has(ext) || mime.includes('svg') || mime.includes('html') || mime.includes('javascript')) {
    return false;
  }

  for (const cat of categories) {
    const rule = CATEGORY_RULES[cat];
    if (rule.extensions.has(ext) && rule.mimes.has(mime)) {
      return true;
    }
    // Allow binary browser fallbacks ONLY when extension is explicitly validated
    if (
      (cat === 'document' || cat === 'spreadsheet') &&
      rule.extensions.has(ext) &&
      mime === 'application/octet-stream'
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Inspects file header magic bytes to catch MIME/extension spoofing.
 */
export function hasValidMagicBytes(buffer: Buffer, ext: string): boolean {
  const normalizedExt = ext.toLowerCase();
  if (buffer.length < 4) {
    return normalizedExt === '.csv' || normalizedExt === '.txt' || normalizedExt === '.md';
  }

  // Reject HTML / XML / Script payloads masquerading as other formats
  const headText = buffer.subarray(0, Math.min(256, buffer.length)).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    headText.startsWith('<svg') ||
    (headText.startsWith('<?xml') && normalizedExt !== '.docx' && normalizedExt !== '.xlsx')
  ) {
    return false;
  }

  if (normalizedExt === '.jpg' || normalizedExt === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (normalizedExt === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (normalizedExt === '.gif') {
    return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
  }
  if (normalizedExt === '.webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (normalizedExt === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (normalizedExt === '.docx' || normalizedExt === '.xlsx') {
    // ZIP container (PK\x03\x04)
    return buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05);
  }
  if (normalizedExt === '.doc' || normalizedExt === '.xls') {
    // OLE2 Compound Document or ZIP
    return (
      (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) ||
      (buffer[0] === 0x50 && buffer[1] === 0x4b)
    );
  }
  if (normalizedExt === '.csv' || normalizedExt === '.txt' || normalizedExt === '.md') {
    // Ensure not a binary executable (MZ / ELF / Mach-O)
    if ((buffer[0] === 0x4d && buffer[1] === 0x5a) || (buffer[0] === 0x7f && buffer[1] === 0x45)) {
      return false;
    }
    return true;
  }

  return false;
}

function collectUploadedFiles(req: Request): Express.Multer.File[] {
  const out: Express.Multer.File[] = [];
  if (req.file) out.push(req.file);
  if (Array.isArray(req.files)) {
    out.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((arr) => {
      if (Array.isArray(arr)) out.push(...arr);
    });
  }
  return out;
}

/**
 * Post-upload middleware verifying magic-byte signatures and deleting spoofed files from disk.
 */
export const validateUploadedFilesMagic = (req: Request, res: Response, next: NextFunction) => {
  const files = collectUploadedFiles(req);
  for (const file of files) {
    const ext = path.extname(file.originalname || file.filename || '').toLowerCase();
    let headerBuf: Buffer | null = null;
    try {
      if (file.buffer) {
        headerBuf = file.buffer.subarray(0, 512);
      } else if (file.path && fs.existsSync(file.path)) {
        const fd = fs.openSync(file.path, 'r');
        try {
          const buf = Buffer.alloc(512);
          const bytesRead = fs.readSync(fd, buf, 0, 512, 0);
          headerBuf = buf.subarray(0, bytesRead);
        } finally {
          fs.closeSync(fd);
        }
      }
    } catch {
      headerBuf = null;
    }

    if (!headerBuf || !hasValidMagicBytes(headerBuf, ext)) {
      // Remove all uploaded files for this failed request
      for (const f of files) {
        if (f.path && fs.existsSync(f.path)) {
          try { fs.unlinkSync(f.path); } catch {}
        }
      }
      return res.status(400).json({
        success: false,
        message: `Uploaded file "${path.basename(file.originalname || 'file')}" failed content signature verification.`,
      });
    }
  }
  return next();
};

export interface SecureUploadOptions {
  subdir?: string;
  categories?: UploadCategory[];
  maxFileSizeBytes?: number;
  memoryStorage?: boolean;
  resolveSubdir?: (file: Express.Multer.File) => string;
}

export function createSecureUpload(options: SecureUploadOptions = {}) {
  const {
    subdir = '',
    categories = ['image', 'document'],
    maxFileSizeBytes = 5 * 1024 * 1024,
    memoryStorage = false,
    resolveSubdir,
  } = options;

  const storage = memoryStorage
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (_req, file, cb) => {
          const sub = resolveSubdir ? resolveSubdir(file) : subdir;
          const targetDir = sub ? path.join(UPLOADS_DIR, sub) : UPLOADS_DIR;
          if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
          }
          cb(null, targetDir);
        },
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname || '').toLowerCase();
          const safeExt = /^[a-z0-9.]{2,10}$/.test(ext) ? ext : '';
          cb(null, `${file.fieldname}-${crypto.randomUUID()}${safeExt}`);
        },
      });

  return multer({
    storage,
    limits: { fileSize: maxFileSizeBytes },
    fileFilter: (_req, file, cb) => {
      if (!isAllowedByCategories(file, categories)) {
        return cb(
          new Error(
            `Unsupported or disallowed file type for "${file.fieldname}". Only validated ${categories.join('/')} files are permitted.`
          )
        );
      }
      cb(null, true);
    },
  });
}

// Default profile/alumni upload middleware preserving existing fieldname routing with strict filtering
export const uploadMiddleware = createSecureUpload({
  categories: ['image', 'document'],
  maxFileSizeBytes: 5 * 1024 * 1024,
  resolveSubdir: (file) => {
    if (file.fieldname === 'avatar' || file.fieldname === 'profilePicture') return 'profiles';
    if (file.fieldname === 'resume' || file.fieldname === 'cv') return 'resumes';
    if (file.fieldname === 'certificateImage' || file.fieldname === 'certificationImage') return 'certifications';
    if (file.fieldname === 'documentFile') return 'documents';
    return '';
  },
});
