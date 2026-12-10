import { useAuth } from './useAuth';
import { ROLES } from '../config/roles';

// useModule('biometrie') → true / false
// Superadmin et technicien (rôles globaux) ont accès à tous les modules
export function useModule(moduleCode) {
  const { modules, user } = useAuth();
  if ([ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role)) return true;
  return modules.includes(moduleCode);
}
