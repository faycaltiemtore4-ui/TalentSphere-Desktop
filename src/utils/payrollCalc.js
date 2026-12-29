export const REMUN_MODES = [
  { key: 'mensuel', label: 'Par mois', short: 'Mois', unit: '/mois' },
  { key: 'hebdomadaire', label: 'Par semaine', short: 'Semaine', unit: '/sem.' },
  { key: 'horaire', label: 'Par heure', short: 'Heure', unit: '/h' },
  { key: 'tache', label: 'À la tâche', short: 'Tâche', unit: '/tâche' },
];

export const HOLIDAY_MULTIPLIERS = [
  { value: 1, label: 'Normal (×1)' },
  { value: 1.5, label: 'Majoré +50 % (×1,5)' },
  { value: 2, label: 'Majoré +100 % (×2)' },
];

export const TOLERANCE_RULES = [
  { key: 'full', label: 'Déduire tout le retard si tolérance dépassée' },
  { key: 'excess', label: 'Déduire uniquement le dépassement' },
];

export function formatCurrency(amount, devise = 'FCFA') {
  const num = Math.round(Number(amount) || 0);
  const sign = num < 0 ? '−' : '';
  const abs = Math.abs(num);
  const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${formatted} ${devise || 'FCFA'}`;
}

export function getRemunModeMeta(modeKey) {
  return REMUN_MODES.find((m) => m.key === modeKey) || null;
}

function parseHmToMinutes(hm) {
  if (!hm) return null;
  const parts = String(hm).trim().split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function computeHoraireMetrics(horaire) {
  const defaultMetrics = {
    dailyHours: 8,
    workDaysPerWeek: 5,
    weeklyHours: 40,
    monthlyHours: 173.33,
    toleranceMin: 15,
    workDayNums: new Set(['1', '2', '3', '4', '5']),
  };
  if (!horaire) return defaultMetrics;

  const startMin = parseHmToMinutes(horaire.heure_debut);
  const endMin = parseHmToMinutes(horaire.heure_fin);
  let dailyMin = 8 * 60;
  if (startMin !== null && endMin !== null) {
    dailyMin = endMin >= startMin ? endMin - startMin : 24 * 60 - startMin + endMin;
    const pStart = parseHmToMinutes(horaire.pause_debut);
    const pEnd = parseHmToMinutes(horaire.pause_fin);
    if (pStart !== null && pEnd !== null && pEnd > pStart) {
      dailyMin = Math.max(60, dailyMin - (pEnd - pStart));
    }
  }
  const dailyHours = Math.max(1, Math.round((dailyMin / 60) * 100) / 100);
  const dayList = String(horaire.jours_semaine || '1,2,3,4,5')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  const workDaysPerWeek = Math.max(1, dayList.length || 5);
  const weeklyHours = Math.round(dailyHours * workDaysPerWeek * 100) / 100;
  const monthlyHours = Math.round(weeklyHours * 4.3333 * 100) / 100;
  const toleranceMin = Math.max(0, Number(horaire.tolerance_retard_min ?? 15));

  return {
    dailyHours,
    workDaysPerWeek,
    weeklyHours,
    monthlyHours,
    toleranceMin,
    workDayNums: new Set(dayList.length ? dayList : ['1', '2', '3', '4', '5']),
  };
}

export function resolveEmployeePayroll(emp = {}, localPayroll = null, horaire = null) {
  const mode =
    emp?.type_remuneration ||
    emp?.mode_remuneration ||
    localPayroll?.type_remuneration ||
    localPayroll?.mode_remuneration ||
    '';
  const salaireBase = Number(
    emp?.salaire_base ?? localPayroll?.salaire_base ?? 0
  );
  const penaliteRetardTache = Number(
    emp?.taux_penalite_retard ?? localPayroll?.taux_penalite_retard ?? 0
  );
  const devise = emp?.devise || localPayroll?.devise || 'FCFA';
  const metrics = computeHoraireMetrics(horaire);

  let hourlyRate = 0;
  let dailyRate = 0;
  let minuteRate = 0;
  let taskRate = 0;

  if (salaireBase > 0) {
    if (mode === 'mensuel') {
      hourlyRate = salaireBase / metrics.monthlyHours;
      dailyRate = hourlyRate * metrics.dailyHours;
      minuteRate = hourlyRate / 60;
    } else if (mode === 'hebdomadaire') {
      hourlyRate = salaireBase / metrics.weeklyHours;
      dailyRate = hourlyRate * metrics.dailyHours;
      minuteRate = hourlyRate / 60;
    } else if (mode === 'horaire') {
      hourlyRate = salaireBase;
      dailyRate = hourlyRate * metrics.dailyHours;
      minuteRate = hourlyRate / 60;
    } else if (mode === 'tache') {
      taskRate = salaireBase;
    }
  }

  return {
    mode,
    salaireBase: Number.isFinite(salaireBase) ? salaireBase : 0,
    penaliteRetardTache: Number.isFinite(penaliteRetardTache) ? penaliteRetardTache : 0,
    devise,
    metrics,
    hourlyRate,
    dailyRate,
    minuteRate,
    taskRate,
  };
}

export function parseWorkedHoursValue(row) {
  if (Number.isFinite(Number(row?.temps_travaille_min)) && Number(row.temps_travaille_min) > 0) {
    return Number(row.temps_travaille_min) / 60;
  }
  const str = String(row?.heures_travaillees || '').trim();
  const match = str.match(/^(\d+)h(\d{1,2})$/i);
  if (match) {
    return Number(match[1]) + Number(match[2]) / 60;
  }
  return 0;
}

export function isIsoDateHoliday(dateStr, ferieSet) {
  if (!dateStr || !ferieSet) return false;
  if (ferieSet instanceof Set) return ferieSet.has(dateStr);
  if (Array.isArray(ferieSet)) return ferieSet.includes(dateStr);
  return false;
}

export function isIsoDateWorkday(dateStr, metrics) {
  if (!dateStr) return true;
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return true;
  // JS getDay: 0=Sun..6=Sat -> ISO weekday 1..7
  const isoDay = String(d.getDay() === 0 ? 7 : d.getDay());
  return metrics.workDayNums.has(isoDay);
}

export function computeRowFinancials(row, emp, horaire, options = {}) {
  const {
    localPayroll = null,
    toleranceRule = 'full',
    holidayMultiplier = 2,
    ferieSet = null,
    tasksCount = 0,
  } = options;

  const payroll = resolveEmployeePayroll(emp, localPayroll, horaire);
  const { mode, devise, hourlyRate, minuteRate, dailyRate, taskRate, penaliteRetardTache, metrics } =
    payroll;

  const hasEntry = Boolean(row?.premiere_entree && row.premiere_entree !== '—');
  const hasExit = Boolean(row?.derniere_sortie && row.derniere_sortie !== '—');
  const sortieManquante = Boolean(hasEntry && !hasExit && row?.statut !== 'Absent');
  const workedHours = parseWorkedHoursValue(row);

  const dateHoliday = isIsoDateHoliday(row?.date, ferieSet);
  const isFerieTravaille =
    row?.statut === 'Férié travaillé' ||
    (dateHoliday && (hasEntry || workedHours > 0));
  const isFerieChome =
    !isFerieTravaille && (row?.statut === 'Férié' || dateHoliday);
  const isRepos = row?.statut === 'Repos';
  const isJustifie = Boolean(row?.est_justifie || row?.statut === 'Justifié');

  let retenue = 0;
  let bonusFerie = 0;
  let gainedDay = 0;
  let billableLateMin = 0;
  let detailCalcul = '';

  const mult = Number(holidayMultiplier) || 1;
  const tasksAmount = tasksCount * taskRate;

  if (isFerieTravaille) {
    // Aucun retard ni retenue pénalisante un jour férié travaillé
    retenue = 0;
    if (mode === 'mensuel' || mode === 'hebdomadaire') {
      const hoursForBonus = workedHours > 0 ? workedHours : hasExit ? metrics.dailyHours : 0;
      const bonusRate = Math.max(0, mult - 1);
      bonusFerie = Math.round(hoursForBonus * hourlyRate * bonusRate);
      detailCalcul =
        hoursForBonus > 0
          ? `Férié travaillé : ${hoursForBonus.toFixed(1)}h × ${Math.round(hourlyRate)} ${devise} × +${Math.round(bonusRate * 100)}%`
          : 'Férié travaillé (sortie manquante — heures requises pour calculer la prime)';
    } else if (mode === 'horaire') {
      const hoursForBonus = workedHours;
      gainedDay = Math.round(hoursForBonus * hourlyRate);
      bonusFerie = Math.round(hoursForBonus * hourlyRate * Math.max(0, mult - 1));
      detailCalcul =
        hoursForBonus > 0
          ? `Férié travaillé : ${hoursForBonus.toFixed(1)}h × ${Math.round(hourlyRate * mult)} ${devise}`
          : 'Férié travaillé (sortie manquante)';
    } else if (mode === 'tache') {
      gainedDay = Math.round(tasksAmount);
      bonusFerie = Math.round(tasksAmount * Math.max(0, mult - 1));
      detailCalcul =
        tasksCount > 0
          ? `${tasksCount} tâche(s) un jour férié (×${mult})`
          : 'Férié travaillé (aucune tâche enregistrée)';
    }
  } else if (isFerieChome || isRepos || isJustifie) {
    retenue = 0;
    if (mode === 'tache' && tasksCount > 0) {
      gainedDay = Math.round(tasksAmount);
    }
    detailCalcul = isJustifie
      ? 'Justifié (0 retenue)'
      : isFerieChome
        ? 'Jour férié chômé (0 retenue)'
        : 'Jour de repos';
  } else if (row?.statut === 'Absent') {
    if (mode === 'mensuel' || mode === 'hebdomadaire') {
      retenue = Math.round(dailyRate);
      detailCalcul = `Absence injustifiée (${metrics.dailyHours}h × ${Math.round(hourlyRate)} ${devise}/h)`;
    } else if (mode === 'tache' && tasksCount > 0) {
      gainedDay = Math.round(tasksAmount);
      retenue = 0;
      detailCalcul = `${tasksCount} tâche(s) enregistrée(s)`;
    } else {
      retenue = 0;
      detailCalcul = 'Absence (non rémunérée)';
    }
  } else {
    // Jour ouvré travaillé (Présent ou Retard)
    if (mode === 'horaire') {
      gainedDay = Math.round(workedHours * hourlyRate);
    } else if (mode === 'tache') {
      gainedDay = Math.round(tasksAmount);
    }

    const lateMin = Number(row?.retard_minutes || 0);
    if (lateMin > metrics.toleranceMin) {
      billableLateMin =
        toleranceRule === 'excess' ? lateMin - metrics.toleranceMin : lateMin;
    }

    if (billableLateMin > 0 && payroll.salaireBase > 0) {
      if (mode === 'tache') {
        retenue = Math.round(penaliteRetardTache);
        if (retenue > 0) {
          detailCalcul = `Pénalité retard (${lateMin} min > ${metrics.toleranceMin} min)`;
        }
      } else {
        retenue = Math.round(billableLateMin * minuteRate);
        detailCalcul = `Retard ${billableLateMin} min × ${minuteRate.toFixed(1)} ${devise}/min`;
      }
    } else if (sortieManquante) {
      detailCalcul = 'Sortie non pointée — heures travaillées incomplètes';
    }
  }

  return {
    mode,
    salaireBase: payroll.salaireBase,
    devise,
    hourlyRate,
    minuteRate,
    dailyRate,
    taskRate,
    workedHours,
    tasksCount,
    retenue,
    bonusFerie,
    gainedDay,
    billableLateMin,
    sortieManquante,
    isFerieTravaille,
    isFerieChome,
    detailCalcul,
  };
}

export function toLocalDateStr(input = new Date()) {
  if (!input) return '';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    return typeof input === 'string' ? input.slice(0, 10) : '';
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftIsoDate(dateStr, deltaDays = 0) {
  const base = toLocalDateStr(dateStr || new Date());
  const d = new Date(`${base}T12:00:00`);
  if (Number.isNaN(d.getTime())) return base;
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

export function getPrevMonthRange(refDate = new Date()) {
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  return {
    start: toLocalDateStr(first),
    end: toLocalDateStr(last),
  };
}

export function getPayCycleRange(jourDebutPaie = 1, refDate = new Date()) {
  const startDay = Math.min(28, Math.max(1, Number(jourDebutPaie) || 1));
  const todayDay = refDate.getDate();
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  const cycleStartMonth = todayDay >= startDay ? m : m - 1;
  const maxDayInStartMonth = new Date(y, cycleStartMonth + 1, 0).getDate();
  const clampedDay = Math.min(startDay, maxDayInStartMonth);
  const start = new Date(y, cycleStartMonth, clampedDay);
  return {
    start: toLocalDateStr(start),
    end: toLocalDateStr(refDate),
  };
}

export function formatMultiCurrencyTotals(rows = [], getter, { prefix = '' } = {}) {
  const byDevise = new Map();
  for (const r of rows) {
    const val = Number(typeof getter === 'function' ? getter(r) : r?.[getter]) || 0;
    const dev = String(r?.devise || r?.fin?.devise || 'FCFA').trim() || 'FCFA';
    byDevise.set(dev, (byDevise.get(dev) || 0) + val);
  }
  if (byDevise.size === 0) return `${prefix}${formatCurrency(0, 'FCFA')}`;
  const entries = Array.from(byDevise.entries());
  const nonZero = entries.filter(([, v]) => Math.round(v) !== 0);
  const target = nonZero.length > 0 ? nonZero : [entries[0]];
  return target.map(([dev, sum]) => `${prefix}${formatCurrency(sum, dev)}`).join(' · ');
}

export function enumerateDateRange(startDate, endDate) {
  if (!startDate) return [];
  const start = new Date(`${toLocalDateStr(startDate)}T12:00:00`);
  const end = new Date(`${toLocalDateStr(endDate || startDate)}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [toLocalDateStr(startDate)];
  const from = start <= end ? start : end;
  const to = start <= end ? end : start;
  const out = [];
  const cur = new Date(from);
  while (cur <= to && out.length < 62) {
    out.push(toLocalDateStr(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function formatPresenceTime(val) {
  if (!val || val === '—') return '—';
  if (/^\d{2}:\d{2}/.test(String(val))) return String(val).slice(0, 5);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function buildPeriodPayrollSummary({
  dates = [],
  employes = [],
  logs = [],
  presences = [],
  justificationsMap = {},
  horairesById = {},
  ferieSet = new Set(),
  localPayrollMap = {},
  tasksList = [],
  entMap = {},
  rhSettingsByEnt = {},
  toleranceRule = 'full',
  holidayMultiplier = 2,
}) {
  const dateSet = new Set(dates);
  const logsByEmpDate = new Map();

  for (const pt of logs) {
    if (!pt?.employe_id) continue;
    if (pt.resultat === 'refuse' || pt.resultat === 'inconnu') continue;
    const rawDt = pt.date || pt.date_heure || pt.horodatage || pt.cree_le || '';
    const dStr = toLocalDateStr(rawDt);
    if (!dateSet.has(dStr)) continue;
    const key = `${pt.employe_id}_${dStr}`;
    if (!logsByEmpDate.has(key)) logsByEmpDate.set(key, []);
    logsByEmpDate.get(key).push(pt);
  }

  const presencesByEmpDate = new Map();
  for (const pr of presences) {
    if (!pr?.employe_id) continue;
    const dStr = toLocalDateStr(pr.date || pr.jour || '');
    if (!dateSet.has(dStr)) continue;
    presencesByEmpDate.set(`${pr.employe_id}_${dStr}`, pr);
  }

  const tasksByEmpDate = new Map();
  for (const t of tasksList) {
    if (!t?.employe_id || !t?.date || !dateSet.has(t.date)) continue;
    const key = `${t.employe_id}_${t.date}`;
    tasksByEmpDate.set(key, (tasksByEmpDate.get(key) || 0) + Math.max(1, Number(t.quantite || 1)));
  }

  const todayStr = toLocalDateStr(new Date());

  return employes.map((emp) => {
    const empId = String(emp.id);
    const localPay = localPayrollMap[empId] || null;
    const horaire = emp.horaire_id ? horairesById[String(emp.horaire_id)] : null;
    const rhSettings = rhSettingsByEnt[String(emp.entreprise_id)] || {};
    const empForCalc = rhSettings.devise && !emp.devise ? { ...emp, devise: rhSettings.devise } : emp;
    const payroll = resolveEmployeePayroll(empForCalc, localPay, horaire);

    let joursPresents = 0;
    let joursRetard = 0;
    let joursAbsents = 0;
    let joursJustifies = 0;
    let joursFeriesTravailles = 0;
    let sortiesManquantes = 0;
    let totalHeuresTravaillees = 0;
    let totalHeuresFeries = 0;
    let totalRetardMin = 0;
    let totalTaches = 0;
    let totalRetenues = 0;
    let totalBonusFerie = 0;
    let totalEarnedDaily = 0;
    let workDaysInPeriod = 0;
    const dayDetails = [];

    for (const dStr of dates) {
      if (dStr > todayStr) continue;
      const key = `${empId}_${dStr}`;
      const dayLogs = logsByEmpDate.get(key) || [];
      const presRec = presencesByEmpDate.get(key) || null;
      const localJust = justificationsMap[key] || null;
      const dayTasks = tasksByEmpDate.get(key) || 0;
      totalTaches += dayTasks;

      const isHoliday = isIsoDateHoliday(dStr, ferieSet);
      const isWorkday = isIsoDateWorkday(dStr, payroll.metrics);
      if (isWorkday && !isHoliday) workDaysInPeriod += 1;

      const entrees = [];
      const sorties = [];
      let retardMin = 0;
      let enRetard = false;

      for (const pt of dayLogs) {
        const ts = new Date(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
        if (!Number.isNaN(ts.getTime())) {
          if ((pt.type_pointage || pt.type) === 'sortie') sorties.push(ts);
          else entrees.push(ts);
        }
        if (pt.retard_minutes) {
          retardMin = Math.max(retardMin, Number(pt.retard_minutes) || 0);
          enRetard = true;
        } else if (pt.statut_presence === 'retard' || pt.en_retard) {
          enRetard = true;
        }
      }

      if (presRec) {
        const prRetard = Number(presRec.retard_min ?? presRec.retard_minutes ?? 0);
        if (prRetard > retardMin) retardMin = prRetard;
        if (prRetard > 0 || String(presRec.statut || '').toLowerCase() === 'retard') {
          enRetard = true;
        }
      }

      const firstIn = entrees.sort((a, b) => a - b)[0] || null;
      const lastOut = sorties.sort((a, b) => b - a)[0] || null;
      let tempsMin = 0;
      if (firstIn && lastOut && lastOut > firstIn) {
        tempsMin = Math.round((lastOut - firstIn) / 60000);
      } else if (presRec && Number(presRec.temps_travaille_min || 0) > 0) {
        tempsMin = Number(presRec.temps_travaille_min);
      }

      const hasExplicitJustif = localJust
        ? Boolean(localJust.est_justifie)
        : Boolean(
            presRec?.est_justifie ||
              String(presRec?.statut || '').toLowerCase() === 'justifie' ||
              String(presRec?.statut || '').toLowerCase() === 'justifié'
          );
      const motifJustification = localJust
        ? localJust.motif || ''
        : presRec?.motif_justification || '';

      const premiereEntree = firstIn
        ? firstIn.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        : formatPresenceTime(presRec?.premiere_entree || presRec?.heure_entree);
      const derniereSortie = lastOut
        ? lastOut.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        : formatPresenceTime(presRec?.derniere_sortie || presRec?.heure_sortie);

      const hasWorkedLogs = dayLogs.length > 0 || (premiereEntree && premiereEntree !== '—') || tempsMin > 0;

      let statut = 'Présent';
      if (hasExplicitJustif) {
        statut = 'Justifié';
      } else if (!hasWorkedLogs) {
        statut = isHoliday ? 'Férié' : isWorkday ? 'Absent' : 'Repos';
      } else if (isHoliday) {
        statut = 'Férié travaillé';
      } else if (enRetard || retardMin > 0) {
        statut = 'Retard';
      }

      const heuresTravStr =
        tempsMin > 0 ? `${Math.floor(tempsMin / 60)}h${String(tempsMin % 60).padStart(2, '0')}` : '—';

      const dayRow = {
        date: dStr,
        employe_id: empId,
        statut,
        premiere_entree: premiereEntree,
        derniere_sortie: derniereSortie,
        temps_travaille_min: tempsMin,
        heures_travaillees: heuresTravStr,
        retard_minutes: retardMin,
        est_justifie: hasExplicitJustif,
        motif_justification: motifJustification,
      };

      const fin = computeRowFinancials(dayRow, empForCalc, horaire, {
        localPayroll: localPay,
        toleranceRule,
        holidayMultiplier,
        ferieSet,
        tasksCount: dayTasks,
      });

      if (fin.isFerieTravaille) {
        joursFeriesTravailles += 1;
        totalHeuresFeries += fin.workedHours;
      } else if (statut === 'Justifié') {
        joursJustifies += 1;
      } else if (statut === 'Present' || statut === 'Présent') {
        joursPresents += 1;
      } else if (statut === 'Retard') {
        joursPresents += 1;
        joursRetard += 1;
        totalRetardMin += retardMin;
      } else if (statut === 'Absent') {
        joursAbsents += 1;
      }

      if (fin.sortieManquante) sortiesManquantes += 1;
      totalHeuresTravaillees += fin.workedHours;
      totalRetenues += fin.retenue;
      totalBonusFerie += fin.bonusFerie;
      totalEarnedDaily += fin.gainedDay;

      dayDetails.push({
        ...dayRow,
        gravite_retard: presRec?.gravite_retard || null,
        tasksCount: dayTasks,
        retenue: fin.retenue,
        bonusFerie: fin.bonusFerie,
        gainedDay: fin.gainedDay,
        sortieManquante: fin.sortieManquante,
        detailCalcul: fin.detailCalcul,
        devise: fin.devise,
      });
    }

    let salairePeriode = 0;
    if (payroll.mode === 'mensuel') {
      const monthRatio = dates.length >= 26 ? 1 : Math.min(1, dates.length / 30);
      salairePeriode = Math.round(payroll.salaireBase * monthRatio);
    } else if (payroll.mode === 'hebdomadaire') {
      const weeks = Math.max(1, dates.length / 7);
      salairePeriode = Math.round(payroll.salaireBase * weeks);
    } else {
      salairePeriode = Math.round(totalEarnedDaily);
    }

    // Heures supplémentaires selon seuil & taux de l'entreprise
    const seuilHebdo = Number(rhSettings.seuil_heures_sup || 40);
    const tauxSup = Math.max(1, Number(rhSettings.taux_heures_sup || 1.25));
    const activePeriodWeeks = Math.max(
      1,
      workDaysInPeriod > 0
        ? workDaysInPeriod / Math.max(1, payroll.metrics.workDaysPerWeek)
        : dates.length / 7
    );
    const seuilPeriode = Math.round(seuilHebdo * activePeriodWeeks * 10) / 10;
    const regularWorkedHours = Math.max(0, totalHeuresTravaillees - totalHeuresFeries);
    const overtimeHours =
      regularWorkedHours > seuilPeriode
        ? Math.round((regularWorkedHours - seuilPeriode) * 10) / 10
        : 0;
    let overtimeBonus = 0;
    if (overtimeHours > 0 && payroll.hourlyRate > 0 && payroll.mode !== 'tache') {
      const mult = payroll.mode === 'horaire' ? Math.max(0, tauxSup - 1) : tauxSup;
      overtimeBonus = Math.round(overtimeHours * payroll.hourlyRate * mult);
    }

    const netEstime = Math.max(
      0,
      Math.round(salairePeriode + totalBonusFerie + overtimeBonus - totalRetenues)
    );

    return {
      employe_id: empId,
      employe: [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${empId}`,
      matricule: emp.matricule || '',
      entreprise_id: emp.entreprise_id ?? null,
      entreprise: emp.entreprise_nom || entMap[String(emp.entreprise_id)] || '—',
      site_id: emp.site_id ?? null,
      departement_id: emp.departement_id ?? null,
      mode: payroll.mode,
      modeLabel: getRemunModeMeta(payroll.mode)?.label || 'Non défini',
      salaireBase: payroll.salaireBase,
      salairePeriode,
      devise: payroll.devise,
      joursPresents,
      joursRetard,
      joursAbsents,
      joursJustifies,
      joursFeriesTravailles,
      sortiesManquantes,
      workDaysInPeriod,
      totalHeuresTravaillees: Math.round(totalHeuresTravaillees * 10) / 10,
      totalHeuresFeries: Math.round(totalHeuresFeries * 10) / 10,
      overtimeHours,
      overtimeBonus,
      totalRetardMin,
      totalTaches,
      totalRetenues: Math.round(totalRetenues),
      totalBonusFerie: Math.round(totalBonusFerie),
      netEstime,
      dayDetails,
    };
  });
}

export function generateCompanyMatricule(entrepriseNom = '', existingEmployees = [], entrepriseId = '') {
  const normalized = String(entrepriseNom || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim();

  const stopWords = new Set([
    'SARL',
    'SA',
    'SAS',
    'SURL',
    'EURL',
    'ETS',
    'STE',
    'SOCIETE',
    'GROUPE',
    'ET',
    'DE',
    'DU',
    'LA',
    'LE',
    'LES',
    'L',
    'D',
  ]);
  const rawWords = normalized.split(/\s+/).filter(Boolean);
  const meaningfulWords = rawWords.filter((w) => !stopWords.has(w));
  const words = meaningfulWords.length > 0 ? meaningfulWords : rawWords;

  let prefix = 'EMP';
  if (words.length >= 3) {
    prefix = words
      .slice(0, 3)
      .map((w) => w[0])
      .join('');
  } else if (words.length === 2) {
    prefix = `${words[0][0]}${words[1][0]}`;
  } else if (words.length === 1) {
    prefix = words[0].slice(0, 3);
  }
  if (!prefix) prefix = 'EMP';

  const scoped = Array.isArray(existingEmployees)
    ? existingEmployees.filter(
        (e) => !entrepriseId || String(e.entreprise_id || '') === String(entrepriseId)
      )
    : [];

  const used = new Set();
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const seqRegex = new RegExp(`^${escapedPrefix}-?(\\d+)$`, 'i');
  let maxSeq = 0;

  for (const emp of scoped) {
    const mat = String(emp?.matricule || '').trim().toUpperCase();
    if (!mat) continue;
    used.add(mat);
    const match = mat.match(seqRegex);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }

  let nextNum = maxSeq + 1;
  let candidate = `${prefix}-${String(nextNum).padStart(3, '0')}`;
  while (used.has(candidate)) {
    nextNum += 1;
    candidate = `${prefix}-${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}
