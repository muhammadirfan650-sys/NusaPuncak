import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateOffTrackAlertState } from './offTrackAlert';

test('evaluateOffTrackAlertState resets cleanly when hiker is on-track (<= 60m)', () => {
  const res = evaluateOffTrackAlertState({
    deviationMeters: 42,
    elapsedOffTrackSec: 25,
    lastAlertAtSec: 30,
    deltaSec: 1,
    isMuted: false,
  });

  assert.equal(res.isOffTrack, false);
  assert.equal(res.nextElapsedOffTrackSec, 0);
  assert.equal(res.alarmActive, false);
  assert.equal(res.shouldTriggerAlarm, false);
  assert.equal(res.nextLastAlertAtSec, null);
  assert.equal(res.secondsUntilAlarm, 30);
});

test('evaluateOffTrackAlertState triggers haptic/beep alarm only after 30s sustained deviation > 60m and repeats every 15s', () => {
  // 29 seconds off-track -> warning active, alarm NOT yet triggered
  const at29 = evaluateOffTrackAlertState({
    deviationMeters: 78,
    elapsedOffTrackSec: 28,
    lastAlertAtSec: null,
    deltaSec: 1,
    isMuted: false,
  });
  assert.equal(at29.isOffTrack, true);
  assert.equal(at29.nextElapsedOffTrackSec, 29);
  assert.equal(at29.alarmActive, false);
  assert.equal(at29.shouldTriggerAlarm, false);
  assert.equal(at29.secondsUntilAlarm, 1);

  // 30 seconds off-track -> alarm triggers!
  const at30 = evaluateOffTrackAlertState({
    deviationMeters: 82,
    elapsedOffTrackSec: at29.nextElapsedOffTrackSec,
    lastAlertAtSec: at29.nextLastAlertAtSec,
    deltaSec: 1,
    isMuted: false,
  });
  assert.equal(at30.alarmActive, true);
  assert.equal(at30.shouldTriggerAlarm, true);
  assert.equal(at30.nextLastAlertAtSec, 30);
  assert.equal(at30.secondsUntilAlarm, 0);

  // 44 seconds off-track -> still active, not yet repeat interval
  const at44 = evaluateOffTrackAlertState({
    deviationMeters: 85,
    elapsedOffTrackSec: 43,
    lastAlertAtSec: at30.nextLastAlertAtSec,
    deltaSec: 1,
    isMuted: false,
  });
  assert.equal(at44.alarmActive, true);
  assert.equal(at44.shouldTriggerAlarm, false);

  // 45 seconds off-track -> repeats alarm!
  const at45 = evaluateOffTrackAlertState({
    deviationMeters: 85,
    elapsedOffTrackSec: 44,
    lastAlertAtSec: at44.nextLastAlertAtSec,
    deltaSec: 1,
    isMuted: false,
  });
  assert.equal(at45.shouldTriggerAlarm, true);
  assert.equal(at45.nextLastAlertAtSec, 45);
});

test('evaluateOffTrackAlertState suppresses sound/haptic trigger when muted while keeping alarmActive true', () => {
  const muted = evaluateOffTrackAlertState({
    deviationMeters: 95,
    elapsedOffTrackSec: 30,
    lastAlertAtSec: null,
    deltaSec: 1,
    isMuted: true,
  });
  assert.equal(muted.isOffTrack, true);
  assert.equal(muted.alarmActive, true);
  assert.equal(muted.shouldTriggerAlarm, false);
});
