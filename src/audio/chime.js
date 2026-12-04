/**
 * Optimized Standard Haptics Engine
 * Zero external dependencies, zero synthesized audio SFX.
 * Uses subtle, battery-friendly tactile vibration patterns via navigator.vibrate.
 */

function triggerHaptic(pattern, isEnabled = true) {
  if (!isEnabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration safely ignored on unsupported devices
  }
}

export function playTapSound(isEnabled = true) {
  triggerHaptic(8, isEnabled);
}

export function playTaskCompleteSound(isEnabled = true) {
  triggerHaptic([12, 24, 16], isEnabled);
}

export function playMilestoneCelebrationSound(isEnabled = true) {
  triggerHaptic([18, 30, 18, 30, 35], isEnabled);
}

export function playUntickSound(isEnabled = true) {
  triggerHaptic(6, isEnabled);
}

export function playStepTransitionSound(isEnabled = true) {
  triggerHaptic(10, isEnabled);
}

export function playAiLaunchSound(isEnabled = true) {
  triggerHaptic([10, 24, 14], isEnabled);
}
