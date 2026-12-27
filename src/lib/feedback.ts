/**
 * Lightweight audio beep & haptic vibration feedback for POS barcode scanning.
 */
export function playScanFeedback(ok: boolean): void {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(ok ? 40 : [60, 40, 60]);
    }
  } catch {
    // ignore unsupported vibration
  }

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'square';
    osc.frequency.value = ok ? 1040 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.08 : 0.18));
    window.setTimeout(() => void ctx.close(), 300);
  } catch {
    // ignore autoplay restriction
  }
}
