import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  Upload,
  X,
  AlertTriangle,
  RefreshCw,
  Flashlight,
  SwitchCamera,
  ZoomIn,
  CheckCircle2,
} from 'lucide-react';
import { colors } from '../theme/colors';

const ZOOM_STEPS = [
  { label: '1x', factor: 1 },
  { label: '1.5x', factor: 1.5 },
  { label: '2x', factor: 2 },
];

function boostImageContrast(imgData) {
  const data = imgData.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 16) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    if (lum < min) min = lum;
    if (lum > max) max = lum;
  }
  const range = max - min;
  if (range < 18 || range > 215) return imgData;
  const scale = 255 / range;
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    const norm = Math.max(0, Math.min(255, Math.round((lum - min) * scale)));
    data[i] = norm;
    data[i + 1] = norm;
    data[i + 2] = norm;
  }
  return imgData;
}

function decodeCanvasJsQr(ctx, width, height, { enhance = false } = {}) {
  const imgData = ctx.getImageData(0, 0, width, height);
  if (enhance) boostImageContrast(imgData);
  const decoded = jsQR(imgData.data, width, height, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data ? String(decoded.data).trim() : null;
}

export default function QrCameraScannerModal({
  open,
  title = 'Scanner le QR Code',
  subtitle = 'Placez le QR Code face à la caméra',
  validateCode,
  onScan,
  onClose,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const fileInputRef = useRef(null);
  const scannedRef = useRef(false);
  const onScanRef = useRef(onScan);
  const validateRef = useRef(validateCode);
  const resetTimerRef = useRef(null);
  const submitTimerRef = useRef(null);
  const stallTimerRef = useRef(null);
  const scanTickRef = useRef(0);

  onScanRef.current = onScan;
  validateRef.current = validateCode;

  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [cameras, setCameras] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [hwZoomRange, setHwZoomRange] = useState(null);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [scanStatus, setScanStatus] = useState(null); // { type: 'ok' | 'warn', text: string }

  useEffect(() => {
    if (!open) {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
      return undefined;
    }

    let active = true;
    scannedRef.current = false;
    scanTickRef.current = 0;
    setCameraError('');
    setScanStatus(null);
    setTorchOn(false);
    setZoomIdx(0);
    setStarting(true);

    const stopStream = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const acceptCode = (rawCode) => {
      const code = String(rawCode || '').trim();
      if (!code || scannedRef.current || !active) return false;

      const validationError = validateRef.current ? validateRef.current(code) : null;
      if (validationError) {
        scannedRef.current = true;
        setScanStatus({ type: 'warn', text: validationError });
        try {
          navigator.vibrate?.(40);
        } catch {
          // ignore vibration errors
        }
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        resetTimerRef.current = setTimeout(() => {
          if (!active) return;
          scannedRef.current = false;
          setScanStatus(null);
        }, 1500);
        return false;
      }

      scannedRef.current = true;
      setScanStatus({ type: 'ok', text: 'QR Code détecté !' });
      try {
        navigator.vibrate?.(60);
      } catch {
        // ignore vibration errors
      }
      stopStream();
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
      submitTimerRef.current = setTimeout(() => {
        if (active) onScanRef.current?.(code);
      }, 150);
      return true;
    };

    const openBestStream = async () => {
      const attempts = selectedDeviceId
        ? [
            { video: { deviceId: { exact: selectedDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
            { video: { deviceId: { exact: selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
          ]
        : [
            { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
            { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
            { video: true, audio: false },
          ];

      let lastErr = null;
      for (const constraints of attempts) {
        try {
          return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err) {
          lastErr = err;
          if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') throw err;
        }
      }
      throw lastErr || new Error('Impossible de démarrer la caméra');
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "La caméra n'est pas accessible sur ce navigateur. Utilisez l'importation d'image QR ci-dessous."
        );
        setStarting(false);
        return;
      }

      try {
        const stream = await openBestStream();
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack?.getCapabilities) {
          try {
            const caps = videoTrack.getCapabilities();
            setTorchSupported(Boolean(caps?.torch));
            if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
              setHwZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
            } else {
              setHwZoomRange(null);
            }
            if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
              await videoTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
            }
          } catch {
            setTorchSupported(false);
            setHwZoomRange(null);
          }
        } else {
          setTorchSupported(false);
          setHwZoomRange(null);
        }

        if (navigator.mediaDevices?.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devs) => {
              if (!active) return;
              const vids = devs.filter((d) => d.kind === 'videoinput');
              setCameras(vids);
            })
            .catch(() => {});
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStarting(false);

        if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
        stallTimerRef.current = setTimeout(() => {
          const v = videoRef.current;
          if (active && v && (v.videoWidth === 0 || v.readyState < 2)) {
            setCameraError(
              "Le flux vidéo ne s'affiche pas. Vérifiez qu'aucune autre application n'utilise la caméra puis réessayez."
            );
          }
        }, 4500);

        const detector =
          typeof window !== 'undefined' && 'BarcodeDetector' in window
            ? new window.BarcodeDetector({ formats: ['qr_code'] })
            : null;

        let lastTick = 0;
        const scanFrame = async (ts) => {
          if (!active || scannedRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && ts - lastTick > 90) {
            if (video.paused) video.play().catch(() => {});
            if (video.videoWidth > 0 && stallTimerRef.current) {
              clearTimeout(stallTimerRef.current);
              stallTimerRef.current = null;
            }
            lastTick = ts;
            scanTickRef.current += 1;
            const tick = scanTickRef.current;
            try {
              if (detector) {
                const codes = await detector.detect(video);
                if (codes && codes.length > 0 && codes[0].rawValue) {
                  if (acceptCode(codes[0].rawValue)) return;
                }
              }

              const canvas = canvasRef.current;
              const vw = video.videoWidth;
              const vh = video.videoHeight;
              if (canvas && vw > 0 && vh > 0) {
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  // Pass 1: Center ROI square matching the reticle for fast & sharp small-QR detection
                  const minSide = Math.min(vw, vh);
                  const cropSize = Math.round(minSide * 0.68);
                  const sx = Math.round((vw - cropSize) / 2);
                  const sy = Math.round((vh - cropSize) / 2);
                  const roiTarget = Math.min(540, Math.max(360, cropSize));
                  canvas.width = roiTarget;
                  canvas.height = roiTarget;
                  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, roiTarget, roiTarget);
                  const roiHit = decodeCanvasJsQr(ctx, roiTarget, roiTarget, {
                    enhance: tick % 2 === 0,
                  });
                  if (roiHit && acceptCode(roiHit)) return;

                  // Pass 2: Full frame downscaled every 3rd tick for off-center QR posters
                  if (tick % 3 === 0) {
                    const scale = Math.min(1, 720 / Math.max(vw, vh));
                    const fw = Math.max(1, Math.round(vw * scale));
                    const fh = Math.max(1, Math.round(vh * scale));
                    canvas.width = fw;
                    canvas.height = fh;
                    ctx.drawImage(video, 0, 0, fw, fh);
                    const fullHit = decodeCanvasJsQr(ctx, fw, fh, { enhance: tick % 6 === 0 });
                    if (fullHit && acceptCode(fullHit)) return;
                  }
                }
              }
            } catch {
              // continue scanning frames
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (!active) return;
        setStarting(false);
        setCameraError(
          err?.name === 'NotAllowedError'
            ? "Accès caméra refusé. Autorisez la caméra dans le navigateur ou importez une photo du QR Code."
            : "Aucune caméra disponible sur cet appareil. Vous pouvez importer une photo/capture du QR Code."
        );
      }
    };

    startCamera();
    return () => {
      active = false;
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
      stopStream();
    };
  }, [open, retryCount, selectedDeviceId]);

  if (!open) return null;

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const cycleZoom = async () => {
    const nextIdx = (zoomIdx + 1) % ZOOM_STEPS.length;
    setZoomIdx(nextIdx);
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (track && hwZoomRange) {
      const target = Math.min(hwZoomRange.max, Math.max(hwZoomRange.min, ZOOM_STEPS[nextIdx].factor));
      try {
        await track.applyConstraints({ advanced: [{ zoom: target }] });
      } catch {
        // digital preview zoom still applies
      }
    }
  };

  const switchCamera = () => {
    if (cameras.length < 2) return;
    const activeId =
      selectedDeviceId ||
      streamRef.current?.getVideoTracks?.()?.[0]?.getSettings?.()?.deviceId ||
      '';
    const curIdx = cameras.findIndex((c) => c.deviceId === activeId);
    const nextCam = cameras[(curIdx + 1 + cameras.length) % cameras.length];
    if (nextCam?.deviceId) {
      setSelectedDeviceId(nextCam.deviceId);
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    setScanStatus(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        try {
          let decoded = null;
          if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
            try {
              const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
              const found = await detector.detect(img);
              if (found?.[0]?.rawValue) decoded = String(found[0].rawValue).trim();
            } catch {
              // fallback to jsQR
            }
          }

          if (!decoded) {
            const canvas = canvasRef.current || document.createElement('canvas');
            const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(img, 0, 0, w, h);
              decoded =
                decodeCanvasJsQr(ctx, w, h, { enhance: false }) ||
                decodeCanvasJsQr(ctx, w, h, { enhance: true });

              if (!decoded) {
                const side = Math.round(Math.min(w, h) * 0.72);
                const sx = Math.round((w - side) / 2);
                const sy = Math.round((h - side) / 2);
                canvas.width = side;
                canvas.height = side;
                ctx.drawImage(img, sx * (img.width / w), sy * (img.height / h), side * (img.width / w), side * (img.height / h), 0, 0, side, side);
                decoded =
                  decodeCanvasJsQr(ctx, side, side, { enhance: false }) ||
                  decodeCanvasJsQr(ctx, side, side, { enhance: true });
              }
            }
          }

          if (!decoded) {
            setCameraError('Aucun QR Code lisible détecté dans cette image. Rapprochez le QR et réessayez.');
            return;
          }

          const validationError = validateRef.current ? validateRef.current(decoded) : null;
          if (validationError) {
            setScanStatus({ type: 'warn', text: validationError });
            return;
          }

          onScanRef.current?.(decoded);
        } catch {
          setCameraError('Impossible d’analyser cette image.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const reticleColor =
    scanStatus?.type === 'ok'
      ? '#22C55E'
      : scanStatus?.type === 'warn'
        ? '#F59E0B'
        : '#14B8A6';

  const digitalScale = !hwZoomRange ? ZOOM_STEPS[zoomIdx].factor : 1;

  return (
    <div className="modal-backdrop" style={{ zIndex: 1200 }}>
      <div className="modal-sheet" style={{ maxWidth: 480 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Camera size={20} color={colors.teal} />
            <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>{title}</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Fermer le scanner"
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 10 }}>{subtitle}</div>

        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '4 / 3',
            backgroundColor: '#000000',
            borderRadius: 12,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 10,
          }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => videoRef.current?.play().catch(() => {})}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: digitalScale > 1 ? `scale(${digitalScale})` : 'none',
              transition: 'transform 0.2s ease',
            }}
          />
          <canvas ref={canvasRef} style={{ display: 'none' }} />

          {!cameraError && (
            <div
              style={{
                position: 'absolute',
                width: 210,
                height: 210,
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.5)',
                borderRadius: 14,
                pointerEvents: 'none',
                overflow: 'hidden',
              }}
            >
              <span style={{ position: 'absolute', top: 0, left: 0, width: 26, height: 26, borderTop: `4px solid ${reticleColor}`, borderLeft: `4px solid ${reticleColor}`, borderTopLeftRadius: 12 }} />
              <span style={{ position: 'absolute', top: 0, right: 0, width: 26, height: 26, borderTop: `4px solid ${reticleColor}`, borderRight: `4px solid ${reticleColor}`, borderTopRightRadius: 12 }} />
              <span style={{ position: 'absolute', bottom: 0, left: 0, width: 26, height: 26, borderBottom: `4px solid ${reticleColor}`, borderLeft: `4px solid ${reticleColor}`, borderBottomLeftRadius: 12 }} />
              <span style={{ position: 'absolute', bottom: 0, right: 0, width: 26, height: 26, borderBottom: `4px solid ${reticleColor}`, borderRight: `4px solid ${reticleColor}`, borderBottomRightRadius: 12 }} />
              {!scanStatus && <div className="qr-scan-laser" />}
            </div>
          )}

          {scanStatus && (
            <div
              style={{
                position: 'absolute',
                bottom: 12,
                left: 12,
                right: 12,
                display: 'flex',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  borderRadius: 8,
                  backgroundColor: scanStatus.type === 'ok' ? '#16A34A' : '#D97706',
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: 700,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.28)',
                }}
              >
                {scanStatus.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                <span>{scanStatus.text}</span>
              </div>
            </div>
          )}

          {starting && (
            <div
              style={{
                position: 'absolute',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                backgroundColor: 'rgba(0,0,0,0.65)',
                padding: '6px 12px',
                borderRadius: 8,
              }}
            >
              Activation de la caméra...
            </div>
          )}

          {cameraError && (
            <div
              style={{
                position: 'absolute',
                inset: 14,
                backgroundColor: 'rgba(15, 23, 42, 0.94)',
                borderRadius: 10,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                color: '#fff',
                gap: 10,
              }}
            >
              <AlertTriangle size={28} color="#FBBF24" />
              <div style={{ fontSize: 13, lineHeight: '19px' }}>{cameraError}</div>
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid #14B8A6',
                  backgroundColor: 'transparent',
                  color: '#5EEAD4',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={13} />
                <span>Réessayer la caméra</span>
              </button>
            </div>
          )}
        </div>

        {!cameraError && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: `1px solid ${torchOn ? colors.teal : colors.border}`,
                  backgroundColor: torchOn ? colors.tealSoft : colors.surfaceMuted,
                  color: torchOn ? colors.tealText : colors.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Flashlight size={14} />
                <span>{torchOn ? 'Flash ON' : 'Flash'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={cycleZoom}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 10px',
                borderRadius: 8,
                border: `1px solid ${zoomIdx > 0 ? colors.teal : colors.border}`,
                backgroundColor: zoomIdx > 0 ? colors.tealSoft : colors.surfaceMuted,
                color: zoomIdx > 0 ? colors.tealText : colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <ZoomIn size={14} />
              <span>Zoom {ZOOM_STEPS[zoomIdx].label}</span>
            </button>

            {cameras.length > 1 && (
              <button
                type="button"
                onClick={switchCamera}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surfaceMuted,
                  color: colors.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <SwitchCamera size={14} />
                <span>Changer caméra</span>
              </button>
            )}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          style={{ display: 'none' }}
        />

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '10px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Upload size={15} color={colors.teal} />
            <span>Importer une image QR</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '10px 16px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: colors.background,
              color: colors.danger,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
}
