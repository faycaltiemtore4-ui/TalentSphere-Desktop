import { useAuth } from '../hooks/useAuth';
import { isAllowed } from '../config/access';

export default function Can({ rule, permission, niveau, module, roles, children, fallback = null }) {
  const ctx = useAuth();
  const r = rule || { permission, niveau, module, roles };
  return isAllowed(r, ctx) ? children : fallback;
}
