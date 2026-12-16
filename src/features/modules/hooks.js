import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { modulesApi } from './api';
import { useAuth } from '../../hooks/useAuth';
import { normalizeModuleCode, normalizeModuleList } from '../../modules/registry';

export const useEntrepriseModules = (id) => {
  const keyId = id != null && id !== '' ? String(id) : '';
  return useQuery({
    queryKey: ['entreprise-modules', keyId],
    queryFn: () => modulesApi.forEntreprise(keyId),
    enabled: Boolean(keyId),
  });
};

export const useToggleModule = (id) => {
  const qc = useQueryClient();
  const { user, refreshProfile } = useAuth();
  const keyId = id != null && id !== '' ? String(id) : '';
  return useMutation({
    mutationFn: ({ code, enable }) =>
      enable ? modulesApi.activate(keyId, code) : modulesApi.deactivate(keyId, code),
    onSuccess: (_data, { code, enable }) => {
      const targetCode = normalizeModuleCode(code) || code;
      qc.setQueryData(['entreprise-modules', keyId], (old) => {
        if (!Array.isArray(old)) return old;
        let found = false;
        const next = old.map((m) => {
          if ((normalizeModuleCode(m?.code) || m?.code) === targetCode) {
            found = true;
            return { ...m, active: Boolean(enable) };
          }
          return m;
        });
        if (!found) {
          next.push({ code: targetCode, active: Boolean(enable) });
        }
        return next;
      });
      qc.setQueryData(['entreprises'], (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((ent) => {
          if (String(ent.id) !== keyId) return ent;
          const current = new Set(normalizeModuleList(ent.modules_actifs || ent.modules || []));
          if (enable) current.add(targetCode);
          else current.delete(targetCode);
          return { ...ent, modules_actifs: Array.from(current) };
        });
      });
      qc.invalidateQueries({ queryKey: ['entreprise-modules'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      if (user?.entreprise_id && String(user.entreprise_id) === keyId && refreshProfile) {
        refreshProfile().catch(() => {});
      }
    },
  });
};
