import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';

export type SupportedDocumentType = 'pdf' | 'png' | 'jpeg' | 'webp';

interface SignatureSpec {
  type: SupportedDocumentType;
  canonicalExt: string;
  allowedExtensions: readonly string[];
  allowedMimeTypes: readonly string[];
}

const SUPPORTED_SPECS: readonly SignatureSpec[] = [
  {
    type: 'pdf',
    canonicalExt: 'pdf',
    allowedExtensions: ['.pdf'],
    allowedMimeTypes: ['application/pdf'],
  },
  {
    type: 'png',
    canonicalExt: 'png',
    allowedExtensions: ['.png'],
    allowedMimeTypes: ['image/png'],
  },
  {
    type: 'jpeg',
    canonicalExt: 'jpg',
    allowedExtensions: ['.jpg', '.jpeg'],
    allowedMimeTypes: ['image/jpeg'],
  },
  {
    type: 'webp',
    canonicalExt: 'webp',
    allowedExtensions: ['.webp'],
    allowedMimeTypes: ['image/webp'],
  },
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_KEY_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$/i;

const workspaceUuidSchema = z.string().regex(UUID_REGEX);

export interface ValidatedUpload {
  buffer: Buffer;
  detectedType: SupportedDocumentType;
  canonicalExt: string;
  mimeType: string;
  sizeBytes: number;
  sanitizedOriginalName: string;
}

export interface StoredPrivateFile {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sanitizedOriginalName: string;
}

export function detectFileSignature(buffer: Buffer): SupportedDocumentType | null {
  // %PDF- (0x25 0x50 0x44 0x46 0x2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return 'pdf';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

export function sanitizeOriginalFilename(originalName: string): string {
  const baseName = path.basename(originalName);
  const cleaned = baseName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'document';
}

export function validateUploadedFile(file: Express.Multer.File): ValidatedUpload {
  const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
  if (file.buffer.length === 0) {
    throw new BadRequestError('Uploaded file must not be empty', 'EMPTY_FILE');
  }
  if (file.buffer.length > maxBytes) {
    throw new BadRequestError(
      `Uploaded file exceeds maximum allowed size of ${env.MAX_UPLOAD_MB.toString()} MB`,
      'FILE_TOO_LARGE',
    );
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const mime = file.mimetype.toLowerCase();
  const detectedType = detectFileSignature(file.buffer);

  if (!detectedType) {
    throw new BadRequestError(
      'Unsupported or invalid file signature. Allowed formats: PDF, PNG, JPEG, WEBP',
      'INVALID_FILE_SIGNATURE',
    );
  }

  const spec = SUPPORTED_SPECS.find((s) => s.type === detectedType);
  if (!spec) {
    throw new BadRequestError('Unsupported document format', 'UNSUPPORTED_FILE_TYPE');
  }

  if (!spec.allowedExtensions.includes(ext)) {
    throw new BadRequestError(
      `File extension '${ext || '(none)'}' does not match detected '${detectedType}' signature`,
      'FILE_EXTENSION_MISMATCH',
    );
  }

  if (!spec.allowedMimeTypes.includes(mime)) {
    throw new BadRequestError(
      `MIME type '${mime}' does not match detected '${detectedType}' signature`,
      'FILE_MIME_MISMATCH',
    );
  }

  return {
    buffer: file.buffer,
    detectedType,
    canonicalExt: spec.canonicalExt,
    mimeType: spec.allowedMimeTypes[0] ?? mime,
    sizeBytes: file.buffer.length,
    sanitizedOriginalName: sanitizeOriginalFilename(file.originalname),
  };
}

export function getUploadRoot(baseDir: string = env.UPLOAD_DIR): string {
  return path.resolve(baseDir);
}

export function resolvePrivateFilePath(
  storageKey: string,
  baseDir: string = env.UPLOAD_DIR,
): string {
  if (!STORAGE_KEY_REGEX.test(storageKey)) {
    throw new BadRequestError('Invalid document storage key', 'INVALID_STORAGE_KEY');
  }

  const uploadRoot = getUploadRoot(baseDir);
  const resolved = path.resolve(uploadRoot, storageKey);
  const rootPrefix = uploadRoot.endsWith(path.sep) ? uploadRoot : `${uploadRoot}${path.sep}`;

  if (!resolved.startsWith(rootPrefix)) {
    throw new BadRequestError('Path traversal detected in storage key', 'PATH_TRAVERSAL_BLOCKED');
  }

  return resolved;
}

export async function savePrivateFile(
  workspaceId: string,
  validated: ValidatedUpload,
  baseDir: string = env.UPLOAD_DIR,
): Promise<StoredPrivateFile> {
  if (!workspaceUuidSchema.safeParse(workspaceId).success) {
    throw new BadRequestError('Invalid workspace ID for file storage', 'INVALID_WORKSPACE_ID');
  }

  const filename = `${crypto.randomUUID()}.${validated.canonicalExt}`;
  const storageKey = `${workspaceId}/${filename}`;
  const targetPath = resolvePrivateFilePath(storageKey, baseDir);

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, validated.buffer, { flag: 'wx' });

  return {
    storageKey,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    sanitizedOriginalName: validated.sanitizedOriginalName,
  };
}

export async function readPrivateFile(
  storageKey: string,
  baseDir: string = env.UPLOAD_DIR,
): Promise<Buffer> {
  const filePath = resolvePrivateFilePath(storageKey, baseDir);
  try {
    return await fs.readFile(filePath);
  } catch {
    throw new NotFoundError('Stored invoice document not found', 'DOCUMENT_NOT_FOUND');
  }
}

export async function deletePrivateFileIfExists(
  storageKey: string,
  baseDir: string = env.UPLOAD_DIR,
): Promise<void> {
  const filePath = resolvePrivateFilePath(storageKey, baseDir);
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
}
