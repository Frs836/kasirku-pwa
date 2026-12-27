import { useEffect, useId, useRef, useState } from 'react';
import { CameraOff, Check, Flashlight, FlashlightOff, RotateCcw, X } from 'lucide-react';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface Props {
  title?: string;
  /** When true (e.g. registering a new product), shows a confirm step before accepting. */
  requireConfirm?: boolean;
  /** Number of consecutive matching frames required before accepting a read. */
  consensusFrames?: number;
  onDetected: (code: string, multiplier?: number) => void;
  onClose: () => void;
  debounceMs?: number;
}

/** Validates standard EAN-13 / EAN-8 / UPC-A check digits to reject blurry misreads. */
function isPlausibleBarcode(code: string): boolean {
  if (code.length < 4) return false;
  if (/^\d{8}$/.test(code) || /^\d{12}$/.test(code) || /^\d{13}$/.test(code)) {
    const digits = code.split('').map(Number);
    const check = digits[digits.length - 1];
    let sum = 0;
    const body = digits.slice(0, -1);
    const oddWeight = code.length === 13 ? 1 : 3;
    const evenWeight = code.length === 13 ? 3 : 1;
    body.forEach((d, idx) => {
      sum += d * (idx % 2 === 0 ? oddWeight : evenWeight);
    });
    const expected = (10 - (sum % 10)) % 10;
    return check === expected;
  }
  return true;
}

/**
 * Real-time web camera barcode scanner:
 * - Multi-frame consensus (requires 2-3 identical consecutive reads) + EAN/UPC check-digit validation
 * - Optional confirmation preview (`requireConfirm`) when registering new products
 * - Optional qty multiplier (`x1, x2, x3, x5, x10`) when used in POS
 */
export function BarcodeScannerModal({
  title = 'Scan Barcode Kamera',
  requireConfirm = false,
  consensusFrames = 3,
  onDetected,
  onClose,
  debounceMs = 1200,
}: Props) {
  const readerId = `kasirku-qr-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const html5Ref = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const streakRef = useRef<{ code: string; count: number }>({ code: '', count: 0 });
  const pausedRef = useRef(false);

  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [mode, setMode] = useState<'native' | 'html5' | 'error'>('native');
  const [errorMsg, setErrorMsg] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [multiplier, setMultiplier] = useState(1);
  const multiplierRef = useRef(1);
  multiplierRef.current = multiplier;

  const handleCandidate = (raw: string) => {
    if (pausedRef.current) return;
    const code = raw.trim();
    if (!code || !isPlausibleBarcode(code)) return;

    // Multi-frame consensus to prevent single-frame misreads
    if (streakRef.current.code === code) {
      streakRef.current.count += 1;
    } else {
      streakRef.current = { code, count: 1 };
    }
    if (streakRef.current.count < consensusFrames) {
      return;
    }
    streakRef.current = { code: '', count: 0 };

    const now = Date.now();
    if (lastScanRef.current.code === code && now - lastScanRef.current.time < debounceMs) {
      return;
    }
    lastScanRef.current = { code, time: now };

    if (requireConfirm) {
      pausedRef.current = true;
      setPendingCode(code);
      return;
    }

    onDetectedRef.current(code, multiplierRef.current);
    onCloseRef.current();
  };

  useEffect(() => {
    let active = true;
    let rafId = 0;

    const stopNative = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const stopHtml5 = async () => {
      if (html5Ref.current) {
        try {
          await html5Ref.current.stop();
        } catch {
          // already stopped
        }
        try {
          html5Ref.current.clear();
        } catch {
          // ignore
        }
        html5Ref.current = null;
      }
    };

    const startHtml5Fallback = async () => {
      if (!active) return;
      setMode('html5');
      try {
        const mod = await import('html5-qrcode');
        if (!active) return;
        const scanner = new mod.Html5Qrcode(readerId);
        html5Ref.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 8, qrbox: { width: 240, height: 130 } },
          (decodedText: string) => handleCandidate(decodedText),
          () => {}
        );
      } catch (err) {
        if (!active) return;
        setMode('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Izin kamera ditolak atau kamera tidak tersedia.'
        );
      }
    };

    const startNativeDetector = async () => {
      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike;
        }
      ).BarcodeDetector;

      if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
        await startHtml5Fallback();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        if (caps?.torch) setTorchSupported(true);

        const video = videoRef.current;
        if (!video) {
          await startHtml5Fallback();
          return;
        }
        video.srcObject = stream;
        await video.play();

        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });

        const loop = async () => {
          if (!active) return;
          if (video.readyState >= 2 && !pausedRef.current) {
            try {
              const results = await detector.detect(video);
              const first = results.find((r) => r.rawValue)?.rawValue;
              if (first) {
                handleCandidate(first);
              }
            } catch {
              // ignore transient frame error
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        stopNative();
        await startHtml5Fallback();
      }
    };

    startNativeDetector();

    return () => {
      active = false;
      stopNative();
      void stopHtml5();
    };
  }, [readerId, debounceMs, consensusFrames, requireConfirm]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 md:items-center md:justify-center">
      <div className="w-full max-w-md overflow-hidden rounded-t-xl bg-white md:rounded-xl">
        <div className="flex items-center justify-between border-b border-[#E3E6EC] px-4 py-3">
          <h3 className="text-sm font-bold text-[#141821]">{title}</h3>
          <div className="flex items-center gap-1">
            {torchSupported && (
              <button
                onClick={toggleTorch}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E3E6EC] text-[#3A4252]"
                title={torchOn ? 'Matikan Flash' : 'Nyalakan Flash'}
              >
                {torchOn ? <Flashlight className="h-4 w-4 text-[#A15C07]" /> : <FlashlightOff className="h-4 w-4" />}
              </button>
            )}
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-[#F6F7F9]"
              aria-label="Tutup scanner"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Qty Multiplier Selector (POS mode) */}
        {!requireConfirm && (
          <div className="flex items-center justify-between border-b border-[#E3E6EC] bg-[#FAFBFD] px-4 py-2 text-xs">
            <span className="font-medium text-[#3A4252]">Jumlah sekali scan:</span>
            <div className="flex gap-1">
              {[1, 2, 3, 5, 10].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMultiplier(m)}
                  className="rounded px-2 py-0.5 font-bold tabular-nums"
                  style={
                    multiplier === m
                      ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                      : { backgroundColor: '#FFFFFF', color: '#3A4252', border: '1px solid #E3E6EC' }
                  }
                >
                  &times;{m}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="relative h-72 w-full bg-black">
          {mode === 'native' && (
            <>
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-32 w-60 rounded-lg border-2 border-white/90" />
              </div>
            </>
          )}
          {mode === 'html5' && <div id={readerId} className="h-full w-full overflow-hidden" />}
          {mode === 'error' && (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-white">
              <CameraOff className="h-8 w-8 opacity-75" />
              <p className="text-xs opacity-90">{errorMsg}</p>
            </div>
          )}
        </div>

        {/* Confirmation Bar when requireConfirm is true */}
        {pendingCode ? (
          <div className="space-y-2 border-t border-[#E3E6EC] bg-[#EAF6F0] p-3.5">
            <p className="text-xs font-medium text-[#147D4B]">
              Barcode terbaca ({consensusFrames}x terverifikasi):
            </p>
            <p className="font-mono text-base font-extrabold tracking-wider text-[#141821]">
              {pendingCode}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingCode(null);
                  pausedRef.current = false;
                }}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-[#C5CBD6] bg-white text-xs font-semibold text-[#141821]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Scan Ulang
              </button>
              <button
                type="button"
                onClick={() => {
                  onDetectedRef.current(pendingCode, 1);
                  onCloseRef.current();
                }}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-md bg-[#147D4B] text-xs font-bold text-white"
              >
                <Check className="h-3.5 w-3.5" /> Gunakan Angka Ini
              </button>
            </div>
          </div>
        ) : (
          <p className="px-4 py-2.5 text-center text-[11px] text-[#646D7E]">
            {requireConfirm
              ? `Validasi otomatis ${consensusFrames}x frame + cek digit EAN/UPC agar tidak salah baca.`
              : 'Arahkan kamera ke barcode • Pilih ×2/×3 di atas untuk input banyak sekaligus.'}
          </p>
        )}
      </div>
    </div>
  );
}
