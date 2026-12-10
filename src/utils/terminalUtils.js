export function isTerminalOnline(p) {
  if (!p) return false;
  if (typeof p.en_ligne === 'boolean') return p.en_ligne;
  if (typeof p.online === 'boolean') return p.online;
  if (p.statut === 'en_ligne' || p.statut === 'online') return true;
  if (p.statut === 'hors_ligne' || p.statut === 'offline') return false;
  const seen = p.last_seen || p.derniere_connexion;
  if (seen) {
    const t = new Date(seen).getTime();
    if (!Number.isNaN(t)) return Date.now() - t < 2 * 60 * 1000;
  }
  return false;
}

export function getTerminalAnomalies(p) {
  const issues = [];
  if (!isTerminalOnline(p)) issues.push('Hors ligne');
  if (p?.rssi != null && Number(p.rssi) < -80) issues.push(`Wi-Fi faible (${p.rssi} dBm)`);
  if (Number(p?.offline_pending || 0) > 0) issues.push(`${p.offline_pending} pointage(s) en attente`);
  return issues;
}

export function formatShortDateTime(raw) {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
