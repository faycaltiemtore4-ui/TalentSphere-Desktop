import { describe, it, expect } from 'vitest';
import {
  MODULE_REGISTRY,
  normalizeModuleCode,
  normalizeModuleList,
  getModuleMeta,
  getModuleForDeviceType,
} from '../src/modules/registry';

describe('normalizeModuleCode — normalisation des codes modules (desktop)', () => {
  it('normalise les variantes QR', () => {
    expect(normalizeModuleCode('qr')).toBe('qrcode');
    expect(normalizeModuleCode('QR_code')).toBe('qrcode');
    expect(normalizeModuleCode('qr-code')).toBe('qrcode');
    expect(normalizeModuleCode('qrcode_site')).toBe('qrcode');
    expect(normalizeModuleCode('QRCODE_SITE')).toBe('qrcode');
  });

  it('normalise biométrie et RFID (variantes desktop : empreint/finger/lecteur)', () => {
    expect(normalizeModuleCode('bio')).toBe('biometrie');
    expect(normalizeModuleCode('Biometrie')).toBe('biometrie');
    expect(normalizeModuleCode('empreinte_digitale')).toBe('biometrie');
    expect(normalizeModuleCode('fingerprint')).toBe('biometrie');
    expect(normalizeModuleCode('RFID')).toBe('rfid');
    expect(normalizeModuleCode('badge_acces')).toBe('rfid');
    expect(normalizeModuleCode('lecteur_acces')).toBe('rfid');
  });

  it('gère les objets module (actif/inactif)', () => {
    expect(normalizeModuleCode({ code: 'qrcode', active: true })).toBe('qrcode');
    expect(normalizeModuleCode({ code: 'biometrie', active: false })).toBeNull();
    expect(normalizeModuleCode({ module: 'rfid', actif: false })).toBeNull();
    expect(normalizeModuleCode({ module: 'qr', enabled: false })).toBeNull();
    expect(normalizeModuleCode({ nom: 'QrCode' })).toBe('qrcode');
  });

  it('valeurs vides ou invalides = null', () => {
    expect(normalizeModuleCode(null)).toBeNull();
    expect(normalizeModuleCode('')).toBeNull();
    expect(normalizeModuleCode('   ')).toBeNull();
  });
});

describe('normalizeModuleList — dédoublonnage', () => {
  it('dédoublonne et normalise une liste hétérogène', () => {
    const list = normalizeModuleList(['qr', 'QR_code', { code: 'biometrie' }, 'bio', null, { code: 'x', active: false }]);
    expect(list.sort()).toEqual(['biometrie', 'qrcode']);
  });

  it('liste non-tableau = tableau vide', () => {
    expect(normalizeModuleList(null)).toEqual([]);
    expect(normalizeModuleList('qrcode')).toEqual([]);
  });
});

describe('REGISTRY — métadonnées modules (desktop)', () => {
  it('contient les 3 modules métier avec leurs onglets', () => {
    const codes = MODULE_REGISTRY.map((m) => m.code);
    expect(codes).toContain('biometrie');
    expect(codes).toContain('qrcode');
    expect(codes).toContain('rfid');
    const qr = MODULE_REGISTRY.find((m) => m.code === 'qrcode');
    const tabs = qr.tabs.map((t) => t.key);
    expect(tabs).toContain('sites_qr');
    expect(tabs).toContain('enrolement_mobile');
    expect(tabs).toContain('pointer');
  });

  it('getModuleMeta retrouve le module même avec un alias', () => {
    expect(getModuleMeta('QR_code')?.code).toBe('qrcode');
  });

  it('getModuleForDeviceType mappe les types d’appareils', () => {
    expect(getModuleForDeviceType('qrcode_site').code).toBe('qrcode');
    expect(getModuleForDeviceType('rfid').code).toBe('rfid');
    expect(getModuleForDeviceType('biometrie').code).toBe('biometrie');
    expect(getModuleForDeviceType('nimporte-quoi').code).toBe('biometrie');
  });
});