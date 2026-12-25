export interface OffTrackAlertInput {
  deviationMeters: number;
  thresholdMeters?: number;
  triggerAfterSec?: number;
  repeatIntervalSec?: number;
  elapsedOffTrackSec: number;
  lastAlertAtSec: number | null;
  deltaSec: number;
  isMuted: boolean;
}

export interface OffTrackAlertState {
  isOffTrack: boolean;
  nextElapsedOffTrackSec: number;
  alarmActive: boolean;
  shouldTriggerAlarm: boolean;
  nextLastAlertAtSec: number | null;
  secondsUntilAlarm: number;
}

/**
 * Pure state machine for sustained off-track safety alerts:
 * triggers haptic + audible alarm when deviation exceeds threshold (default 60m)
 * continuously for >= 30 seconds, repeating every 15 seconds until back on track or muted.
 */
export function evaluateOffTrackAlertState(input: OffTrackAlertInput): OffTrackAlertState {
  const threshold = input.thresholdMeters ?? 60;
  const triggerAfter = input.triggerAfterSec ?? 30;
  const repeatInterval = input.repeatIntervalSec ?? 15;
  const delta = Math.max(0, input.deltaSec);

  if (input.deviationMeters <= threshold) {
    return {
      isOffTrack: false,
      nextElapsedOffTrackSec: 0,
      alarmActive: false,
      shouldTriggerAlarm: false,
      nextLastAlertAtSec: null,
      secondsUntilAlarm: triggerAfter,
    };
  }

  const nextElapsed = input.elapsedOffTrackSec + delta;
  const alarmActive = nextElapsed >= triggerAfter;
  const secondsUntilAlarm = Math.max(0, Math.ceil(triggerAfter - nextElapsed));

  let shouldTriggerAlarm = false;
  let nextLastAlertAtSec = input.lastAlertAtSec;

  if (alarmActive && !input.isMuted) {
    if (
      input.lastAlertAtSec === null ||
      nextElapsed - input.lastAlertAtSec >= repeatInterval
    ) {
      shouldTriggerAlarm = true;
      nextLastAlertAtSec = nextElapsed;
    }
  }

  return {
    isOffTrack: true,
    nextElapsedOffTrackSec: nextElapsed,
    alarmActive,
    shouldTriggerAlarm,
    nextLastAlertAtSec,
    secondsUntilAlarm,
  };
}

let sharedAlertAudioCtx: AudioContext | null = null;

/**
 * Triggers mobile haptic vibration pattern + dual-tone Web Audio alert beep
 * for off-track survival warnings. Fails silently on restricted devices.
 */
export function triggerOffTrackHapticAndBeep(): void {
  // 1. Mobile Haptic Vibration Pattern (3 urgent pulses)
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([320, 140, 320, 140, 520]);
    }
  } catch {
    // Ignore vibration restrictions
  }

  // 2. High-Contrast Audible Dual-Tone Beep (1.85 kHz -> 2.45 kHz)
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAlertAudioCtx) {
      sharedAlertAudioCtx = new AudioCtx();
    }
    const ctx = sharedAlertAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const pulses = [
      { start: 0, dur: 0.16, freq: 1850 },
      { start: 0.22, dur: 0.16, freq: 2450 },
      { start: 0.44, dur: 0.24, freq: 1850 },
    ];

    for (const p of pulses) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(p.freq, now + p.start);
      gain.gain.setValueAtTime(0.001, now + p.start);
      gain.gain.linearRampToValueAtTime(0.14, now + p.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + p.start + p.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + p.start);
      osc.stop(now + p.start + p.dur + 0.01);
    }
  } catch {
    // Ignore autoplay/audio limitations
  }
}
