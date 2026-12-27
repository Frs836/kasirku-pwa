import { useEffect, useId, useRef, useState } from 'react';
import { CameraOff, Flashlight, FlashlightOff, X } from 'lucide-react';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface Props {
  title?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
  debounceMs?: number;
}

/**
 * Real-time web camera barcode scanner:
 * - Prefers native browser `BarcodeDetector` (fast on Android Chrome)
 * - Falls back to lazy-loaded `html5-qrcode` (keeps main bundle slim)
 * - Supports torch/flash toggle when device track exposes `torch` capability
 * - Cleanly stops camera tracks on close/unmount (no memory leaks)
 * - Debounces duplicate scans (~1200ms)
 */
export function BarcodeScannerModal({
  title = 'Scan Barcode Kamera',
  onDetected,
  onClose,
  debounceMs = 1200,
}: Props) {
  const readerId = `kasirku-qr-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const html5Ref = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [mode, setMode] = useState<'native' | 'html5' | 'error'>('native');
  const [errorMsg, setErrorMsg] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const emitCode = (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const now = Date.now();
    if (
      lastScanRef.current.code === code &&
      now - lastScanRef.current.time < debounceMs
    ) {
      return;
    }
    lastScanRef.current = { code, time: now };
    onDetectedRef.current(code);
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
          { fps: 10, qrbox: { width: 240, height: 130 } },
          (decodedText: string) => emitCode(decodedText),
          () => {
            // ignore per-frame decode misses
          }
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
        if (caps?.torch) {
          setTorchSupported(true);
        }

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
          if (video.readyState >= 2) {
            try {
              const results = await detector.detect(video);
              const first = results.find((r) => r.rawValue)?.rawValue;
              if (first) {
                emitCode(first);
                return;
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
  }, [readerId, debounceMs]);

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

        <div className="relative h-72 w-full bg-black">
          {mode === 'native' && (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-32 w-60 rounded-lg border-2 border-white/90" />
              </div>
            </>
          )}
          {mode === 'html5' && (
            <div id={readerId} className="h-full w-full overflow-hidden" />
          )}
          {mode === 'error' && (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-white">
              <CameraOff className="h-8 w-8 opacity-75" />
              <p className="text-xs opacity-90">{errorMsg}</p>
            </div>
          )}
        </div>

        <p className="px-4 py-2.5 text-center text-[11px] text-[#646D7E]">
          Arahkan kamera ke barcode (EAN/UPC/Code128/QR) • Otomatis mendukung scanner Bluetooth/USB HID.
        </p>
      </div>
    </div>
  );
}
