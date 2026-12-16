import React, { useRef, useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, PanResponder, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function strokesToSvgMarkup(strokes = [], width = 320, height = 160) {
  const safeW = Math.max(1, Math.round(Number.isFinite(Number(width)) ? Number(width) : 320));
  const safeH = Math.max(1, Math.round(Number.isFinite(Number(height)) ? Number(height) : 160));
  const paths = (Array.isArray(strokes) ? strokes : [])
    .filter((st) => Array.isArray(st) && st.length > 0)
    .map((st) => {
      const pts = st
        .map((p) => ({ x: Number(p?.x), y: Number(p?.y) }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
      if (pts.length === 0) return '';
      if (pts.length === 1) {
        const p = pts[0];
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.6" fill="#0F172A" />`;
      }
      const d = pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      return `<path d="${d}" fill="none" stroke="#0F172A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${safeW} ${safeH}" width="100%" height="100%">${paths}</svg>`;
}

function StrokeRenderer({ strokes = [], sourceWidth = 320, sourceHeight = 160, boxWidth, boxHeight }) {
  const sx = boxWidth > 0 && sourceWidth > 0 ? boxWidth / sourceWidth : 1;
  const sy = boxHeight > 0 && sourceHeight > 0 ? boxHeight / sourceHeight : 1;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {strokes.map((stroke, sIdx) => {
        if (!Array.isArray(stroke) || stroke.length === 0) return null;
        if (stroke.length === 1) {
          const p = stroke[0];
          return (
            <View
              key={`dot-${sIdx}`}
              style={{
                position: 'absolute',
                left: p.x * sx - 1.5,
                top: p.y * sy - 1.5,
                width: 3,
                height: 3,
                borderRadius: 1.5,
                backgroundColor: '#0F172A',
              }}
            />
          );
        }
        return stroke.slice(1).map((pt, pIdx) => {
          const prev = stroke[pIdx];
          const x1 = prev.x * sx;
          const y1 = prev.y * sy;
          const x2 = pt.x * sx;
          const y2 = pt.y * sy;
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len = Math.sqrt(dx * dx + dy * dy);
          if (len < 0.2) return null;
          const angle = Math.atan2(dy, dx);
          const cx = (x1 + x2) / 2;
          const cy = (y1 + y2) / 2;
          return (
            <View
              key={`seg-${sIdx}-${pIdx}`}
              style={{
                position: 'absolute',
                left: cx - len / 2,
                top: cy - 1.3,
                width: Math.max(len, 2.6),
                height: 2.6,
                borderRadius: 1.3,
                backgroundColor: '#0F172A',
                transform: [{ rotate: `${angle}rad` }],
              }}
            />
          );
        });
      })}
    </View>
  );
}

export function SignaturePreview({ signature, height = 110, emptyText = 'Aucune signature' }) {
  const [boxSize, setBoxSize] = useState({ width: 0, height });
  const strokes = signature?.strokes || [];
  const hasStrokes = Array.isArray(strokes) && strokes.length > 0;

  return (
    <View
      onLayout={(e) => {
        const { width, height: h } = e.nativeEvent.layout;
        if (width > 0) setBoxSize({ width, height: h });
      }}
      style={[
        styles.previewBox,
        { height },
      ]}
    >
      {hasStrokes ? (
        <StrokeRenderer
          strokes={strokes}
          sourceWidth={signature?.width || 320}
          sourceHeight={signature?.height || 160}
          boxWidth={boxSize.width}
          boxHeight={boxSize.height}
        />
      ) : (
        <Text style={styles.emptyPreview}>{emptyText}</Text>
      )}
    </View>
  );
}

export default function SignaturePad({
  onChange,
  onScrollEnabledChange,
  disabled = false,
  height = 170,
  placeholder = 'Signez ici avec le doigt',
}) {
  const [strokes, setStrokes] = useState([]);
  const [activeStroke, setActiveStroke] = useState(null);
  const sizeRef = useRef({ width: 320, height });
  const strokesRef = useRef([]);
  const activeStrokeRef = useRef(null);

  const emit = (nextStrokes) => {
    const { width, height: h } = sizeRef.current;
    const hasSignature = nextStrokes.some((s) => Array.isArray(s) && s.length > 0);
    onChange?.({
      hasSignature,
      strokes: nextStrokes,
      width,
      height: h,
      svgMarkup: hasSignature ? strokesToSvgMarkup(nextStrokes, width, h) : '',
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onStartShouldSetPanResponderCapture: () => !disabled,
        onMoveShouldSetPanResponderCapture: () => !disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          if (disabled) return;
          onScrollEnabledChange?.(false);
          const { locationX, locationY } = evt.nativeEvent;
          const pt = {
            x: clamp(locationX, 0, sizeRef.current.width),
            y: clamp(locationY, 0, sizeRef.current.height),
          };
          activeStrokeRef.current = [pt];
          setActiveStroke([pt]);
        },
        onPanResponderMove: (evt) => {
          if (disabled || !activeStrokeRef.current) return;
          const { locationX, locationY } = evt.nativeEvent;
          const pt = {
            x: clamp(locationX, 0, sizeRef.current.width),
            y: clamp(locationY, 0, sizeRef.current.height),
          };
          const prev = activeStrokeRef.current[activeStrokeRef.current.length - 1];
          if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 2) return;
          const nextActive = [...activeStrokeRef.current, pt];
          activeStrokeRef.current = nextActive;
          setActiveStroke(nextActive);
        },
        onPanResponderRelease: () => {
          onScrollEnabledChange?.(true);
          if (!activeStrokeRef.current) return;
          const nextStrokes = [...strokesRef.current, activeStrokeRef.current];
          strokesRef.current = nextStrokes;
          activeStrokeRef.current = null;
          setStrokes(nextStrokes);
          setActiveStroke(null);
          emit(nextStrokes);
        },
        onPanResponderTerminate: () => {
          onScrollEnabledChange?.(true);
          if (activeStrokeRef.current && activeStrokeRef.current.length > 0) {
            const nextStrokes = [...strokesRef.current, activeStrokeRef.current];
            strokesRef.current = nextStrokes;
            setStrokes(nextStrokes);
            emit(nextStrokes);
          }
          activeStrokeRef.current = null;
          setActiveStroke(null);
        },
      }),
    [disabled]
  );

  const handleClear = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokes([]);
    setActiveStroke(null);
    emit([]);
  };

  const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;
  const hasSignature = allStrokes.length > 0;

  return (
    <View>
      <View
        onLayout={(e) => {
          const { width, height: h } = e.nativeEvent.layout;
          if (width > 0 && h > 0) sizeRef.current = { width, height: h };
        }}
        style={[
          styles.padBox,
          { height, borderColor: hasSignature ? colors.primary : colors.border },
          disabled && { opacity: 0.6 },
        ]}
        {...panResponder.panHandlers}
      >
        <View style={styles.guideLine} pointerEvents="none" />
        {!hasSignature && (
          <View style={styles.placeholderWrap} pointerEvents="none">
            <Text style={styles.placeholderText}>{placeholder}</Text>
          </View>
        )}
        <StrokeRenderer
          strokes={allStrokes}
          sourceWidth={sizeRef.current.width}
          sourceHeight={sizeRef.current.height}
          boxWidth={sizeRef.current.width}
          boxHeight={sizeRef.current.height}
        />
      </View>

      <View style={styles.footer}>
        <Text style={[styles.hintText, hasSignature && { color: colors.successText }]}>
          {hasSignature ? 'Signature prête' : 'Cadre de signature obligatoire'}
        </Text>
        <TouchableOpacity
          style={[styles.clearBtn, (!hasSignature || disabled) && { opacity: 0.5 }]}
          disabled={!hasSignature || disabled}
          onPress={handleClear}
        >
          <Ionicons name="trash-outline" size={14} color={colors.text} />
          <Text style={styles.clearText}>Effacer</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  padBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  previewBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  emptyPreview: {
    fontSize: 12,
    color: '#64748B',
  },
  guideLine: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  placeholderWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  placeholderText: {
    color: '#94A3B8',
    fontSize: 12.5,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  hintText: {
    fontSize: 11.5,
    color: '#64748B',
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  clearText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
  },
});
