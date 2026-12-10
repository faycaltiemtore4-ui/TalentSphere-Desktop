import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { pointeusesApi } from '../features/pointeuses/api';
import { useScope, useResolvedEntId } from '../context/ScopeContext';
import SearchableEnterpriseSelect from './ui/SearchableEnterpriseSelect';

export default function ModuleScopeBar({
  entreprises = [],
  allowAllEnts = false,
  showSite = true,
  showDept = true,
  style = {},
}) {
  const { selectedSiteId, selectedDeptId, selectEntreprise, selectSite, selectDept } = useScope();
  const effectiveEntId = useResolvedEntId(entreprises, { allowAll: allowAllEnts });

  const sitesQuery = useQuery({
    queryKey: ['scope-sites', effectiveEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(effectiveEntId),
    enabled: Boolean(showSite && effectiveEntId),
  });

  const sites = sitesQuery.data || [];
  const validSiteId =
    selectedSiteId && sites.some((s) => String(s.id) === String(selectedSiteId))
      ? selectedSiteId
      : '';

  const deptsQuery = useQuery({
    queryKey: ['scope-depts', validSiteId],
    queryFn: () => pointeusesApi.departementsForSite(validSiteId),
    enabled: Boolean(showSite && showDept && validSiteId),
  });

  const depts = deptsQuery.data || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12, ...style }}>
      {entreprises.length > 0 && (
        <SearchableEnterpriseSelect
          entreprises={entreprises}
          value={effectiveEntId}
          onChange={selectEntreprise}
          allowAll={allowAllEnts}
        />
      )}

      {showSite && effectiveEntId && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="input"
            value={validSiteId}
            onChange={(e) => selectSite(e.target.value)}
            style={{ marginBottom: 0, flex: 1, minWidth: 150 }}
          >
            <option value="">Tous les sites</option>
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
