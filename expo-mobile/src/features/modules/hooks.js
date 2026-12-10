import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { modulesApi } from './api';

export const useEntrepriseModules = (id) =>
  useQuery({
    queryKey: ['entreprise-modules', id],
    queryFn: () => modulesApi.forEntreprise(id),
    enabled: Boolean(id),
  });

export const useToggleModule = (id) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, enable }) =>
      enable ? modulesApi.activate(id, code) : modulesApi.deactivate(id, code),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['entreprise-modules', id] }),
  });
};
