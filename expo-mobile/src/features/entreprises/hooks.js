import { useMemo } from 'react';
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { entreprisesApi } from './api';
import { modulesApi } from '../modules/api';
import { usePermission } from '../../hooks/usePermission';
import { useAuth } from '../../hooks/useAuth';
import { PERMISSIONS, NIVEAU } from '../../config/permissions';
import { ROLES } from '../../config/roles';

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

export function useEntreprisesWithModules() {
  const { user, modules: sessionModules = [] } = useAuth();
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const entreprisesQuery = useEntreprises();
  const list = entreprisesQuery.data || [];

  const moduleQueries = useQueries({
    queries: isGlobal
      ? list.map((ent) => ({
          queryKey: ['entreprise-modules', ent.id],
          queryFn: () => modulesApi.forEntreprise(ent.id),
          staleTime: 60 * 1000,
          enabled: !Array.isArray(ent.modules_actifs),
        }))
      : [],
  });

  const enriched = useMemo(() => {
    return list.map((ent, idx) => {
      if (Array.isArray(ent.modules_actifs)) {
        return ent;
      }
      if (!isGlobal) {
        return { ...ent, modules_actifs: sessionModules };
      }
      const cat = moduleQueries[idx]?.data;
      const activeCodes = Array.isArray(cat)
        ? cat.filter((m) => m.active).map((m) => m.code)
        : [];
      return { ...ent, modules_actifs: activeCodes };
    });
  }, [list, isGlobal, sessionModules, moduleQueries]);

  const modulesLoading =
    isGlobal && moduleQueries.some((q) => q.isLoading);

  return {
    ...entreprisesQuery,
    data: enriched,
    isModulesLoading: modulesLoading,
  };
}
