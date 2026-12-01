/** Platform detection used to explain how to install the app. */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari exposes a non-standard flag
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIos(
  userAgent = navigator.userAgent,
  maxTouchPoints = navigator.maxTouchPoints,
): boolean {
  // iPadOS 13+ reports itself as macOS but has touch points.
  return (
    /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
  );
}
