import { useAuth } from './useAuth';
import { ROLES } from '../config/roles';

// Périmètre de l'utilisateur connecté.
//  isGlobal           : superadmin (tout)
//  entrepriseIds      : entreprises accessibles (null si isGlobal)
//  siteIds            : null = tous les sites ; sinon liste limitée
export function useScope() {
  const { user, scope } = useAuth();
  const isGlobal = user?.role === ROLES.SUPERADMIN;

  let entrepriseIds = null;
  if (!isGlobal) {
    entrepriseIds =
      user?.role === ROLES.TECHNICIEN
        ? scope.entreprises
        : user?.entreprise_id ? [user.entreprise_id] : [];
  }

  const siteIds = !isGlobal && scope.portee === 'sites' ? scope.sites : null;

  return {
    isGlobal,
    portee: scope.portee,
    entrepriseIds,
    siteIds,
    isRestrictedToSites: siteIds !== null,
  };
}
