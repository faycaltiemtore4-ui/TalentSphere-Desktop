import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Platform,
  StatusBar,
  Animated,
  Vibration,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { radius } from '../theme/spacing';
import Button from './ui/Button';
import { useThemeStyles } from '../theme/useThemeStyles';

const ZOOM_STEPS = [
  { label: '1x', value: 0 },
  { label: '1.5x', value: 0.15 },
  { label: '2x', value: 0.35 },
];

export default function QrCameraScannerModal({
  visible,
  title = 'Scanner le QR Code',
  subtitle = 'Pointez la caméra vers le QR Code',
  validateCode,
  onScan,
  onClose,
}) {
  s = useThemeStyles(makeSForTheme);

  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [facing, setFacing] = useState('back');
  const [zoomIdx, setZoomIdx] = useState(0);
  const [autofocusMode, setAutofocusMode] = useState('on');
  const [scanStatus, setScanStatus] = useState(null); // { type: 'ok' | 'warn', text: string }

  const scannedRef = useRef(false);
  const onScanRef = useRef(onScan);
  const validateRef = useRef(validateCode);
  const resetTimerRef = useRef(null);
  const submitTimerRef = useRef(null);
  const focusTimerRef = useRef(null);
  const scanLineAnim = useRef(new Animated.Value(0)).current;

  onScanRef.current = onScan;
  validateRef.current = validateCode;

  const { width } = useWindowDimensions();
  const frameSize = Math.min(264, Math.max(200, Math.round(width * 0.68)));
  const topInset = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 24, 24) + 14 : 50;

  useEffect(() => {
    if (!visible) {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      return undefined;
    }

    scannedRef.current = false;
    setTorch(false);
    setFacing('back');
    setZoomIdx(0);
    setAutofocusMode('on');
    setScanStatus(null);

    scanLineAnim.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1650,
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1650,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    return () => {
      loop.stop();
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    };
  }, [visible, scanLineAnim]);

  const handleRefocus = () => {
    setAutofocusMode('off');
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      setAutofocusMode('on');
    }, 120);
  };

  const handleBarCodeScanned = ({ data }) => {
    if (scannedRef.current || !data) return;
    const code = String(data).trim();
    if (!code) return;

    const validationError = validateRef.current ? validateRef.current(code) : null;
    if (validationError) {
      scannedRef.current = true;
      setScanStatus({ type: 'warn', text: validationError });
      try {
        Vibration.vibrate(40);
      } catch {
        // ignore vibration permission issues
      }
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        scannedRef.current = false;
        setScanStatus(null);
      }, 1500);
      return;
    }

    scannedRef.current = true;
    setScanStatus({ type: 'ok', text: 'QR Code détecté !' });
    try {
      Vibration.vibrate(60);
    } catch {
      // ignore vibration permission issues
    }
    if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
    submitTimerRef.current = setTimeout(() => {
      onScanRef.current?.(code);
    }, 160);
  };

  const cornerColor =
    scanStatus?.type === 'ok'
      ? '#22C55E'
      : scanStatus?.type === 'warn'
        ? '#F59E0B'
        : '#14B8A6';

  const laserTranslateY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, frameSize - 12],
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.container}>
        <View style={[s.header, { paddingTop: topInset }]}>
          <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.subtitle}>{subtitle}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={s.closeBtn} accessibilityLabel="Fermer">
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        {!permission ? (
          <View style={s.center}>
            <Text style={s.permText}>Vérification de l&apos;accès caméra...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={s.center}>
            <Ionicons name="camera-outline" size={50} color="#5EEAD4" />
            <Text style={s.permText}>
              L&apos;accès à la caméra est nécessaire pour scanner les QR Codes d&apos;inscription et de pointage.
            </Text>
            {permission.canAskAgain !== false ? (
              <Button
                title="Autoriser la caméra"
                onPress={requestPermission}
                style={{ marginTop: 16, width: 220 }}
              />
            ) : (
              <Button
                title="Ouvrir les réglages"
                onPress={() => Linking.openSettings()}
                style={{ marginTop: 16, width: 220 }}
              />
            )}
          </View>
        ) : (
          <View style={s.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing={facing}
              enableTorch={torch && facing === 'back'}
              autofocus={autofocusMode}
              zoom={ZOOM_STEPS[zoomIdx].value}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarCodeScanned}
            />

            <TouchableOpacity
              activeOpacity={1}
              onPress={handleRefocus}
              style={s.overlay}
            >
              <View style={s.maskTop} />
              <View style={[s.maskMiddleRow, { height: frameSize }]}>
                <View style={s.maskSide} />
                <View style={[s.scanWindow, { width: frameSize, height: frameSize }]}>
                  <View style={[s.corner, s.cornerTL, { borderColor: cornerColor }]} />
                  <View style={[s.corner, s.cornerTR, { borderColor: cornerColor }]} />
                  <View style={[s.corner, s.cornerBL, { borderColor: cornerColor }]} />
                  <View style={[s.corner, s.cornerBR, { borderColor: cornerColor }]} />
                  {!scanStatus && (
                    <Animated.View
                      style={[
                        s.laserLine,
                        { transform: [{ translateY: laserTranslateY }] },
                      ]}
                    />
                  )}
                </View>
                <View style={s.maskSide} />
              </View>
              <View style={s.maskBottom}>
                {scanStatus ? (
                  <View
                    style={[
                      s.statusPill,
                      scanStatus.type === 'ok' ? s.statusOk : s.statusWarn,
                    ]}
                  >
                    <Ionicons
                      name={scanStatus.type === 'ok' ? 'checkmark-circle' : 'alert-circle'}
                      size={16}
                      color="#fff"
                    />
                    <Text style={s.statusText}>{scanStatus.text}</Text>
                  </View>
                ) : (
                  <Text style={s.hint}>
                    Placez le QR Code dans le cadre • Touchez pour faire la mise au point
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <View style={s.controlsBar}>
              {facing === 'back' && (
                <TouchableOpacity
                  style={[s.controlBtn, torch && s.controlBtnActive]}
                  onPress={() => setTorch((t) => !t)}
                >
                  <Ionicons name={torch ? 'flash' : 'flash-outline'} size={18} color="#fff" />
                  <Text style={s.controlText}>{torch ? 'Flash ON' : 'Flash'}</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={s.controlBtn}
                onPress={() => setZoomIdx((z) => (z + 1) % ZOOM_STEPS.length)}
              >
                <Ionicons name="search-outline" size={18} color="#fff" />
                <Text style={s.controlText}>Zoom {ZOOM_STEPS[zoomIdx].label}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.controlBtn}
                onPress={() => {
                  setTorch(false);
                  setFacing((f) => (f === 'back' ? 'front' : 'back'));
                }}
              >
                <Ionicons name="camera-reverse-outline" size={18} color="#fff" />
                <Text style={s.controlText}>Caméra</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const CORNER_SIZE = 28;
const CORNER_THICKNESS = 4;

const makeSForTheme = () =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F172A' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: 50,
      paddingHorizontal: 18,
      paddingBottom: 14,
      backgroundColor: '#0F172A',
    },
    title: { fontSize: 18, fontWeight: '700', color: '#fff' },
    subtitle: { fontSize: 12, color: '#CBD5E1', marginTop: 2 },
    closeBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(255,255,255,0.14)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    permText: {
      color: '#E2E8F0',
      fontSize: 14,
      textAlign: 'center',
      marginTop: 12,
      lineHeight: 20,
    },
    cameraWrap: { flex: 1, position: 'relative' },
    overlay: { ...StyleSheet.absoluteFillObject },
    maskTop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.56)' },
    maskMiddleRow: { flexDirection: 'row' },
    maskSide: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.56)' },
    scanWindow: {
      position: 'relative',
      backgroundColor: 'transparent',
      overflow: 'hidden',
    },
    maskBottom: {
      flex: 1.2,
      backgroundColor: 'rgba(15, 23, 42, 0.56)',
      alignItems: 'center',
      paddingTop: 20,
      paddingHorizontal: 20,
    },
    corner: {
      position: 'absolute',
      width: CORNER_SIZE,
      height: CORNER_SIZE,
    },
    cornerTL: {
      top: 0,
      left: 0,
      borderTopWidth: CORNER_THICKNESS,
      borderLeftWidth: CORNER_THICKNESS,
      borderTopLeftRadius: radius.md,
    },
    cornerTR: {
      top: 0,
      right: 0,
      borderTopWidth: CORNER_THICKNESS,
      borderRightWidth: CORNER_THICKNESS,
      borderTopRightRadius: radius.md,
    },
    cornerBL: {
      bottom: 0,
      left: 0,
      borderBottomWidth: CORNER_THICKNESS,
      borderLeftWidth: CORNER_THICKNESS,
      borderBottomLeftRadius: radius.md,
    },
    cornerBR: {
      bottom: 0,
      right: 0,
      borderBottomWidth: CORNER_THICKNESS,
      borderRightWidth: CORNER_THICKNESS,
      borderBottomRightRadius: radius.md,
    },
    laserLine: {
      height: 2,
      marginHorizontal: 12,
      backgroundColor: '#2DD4BF',
      borderRadius: 2,
      opacity: 0.9,
    },
    hint: {
      color: '#F8FAFC',
      fontSize: 12.5,
      fontWeight: '600',
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 8,
      textAlign: 'center',
      overflow: 'hidden',
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
    },
    statusOk: { backgroundColor: '#16A34A' },
    statusWarn: { backgroundColor: '#D97706' },
    statusText: { color: '#fff', fontSize: 13, fontWeight: '700', flexShrink: 1 },
    controlsBar: {
      position: 'absolute',
      bottom: Platform.OS === 'android' ? 38 : 34,
      left: 16,
      right: 16,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 10,
      flexWrap: 'wrap',
    },
    controlBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      borderWidth: 1,
      borderColor: 'rgba(148, 163, 184, 0.45)',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 10,
    },
    controlBtnActive: {
      backgroundColor: '#0D9488',
      borderColor: '#14B8A6',
    },
    controlText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  });
let s = makeSForTheme();
