import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Platform,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import Button from './ui/Button';
import { useThemeStyles } from '../theme/useThemeStyles';

export default function QrCameraScannerModal({
  visible,
  title = 'Scanner le QR Code',
  subtitle = 'Pointez la caméra vers le QR Code',
  onScan,
  onClose,
}) {
  s = useThemeStyles(makeSForTheme);

  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const scannedRef = useRef(false);
  const { width } = useWindowDimensions();
  const frameSize = Math.min(240, Math.max(180, Math.round(width * 0.64)));
  const topInset = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 24, 24) + 14 : 50;

  useEffect(() => {
    if (visible) {
      scannedRef.current = false;
      setTorch(false);
    }
  }, [visible]);

  const handleBarCodeScanned = ({ data }) => {
    if (scannedRef.current || !data) return;
    scannedRef.current = true;
    onScan(String(data));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.container}>
        <View style={[s.header, { paddingTop: topInset }]}>
          <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.subtitle}>{subtitle}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={s.closeBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        {!permission ? (
          <View style={s.center}>
            <Text style={s.permText}>Vérification de l&apos;accès caméra...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={s.center}>
            <Ionicons name="camera-outline" size={48} color="#5EEAD4" />
            <Text style={s.permText}>
              L&apos;accès à la caméra est nécessaire pour scanner les QR Codes d&apos;inscription et de pointage.
            </Text>
            <Button
              title="Autoriser la caméra"
              onPress={requestPermission}
              style={{ marginTop: 14, width: 220 }}
            />
          </View>
        ) : (
          <View style={s.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarCodeScanned}
            />
            <View style={s.overlay}>
              <View style={[s.scanFrame, { width: frameSize, height: frameSize }]} />
              <Text style={s.hint}>Alignez le QR Code dans le cadre</Text>
            </View>
            <TouchableOpacity
              style={s.torchBtn}
              onPress={() => setTorch((t) => !t)}
            >
              <Ionicons name={torch ? 'flash' : 'flash-outline'} size={20} color="#fff" />
              <Text style={s.torchText}>{torch ? 'Flash activé' : 'Flash'}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

const makeSForTheme = () => StyleSheet.create({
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
  cameraWrap: { flex: 1, position: 'relative', justifyContent: 'center', alignItems: 'center' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderWidth: 3,
    borderColor: '#14B8A6',
    borderRadius: radius.lg,
    backgroundColor: 'transparent',
  },
  hint: {
    marginTop: 18,
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    textAlign: 'center',
    maxWidth: '88%',
  },
  torchBtn: {
    position: 'absolute',
    bottom: Platform.OS === 'android' ? 52 : 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  torchText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});
let s = makeSForTheme();
