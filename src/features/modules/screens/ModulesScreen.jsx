import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Search, AlertTriangle } from 'lucide-react';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useEntrepriseModules, useToggleModule } from '../hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { MODULE_REGISTRY, normalizeModuleCode } from '../../../modules/registry';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';

function mapDeviceTypeToModule(typeAppareil) {
  if (typeAppareil === 'qrcode' || typeAppareil === 'qrcode_site') return 'qrcode';
  if (typeAppareil === 'rfid') return 'rfid';
  return 'biometrie';
}

function EntrepriseModules({ entreprise, deviceCountsByMod, onError }) {
  const { data: catalogue = [], isLoading, error } = useEntrepriseModules(entreprise.id);
  const toggle = useToggleModule(entreprise.id);
  const [confirmOff, setConfirmOff] = useState(null);

  const performToggle = (m, enable) => {
    toggle.mutate(
      { code: m.code, enable },
      {
        onSuccess: () => {
          setConfirmOff(null);
          notify({
            nature: 'module',
            tone: 'success',
            title: enable ? 'Module activé' : 'Module désactivé',
            message: `${m.nom} • ${entreprise.nom}`,
          });
        },
        onError: (e) => {
          setConfirmOff(null);
          onError(e.message);
          notify({
            nature: 'module',
            tone: 'error',
            title: 'Échec modification module',
            message: e.message,
          });
        },
      }
    );
  };

  const handleSwitchClick = (m) => {
    const nextEnable = !m.active;
    const modKey = normalizeModuleCode(m.code) || m.code;
    const attached = deviceCountsByMod[modKey] || 0;
    if (!nextEnable && attached > 0) {
      setConfirmOff({ module: m, attached });
      return;
    }
    performToggle(m, nextEnable);
  };

  const totalDevices = Object.values(deviceCountsByMod).reduce((acc, n) => acc + n, 0);

  return (
    <Card>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
          gap: 8,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
          {entreprise.nom}
        </div>
        {totalDevices > 0 && (
          <Badge label={`${totalDevices} équipement(s)`} tone="neutral" />
        )}
      </div>

      {isLoading ? (
        <div style={{ color: colors.textMuted, fontSize: 14 }}>Chargement...</div>
      ) : error ? (
        <div style={{ color: colors.danger, fontSize: 13 }}>
          {error.message || 'Impossible de charger les modules'}
        </div>
      ) : catalogue.length === 0 ? (
        <div style={{ color: colors.textMuted, fontSize: 13 }}>Aucun module configuré</div>
      ) : (
        catalogue.map((m) => {
          const modKey = normalizeModuleCode(m.code) || m.code;
          const attached = deviceCountsByMod[modKey] || 0;
          return (
            <div
              key={m.code}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '9px 0',
                borderTop: `1px solid ${colors.border}`,
                gap: 12,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: colors.text, fontSize: 14.5, fontWeight: 600 }}>
                    {m.nom}
                  </span>
                  {attached > 0 && (
                    <span
                      style={{
                        fontSize: 11.5,
                        color: colors.textMuted,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      • {attached} rattaché(s)
                    </span>
                  )}
                </div>
                {!!m.description && (
                  <div style={{ color: colors.textMuted, fontSize: 12.5, marginTop: 2 }}>
                    {m.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={m.active}
                className="switch-track"
                disabled={toggle.isPending}
                style={{
                  backgroundColor: m.active ? colors.primary : colors.secondary,
                  opacity: toggle.isPending ? 0.6 : 1,
                }}
                onClick={() => handleSwitchClick(m)}
              >
                <span
                  className="switch-thumb"
                  style={{ transform: m.active ? 'translateX(20px)' : 'translateX(0)' }}
                />
              </button>
            </div>
          );
        })
      )}

      {confirmOff && (
        <div
          style={{
            marginTop: 10,
            padding: 12,
            borderRadius: 10,
            backgroundColor: colors.warningSoft,
            border: `1px solid ${colors.warningBorder}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: colors.warningText, fontWeight: 700, fontSize: 13 }}>
            <AlertTriangle size={15} />
            <span>
              {confirmOff.attached} équipement(s) actif(s) sur {confirmOff.module.nom}
            </span>
          </div>
          <div style={{ fontSize: 12.5, color: colors.warningText, marginTop: 4 }}>
            Désactiver ce module masquera son espace pour {entreprise.nom} alors que des appareils y sont encore rattachés.
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              onClick={() => setConfirmOff(null)}
              style={{
                padding: '6px 12px',
                borderRadius: 7,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={toggle.isPending}
              onClick={() => performToggle(confirmOff.module, false)}
              style={{
                padding: '6px 12px',
                borderRadius: 7,
                border: 'none',
                backgroundColor: colors.danger,
                color: '#fff',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Confirmer la désactivation
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function ModulesScreen() {
  const { data = [], isLoading, error, refetch, isRefetching } = useEntreprisesWithModules();
  const [search, setSearch] = useState('');
  const [modFilter, setModFilter] = useState('tous');
  const [errorMsg, setErrorMsg] = useState('');

  const pointeusesQuery = useQuery({
    queryKey: ['modules-all-pointeuses'],
    queryFn: async () => {
      try {
        return await pointeusesApi.list();
      } catch {
        return [];
      }
    },
  });

  const deviceCountsByEnt = useMemo(() => {
    const map = {};
    for (const p of pointeusesQuery.data || []) {
      const entId = String(p.entreprise_id || '');
      if (!entId) continue;
      if (!map[entId]) map[entId] = {};
      const code = mapDeviceTypeToModule(p.device_type || p.type_appareil);
      map[entId][code] = (map[entId][code] || 0) + 1;
    }
    return map;
  }, [pointeusesQuery.data]);

  const moduleStats = useMemo(() => {
    const counts = {};
    for (const m of MODULE_REGISTRY) counts[m.code] = 0;
    for (const ent of data) {
      const activeList = Array.isArray(ent.modules_actifs) ? ent.modules_actifs : [];
      for (const code of activeList) {
        counts[code] = (counts[code] || 0) + 1;
      }
    }
    return counts;
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((ent) => {
      if (q && !(ent.nom || '').toLowerCase().includes(q)) return false;
      if (modFilter !== 'tous') {
        const activeList = Array.isArray(ent.modules_actifs) ? ent.modules_actifs : [];
        if (!activeList.includes(modFilter)) return false;
      }
      return true;
    });
  }, [data, search, modFilter]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  return (
    <div>
      {/* Résumé licences & filtres */}
      <Card style={{ marginBottom: 12 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: colors.text }}>
              {filtered.length} / {data.length} entreprise(s)
            </span>
            {MODULE_REGISTRY.map((mod) => (
              <span
                key={mod.code}
                style={{
                  fontSize: 12,
                  padding: '3px 9px',
                  borderRadius: 6,
                  backgroundColor: colors.surfaceMuted,
                  border: `1px solid ${colors.border}`,
                  color: colors.textMuted,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {mod.shortLabel} : <strong style={{ color: colors.text }}>{moduleStats[mod.code] || 0}</strong>
              </span>
            ))}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              refetch();
              pointeusesQuery.refetch();
            }}
            title="Actualiser"
            disabled={isRefetching}
          >
            <RefreshCw size={16} style={isRefetching ? { animation: 'spin 0.8s linear infinite' } : undefined} />
          </button>
        </div>

        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search
            size={15}
            color={colors.textMuted}
            style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            className="input"
            placeholder="Rechercher une entreprise..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 34, marginBottom: 0 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'tous', label: 'Toutes' },
            ...MODULE_REGISTRY.map((m) => ({ id: m.code, label: m.shortLabel })),
          ].map((chip) => {
            const active = modFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setModFilter(chip.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: `1px solid ${active ? colors.primary : colors.border}`,
                  backgroundColor: active ? colors.primary : colors.card,
                  color: active ? '#fff' : colors.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </Card>

      {!!errorMsg && (
        <div className="toast-banner toast-error">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState message="Aucune entreprise ne correspond à ce filtre" />
      ) : (
        filtered.map((item) => (
          <EntrepriseModules
            key={item.id}
            entreprise={item}
            deviceCountsByMod={deviceCountsByEnt[String(item.id)] || {}}
            onError={setErrorMsg}
          />
        ))
      )}
    </div>
  );
}
