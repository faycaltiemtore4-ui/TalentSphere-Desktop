import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import { colors } from '../../theme/colors';

export default function RealQrCode({ value, size = 148, level = 'M' }) {
  const { modules, count } = useMemo(() => {
    try {
      const qr = QRCode.create(String(value || 'TSQR'), {
        errorCorrectionLevel: level || 'M',
      });
      return {
        modules: qr.modules,
        count: qr.modules.size,
      };
    } catch {
      return { modules: null, count: 0 };
    }
  }, [value, level]);

  if (!modules || !count) return null;

  const quiet = 4;
  const total = count + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: 8,
        border: `1px solid ${colors.border}`,
        display: 'block',
        flexShrink: 0,
      }}
      aria-label={`QR Code ${value}`}
    >
      <rect width={total} height={total} fill="#FFFFFF" />
      {Array.from({ length: count }).map((_, r) =>
        Array.from({ length: count }).map((__, c) =>
          modules.get(r, c) ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#111827"
            />
          ) : null
        )
      )}
    </svg>
  );
}
