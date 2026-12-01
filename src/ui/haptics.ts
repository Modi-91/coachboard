/** Light haptic feedback on supported phones (Android). Silently ignored elsewhere. */
export function tapFeedback(pattern: number | number[] = 10): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Some browsers throw when vibration is blocked by a permission policy.
  }
}
