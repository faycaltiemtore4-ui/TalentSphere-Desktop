export function normalizeQrWebBase(input, allowLoopback = false) {
  const value = String(input ?? '').trim();
  if (!value || /[\r\n]/.test(value)) return '';
  try {
    const url=new URL(value);
    const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash) return '';
    if ((url.protocol!=='https:' && !(allowLoopback && loopback && url.protocol==='http:')) || (loopback && !allowLoopback)) return '';
    return url.origin+(url.pathname==='/'?'':url.pathname.replace(/\/+$/,''));
  } catch { return ''; }
}

export function isQrToken(value) {
  return typeof value==='string' && value.length<=400 && /^TS(?:EMP|QR)\|[^\r\n]+$/.test(value);
}
export function qrFromWebUrl(input) {
  try {
    const url=new URL(String(input ?? ''));
    if(url.protocol!=='https:'&&url.protocol!=='http:')return '';
    const fragment=url.hash.slice(1);
    const query=fragment.includes('?')?fragment.slice(fragment.indexOf('?')+1):fragment;
    const hash=new URLSearchParams(query);
    const candidate=hash.get('qr')||hash.get('token')||url.searchParams.get('qr')||url.searchParams.get('token')||'';
    return isQrToken(candidate.trim())?candidate.trim():'';
  }catch{return '';}
}

export function qrWebLink(token, base, allowLoopback = false) {
  const destination=normalizeQrWebBase(base,allowLoopback);
  const raw=String(token??'').trim();
  // The fragment stays in the browser; the QR credential is not sent in the initial HTTP URL.
  if (!destination || !isQrToken(raw)) return '';
  const link = destination + '/#qr=' + encodeURIComponent(raw);
  return link.length <= 230 ? link : '';
}

