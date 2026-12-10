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
    description: 'Pointage mobile géolocalisé par QR Code de site et identifiant d’appareil.',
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

export function getModuleMeta(code) {
  return MODULE_REGISTRY.find((m) => m.code === code) || null;
}

export function getModuleForDeviceType(typeAppareil) {
  const t = String(typeAppareil || 'biometrie').toLowerCase();
  return MODULE_REGISTRY.find((m) => m.deviceTypes.includes(t)) || MODULE_REGISTRY[0];
}
