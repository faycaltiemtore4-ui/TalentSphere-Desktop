import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';

const ScopeContext = createContext({
  selectedEntId: '',
  selectedSiteId: '',
  selectedDeptId: '',
  entExplicitlyAll: false,
  selectEntreprise: () => {},
  selectSite: () => {},
  selectDept: () => {},
});

export function sortByLatest(list = []) {
  if (!Array.isArray(list) || list.length === 0) return [];
  return [...list].sort((a, b) => {
    const rawA = a?.cree_le || a?.created_at || '';
    const rawB = b?.cree_le || b?.created_at || '';
    const da = rawA ? new Date(rawA).getTime() : 0;
    const db = rawB ? new Date(rawB).getTime() : 0;
    if (da !== db) return db - da;
    const na = Number(a?.id);
    const nb = Number(b?.id);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return nb - na;
    return 0;
  });
}

export function pickLatestId(list = []) {
  const sorted = sortByLatest(list);
  return sorted[0]?.id != null ? String(sorted[0].id) : '';
}

export function pickLatestEnterpriseId(list = []) {
  return pickLatestId(list);
}

export function ScopeProvider({ children }) {
  const { user } = useAuth();
  const [selectedEntId, setSelectedEntId] = useState(
    user?.entreprise_id ? String(user.entreprise_id) : ''
  );
  const [entExplicitlyAll, setEntExplicitlyAll] = useState(false);
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const prevUserIdRef = useRef(user?.id ?? null);

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (prevUserIdRef.current !== nextUserId) {
      prevUserIdRef.current = nextUserId;
      setSelectedEntId(user?.entreprise_id ? String(user.entreprise_id) : '');
      setEntExplicitlyAll(false);
      setSelectedSiteId('');
      setSelectedDeptId('');
    } else if (user?.entreprise_id && !selectedEntId && !entExplicitlyAll) {
      setSelectedEntId(String(user.entreprise_id));
    }
  }, [user?.id, user?.entreprise_id, selectedEntId, entExplicitlyAll]);

  const selectEntreprise = useCallback((val) => {
    const clean = val ? String(val) : '';
    setSelectedEntId(clean);
    setEntExplicitlyAll(!clean);
    setSelectedSiteId('');
    setSelectedDeptId('');
  }, []);

  const selectSite = useCallback((val) => {
    setSelectedSiteId(val ? String(val) : '');
    setSelectedDeptId('');
  }, []);

  const selectDept = useCallback((val) => {
    setSelectedDeptId(val ? String(val) : '');
  }, []);

  const value = useMemo(
    () => ({
      selectedEntId,
      selectedSiteId,
      selectedDeptId,
      entExplicitlyAll,
      selectEntreprise,
      selectSite,
      selectDept,
    }),
    [selectedEntId, selectedSiteId, selectedDeptId, entExplicitlyAll, selectEntreprise, selectSite, selectDept]
  );

  return <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>;
}

export function useScope() {
  return useContext(ScopeContext);
}

export function useResolvedEntId(entreprises = [], { allowAll = false, defaultAll = false } = {}) {
  const { selectedEntId, entExplicitlyAll } = useScope();

  return useMemo(() => {
    if (!Array.isArray(entreprises) || entreprises.length === 0) {
      return selectedEntId || '';
    }
    if (allowAll && entExplicitlyAll && !selectedEntId) {
      return '';
    }
    if (selectedEntId && entreprises.some((e) => String(e.id) === String(selectedEntId))) {
      return String(selectedEntId);
    }
    if (allowAll && (entExplicitlyAll || defaultAll)) {
      return '';
    }
    return pickLatestEnterpriseId(entreprises);
  }, [entreprises, selectedEntId, entExplicitlyAll, allowAll, defaultAll]);
}
