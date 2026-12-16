export function normalizeQrWebBase(input, allowLoopback = false) {
  let value = String(input ?? '').trim();
  if (!value || /[\r\n]/.test(value)) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) {
    const bareHost = value.split('/')[0].split(':')[0].toLowerCase();
    const isBareLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(bareHost);
    value = `${isBareLoopback && allowLoopback ? 'http' : 'https'}://${value}`;
  }
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password) return '';
    if ((url.protocol !== 'https:' && !(allowLoopback && loopback && url.protocol === 'http:')) || (loopback && !allowLoopback)) {
      return '';
    }
    return url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, ''));
  } catch {
    return '';
  }
}

export function isQrToken(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 1000 &&
    (/^TS(?:EMP|QR)\|[^\r\n]+$/.test(value) ||
      /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/.test(value))
  );
}
export function qrFromWebUrl(input) {
  try {
    const url = new URL(String(input ?? ''));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    const fragment = url.hash.slice(1);
    const query = fragment.includes('?') ? fragment.slice(fragment.indexOf('?') + 1) : fragment;
    const hash = new URLSearchParams(query);
    const candidate = hash.get('qr') || hash.get('token') || url.searchParams.get('qr') || url.searchParams.get('token') || '';
    return isQrToken(candidate.trim()) ? candidate.trim() : '';
  } catch {
    return '';
  }
}

export function qrMetaFromWebUrl(input) {
  try {
    const url = new URL(String(input ?? ''));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const fragment = url.hash.slice(1);
    const query = fragment.includes('?') ? fragment.slice(fragment.indexOf('?') + 1) : fragment;
    const hash = new URLSearchParams(query);
    const getParam = (k) => hash.get(k) ?? url.searchParams.get(k);
    const latRaw = getParam('lat');
    const lngRaw = getParam('lng');
    const rRaw = getParam('r');
    const snRaw = getParam('sn');
    const lat = latRaw !== null && latRaw !== '' ? Number(latRaw) : null;
    const lng = lngRaw !== null && lngRaw !== '' ? Number(lngRaw) : null;
    const rayon = rRaw !== null && rRaw !== '' ? Number(rRaw) : null;
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    if (!hasCoords && !snRaw && !Number.isFinite(rayon)) return null;
    return {
      latitude: hasCoords ? lat : null,
      longitude: hasCoords ? lng : null,
      rayon_metres: Number.isFinite(rayon) && rayon > 0 ? Math.round(rayon) : null,
      nom: snRaw ? String(snRaw).slice(0, 48) : '',
    };
  } catch {
    return null;
  }
}

export function qrWebLink(token, base, allowLoopback = false, siteGeo = null) {
  const destination = normalizeQrWebBase(base, allowLoopback);
  const raw = String(token ?? '').trim();
  // The fragment stays in the browser; the QR credential is not sent in the initial HTTP URL.
  if (!destination || !isQrToken(raw)) return '';
  let link = destination + '/#qr=' + encodeURIComponent(raw);
  const latNum = siteGeo?.latitude !== '' && siteGeo?.latitude != null ? Number(siteGeo.latitude) : NaN;
  const lngNum = siteGeo?.longitude !== '' && siteGeo?.longitude != null ? Number(siteGeo.longitude) : NaN;
  if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
    const rNum = Number(siteGeo?.rayon_metres) > 0 ? Math.round(Number(siteGeo.rayon_metres)) : 100;
    const geoPart = `&lat=${latNum.toFixed(6)}&lng=${lngNum.toFixed(6)}&r=${rNum}`;
    const snClean = String(siteGeo?.nom || '').trim().slice(0, 32);
    const withName = snClean ? `${link}${geoPart}&sn=${encodeURIComponent(snClean)}` : `${link}${geoPart}`;
    if (withName.length <= 1400) return withName;
    if (`${link}${geoPart}`.length <= 1400) return `${link}${geoPart}`;
  }
  return link.length <= 1400 ? link : '';
}
