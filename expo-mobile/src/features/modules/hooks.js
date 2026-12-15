import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { modulesApi } from './api';
import { useAuth } from '../../hooks/useAuth';
import { normalizeModuleCode, normalizeModuleList } from '../../modules/registry';

export const useEntrepriseModules = (id) =>
  useQuery({
    queryKey: ['entreprise-modules', id],
    queryFn: () => modulesApi.forEntreprise(id),
    enabled: Boolean(id),
  });

export const useToggleModule = (id) => {
  const qc = useQueryClient();
  const { user, refreshProfile } = useAuth();
  return useMutation({
    mutationFn: ({ code, enable }) =>
      enable ? modulesApi.activate(id, code) : modulesApi.deactivate(id, code),
    onSuccess: (_data, { code, enable }) => {
      const targetCode = normalizeModuleCode(code) || code;
      qc.setQueryData(['entreprise-modules', id], (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((m) =>
          (normalizeModuleCode(m?.code) || m?.code) === targetCode ? { ...m, active: Boolean(enable) } : m
        );
      });
      qc.setQueryData(['entreprises'], (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((ent) => {
          if (String(ent.id) !== String(id)) return ent;
          const current = new Set(normalizeModuleList(ent.modules_actifs || ent.modules || []));
          if (enable) current.add(targetCode);
          else current.delete(targetCode);
          return { ...ent, modules_actifs: Array.from(current) };
        });
      });
      qc.invalidateQueries({ queryKey: ['entreprise-modules', id] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      if (user?.entreprise_id && String(user.entreprise_id) === String(id) && refreshProfile) {
        refreshProfile().catch(() => {});
      }
    },
  });
};
