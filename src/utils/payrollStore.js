const PAYROLL_MAP_KEY = 'talentsphere_emp_payroll';
const TASKS_KEY = 'talentsphere_emp_tasks';
const SETTINGS_KEY = 'talentsphere_payroll_settings';

export function getLocalPayrollMap() {
  try {
    const raw = window.localStorage.getItem(PAYROLL_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveEmployeeLocalPayroll(employeId, data) {
  if (!employeId) return;
  try {
    const map = getLocalPayrollMap();
    map[String(employeId)] = {
      mode_remuneration: data?.mode_remuneration || '',
      salaire_base: Number(data?.salaire_base || 0),
      taux_penalite_retard: Number(data?.taux_penalite_retard || 0),
      devise: data?.devise || 'FCFA',
    };
    window.localStorage.setItem(PAYROLL_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getLocalTasks() {
  try {
    const raw = window.localStorage.getItem(TASKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addLocalTask(task) {
  const list = getLocalTasks();
  const next = [
    {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      employe_id: String(task.employe_id),
      titre: String(task.titre || 'Tâche').trim(),
      quantite: Math.max(1, Number(task.quantite || 1)),
      date: task.date || new Date().toISOString().slice(0, 10),
      cree_le: new Date().toISOString(),
    },
    ...list,
  ];
  try {
    window.localStorage.setItem(TASKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteLocalTask(taskId) {
  const next = getLocalTasks().filter((t) => String(t.id) !== String(taskId));
  try {
    window.localStorage.setItem(TASKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearLocalTasksForEmployees(employeIds = [], fromDate = '') {
  const idSet = new Set((employeIds || []).map((id) => String(id)));
  if (idSet.size === 0) return getLocalTasks();
  const next = getLocalTasks().filter((t) => {
    if (!idSet.has(String(t.employe_id))) return true;
    if (fromDate && t.date && String(t.date).slice(0, 10) < String(fromDate).slice(0, 10)) {
      return true;
    }
    return false;
  });
  try {
    window.localStorage.setItem(TASKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getPayrollSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      toleranceRule: parsed.toleranceRule === 'excess' ? 'excess' : 'full',
      holidayMultiplier: [1, 1.5, 2].includes(Number(parsed.holidayMultiplier))
        ? Number(parsed.holidayMultiplier)
        : 2,
    };
  } catch {
    return { toleranceRule: 'full', holidayMultiplier: 2 };
  }
}

export function savePayrollSettings(next) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

const HORAIRE_SCOPE_KEY = 'talentsphere_horaire_scope';

export function getLocalHoraireScopeMap() {
  try {
    const raw = window.localStorage.getItem(HORAIRE_SCOPE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveHoraireLocalScope(horaireId, scope) {
  if (!horaireId) return;
  try {
    const map = getLocalHoraireScopeMap();
    map[String(horaireId)] = {
      site_id: scope?.site_id ? String(scope.site_id) : null,
      departement_id: scope?.departement_id ? String(scope.departement_id) : null,
      site_nom: scope?.site_nom || null,
      departement_nom: scope?.departement_nom || null,
    };
    window.localStorage.setItem(HORAIRE_SCOPE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function enrichHorairesWithLocalScope(list = [], scopeMap = {}) {
  if (!Array.isArray(list)) return [];
  return list.map((h) => {
    const local = scopeMap?.[String(h.id)];
    if (!local) return h;
    const hasBackendScope = Boolean(h.site_id || h.departement_id || h.dept_id);
    if (hasBackendScope) return h;
    return {
      ...h,
      site_id: h.site_id ?? local.site_id ?? null,
      departement_id: h.departement_id ?? local.departement_id ?? null,
      site_nom: h.site_nom || local.site_nom || null,
      departement_nom: h.departement_nom || local.departement_nom || null,
    };
  });
}

const ENT_RH_KEY = 'talentsphere_ent_rh_settings';

export function getEnterpriseRhMap() {
  try {
    const raw = window.localStorage.getItem(ENT_RH_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getEnterpriseRhSettings(entId, entObj = null) {
  const map = getEnterpriseRhMap();
  const local = entId ? map[String(entId)] || {} : {};
  return {
    devise: entObj?.devise || local.devise || 'FCFA',
    jour_debut_paie: Number(entObj?.jour_debut_paie ?? local.jour_debut_paie ?? 1) || 1,
    seuil_heures_sup: Number(entObj?.seuil_heures_sup ?? local.seuil_heures_sup ?? 40) || 40,
    taux_heures_sup: Number(entObj?.taux_heures_sup ?? local.taux_heures_sup ?? 1.25) || 1.25,
  };
}

export function saveEnterpriseRhSettings(entId, data) {
  if (!entId) return;
  try {
    const map = getEnterpriseRhMap();
    map[String(entId)] = {
      devise: String(data?.devise || 'FCFA').trim() || 'FCFA',
      jour_debut_paie: Math.min(28, Math.max(1, Number(data?.jour_debut_paie || 1))),
      seuil_heures_sup: Math.max(1, Number(data?.seuil_heures_sup || 40)),
      taux_heures_sup: Math.max(1, Number(data?.taux_heures_sup || 1.25)),
    };
    window.localStorage.setItem(ENT_RH_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

const JUSTIFICATIONS_KEY = 'talentsphere_presence_justifications';

export function getLocalJustificationsMap() {
  try {
    const raw = window.localStorage.getItem(JUSTIFICATIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalJustification(employeId, dateStr, { est_justifie, motif }) {
  if (!employeId || !dateStr) return getLocalJustificationsMap();
  try {
    const map = getLocalJustificationsMap();
    const key = `${employeId}_${String(dateStr).slice(0, 10)}`;
    map[key] = {
      est_justifie: Boolean(est_justifie),
      motif: est_justifie ? String(motif || '').trim() : '',
    };
    window.localStorage.setItem(JUSTIFICATIONS_KEY, JSON.stringify(map));
    return map;
  } catch {
    return getLocalJustificationsMap();
  }
}
