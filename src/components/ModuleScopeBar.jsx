import React, { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pointeusesApi } from '../features/pointeuses/api';
import { useScope, useResolvedEntId } from '../context/ScopeContext';
import { useScope as useAuthScope } from '../hooks/useScope';
import SearchableEnterpriseSelect from './ui/SearchableEnterpriseSelect';

export default function ModuleScopeBar({
  entreprises = [],
  allowAllEnts = false,
  defaultAllEnts = false,
  showSite = true,
  showDept = true,
  style = {},
}) {
  const { selectedSiteId, selectedDeptId, selectEntreprise, selectSite, selectDept } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const effectiveEntId = useResolvedEntId(entreprises, {
    allowAll: allowAllEnts,
    defaultAll: defaultAllEnts,
  });

  const sitesQuery = useQuery({
    queryKey: ['scope-sites', effectiveEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(effectiveEntId),
    enabled: Boolean(showSite && effectiveEntId),
  });

  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );

  const sites = useMemo(() => {
    const raw = sitesQuery.data || [];
    if (!allowedSiteSet) return raw;
    return raw.filter((s) => allowedSiteSet.has(String(s.id)));
  }, [sitesQuery.data, allowedSiteSet]);

  useEffect(() => {
    if (!showSite || !isRestrictedToSites || !sitesQuery.data) return;
    if (sites.length === 1) {
      const onlyId = String(sites[0].id);
      if (String(selectedSiteId) !== onlyId) {
        selectSite(onlyId);
      }
    } else if (
      sites.length > 0 &&
      selectedSiteId &&
      !sites.some((s) => String(s.id) === String(selectedSiteId))
    ) {
      selectSite('');
    }
  }, [showSite, isRestrictedToSites, sitesQuery.data, sites, selectedSiteId, selectSite]);

  const validSiteId =
    selectedSiteId && sites.some((s) => String(s.id) === String(selectedSiteId))
      ? selectedSiteId
      : isRestrictedToSites && sites.length === 1
        ? String(sites[0].id)
        : '';

  const deptsQuery = useQuery({
    queryKey: ['scope-depts', validSiteId],
    queryFn: () => pointeusesApi.departementsForSite(validSiteId),
    enabled: Boolean(showSite && showDept && validSiteId),
  });

  const depts = deptsQuery.data || [];
  const lockedSingleSite = isRestrictedToSites && sites.length <= 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12, ...style }}>
      {entreprises.length > 0 && (
        <SearchableEnterpriseSelect
          entreprises={entreprises}
          value={effectiveEntId}
          onChange={selectEntreprise}
          allowAll={allowAllEnts && !isRestrictedToSites}
        />
      )}

      {showSite && effectiveEntId && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="input"
            value={validSiteId}
            disabled={lockedSingleSite && sites.length === 1}
            onChange={(e) => selectSite(e.target.value)}
            style={{ marginBottom: 0, flex: 1, minWidth: 150 }}
          >
            {!lockedSingleSite && (
              <option value="">
                {isRestrictedToSites ? 'Tous mes sites autorisés' : 'Tous les sites'}
              </option>
            )}
            {lockedSingleSite && sites.length === 0 && (
              <option value="">Aucun site assigné</option>
            )}
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nom}
              </option>
            ))}
          </select>

          {showDept && validSiteId && (
            <select
              className="input"
              value={selectedDeptId}
              onChange={(e) => selectDept(e.target.value)}
              style={{ marginBottom: 0, flex: 1, minWidth: 150 }}
            >
              <option value="">Tous les départements (facultatif)</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nom}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
