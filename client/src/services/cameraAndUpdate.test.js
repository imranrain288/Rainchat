import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFitZoomLevel,
  buildCameraVideoConstraints,
  applyFitCameraZoom,
} from './cameraZoom.service.js';
import { shouldNotifyForVersion } from './appUpdate.service.js';

test('computeFitZoomLevel selects 1x fit zoom when supported and falls back to hardware minimum', () => {
  assert.equal(computeFitZoomLevel({ min: 0.6, max: 8 }), 1);
  assert.equal(computeFitZoomLevel({ min: 1, max: 4 }), 1);
  assert.equal(computeFitZoomLevel({ min: 1.2, max: 5 }), 1.2);
  assert.equal(computeFitZoomLevel(null), null);
  assert.equal(computeFitZoomLevel({ min: 5, max: 1 }), null);
});

test('buildCameraVideoConstraints uses natural 4:3 sensor aspect without forced crop', () => {
  const portrait = buildCameraVideoConstraints({ facingMode: 'user', portrait: true });
  assert.equal(portrait.width.ideal, 720);
  assert.equal(portrait.height.ideal, 960);
  assert.equal(portrait.aspectRatio.ideal, 3 / 4);
  assert.equal(portrait.resizeMode, 'none');

  const landscape = buildCameraVideoConstraints({ facingMode: 'environment', portrait: false });
  assert.equal(landscape.width.ideal, 960);
  assert.equal(landscape.height.ideal, 720);
  assert.equal(landscape.aspectRatio.ideal, 4 / 3);
});

test('applyFitCameraZoom applies 1x hardware zoom constraint when track supports zoom', async () => {
  let applied = null;
  const fakeStream = {
    getVideoTracks: () => [
      {
        getCapabilities: () => ({ zoom: { min: 1, max: 6 } }),
        applyConstraints: async (constraints) => {
          applied = constraints;
        },
      },
    ],
  };

  await applyFitCameraZoom(fakeStream);
  assert.deepEqual(applied, { advanced: [{ zoom: 1 }] });
});

test('shouldNotifyForVersion only notifies when a genuinely newer version arrives after first install', () => {
  assert.equal(shouldNotifyForVersion('2.2.0', ''), false);
  assert.equal(shouldNotifyForVersion('2.1.0', '2.1.0'), false);
  assert.equal(shouldNotifyForVersion('2.2.0', '2.1.0'), true);
  assert.equal(shouldNotifyForVersion('2.2.0', '2.1.0', '2.2.0'), false);
});
