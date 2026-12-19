import React from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { colors } from '../theme/colors';
import { useI18n } from '../context/I18nContext';

function SortIndicator({ active, dir }) {
  if (!active) return <ArrowUpDown size={13} style={{ opacity: 0.55, flexShrink: 0 }} />;
  return dir === 'asc' ? (
    <ArrowUp size={13} style={{ color: colors.primary, flexShrink: 0 }} />
  ) : (
    <ArrowDown size={13} style={{ color: colors.primary, flexShrink: 0 }} />
  );
}

export default function PairedPointagesTable({
  sessions = [],
  showEmployee = true,
  sortKey = 'date',
  sortDir = 'desc',
  onSortChange,
  onSelectSession,
  onRegularizeSession,
  emptyMessage = '',
}) {
  const { t } = useI18n();
  if (!sessions || sessions.length === 0) {
    return (
      <div
        style={{
          padding: '22px 14px',
          textAlign: 'center',
          color: colors.textMuted,
          fontSize: 13.5,
          backgroundColor: colors.card,
          borderRadius: 12,
          border: `1px solid ${colors.border}`,
        }}
      >
        {emptyMessage || t('table.noRecords')}
      </div>
    );
  }

  const todayKey = new Date().toISOString().slice(0, 10);

  const renderHeaderBtn = (key, label) => {
    const sortable = Boolean(onSortChange);
    const active = sortKey === key;
    if (!sortable) return <span>{label}</span>;
    return (
      <button
        type="button"
        onClick={() => onSortChange(key)}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          margin: 0,
          color: active ? colors.text : colors.textMuted,
          font: 'inherit',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
        }}
      >
        <span>{label}</span>
        <SortIndicator active={active} dir={sortDir} />
      </button>
    );
  };

  return (
    <div
      style={{
        backgroundColor: colors.card,
        borderRadius: 12,
        border: `1px solid ${colors.border}`,
        overflow: 'hidden',
      }}
    >
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            minWidth: showEmployee ? 560 : 360,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <thead>
            <tr
              style={{
                borderBottom: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                textAlign: 'left',
                fontSize: 12.5,
                fontWeight: 700,
                color: colors.textMuted,
              }}
            >
              <th style={{ padding: '11px 12px', whiteSpace: 'nowrap' }}>
                {renderHeaderBtn('date', t('table.date'))}
              </th>
              {showEmployee && (
                <th style={{ padding: '11px 10px', whiteSpace: 'nowrap' }}>
                  {renderHeaderBtn('emp', t('table.employee'))}
                </th>
              )}
              <th style={{ padding: '11px 10px', whiteSpace: 'nowrap' }}>
                {renderHeaderBtn('entree', t('table.entry'))}
              </th>
              <th style={{ padding: '11px 10px', whiteSpace: 'nowrap' }}>
                {renderHeaderBtn('sortie', t('table.exit'))}
              </th>
              <th style={{ padding: '11px 12px', whiteSpace: 'nowrap' }}>{t('table.status')}</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((row) => {
              const hasSortie = Boolean(row.sortiePt);
              const isOpen = !row.rejected && Boolean(row.entreePt) && !hasSortie;
              const isPastOpen = isOpen && Boolean(row.dateKey) && row.dateKey < todayKey;
              const isRegularized = Boolean(
                row.entreePt?.regularisation ||
                  row.sortiePt?.regularisation ||
                  String(row.entreePt?.methode || '').toLowerCase() === 'manuel' ||
                  String(row.sortiePt?.methode || '').toLowerCase() === 'manuel'
              );
              let statusLabel = t('table.present');
              let statusColor = colors.successText;
              let dotColor = colors.success;

              if (row.rejected) {
                statusLabel = row.resultat === 'inconnu' ? t('table.unknown') : t('table.refused');
                statusColor = colors.dangerText;
                dotColor = colors.danger;
              } else if (row.isRetard) {
                statusLabel = row.retardMinutes ? t('table.lateMin').replace('{min}', row.retardMinutes) : t('table.late');
                statusColor = colors.warningText;
                dotColor = colors.warning;
              } else if (isPastOpen) {
                statusLabel = t('table.missingExit');
                statusColor = colors.warningText;
                dotColor = colors.warning;
              } else if (isOpen) {
                statusLabel = t('table.inProgress');
                statusColor = colors.tealText;
                dotColor = colors.teal;
              }

              return (
                <tr
                  key={row.id}
                  onClick={() => onSelectSession?.(row)}
                  style={{
                    borderBottom: `1px solid ${colors.border}`,
                    cursor: onSelectSession ? 'pointer' : 'default',
                    fontSize: 13.5,
                    color: colors.text,
                  }}
                >
                  <td style={{ padding: '12px', whiteSpace: 'nowrap', fontWeight: 500 }}>
                    <span>{row.dateKey}</span>
                    {row.totalPassagesDay > 1 && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 11,
                          color: colors.textMuted,
                          fontWeight: 600,
                        }}
                      >
                        #{row.passageIndex}
                      </span>
                    )}
                  </td>
                  {showEmployee && (
                    <td style={{ padding: '12px 10px', maxWidth: 180 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          color: colors.text,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {row.empName}
                      </div>
                      {row.pointeuse && row.pointeuse !== '—' && (
                        <div style={{ fontSize: 11, color: colors.textMuted }}>
                          {row.pointeuse}
                        </div>
                      )}
                    </td>
                  )}
                  <td
                    style={{
                      padding: '12px 10px',
                      whiteSpace: 'nowrap',
                      fontWeight: row.entreePt ? 600 : 400,
                      color: row.entreePt ? colors.text : colors.textMuted,
                    }}
                  >
                    {row.entreeTime || '—'}
                  </td>
                  <td
                    style={{
                      padding: '12px 10px',
                      whiteSpace: 'nowrap',
                      fontWeight: hasSortie ? 600 : 400,
                      color: hasSortie ? colors.text : colors.textMuted,
                    }}
                  >
                    {hasSortie ? row.sortieTime : '-'}
                  </td>
                  <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: statusColor,
                        }}
                      >
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            backgroundColor: dotColor,
                            flexShrink: 0,
                          }}
                        />
                        <span>{statusLabel}</span>
                      </span>
                      {isRegularized && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 6,
                            backgroundColor: colors.infoSoft,
                            border: `1px solid ${colors.infoBorder}`,
                            color: colors.infoText,
                          }}
                        >
                          {t('table.regularized')}
                        </span>
                      )}
                      {isOpen && onRegularizeSession && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRegularizeSession(row);
                          }}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: `1px solid ${colors.primary}`,
                            backgroundColor: colors.accentSurface,
                            color: colors.primary,
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {t('table.regularize')}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
