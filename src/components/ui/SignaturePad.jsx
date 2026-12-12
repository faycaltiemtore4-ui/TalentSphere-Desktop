import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Eraser } from 'lucide-react';
import { colors } from '../../theme/colors';

const LOGICAL_WIDTH = 640;
const LOGICAL_HEIGHT = 200;

export function SignaturePreview({ dataUrl, height = 110, emptyText = 'Aucune signature' }) {
  if (!dataUrl) {
    return (
      <div
        style={{
          height,
          borderRadius: 10,
          border: `1px dashed ${colors.border}`,
          backgroundColor: '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#64748B',
          fontSize: 12,
        }}
      >
        {emptyText}
      </div>
    );
  }
  return (
    <div
      style={{
        height,
        borderRadius: 10,
        border: `1px solid ${colors.border}`,
        backgroundColor: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 8,
        overflow: 'hidden',
      }}
    >
      <img
        src={dataUrl}
        alt="Signature électronique"
        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
      />
    </div>
  );
}

export default function SignaturePad({
  onChange,
  disabled = false,
  height = 170,
  placeholder = 'Signez ici avec la souris, le stylet ou le doigt',
}) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef(null);
  const [hasStroke, setHasStroke] = useState(false);

  const resetCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }, []);

  useEffect(() => {
    resetCanvas();
  }, [resetCanvas]);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const emitChange = (signed) => {
    const canvas = canvasRef.current;
    if (!canvas || !onChange) return;
    onChange({
      hasSignature: signed,
      dataUrl: signed ? canvas.toDataURL('image/png') : '',
    });
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const pt = getPoint(e);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    lastPtRef.current = pt;

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
    ctx.fill();

    if (!hasStroke) {
      setHasStroke(true);
    }
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    const prev = lastPtRef.current || pt;

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
  };

  const handlePointerUp = (e) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    emitChange(true);
  };

  const handleClear = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
    resetCanvas();
    setHasStroke(false);
    emitChange(false);
  };

  return (
    <div>
      <div
        style={{
          position: 'relative',
          borderRadius: 10,
          border: `1.5px dashed ${hasStroke ? colors.primary : colors.border}`,
          backgroundColor: '#FFFFFF',
          overflow: 'hidden',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <canvas
          ref={canvasRef}
          width={LOGICAL_WIDTH}
          height={LOGICAL_HEIGHT}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            display: 'block',
            width: '100%',
            height,
            cursor: disabled ? 'not-allowed' : 'crosshair',
            touchAction: 'none',
          }}
        />
        {!hasStroke && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 16px',
              textAlign: 'center',
              color: '#94A3B8',
              fontSize: 12.5,
            }}
          >
            {placeholder}
          </div>
        )}
        <div
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 24,
            borderBottom: '1px solid #E2E8F0',
            pointerEvents: 'none',
          }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 6,
          gap: 8,
        }}
      >
        <span style={{ fontSize: 11.5, color: hasStroke ? colors.successText : colors.textMuted }}>
          {hasStroke ? 'Signature prête' : 'Cadre de signature obligatoire'}
        </span>
        <button
          type="button"
          onClick={handleClear}
          disabled={disabled || !hasStroke}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '5px 10px',
            borderRadius: 8,
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.surfaceMuted,
            color: hasStroke ? colors.text : colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            cursor: disabled || !hasStroke ? 'not-allowed' : 'pointer',
          }}
        >
          <Eraser size={13} />
          <span>Effacer</span>
        </button>
      </div>
    </div>
  );
}
