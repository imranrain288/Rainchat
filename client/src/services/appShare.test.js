import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAppPackageFile,
  formatFileSize,
  encodeAppAttachmentContent,
  parseAppAttachmentContent,
  resolveAttachmentUrl,
} from './appShare.service.js';

test('isAppPackageFile detects APK and desktop/mobile app packages regardless of empty MIME', () => {
  assert.equal(isAppPackageFile({ name: 'Conversa-v2.apk', type: '' }), true);
  assert.equal(isAppPackageFile({ name: 'app.xapk', type: 'application/octet-stream' }), true);
  assert.equal(isAppPackageFile({ name: 'installer.exe', type: '' }), true);
  assert.equal(isAppPackageFile({ name: 'bundle.aab', type: '' }), true);
  assert.equal(isAppPackageFile({ name: 'photo.jpg', type: 'image/jpeg' }), false);
  assert.equal(isAppPackageFile({ name: 'notes.pdf', type: 'application/pdf' }), false);
});

test('encodeAppAttachmentContent and parseAppAttachmentContent round-trip metadata cleanly', () => {
  const encoded = encodeAppAttachmentContent({
    url: '/uploads/apps/12345_Conversa.apk',
    fileName: 'Conversa.apk',
    fileSize: 18_500_000,
    ext: 'apk',
  });
  const parsed = parseAppAttachmentContent(encoded, 'Conversa.apk');
  assert.deepEqual(parsed, {
    isAppPackage: true,
    url: '/uploads/apps/12345_Conversa.apk',
    name: 'Conversa.apk',
    size: 18_500_000,
    ext: 'apk',
  });

  // Regular non-app documents return null
  assert.equal(parseAppAttachmentContent('data:application/pdf;base64,abc', 'report.pdf'), null);
});

test('formatFileSize and resolveAttachmentUrl format sizes and origins accurately', () => {
  assert.equal(formatFileSize(1024 * 1024 * 14.5), '14.5 MB');
  assert.equal(formatFileSize(512 * 1024), '512.0 KB');
  assert.equal(
    resolveAttachmentUrl('/uploads/apps/test.apk', 'https://api.example.com/'),
    'https://api.example.com/uploads/apps/test.apk'
  );
  assert.equal(
    resolveAttachmentUrl('https://cdn.example.com/app.apk', 'https://api.example.com'),
    'https://cdn.example.com/app.apk'
  );
});
