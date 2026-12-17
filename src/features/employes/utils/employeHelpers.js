import { sortByLatest } from '../../../context/ScopeContext';

export const FINGER_SLOTS = [
  { num: 1, label: 'Empreinte 1 — Principale', hint: 'Doigt principal (ex: index droit)' },
  { num: 2, label: 'Empreinte 2 — Secours 1', hint: 'Doigt de secours' },
  { num: 3, label: 'Empreinte 3 — Secours 2', hint: 'Doigt de secours' },
  { num: 4, label: 'Empreinte 4 — Secours 3', hint: 'Doigt de secours' },
  { num: 5, label: 'Empreinte 5 — Secours 4', hint: 'Doigt de secours' },
];

export const WEEK_DAYS = [
  { num: '1', label: 'Lun' },
  { num: '2', label: 'Mar' },
  { num: '3', label: 'Mer' },
  { num: '4', label: 'Jeu' },
  { num: '5', label: 'Ven' },
  { num: '6', label: 'Sam' },
  { num: '7', label: 'Dim' },
];

export const CONTRAT_TYPES = ['CDI', 'CDD', 'Stage', 'Intérim', 'Prestataire'];

export function isEmpArchived(emp) {
  return Boolean(
    emp?.actif === false ||
      emp?.archive === true ||
      emp?.archived === true ||
      emp?.statut === 'inactif' ||
      emp?.statut === 'archive'
  );
}

export function isOvernightHoraire(startStr, endStr) {
  if (!startStr || !endStr) return false;
  const [sh, sm] = String(startStr).split(':').map(Number);
  const [eh, em] = String(endStr).split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(eh)) return false;
  return eh * 60 + (em || 0) <= sh * 60 + (sm || 0);
}

export function findMatchingHoraire(list = [], siteId, deptId, deptNom = '') {
  if (!Array.isArray(list) || list.length === 0) return { horaire: null, reason: '' };
  const sorted = sortByLatest(list);
  if (deptId) {
    const exactDept = sorted.find(
      (h) => String(h.departement_id ?? h.dept_id ?? h.departement?.id ?? '') === String(deptId)
    );
    if (exactDept) return { horaire: exactDept, reason: 'dept' };
    if (deptNom) {
      const normDept = String(deptNom).trim().toLowerCase();
      const byName = sorted.find((h) => {
        const hDeptNom = h.departement_nom ?? h.departement?.nom ?? '';
        const hSiteId = h.site_id ?? h.site?.id ?? '';
        return (
          hDeptNom &&
          String(hDeptNom).trim().toLowerCase() === normDept &&
          (!siteId || !hSiteId || String(hSiteId) === String(siteId))
        );
      });
      if (byName) return { horaire: byName, reason: 'dept' };
    }
  }
  if (siteId) {
    const exactSite = sorted.find(
      (h) =>
        String(h.site_id ?? h.site?.id ?? '') === String(siteId) &&
        !(h.departement_id ?? h.dept_id ?? h.departement?.id)
    );
    if (exactSite) return { horaire: exactSite, reason: 'site' };
  }
  return { horaire: null, reason: '' };
}
