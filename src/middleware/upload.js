import multer from 'multer';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const IMAGE_TYPE_MESSAGE = 'Only JPEG, PNG, GIF, and WebP images are allowed.';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

/**
 * Identify a JPEG, PNG, GIF, or WebP from its leading bytes.
 * The multipart Content-Type is client-controlled, so it is not consulted.
 * @param {Buffer | Uint8Array | null | undefined} buffer
 * @returns {'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | null}
 */
export function imageMimeType(buffer) {
    if (!buffer || buffer.length < 12) return null;
    const b = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (
        b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
        b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
    ) return 'image/png';
    if (
        b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
        (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61
    ) return 'image/gif';
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

export class ImageRejectedError extends Error {
    constructor(message = IMAGE_TYPE_MESSAGE) {
        super(message);
        this.name = 'ImageRejectedError';
        this.statusCode = 400;
    }
}

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 }
});

/**
 * Parse one optional image field. A missing file continues the request.
 * A present file that is not JPEG, PNG, GIF, or WebP fails the whole request.
 * @param {string} field
 */
export function singleImage(field) {
    const parse = imageUpload.single(field);
    return (req, res, next) => {
        parse(req, res, (err) => {
            if (err) return next(err);
            if (!req.file) return next();
            const detected = imageMimeType(req.file.buffer);
            if (!detected || !ALLOWED_IMAGE_TYPES.has(detected)) {
                return next(new ImageRejectedError());
            }
            req.file.mimetype = detected;
            return next();
        });
    };
}
