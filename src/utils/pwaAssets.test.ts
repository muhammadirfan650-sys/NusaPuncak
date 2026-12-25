import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const publicDir = path.resolve(process.cwd(), 'public');

function readPngInfo(relPath: string) {
  const fullPath = path.join(publicDir, relPath);
  assert.ok(fs.existsSync(fullPath), `Missing icon file: public/${relPath}`);
  const buf = fs.readFileSync(fullPath);
  // Standard PNG signature
  const sig = buf.subarray(0, 8);
  assert.deepEqual(
    Array.from(sig),
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    `Invalid PNG header in public/${relPath}`
  );
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height, bytes: buf.length };
}

test('all PWA and Apple Touch PNG icons exist with exact resolutions and real artwork', () => {
  const expected: Array<{ file: string; size: number; minBytes: number }> = [
    { file: 'icons/mountblanc-192.png', size: 192, minBytes: 8000 },
    { file: 'icons/mountblanc-512.png', size: 512, minBytes: 30000 },
    { file: 'icons/mountblanc-maskable-192.png', size: 192, minBytes: 8000 },
    { file: 'icons/mountblanc-maskable-512.png', size: 512, minBytes: 30000 },
    { file: 'icons/apple-touch-icon-180.png', size: 180, minBytes: 8000 },
    { file: 'apple-touch-icon.png', size: 180, minBytes: 8000 },
    { file: 'pwa-192x192.png', size: 192, minBytes: 8000 },
    { file: 'pwa-512x512.png', size: 512, minBytes: 30000 },
    { file: 'pwa-maskable-512x512.png', size: 512, minBytes: 30000 },
    { file: 'favicon-32x32.png', size: 32, minBytes: 600 },
  ];

  for (const item of expected) {
    const info = readPngInfo(item.file);
    assert.equal(info.width, item.size, `${item.file} width mismatch`);
    assert.equal(info.height, item.size, `${item.file} height mismatch`);
    assert.ok(
      info.bytes >= item.minBytes,
      `${item.file} looks like a blank/solid placeholder (${info.bytes} bytes < ${item.minBytes})`
    );
  }
});

test('favicon.ico exists and contains valid ICO header', () => {
  const icoPath = path.join(publicDir, 'favicon.ico');
  assert.ok(fs.existsSync(icoPath), 'Missing public/favicon.ico');
  const buf = fs.readFileSync(icoPath);
  assert.equal(buf.readUInt16LE(0), 0, 'ICO reserved bytes must be 0');
  assert.equal(buf.readUInt16LE(2), 1, 'ICO type must be 1');
  assert.ok(buf.readUInt16LE(4) >= 2, 'ICO should include multiple sizes');
});

test('index.html declares PNG, ICO, SVG, and 180x180 apple-touch-icon links', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
  assert.match(html, /rel="icon"[^>]*href="\/favicon\.ico"/);
  assert.match(html, /rel="icon"[^>]*type="image\/svg\+xml"[^>]*href="\/icon\.svg"/);
  assert.match(html, /rel="icon"[^>]*sizes="32x32"[^>]*href="\/favicon-32x32\.png"/);
  assert.match(html, /rel="icon"[^>]*sizes="192x192"[^>]*href="\/icons\/mountblanc-192\.png"/);
  assert.match(
    html,
    /rel="apple-touch-icon"[^>]*sizes="180x180"[^>]*href="\/icons\/apple-touch-icon-180\.png"/
  );
});
