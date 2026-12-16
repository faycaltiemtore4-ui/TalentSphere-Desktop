import { useMemo } from 'react';
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { entreprisesApi } from './api';
import { modulesApi } from '../modules/api';
import { usePermission } from '../../hooks/usePermission';
import { useAuth } from '../../hooks/useAuth';
import { PERMISSIONS, NIVEAU } from '../../config/permissions';
import { ROLES } from '../../config/roles';
import { normalizeModuleList } from '../../modules/registry';

export const useEntreprises = () => {
  const canRead = usePermission(PERMISSIONS.GERER_ENTREPRISES, NIVEAU.LECTURE);
  return useQuery({
    queryKey: ['entreprises'],
    queryFn: entreprisesApi.list,
    enabled: canRead,
  });
};

export const useCreateEntreprise = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: entreprisesApi.create,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['entreprises'] }),
  });
};

/**
 * Retourne les entreprises enrichies avec `modules_actifs: string[]` (codes normalisés).
 * - Pour SuperAdmin / Technicien : privilégie le catalogue live `/api/admin/entreprises/:id/modules`
 *   lorsqu'il est chargé, sinon normalise `ent.modules_actifs`.
 * - Pour les rôles d'entreprise : normalise `ent.modules_actifs` ou utilise `modules` de la session.
 */
export function useEntreprisesWithModules() {
  const qc = useQueryClient();
  const { user, modules: sessionModules = [] } = useAuth();
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const entreprisesQuery = useEntreprises();
  const list = useMemo(() => entreprisesQuery.data || [], [entreprisesQuery.data]);

  const moduleQueries = useQueries({
    queries: isGlobal
      ? list.map((ent) => ({
          queryKey: ['entreprise-modules', String(ent.id)],
          queryFn: () => modulesApi.forEntreprise(String(ent.id)),
          staleTime: 30 * 1000,
          enabled: ent.id != null && ent.id !== '',
        }))
      : [],
  });

  const enriched = useMemo(() => {
    const normalizedSession = normalizeModuleList(sessionModules);
    return list.map((ent, idx) => {
      if (isGlobal) {
        const cat = moduleQueries[idx]?.data;
        if (Array.isArray(cat) && cat.length > 0) {
          return { ...ent, modules_actifs: normalizeModuleList(cat) };
        }
        const rawFallback = Array.isArray(ent.modules_actifs)
          ? ent.modules_actifs
          : Array.isArray(ent.modules)
            ? ent.modules
            : [];
        return { ...ent, modules_actifs: normalizeModuleList(rawFallback) };
      }

      const rawEntMods = Array.isArray(ent.modules_actifs)
        ? ent.modules_actifs
        : Array.isArray(ent.modules)
          ? ent.modules
          : null;
      const normalizedEntMods = rawEntMods ? normalizeModuleList(rawEntMods) : [];
      return {
        ...ent,
        modules_actifs: normalizedEntMods.length > 0 ? normalizedEntMods : normalizedSession,
      };
    });
  }, [list, isGlobal, sessionModules, moduleQueries]);

  const modulesLoading =
    isGlobal && moduleQueries.some((q) => q.isLoading);

  const refetchAll = useMemo(
    () => async () => {
      const res = await entreprisesQuery.refetch();
      if (isGlobal) {
        await qc.invalidateQueries({ queryKey: ['entreprise-modules'] });
      }
      return res;
    },
    [entreprisesQuery, isGlobal, qc]
  );

  return {
    ...entreprisesQuery,
    data: enriched,
    isModulesLoading: modulesLoading,
    refetch: refetchAll,
  };
}
