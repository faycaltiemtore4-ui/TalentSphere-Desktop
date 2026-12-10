import { useAuth } from '../hooks/useAuth';
import { isAllowed } from '../config/access';

// <Can rule={ACCESS.creerEntreprise}> <Button .../> </Can>
// ou <Can permission="creer_entreprise" niveau={2}> ... </Can>
export default function Can({ rule, permission, niveau, module, roles, children, fallback = null }) {
  const ctx = useAuth();
  const r = rule || { permission, niveau, module, roles };
  return isAllowed(r, ctx) ? children : fallback;
}
