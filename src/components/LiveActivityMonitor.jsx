import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { useScope as useAccessScope } from '../hooks/useScope';
import { useScope as useSelectedScope } from '../context/ScopeContext';
import { usePermission } from '../hooks/usePermission';
import { useNotifications } from '../context/NotificationContext';
import { ROLES } from '../config/roles';
import { PERMISSIONS, NIVEAU } from '../config/permissions';
import { pointagesApi } from '../features/pointages/api';
import { pointeusesApi } from '../features/pointeuses/api';
import { employesApi } from '../features/employes/api';
import {
  canSeeLiveNotification,
  classifyAdminLog,
  classifyPointageEntry,
} from '../utils/notificationMeta';
import { isRecentlyMutatedLocally } from '../utils/notifyBus';
import { isTerminalOnline } from '../utils/terminalUtils';

const POLL_INTERVAL_MS = 30000;
const MAX_BACKOFF_MS = 120000;
const SLOW_POLL_EVERY_N_TICKS = 3;

function pointageKey(pt) {
  if (pt?.id != null) return `id:${pt.id}`;
  return `k:${pt?.employe_id || ''}:${pt?.serial_pointeuse || ''}:${pt?.date || pt?.horodatage || pt?.cree_le || ''}:${pt?.resultat || ''}`;
}

function empFingerprintKey(emp) {
  const count = Number(emp?.nb_empreintes ?? emp?.empreintes_count ?? (Array.isArray(emp?.empreintes) ? emp.empreintes.length : 0));
  const mob = emp?.mobile_device_id || emp?.device_id || '';
  const rfid = emp?.rfid_uid || '';
  const badgeStatut = emp?.badge_statut || '';
  return `${count}|${mob}|${rfid}|${badgeStatut}`;
}

export default function LiveActivityMonitor() {
  const qc = useQueryClient();
  const authCtx = useAuth();
  const accessScope = useAccessScope();
  const { selectedEntId } = useSelectedScope();
  const notifCtx = useNotifications();

  const { user, token, isAuthenticated } = authCtx;
  const authed = Boolean(user?.id && (isAuthenticated || token));
  const role = user?.role;
  const isSuperAdmin = role === ROLES.SUPERADMIN;
  const isTechnician = role === ROLES.TECHNICIEN;

  const canSeePointages = usePermission(PERMISSIONS.VOIR_POINTAGES, NIVEAU.LECTURE);
  const canViewTerminals = usePermission(PERMISSIONS.VOIR_POINTEUSES, NIVEAU.LECTURE);
  const canManageTerminals = usePermission(PERMISSIONS.GERER_POINTEUSES, NIVEAU.LECTURE);
  const canSeeTerminals = canViewTerminals || canManageTerminals;
  const canReadEmployes = usePermission(PERMISSIONS.GERER_EMPLOYES, NIVEAU.LECTURE);
  const canReadHoraires = usePermission(PERMISSIONS.GERER_HORAIRES, NIVEAU.LECTURE);

  const stateRef = useRef({
    userId: null,
    bootstrapped: false,
    pointagesSeen: new Set(),
    logsSeen: new Set(),
    sitesSeen: new Set(),
    sitesSeeded: false,
    deptsSeen: new Set(),
    deptsSeeded: false,
    employesSeen: new Set(),
    employesEnrollSnap: new Map(),
    employesSeeded: false,
    horairesSeen: new Set(),
    horairesSeeded: false,
    terminalStatus: new Map(),
    terminalsSeeded: false,
    empMap: {},
    tickCount: 0,
  });

  const latestDepsRef = useRef({});
  latestDepsRef.current = {
    qc,
    authCtx,
    accessScope,
    selectedEntId,
    notifCtx,
    canSeePointages,
    canSeeTerminals,
    canReadEmployes,
    canReadHoraires,
    isSuperAdmin,
    isTechnician,
  };

  useEffect(() => {
    if (!authed) return undefined;

    if (stateRef.current.userId !== user.id) {
      stateRef.current = {
        userId: user.id,
        bootstrapped: false,
        pointagesSeen: new Set(),
        logsSeen: new Set(),
        sitesSeen: new Set(),
        sitesSeeded: false,
        deptsSeen: new Set(),
        deptsSeeded: false,
        employesSeen: new Set(),
        employesEnrollSnap: new Map(),
        employesSeeded: false,
        horairesSeen: new Set(),
        horairesSeeded: false,
        terminalStatus: new Map(),
        terminalsSeeded: false,
        empMap: {},
        tickCount: 0,
      };
    }

    let cancelled = false;
    let running = false;
    let timerId = null;
    let errorStreak = 0;

    const emitIfAllowed = (evt, entityId) => {
      const { authCtx: ac, accessScope: sc, notifCtx: nc } = latestDepsRef.current;
      if (!nc || !ac?.user) return;
      if (isRecentlyMutatedLocally(evt.nature, entityId)) return;
      if (!canSeeLiveNotification(evt, ac, sc, nc.prefs)) return;
      nc.notify({ ...evt, markHandled: false });
    };

    const scheduleNext = (delayMs) => {
      if (cancelled) return;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(tick, delayMs);
    };

    const tick = async () => {
      if (cancelled || running) return;
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNext(POLL_INTERVAL_MS);
        return;
      }
      running = true;
      let hadError = false;
      try {
        const deps = latestDepsRef.current;
        const st = stateRef.current;
        const currentRole = deps.authCtx?.user?.role;
        const runSlowChecks = !st.bootstrapped || st.tickCount % SLOW_POLL_EVERY_N_TICKS === 0;
        st.tickCount += 1;

        // 1. Pointages en direct (ESP32, QR, RFID)
        if (deps.canSeePointages) {
          try {
            const res = await pointagesApi.list({ limit: 15 });
            const items = res?.items || [];
            if (!st.bootstrapped) {
              items.forEach((pt) => st.pointagesSeen.add(pointageKey(pt)));
            } else {
              const newlyArrived = [];
              for (const pt of items) {
                const k = pointageKey(pt);
                if (!st.pointagesSeen.has(k)) {
                  st.pointagesSeen.add(k);
                  newlyArrived.push(pt);
                }
              }
              if (st.pointagesSeen.size > 300) {
                st.pointagesSeen = new Set(Array.from(st.pointagesSeen).slice(-150));
              }
              for (const pt of newlyArrived.slice(0, 6)) {
                const evt = classifyPointageEntry(pt, st.empMap);
                emitIfAllowed(
                  { ...evt, dedupeKey: `live-pt-${pointageKey(pt)}` },
                  pt.id
                );
              }
              if (newlyArrived.length > 0 && deps.qc) {
                deps.qc.invalidateQueries({ queryKey: ['pointages'] });
                deps.qc.invalidateQueries({ queryKey: ['rfid-recent-pointages'] });
                deps.qc.invalidateQueries({ queryKey: ['dashboard-stats'] });
              }
            }
          } catch {
            hadError = true;
          }
        }

        // 2. Journaux admin (SuperAdmin)
        if (runSlowChecks && deps.isSuperAdmin) {
          try {
            const logs = await pointagesApi.logs();
            if (!st.bootstrapped) {
              logs.forEach((l, idx) => st.logsSeen.add(String(l.id || `${l.action}-${l.cree_le || idx}`)));
            } else {
              for (const l of logs.slice(0, 15)) {
                const lk = String(l.id || `${l.action}-${l.cree_le || ''}`);
                if (!st.logsSeen.has(lk)) {
                  st.logsSeen.add(lk);
                  const evt = classifyAdminLog(l);
                  emitIfAllowed({ ...evt, dedupeKey: `live-log-${lk}` });
                }
              }
              if (st.logsSeen.size > 300) {
                st.logsSeen = new Set(Array.from(st.logsSeen).slice(-150));
              }
            }
          } catch {
            hadError = true;
          }
        }

        // 3. Sites & Départements (uniquement SuperAdmin & Technicien — Admin/Gérant exclu)
        if (runSlowChecks && (deps.isSuperAdmin || deps.isTechnician)) {
          const targetEnts = deps.isTechnician
            ? (deps.accessScope?.entrepriseIds || []).slice(0, 4)
            : deps.selectedEntId
              ? [deps.selectedEntId]
              : [undefined];

          if (targetEnts.length > 0) {
            try {
              const allSites = [];
              const allDepts = [];
              for (const entId of targetEnts) {
                const [sRes, dRes] = await Promise.allSettled([
                  pointeusesApi.sitesForEntreprise(entId),
                  pointeusesApi.departementsForEntreprise(entId),
                ]);
                if (sRes.status === 'fulfilled' && Array.isArray(sRes.value)) {
                  allSites.push(...sRes.value);
                }
                if (dRes.status === 'fulfilled' && Array.isArray(dRes.value)) {
                  allDepts.push(...dRes.value);
                }
              }

              if (!st.sitesSeeded) {
                allSites.forEach((s) => s?.id && st.sitesSeen.add(String(s.id)));
                st.sitesSeeded = true;
              } else {
                let sitesChanged = false;
                for (const s of allSites) {
                  if (!s?.id) continue;
                  const sid = String(s.id);
                  if (!st.sitesSeen.has(sid)) {
                    st.sitesSeen.add(sid);
                    sitesChanged = true;
                    emitIfAllowed(
                      {
                        nature: 'site',
                        tone: 'success',
                        title: 'Nouveau site créé',
                        message: [s.nom, s.ville].filter(Boolean).join(' • '),
                        entrepriseId: s.entreprise_id ?? null,
                        siteId: s.id,
                        dedupeKey: `live-site-${sid}`,
                      },
                      sid
                    );
                  }
                }
                if (sitesChanged && deps.qc) {
                  deps.qc.invalidateQueries({ queryKey: ['sites'] });
                }
              }

              if (!st.deptsSeeded) {
                allDepts.forEach((d) => d?.id && st.deptsSeen.add(String(d.id)));
                st.deptsSeeded = true;
              } else {
                let deptsChanged = false;
                for (const d of allDepts) {
                  if (!d?.id) continue;
                  const did = String(d.id);
                  if (!st.deptsSeen.has(did)) {
                    st.deptsSeen.add(did);
                    deptsChanged = true;
                    emitIfAllowed(
                      {
                        nature: 'departement',
                        tone: 'success',
                        title: 'Nouveau département créé',
                        message: d.nom || `Département #${did}`,
                        entrepriseId: d.entreprise_id ?? null,
                        siteId: d.site_id ?? null,
                        dedupeKey: `live-dept-${did}`,
                      },
                      did
                    );
                  }
                }
                if (deptsChanged && deps.qc) {
                  deps.qc.invalidateQueries({ queryKey: ['departements'] });
                }
              }
            } catch {
              hadError = true;
            }
          }
        }

        // 4. Employés & Enrôlements (SuperAdmin, Technicien, Admin/Gérant, RH)
        if (
          runSlowChecks &&
          deps.canReadEmployes &&
          [ROLES.SUPERADMIN, ROLES.TECHNICIEN, ROLES.ADMIN, ROLES.RH].includes(currentRole)
        ) {
          try {
            const emps = await employesApi.list({ limit: 80 });
            const nextMap = { ...st.empMap };
            for (const e of emps) {
              if (e?.id) {
                nextMap[String(e.id)] = [e.prenom, e.nom].filter(Boolean).join(' ');
              }
            }
            st.empMap = nextMap;

            if (!st.employesSeeded) {
              for (const e of emps) {
                if (!e?.id) continue;
                const eid = String(e.id);
                st.employesSeen.add(eid);
                st.employesEnrollSnap.set(eid, empFingerprintKey(e));
              }
              st.employesSeeded = true;
            } else {
              let employesChanged = false;
              for (const e of emps) {
                if (!e?.id) continue;
                const eid = String(e.id);
                const fullName = [e.prenom, e.nom].filter(Boolean).join(' ') || `Employé #${eid}`;
                if (!st.employesSeen.has(eid)) {
                  st.employesSeen.add(eid);
                  st.employesEnrollSnap.set(eid, empFingerprintKey(e));
                  employesChanged = true;
                  emitIfAllowed(
                    {
                      nature: 'employe',
                      tone: 'success',
                      title: 'Nouvel employé créé',
                      message: [fullName, e.poste].filter(Boolean).join(' • '),
                      entrepriseId: e.entreprise_id ?? null,
                      siteId: e.site_id ?? null,
                      dedupeKey: `live-emp-${eid}`,
                    },
                    eid
                  );
                } else {
                  const prevFp = st.employesEnrollSnap.get(eid);
                  const nextFp = empFingerprintKey(e);
                  if (prevFp && prevFp !== nextFp) {
                    st.employesEnrollSnap.set(eid, nextFp);
                    employesChanged = true;
                    emitIfAllowed(
                      {
                        nature: 'enrolement',
                        tone: 'success',
                        title: 'Enrôlement employé effectué',
                        message: fullName,
                        entrepriseId: e.entreprise_id ?? null,
                        siteId: e.site_id ?? null,
                        dedupeKey: `live-enroll-${eid}-${nextFp}`,
                      },
                      eid
                    );
                  }
                }
              }
              if (employesChanged && deps.qc) {
                deps.qc.invalidateQueries({ queryKey: ['employes'] });
                deps.qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
              }
            }
          } catch {
            hadError = true;
          }
        }

        // 5. Horaires (SuperAdmin, Technicien, Admin/Gérant, RH)
        if (
          runSlowChecks &&
          deps.canReadHoraires &&
          [ROLES.SUPERADMIN, ROLES.TECHNICIEN, ROLES.ADMIN, ROLES.RH].includes(currentRole)
        ) {
          try {
            const hrs = await employesApi.horaires();
            if (!st.horairesSeeded) {
              hrs.forEach((h) => h?.id && st.horairesSeen.add(String(h.id)));
              st.horairesSeeded = true;
            } else {
              let horairesChanged = false;
              for (const h of hrs) {
                if (!h?.id) continue;
                const hid = String(h.id);
                if (!st.horairesSeen.has(hid)) {
                  st.horairesSeen.add(hid);
                  horairesChanged = true;
                  emitIfAllowed(
                    {
                      nature: 'horaire',
                      tone: 'success',
                      title: 'Nouvel horaire créé',
                      message: h.nom || `${h.heure_debut || ''} - ${h.heure_fin || ''}`,
                      entrepriseId: h.entreprise_id ?? null,
                      siteId: h.site_id ?? null,
                      dedupeKey: `live-hor-${hid}`,
                    },
                    hid
                  );
                }
              }
              if (horairesChanged && deps.qc) {
                deps.qc.invalidateQueries({ queryKey: ['horaires'] });
              }
            }
          } catch {
            hadError = true;
          }
        }

        // 6. État des pointeuses ESP32 / RFID (changement en ligne <-> hors ligne)
        if (deps.canSeeTerminals) {
          try {
            const terminals = await pointeusesApi.list();
            if (!st.terminalsSeeded) {
              terminals.forEach((p) => p?.id && st.terminalStatus.set(String(p.id), isTerminalOnline(p)));
              st.terminalsSeeded = true;
            } else {
              let terminalsChanged = false;
              for (const p of terminals) {
                if (!p?.id) continue;
                const pid = String(p.id);
                const online = isTerminalOnline(p);
                const prev = st.terminalStatus.get(pid);
                if (prev === undefined) {
                  st.terminalStatus.set(pid, online);
                  terminalsChanged = true;
                  emitIfAllowed(
                    {
                      nature: 'equipement',
                      tone: 'info',
                      title: 'Nouvel équipement rattaché',
                      message: p.nom || p.serial || `Terminal #${pid}`,
                      entrepriseId: p.entreprise_id ?? null,
                      siteId: p.site_id ?? null,
                      dedupeKey: `live-eq-new-${pid}`,
                    },
                    pid
                  );
                } else if (prev !== online) {
                  st.terminalStatus.set(pid, online);
                  terminalsChanged = true;
                  emitIfAllowed({
                    nature: 'equipement',
                    tone: online ? 'success' : 'error',
                    title: online ? 'Pointeuse reconnectée' : 'Pointeuse hors ligne',
                    message: p.nom || p.serial || `Terminal #${pid}`,
                    entrepriseId: p.entreprise_id ?? null,
                    siteId: p.site_id ?? null,
                    dedupeKey: `live-eq-state-${pid}-${online}`,
                  });
                }
              }
              if (terminalsChanged && deps.qc) {
                deps.qc.invalidateQueries({ queryKey: ['pointeuses'] });
                deps.qc.invalidateQueries({ queryKey: ['rfid-readers'] });
              }
            }
          } catch {
            hadError = true;
          }
        }

        st.bootstrapped = true;
      } finally {
        running = false;
        errorStreak = hadError ? Math.min(4, errorStreak + 1) : 0;
        const nextDelay = hadError
          ? Math.min(MAX_BACKOFF_MS, POLL_INTERVAL_MS * Math.pow(2, errorStreak - 1))
          : POLL_INTERVAL_MS;
        scheduleNext(nextDelay);
      }
    };

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        errorStreak = 0;
        tick();
      }
    };

    tick();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [authed, user?.id]);

  return null;
}
