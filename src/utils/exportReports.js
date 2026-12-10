import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToCSV(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = val === null || val === undefined ? '' : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, filename);
}

function buildWorksheet(headers = [], rows = [], footerRow = null) {
  const aoa = [headers, ...rows];
  if (Array.isArray(footerRow) && footerRow.length > 0) {
    aoa.push(footerRow);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const colWidths = headers.map((h, colIdx) => {
    let maxLen = String(h ?? '').length;
    for (const r of rows) {
      const cellLen = String(r?.[colIdx] ?? '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    if (Array.isArray(footerRow)) {
      const fLen = String(footerRow[colIdx] ?? '').length;
      if (fLen > maxLen) maxLen = fLen;
    }
    return { wch: Math.min(42, Math.max(10, maxLen + 3)) };
  });
  ws['!cols'] = colWidths;
  return ws;
}

export function exportToXLSX({
  filename = 'rapport.xlsx',
  sheetName = 'Rapport',
  headers = [],
  rows = [],
  footerRow = null,
  sheets = null,
}) {
  const wb = XLSX.utils.book_new();
  const targetSheets =
    Array.isArray(sheets) && sheets.length > 0
      ? sheets
      : [{ name: sheetName, headers, rows, footerRow }];

  targetSheets.forEach((sh, idx) => {
    const safeName = String(sh?.name || `Feuille_${idx + 1}`)
      .replace(/[\\/*?:[\]]/g, ' ')
      .trim()
      .slice(0, 31) || `Feuille_${idx + 1}`;
    const ws = buildWorksheet(sh?.headers || [], sh?.rows || [], sh?.footerRow || null);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });

  const safeFile = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

export function exportToPDF({
  title,
  subtitle,
  filename,
  headers,
  rows,
  orientation = 'auto',
  footerRow = null,
}) {
  const resolvedOrientation =
    orientation === 'auto'
      ? (headers?.length || 0) >= 9
        ? 'landscape'
        : 'portrait'
      : orientation;

  const doc = new jsPDF({ orientation: resolvedOrientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxTextWidth = pageWidth - 28;

  doc.setFontSize(18);
  doc.setTextColor(30, 111, 235);
  doc.text('TalentSphere', 14, 17);

  doc.setFontSize(13);
  doc.setTextColor(27, 36, 48);
  doc.text(String(title || ''), 14, 25);

  let startY = 30;
  if (subtitle) {
    doc.setFontSize(9);
    doc.setTextColor(107, 118, 132);
    const wrapped = doc.splitTextToSize(String(subtitle), maxTextWidth);
    doc.text(wrapped, 14, 31);
    startY = 31 + wrapped.length * 4.2 + 3;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows,
    foot: Array.isArray(footerRow) && footerRow.length > 0 ? [footerRow] : undefined,
    styles: {
      fontSize: resolvedOrientation === 'landscape' ? 7.5 : 8.5,
      cellPadding: resolvedOrientation === 'landscape' ? 2.2 : 3,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [30, 111, 235], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [238, 244, 255], textColor: [27, 36, 48], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 246, 250] },
  });

  doc.save(filename);
}
