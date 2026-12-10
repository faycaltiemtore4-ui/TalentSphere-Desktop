import * as SecureStore from 'expo-secure-store';

const PAYROLL_MAP_KEY = 'talentsphere_emp_payroll';
const TASKS_KEY = 'talentsphere_emp_tasks';
const SETTINGS_KEY = 'talentsphere_payroll_settings';

export async function getLocalPayrollMap() {
  try {
    const raw = await SecureStore.getItemAsync(PAYROLL_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveEmployeeLocalPayroll(employeId, data) {
  if (!employeId) return;
  try {
    const map = await getLocalPayrollMap();
    map[String(employeId)] = {
      mode_remuneration: data?.mode_remuneration || '',
      salaire_base: Number(data?.salaire_base || 0),
      taux_penalite_retard: Number(data?.taux_penalite_retard || 0),
      devise: data?.devise || 'FCFA',
    };
    await SecureStore.setItemAsync(PAYROLL_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function getLocalTasks() {
  try {
    const raw = await SecureStore.getItemAsync(TASKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addLocalTask(task) {
  const list = await getLocalTasks();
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
    await SecureStore.setItemAsync(TASKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function deleteLocalTask(taskId) {
  const list = await getLocalTasks();
  const next = list.filter((t) => String(t.id) !== String(taskId));
  try {
    await SecureStore.setItemAsync(TASKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function clearLocalTasksForEmployees(employeIds = [], fromDate = '') {
  const idSet = new Set((employeIds || []).map((id) => String(id)));
  const list = await getLocalTasks();
  if (idSet.size === 0) return list;
  const next = list.filter((t) => {
    if (!idSet.has(String(t.employe_id))) return true;
    if (fromDate && t.date && String(t.date).slice(0, 10) < String(fromDate).slice(0, 10)) {
      return true;
    }
    return false;
  });
  try {
    await SecureStore.setItemAsync(TASKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function getPayrollSettings() {
  try {
    const raw = await SecureStore.getItemAsync(SETTINGS_KEY);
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

export async function savePayrollSettings(next) {
  try {
    await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

const HORAIRE_SCOPE_KEY = 'talentsphere_horaire_scope';

export async function getLocalHoraireScopeMap() {
  try {
    const raw = await SecureStore.getItemAsync(HORAIRE_SCOPE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveHoraireLocalScope(horaireId, scope) {
  if (!horaireId) return;
  try {
    const map = await getLocalHoraireScopeMap();
    map[String(horaireId)] = {
      site_id: scope?.site_id ? String(scope.site_id) : null,
      departement_id: scope?.departement_id ? String(scope.departement_id) : null,
      site_nom: scope?.site_nom || null,
      departement_nom: scope?.departement_nom || null,
    };
    await SecureStore.setItemAsync(HORAIRE_SCOPE_KEY, JSON.stringify(map));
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

export async function getEnterpriseRhMap() {
  try {
    const raw = await SecureStore.getItemAsync(ENT_RH_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function getEnterpriseRhSettings(entId, entObj = null) {
  const map = await getEnterpriseRhMap();
  const local = entId ? map[String(entId)] || {} : {};
  return {
    devise: entObj?.devise || local.devise || 'FCFA',
    jour_debut_paie: Number(entObj?.jour_debut_paie ?? local.jour_debut_paie ?? 1) || 1,
    seuil_heures_sup: Number(entObj?.seuil_heures_sup ?? local.seuil_heures_sup ?? 40) || 40,
    taux_heures_sup: Number(entObj?.taux_heures_sup ?? local.taux_heures_sup ?? 1.25) || 1.25,
  };
}

export async function saveEnterpriseRhSettings(entId, data) {
  if (!entId) return;
  try {
    const map = await getEnterpriseRhMap();
    map[String(entId)] = {
      devise: String(data?.devise || 'FCFA').trim() || 'FCFA',
      jour_debut_paie: Math.min(28, Math.max(1, Number(data?.jour_debut_paie || 1))),
      seuil_heures_sup: Math.max(1, Number(data?.seuil_heures_sup || 40)),
      taux_heures_sup: Math.max(1, Number(data?.taux_heures_sup || 1.25)),
    };
    await SecureStore.setItemAsync(ENT_RH_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

const JUSTIFICATIONS_KEY = 'talentsphere_presence_justifications';

export async function getLocalJustificationsMap() {
  try {
    const raw = await SecureStore.getItemAsync(JUSTIFICATIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveLocalJustification(employeId, dateStr, { est_justifie, motif }) {
  if (!employeId || !dateStr) return getLocalJustificationsMap();
  try {
    const map = await getLocalJustificationsMap();
    const key = `${employeId}_${String(dateStr).slice(0, 10)}`;
    map[key] = {
      est_justifie: Boolean(est_justifie),
      motif: est_justifie ? String(motif || '').trim() : '',
    };
    await SecureStore.setItemAsync(JUSTIFICATIONS_KEY, JSON.stringify(map));
    return map;
  } catch {
    return {};
  }
}
