import { describe, it, expect } from 'vitest';
import {
  normalizeQrWebBase,
  isQrToken,
  qrFromWebUrl,
  qrMetaFromWebUrl,
  qrWebLink,
} from '../src/utils/qrWebLink';

describe('normalizeQrWebBase — assainissement de l’URL publique des QR (desktop)', () => {
  it('accepte les HTTPS propres', () => {
    expect(normalizeQrWebBase('https://talentsphere-desktop.onrender.com')).toBe(
      'https://talentsphere-desktop.onrender.com'
    );
  });

  it('ajoute https:// aux hôtes nus', () => {
    expect(normalizeQrWebBase('monapp.com')).toBe('https://monapp.com');
    expect(normalizeQrWebBase('monapp.com/scan')).toBe('https://monapp.com/scan');
  });

  it('retire le slash final', () => {
    expect(normalizeQrWebBase('https://app.com/')).toBe('https://app.com');
  });

  it('refuse HTTP sauf loopback explicitement autorisé', () => {
    expect(normalizeQrWebBase('http://app.com')).toBe('');
    expect(normalizeQrWebBase('localhost:3000')).toBe('');
    expect(normalizeQrWebBase('localhost:3000', true)).toBe('http://localhost:3000');
    expect(normalizeQrWebBase('127.0.0.1:3000', true)).toBe('http://127.0.0.1:3000');
  });

  it('refuse identifiants et retours ligne (injection)', () => {
    expect(normalizeQrWebBase('https://user:pass@app.com')).toBe('');
    expect(normalizeQrWebBase('https://app.com\n#qr=vol')).toBe('');
    expect(normalizeQrWebBase('')).toBe('');
  });
});

describe('isQrToken — validation des tokens QR (desktop)', () => {
  it('accepte les formats TSQR et TSEMP', () => {
    expect(isQrToken('TSQR|ent123|site456')).toBe(true);
    expect(isQrToken('TSEMP|ent123|emp789|EMP-A')).toBe(true);
  });

  it('accepte aussi les tokens JWT-like (3 segments)', () => {
    expect(isQrToken('aaaa_bbbb.cccc_ffff.gggg_hhhh')).toBe(true);
  });

  it('refuse tout le reste', () => {
    expect(isQrToken('TSQR')).toBe(false);
    expect(isQrToken('XSQR|a|b')).toBe(false);
    expect(isQrToken('TSQR|a\nb')).toBe(false);
    expect(isQrToken('')).toBe(false);
    expect(isQrToken(null)).toBe(false);
  });
});

describe('qrWebLink — construction du lien encodé dans le QR (desktop)', () => {
  const token = 'TSQR|653f2a|b1c2';

  it('construit un lien avec le token en fragment (jamais envoyé au serveur)', () => {
    const link = qrWebLink(token, 'https://talentsphere-desktop.onrender.com');
    expect(link).toBe(
      'https://talentsphere-desktop.onrender.com/#qr=' + encodeURIComponent(token)
    );
    expect(link).toContain('#qr=');
    expect(link).not.toContain('?qr=');
  });

  it('ajoute la géolocalisation du site quand fournie', () => {
    const link = qrWebLink(token, 'https://app.com', false, {
      latitude: 5.3481,
      longitude: -4.0101,
      rayon_metres: 120,
      nom: 'Depot K',
    });
    expect(link).toContain('lat=5.348100');
    expect(link).toContain('lng=-4.010100');
    expect(link).toContain('r=120');
    expect(link).toContain('sn=Depot%20K');
  });

  it('refuse un token invalide ou une base invalide', () => {
    expect(qrWebLink('invalide', 'https://app.com')).toBe('');
    expect(qrWebLink(token, 'http://app.com')).toBe('');
  });
});

describe('qrFromWebUrl — extraction du token depuis une URL scannée (desktop)', () => {
  it('extraction depuis le query string ?qr=', () => {
    expect(qrFromWebUrl('https://app.com/?qr=TSQR|a|b')).toBe('TSQR|a|b');
    expect(qrFromWebUrl('https://app.com/?token=TSEMP|a|b|C')).toBe('TSEMP|a|b|C');
  });

  it('extraction depuis le fragment', () => {
    expect(qrFromWebUrl('https://app.com/#/?qr=TSQR|a|b')).toBe('TSQR|a|b');
  });

  it('refuse les tokens invalides et les URLs cassées', () => {
    expect(qrFromWebUrl('https://app.com/?qr=faux')).toBe('');
    expect(qrFromWebUrl('pas une url')).toBe('');
    expect(qrFromWebUrl('ftp://app.com/?qr=TSQR|a|b')).toBe('');
  });
});

describe('qrMetaFromWebUrl — extraction GPS du QR de site (desktop)', () => {
  it('extrait coordonnées, rayon et nom', () => {
    const meta = qrMetaFromWebUrl(
      'https://app.com/?qr=TSQR|a|b&lat=5.348&lng=-4.01&r=150&sn=Depot'
    );
    expect(meta).not.toBeNull();
    expect(meta.latitude).toBe(5.348);
    expect(meta.longitude).toBe(-4.01);
    expect(meta.rayon_metres).toBe(150);
    expect(meta.nom).toBe('Depot');
  });

  it('rejette des coordonnées hors plage', () => {
    const meta = qrMetaFromWebUrl('https://app.com/?qr=TSQR|a|b&lat=999&lng=999');
    expect(meta).toBeNull();
  });

  it('retourne null sur URL invalide', () => {
    expect(qrMetaFromWebUrl('pas une url')).toBeNull();
  });
});