export const MODULE_REGISTRY = [
  {
    code: 'biometrie',
    label: 'Biométrie',
    shortLabel: 'Biométrie',
    description: 'Pointeuses ESP32 BIOS, diagnostic MQTT et enrôlement d’empreintes digitales.',
    deviceTypes: ['biometrie'],
    color: '#1E6FEB',
    tabs: [
      { key: 'pointeuses', label: 'Pointeuses', icon: 'Cpu' },
      { key: 'enrolements', label: 'Enrôlements', icon: 'Fingerprint' },
      { key: 'pointages', label: 'Pointages', icon: 'Clock' },
    ],
  },
  {
    code: 'qrcode',
    label: 'QR Code & Mobile',
    shortLabel: 'QR Code',
    description: 'Pointage mobile par QR Code de site et identifiant d’appareil.',
    deviceTypes: ['qrcode_site', 'qrcode'],
    color: '#0D9488',
    tabs: [
      { key: 'sites_qr', label: 'QR Sites', icon: 'QrCode' },
      { key: 'enrolement_mobile', label: 'Enrôlement Mobile', icon: 'Smartphone' },
      { key: 'pointer', label: 'Pointer', icon: 'Smartphone' },
      { key: 'pointages', label: 'Pointages QR', icon: 'Clock' },
    ],
  },
  {
    code: 'rfid',
    label: 'RFID & Badges',
    shortLabel: 'RFID',
    description: 'Lecteurs RFID, attribution des badges employés et suivi des passages.',
    deviceTypes: ['rfid'],
    color: '#7C3AED',
    tabs: [
      { key: 'lecteurs', label: 'Lecteurs', icon: 'Radio' },
      { key: 'badges', label: 'Badges', icon: 'IdCard' },
      { key: 'pointages', label: 'Pointages RFID', icon: 'Clock' },
    ],
  },
];

export const DEVICE_TYPE_LABELS = {
  biometrie: 'Pointeuse Biométrique (ESP32 BIOS)',
  qrcode_site: 'Borne / Affiche QR Code Site',
  qrcode: 'Borne / Affiche QR Code Site',
  rfid: 'Lecteur de badges RFID',
};

export const METHODE_LABELS = {
  biometrie: 'Biométrie',
  qrcode: 'QR Code',
  rfid: 'RFID',
  mobile: 'Mobile',
};

export function normalizeModuleCode(item) {
  if (!item) return null;
  if (typeof item === 'object') {
    if ('active' in item && !item.active) return null;
    if ('actif' in item && !item.actif) return null;
    if ('enabled' in item && !item.enabled) return null;
    item = item.code || item.module || item.nom || item.name;
  }
  const s = String(item || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!s) return null;
  if (s === 'qr' || s === 'qr_code' || s === 'qr-code' || s === 'qrcode_site' || s.includes('qrcode')) {
    return 'qrcode';
  }
  if (
    s === 'bio' ||
    s === 'bios' ||
    s === 'esp32' ||
    s === 'pointeuse' ||
    s === 'terminal' ||
    s.includes('biometr') ||
    s.includes('empreint') ||
    s.includes('finger')
  ) {
    return 'biometrie';
  }
  if (s.includes('rfid') || s.includes('badge') || s.includes('lecteur')) return 'rfid';
  return s;
}

export function normalizeModuleList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const set = new Set();
  for (const item of rawList) {
    const code = normalizeModuleCode(item);
    if (code) set.add(code);
  }
  return Array.from(set);
}

export function getModuleMeta(code) {
  const norm = normalizeModuleCode(code) || code;
  return MODULE_REGISTRY.find((m) => m.code === norm) || null;
}

export function getModuleForDeviceType(typeAppareil) {
  const norm = normalizeModuleCode(typeAppareil || 'biometrie') || 'biometrie';
  return MODULE_REGISTRY.find((m) => m.code === norm || m.deviceTypes.includes(norm)) || MODULE_REGISTRY[0];
}

export function resolveDeviceModule(device) {
  if (!device || typeof device !== 'object') return 'biometrie';
  const rawType = device.device_type || device.type_appareil || device.module || '';
  const norm = normalizeModuleCode(rawType);
  if (norm === 'biometrie' || norm === 'rfid' || norm === 'qrcode') return norm;
  const serial = String(device.serial || device.code_bios || '').trim().toUpperCase();
  if (serial.startsWith('RFID')) return 'rfid';
  if (serial.startsWith('QR')) return 'qrcode';
  return 'biometrie';
}
