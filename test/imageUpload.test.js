import { Readable } from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';

import { IMAGE_TYPE_MESSAGE, imageMimeType, singleImage } from '../src/middleware/upload.js';

const PNG = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const GIF = Buffer.concat([Buffer.from('GIF89a', 'ascii'), Buffer.alloc(8)]);
const WEBP = Buffer.concat([Buffer.from('RIFF', 'ascii'), Buffer.alloc(4), Buffer.from('WEBP', 'ascii')]);
const SCRIPT = Buffer.from('<?php echo "no"; ?>\nnot an image!!');

function multipart(parts) {
    const boundary = '----imagetest';
    const chunks = [];
    for (const part of parts) {
        const disposition = part.filename
            ? `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: ${part.type}\r\n\r\n`
            : `Content-Disposition: form-data; name="${part.name}"\r\n\r\n`;
        chunks.push(Buffer.from(`--${boundary}\r\n${disposition}`));
        chunks.push(Buffer.from(part.body));
        chunks.push(Buffer.from('\r\n'));
    }
    chunks.push(Buffer.from(`--${boundary}--\r\n`));
    return {
        contentType: `multipart/form-data; boundary=${boundary}`,
        body: Buffer.concat(chunks)
    };
}

function submit(contentType, body) {
    const req = Readable.from([body]);
    req.headers = { 'content-type': contentType, 'content-length': String(body.length) };
    req.method = 'POST';
    req.url = '/suggestions';
    return new Promise((resolve) => {
        singleImage('screenshot')(req, {}, (err) => {
            if (err) {
                resolve({
                    status: err.statusCode || 500,
                    json: { success: false, message: err.message, stored: undefined }
                });
                return;
            }
            resolve({
                status: 201,
                json: { stored: true, type: req.file ? req.file.mimetype : null }
            });
        });
    });
}

test('imageMimeType accepts only real JPEG, PNG, GIF, and WebP headers', () => {
    assert.equal(imageMimeType(JPEG), 'image/jpeg');
    assert.equal(imageMimeType(PNG), 'image/png');
    assert.equal(imageMimeType(GIF), 'image/gif');
    assert.equal(imageMimeType(WEBP), 'image/webp');
    assert.equal(imageMimeType(SCRIPT), null);
    assert.equal(imageMimeType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
    assert.equal(imageMimeType(Buffer.alloc(0)), null);
});

test('a text-only suggestion is accepted', async () => {
    const { contentType, body } = multipart([{ name: 'message', body: 'hello there' }]);
    const result = await submit(contentType, body);
    assert.equal(result.status, 201);
    assert.equal(result.json.stored, true);
    assert.equal(result.json.type, null);
});

test('a real PNG is accepted and its declared type is replaced by the detected type', async () => {
    const { contentType, body } = multipart([
        { name: 'screenshot', filename: 'shot.php', type: 'application/octet-stream', body: PNG }
    ]);
    const result = await submit(contentType, body);
    assert.equal(result.status, 201);
    assert.equal(result.json.type, 'image/png');
});

test('a script labeled as an image rejects the whole request and stores nothing', async () => {
    const { contentType, body } = multipart([
        { name: 'screenshot', filename: 'shell.php', type: 'image/png', body: SCRIPT }
    ]);
    const result = await submit(contentType, body);
    assert.equal(result.status, 400);
    assert.equal(result.json.success, false);
    assert.equal(result.json.message, IMAGE_TYPE_MESSAGE);
    assert.equal(result.json.stored, undefined);
});
