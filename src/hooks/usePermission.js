import { useAuth } from "./useAuth";
import { ROLES } from "../config/roles";
import { NIVEAU } from "../config/permissions";

// usePermission('gerer_employes', NIVEAU.ECRITURE) → true / false
export function usePermission(code, niveauRequis = NIVEAU.LECTURE) {
  const { permissions, user } = useAuth();
  if (user?.role === ROLES.SUPERADMIN) return true;
  return (permissions[code] ?? 0) >= niveauRequis;
}
