export const MODULE_REGISTRY = [
  {
    code: 'biometrie',
    label: 'Biométrie',
    shortLabel: 'Biométrie',
    description: 'Pointeuses ESP32 BIOS, diagnostic MQTT et enrôlement d’empreintes digitales.',
    deviceTypes: ['biometrie'],
    color: '#1E6FEB',
    tabs: [
      { key: 'pointeuses', label: 'Pointeuses', icon: 'hardware-chip-outline' },
      { key: 'enrolements', label: 'Enrôlements', icon: 'finger-print-outline' },
      { key: 'pointages', label: 'Pointages', icon: 'time-outline' },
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
      { key: 'sites_qr', label: 'QR Sites', icon: 'qr-code-outline' },
      { key: 'enrolement_mobile', label: 'Enrôlement Mobile', icon: 'phone-portrait-outline' },
      { key: 'pointer', label: 'Pointer', icon: 'phone-portrait-outline' },
      { key: 'pointages', label: 'Pointages QR', icon: 'time-outline' },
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
      { key: 'lecteurs', label: 'Lecteurs', icon: 'radio-outline' },
      { key: 'badges', label: 'Badges', icon: 'card-outline' },
      { key: 'pointages', label: 'Pointages RFID', icon: 'time-outline' },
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
