import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Upload, X, AlertTriangle, RefreshCw } from 'lucide-react';
import { colors } from '../theme/colors';

export default function QrCameraScannerModal({
  open,
  title = 'Scanner le QR Code',
  subtitle = 'Placez le QR Code face à la caméra',
  onScan,
  onClose,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const fileInputRef = useRef(null);
  const scannedRef = useRef(false);

  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    scannedRef.current = false;
    setCameraError('');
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

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "La caméra n'est pas accessible sur ce navigateur. Utilisez l'importation d'image QR ci-dessous."
        );
        setStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStarting(false);

        const detector =
          typeof window !== 'undefined' && 'BarcodeDetector' in window
            ? new window.BarcodeDetector({ formats: ['qr_code'] })
            : null;

        let lastTick = 0;
        const scanFrame = async (ts) => {
          if (!active || scannedRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && ts - lastTick > 120) {
            lastTick = ts;
            try {
              if (detector) {
                const codes = await detector.detect(video);
                if (codes && codes.length > 0 && codes[0].rawValue) {
                  scannedRef.current = true;
                  stopStream();
                  onScan(codes[0].rawValue);
                  return;
                }
              }
              const canvas = canvasRef.current;
              if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  const decoded = jsQR(imgData.data, canvas.width, canvas.height, {
                    inversionAttempts: 'attemptBoth',
                  });
                  if (decoded?.data) {
                    scannedRef.current = true;
                    stopStream();
                    onScan(decoded.data);
                    return;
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
      stopStream();
    };
  }, [open, retryCount, onScan]);

  if (!open) return null;

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          onScan(decoded.data);
        } else {
          setCameraError('Aucun QR Code valide détecté dans cette image.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1200 }}>
      <div className="modal-sheet" style={{ maxWidth: 460 }}>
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
            backgroundColor: '#0F172A',
            borderRadius: 12,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 12,
          }}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <canvas ref={canvasRef} style={{ display: 'none' }} />

          {!cameraError && (
            <div
              style={{
                position: 'absolute',
                width: '62%',
                aspectRatio: '1 / 1',
                border: '3px solid #14B8A6',
                borderRadius: 16,
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.35)',
                pointerEvents: 'none',
              }}
            />
          )}

          {starting && (
            <div
              style={{
                position: 'absolute',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                backgroundColor: 'rgba(0,0,0,0.6)',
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
                inset: 16,
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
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
