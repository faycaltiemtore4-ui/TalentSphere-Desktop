export function getPointageRawDate(pt) {
  return pt?.date || pt?.date_heure || pt?.horodatage || pt?.cree_le || pt?.created_at || '';
}

export function parsePointageDate(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatIsoDateLocal(raw) {
  const d = parsePointageDate(raw);
  if (!d) return raw ? String(raw).slice(0, 10) : '—';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimeSeconds(raw) {
  const d = parsePointageDate(raw);
  if (!d) return '—';
  return d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDurationMinutes(startRaw, endRaw) {
  const d1 = parsePointageDate(startRaw);
  const d2 = parsePointageDate(endRaw);
  if (!d1 || !d2) return '';
  const diffMs = d2.getTime() - d1.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return '';
  const totalMin = Math.round(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function isPtRetard(pt) {
  return Boolean(
    pt?.statut_presence === 'retard' ||
      pt?.en_retard ||
      (pt?.retard_minutes && Number(pt.retard_minutes) > 0)
  );
}

export function pairPointagesIntoSessions(items = [], { getEmpName, getEntName } = {}) {
  const normalized = items.map((pt, idx) => {
    const rawDt = getPointageRawDate(pt);
    const dt = parsePointageDate(rawDt);
    const ts = dt ? dt.getTime() : 0;
    const dateKey = formatIsoDateLocal(rawDt);
    const timeStr = formatTimeSeconds(rawDt);
    const rawType = String(pt?.type_pointage || pt?.type || '').trim().toLowerCase();
    const resultat = String(pt?.resultat || 'accepte').trim().toLowerCase();
    const personKey = pt?.employe_id
      ? `emp:${pt.employe_id}`
      : `unk:${pt?.rfid_uid || pt?.badge_uid || pt?.uid || pt?.nom || pt?.id || idx}`;
    const empName = getEmpName
      ? getEmpName(pt, idx + 1)
      : [pt?.employe_prenom || pt?.employe?.prenom, pt?.employe_nom || pt?.employe?.nom]
          .filter(Boolean)
          .join(' ') ||
        pt?.nom ||
        (pt?.employe_id ? `Employé #${pt.employe_id}` : `Scan #${idx + 1}`);
    const entName = getEntName ? getEntName(pt) : pt?.entreprise_nom || '—';

    return {
      pt,
      idx,
      rawDt,
      ts,
      dateKey,
      timeStr,
      rawType,
      resultat,
      personKey,
      empName,
      entName,
    };
  });

  // Sort chronologically ascending so Entrée precedes Sortie and pairs increment cleanly
  normalized.sort((a, b) => a.ts - b.ts);

  const sessions = [];
  const openSessionByGroup = new Map();
  const groupSessions = new Map();

  for (const item of normalized) {
    const isRejected = item.resultat === 'refuse' || item.resultat === 'inconnu';
    const groupKey = `${item.personKey}::${item.dateKey}`;

    if (isRejected) {
      const row = {
        id: `rej-${item.pt?.id ?? item.idx}`,
        dateKey: item.dateKey,
        personKey: item.personKey,
        empName: item.empName,
        entName: item.entName,
        methode: item.pt?.methode || 'biometrie',
        pointeuse: item.pt?.serial_pointeuse || item.pt?.pointeuse_serial || item.pt?.pointeuse_nom || '—',
        siteNom: item.pt?.site_nom || '—',
        entreePt: item.rawType === 'sortie' ? null : item.pt,
        sortiePt: item.rawType === 'sortie' ? item.pt : null,
        entreeRaw: item.rawType === 'sortie' ? '' : item.rawDt,
        sortieRaw: item.rawType === 'sortie' ? item.rawDt : '',
        entreeTime: item.rawType === 'sortie' ? '—' : item.timeStr,
        sortieTime: item.rawType === 'sortie' ? item.timeStr : '—',
        entreeTs: item.rawType === 'sortie' ? 0 : item.ts,
        sortieTs: item.rawType === 'sortie' ? item.ts : 0,
        sortTs: item.ts,
        isRetard: false,
        retardMinutes: 0,
        resultat: item.resultat,
        rejected: true,
        durationLabel: '',
        passageIndex: 1,
        totalPassagesDay: 1,
      };
      sessions.push(row);
      continue;
    }

    const openRow = openSessionByGroup.get(groupKey);
    const shouldCloseOpen =
      Boolean(openRow) &&
      !openRow.sortiePt &&
      (item.rawType === 'sortie' || item.rawType === '');

    if (shouldCloseOpen) {
      openRow.sortiePt = item.pt;
      openRow.sortieRaw = item.rawDt;
      openRow.sortieTime = item.timeStr;
      openRow.sortieTs = item.ts;
      openRow.sortTs = Math.max(openRow.sortTs, item.ts);
      openRow.durationLabel = formatDurationMinutes(openRow.entreeRaw, item.rawDt);
      if (isPtRetard(item.pt) && !openRow.isRetard) {
        openRow.isRetard = true;
        openRow.retardMinutes = Number(item.pt?.retard_minutes || 0);
      }
      openSessionByGroup.delete(groupKey);
      continue;
    }

    const listForGroup = groupSessions.get(groupKey) || [];
    const isSortieOnly = item.rawType === 'sortie';
    const row = {
      id: `sess-${item.pt?.id ?? `${item.idx}-${item.ts}`}`,
      dateKey: item.dateKey,
      personKey: item.personKey,
      empName: item.empName,
      entName: item.entName,
      methode: item.pt?.methode || 'biometrie',
      pointeuse: item.pt?.serial_pointeuse || item.pt?.pointeuse_serial || item.pt?.pointeuse_nom || '—',
      siteNom: item.pt?.site_nom || '—',
      entreePt: isSortieOnly ? null : item.pt,
      sortiePt: isSortieOnly ? item.pt : null,
      entreeRaw: isSortieOnly ? '' : item.rawDt,
      sortieRaw: isSortieOnly ? item.rawDt : '',
      entreeTime: isSortieOnly ? '—' : item.timeStr,
      sortieTime: isSortieOnly ? item.timeStr : '—',
      entreeTs: isSortieOnly ? 0 : item.ts,
      sortieTs: isSortieOnly ? item.ts : 0,
      sortTs: item.ts,
      isRetard: isPtRetard(item.pt),
      retardMinutes: Number(item.pt?.retard_minutes || 0),
      resultat: item.resultat || 'accepte',
      rejected: false,
      durationLabel: '',
      passageIndex: listForGroup.length + 1,
      totalPassagesDay: 1,
    };

    listForGroup.push(row);
    groupSessions.set(groupKey, listForGroup);
    sessions.push(row);

    if (!isSortieOnly) {
      openSessionByGroup.set(groupKey, row);
    }
  }

  for (const list of groupSessions.values()) {
    const total = list.length;
    for (const row of list) {
      row.totalPassagesDay = total;
    }
  }

  return sessions;
}

export function sortPairedSessions(sessions = [], sortKey = 'date', sortDir = 'desc') {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...sessions].sort((a, b) => {
    if (sortKey === 'emp') {
      const cmp = String(a.empName || '').localeCompare(String(b.empName || ''), 'fr');
      if (cmp !== 0) return cmp * dir;
      return (a.sortTs - b.sortTs) * dir;
    }
    if (sortKey === 'entree') {
      const cmp = (a.entreeTs || a.sortTs) - (b.entreeTs || b.sortTs);
      if (cmp !== 0) return cmp * dir;
    }
    if (sortKey === 'sortie') {
      const cmp = (a.sortieTs || 0) - (b.sortieTs || 0);
      if (cmp !== 0) return cmp * dir;
    }
    if (a.dateKey !== b.dateKey) {
      return a.dateKey.localeCompare(b.dateKey) * dir;
    }
    return (a.sortTs - b.sortTs) * dir;
  });
}
