import { useEffect, useRef } from 'react';

interface Options {
  onScan: (code: string) => void;
  enabled?: boolean;
  maxGapMs?: number;
  minLength?: number;
  debounceMs?: number;
}

/**
 * Global Bluetooth/USB HID barcode scanner listener.
 * Detects rapid keyboard bursts terminated by `Enter` without hijacking
 * normal human typing inside `<input>`, `<textarea>`, or `<select>` fields.
 */
export function useHidBarcodeScanner({
  onScan,
  enabled = true,
  maxGapMs = 60,
  minLength = 4,
  debounceMs = 1200,
}: Options) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;
    let lastEmittedCode = '';
    let lastEmittedTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      const now = Date.now();
      const gap = now - lastKeyTime;

      if (gap > maxGapMs && buffer.length > 0) {
        buffer = '';
      }

      if (e.key === 'Enter') {
        if (buffer.length >= minLength && gap <= maxGapMs * 2) {
          const code = buffer.trim();
          buffer = '';
          lastKeyTime = now;
          if (code === lastEmittedCode && now - lastEmittedTime < debounceMs) {
            return;
          }
          lastEmittedCode = code;
          lastEmittedTime = now;
          if (isEditable) {
            e.preventDefault();
          }
          onScanRef.current(code);
        } else {
          buffer = '';
        }
        return;
      }

      // Only accumulate printable single characters
      if (e.key.length === 1) {
        // Ignore lone slow keystrokes inside inputs
        if (isEditable && gap > maxGapMs) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
        lastKeyTime = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, maxGapMs, minLength, debounceMs]);
}
