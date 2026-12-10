import React, { useState, useMemo } from 'react';
import { Search, ChevronDown, Building2 } from 'lucide-react';
import { colors } from '../../theme/colors';

export default function SearchableEnterpriseSelect({
  entreprises = [],
  value,
  onChange,
  placeholder = 'Sélectionner ou rechercher une entreprise...',
  allowAll = true,
  allLabel = '— Toutes les entreprises —',
  style = {},
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selectedEnt = entreprises.find((e) => String(e.id) === String(value));

  const filtered = useMemo(() => {
    if (!search.trim()) return entreprises;
    const q = search.toLowerCase();
    return entreprises.filter((e) => (e.nom || '').toLowerCase().includes(q));
  }, [entreprises, search]);

  return (
    <div style={{ position: 'relative', width: '100%', ...style }}>
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderRadius: 8,
          border: `1px solid ${colors.border}`,
          backgroundColor: colors.surfaceMuted,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, overflow: 'hidden' }}>
          <Building2 size={16} color={colors.primary} />
          <span
            style={{
              fontSize: 14,
              color: selectedEnt ? colors.text : colors.textMuted,
              fontWeight: selectedEnt ? 600 : 400,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {selectedEnt ? selectedEnt.nom : allowAll && value === '' ? allLabel : placeholder}
          </span>
        </div>
        <ChevronDown size={16} color={colors.textMuted} />
      </button>

      {isOpen && (
        <>
          <div
            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 98 }}
            onClick={() => setIsOpen(false)}
          />
          <div
            style={{
              position: 'absolute',
              top: '105%',
              left: 0,
              right: 0,
              backgroundColor: colors.card,
              border: `1px solid ${colors.border}`,
              borderRadius: 8,
              boxShadow: '0 10px 25px -5px rgba(0,0,0,0.12)',
              zIndex: 99,
              maxHeight: 280,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ padding: 8, borderBottom: `1px solid ${colors.border}` }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={14} color={colors.textMuted} style={{ position: 'absolute', left: 10 }} />
                <input
                  className="input"
                  placeholder="Taper le nom de l'entreprise..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoFocus
                  style={{ marginBottom: 0, fontSize: 13, padding: '7px 10px 7px 32px' }}
                />
              </div>
            </div>
            <div style={{ overflowY: 'auto', maxHeight: 210, padding: 4 }}>
              {allowAll && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setIsOpen(false);
                    setSearch('');
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: !value ? colors.accentSurface : 'transparent',
                    color: !value ? colors.primary : colors.textMuted,
                    fontSize: 13,
                    cursor: 'pointer',
                    fontWeight: !value ? 700 : 400,
                  }}
                >
                  {allLabel}
                </button>
              )}
              {filtered.map((ent) => {
                const active = String(ent.id) === String(value);
                return (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() => {
                      onChange(String(ent.id));
                      setIsOpen(false);
                      setSearch('');
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: active ? colors.accentSurface : 'transparent',
                      color: active ? colors.primary : colors.text,
                      fontSize: 14,
                      cursor: 'pointer',
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {ent.nom}
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <div style={{ padding: 12, textAlign: 'center', fontSize: 13, color: colors.textMuted }}>
                  Aucune entreprise trouvée
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
