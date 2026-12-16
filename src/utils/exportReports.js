<<<<<<< HEAD
import { makeXlsx } from './xlsxWriter';
=======
import ExcelJS from 'exceljs';
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import client from '../services/http/client';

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

export function sanitizeSpreadsheetCell(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val);
  return /^[\t\r ]*[=+\-@]|^[\t\r]/.test(s) ? `'${s}` : s;
}

export function exportToCSV(filename, headers, rows) {
  const escapeCell = (val) => {
    const safe = String(sanitizeSpreadsheetCell(val));
    return `"${safe.replace(/"/g, '""')}"`;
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

export async function exportToXLSX({
  filename = 'rapport.xlsx',
  sheetName = 'Rapport',
  headers = [],
  rows = [],
  footerRow = null,
  sheets = null,
}) {
<<<<<<< HEAD
  const targetSheets = Array.isArray(sheets) && sheets.length
    ? sheets
    : [{ name: sheetName, headers, rows, footerRow }];
  const cleaned = targetSheets.map((sheet) => {
    const header = Array.isArray(sheet?.headers) ? sheet.headers.map(sanitizeSpreadsheetCell) : [];
    const lines = [];
    if (header.length) lines.push({ values: header, bold: true });
    for (const row of Array.isArray(sheet?.rows) ? sheet.rows : []) {
      lines.push({ values: Array.isArray(row) ? row.map(sanitizeSpreadsheetCell) : [], bold: false });
    }
    if (Array.isArray(sheet?.footerRow) && sheet.footerRow.length) {
      lines.push({ values: sheet.footerRow.map(sanitizeSpreadsheetCell), bold: true });
    }
    return { name: sheet?.name, headers: header, rows: lines };
  });
  const safeFile = filename.toLowerCase().endsWith('.xlsx') ? filename : filename + '.xlsx';
  const buf = makeXlsx(cleaned);
=======
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TalentSphere';
  wb.created = new Date();

  const targetSheets =
    Array.isArray(sheets) && sheets.length > 0
      ? sheets
      : [{ name: sheetName, headers, rows, footerRow }];

  targetSheets.forEach((sh, idx) => {
    const safeName =
      String(sh?.name || `Feuille_${idx + 1}`)
        .replace(/[\\/*?:[\]]/g, ' ')
        .trim()
        .slice(0, 31) || `Feuille_${idx + 1}`;
    const ws = wb.addWorksheet(safeName);

    const shHeaders = Array.isArray(sh?.headers) ? sh.headers.map(sanitizeSpreadsheetCell) : [];
    const shRows = Array.isArray(sh?.rows)
      ? sh.rows.map((r) => (Array.isArray(r) ? r.map(sanitizeSpreadsheetCell) : []))
      : [];
    const shFooter =
      Array.isArray(sh?.footerRow) && sh.footerRow.length > 0
        ? sh.footerRow.map(sanitizeSpreadsheetCell)
        : null;

    if (shHeaders.length > 0) {
      const headerRow = ws.addRow(shHeaders);
      headerRow.font = { bold: true };
    }
    shRows.forEach((r) => ws.addRow(r));
    if (shFooter) {
      const fRow = ws.addRow(shFooter);
      fRow.font = { bold: true };
    }

    ws.columns = shHeaders.map((h, colIdx) => {
      let maxLen = String(h ?? '').length;
      for (const r of shRows) {
        const cellLen = String(r?.[colIdx] ?? '').length;
        if (cellLen > maxLen) maxLen = cellLen;
      }
      if (shFooter) {
        const fLen = String(shFooter[colIdx] ?? '').length;
        if (fLen > maxLen) maxLen = fLen;
      }
      return { width: Math.min(44, Math.max(11, maxLen + 3)) };
    });
  });

  const safeFile = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const buf = await wb.xlsx.writeBuffer();
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, safeFile);
}

export function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printHtmlDocument(html, title = 'TalentSphere') {
  if (typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  let printed = false;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    } catch {
      // ignore cleanup error
    }
  };

  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      if (title) {
        try {
          win.document.title = title;
        } catch {
          // ignore title assign error
        }
      }
      win.focus();
      win.onafterprint = cleanup;
      setTimeout(() => {
        try {
          win.print();
        } catch {
          cleanup();
        }
      }, 120);
      setTimeout(cleanup, 60000);
    } catch {
      cleanup();
    }
  };

  iframe.onload = triggerPrint;
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(triggerPrint, 350);
  } else {
    iframe.srcdoc = html;
    setTimeout(triggerPrint, 350);
  }
}

export function printTableDocument({
  title,
  subtitle,
  headers = [],
  rows = [],
  orientation = 'auto',
  footerRow = null,
}) {
  const resolvedOrientation =
    orientation === 'auto'
      ? (headers?.length || 0) >= 9
        ? 'landscape'
        : 'portrait'
      : orientation;
  const isLandscape = resolvedOrientation === 'landscape';

  const ths = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const trs = rows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('');
  const tfoot =
    Array.isArray(footerRow) && footerRow.length > 0
      ? `<tfoot><tr>${footerRow.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr></tfoot>`
      : '';

  const html = `
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title || 'TalentSphere')}</title>
        <style>
          @page { size: ${isLandscape ? 'A4 landscape' : 'A4 portrait'}; margin: 14mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #1B2430; margin: 0; padding: 10px; }
          h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
          h2 { margin: 0 0 6px; font-size: 15px; }
          p { color: #6B7684; font-size: 11px; margin: 0 0 14px; line-height: 1.4; }
          table { width: 100%; border-collapse: collapse; font-size: ${isLandscape ? '9.5px' : '11px'}; }
          th { background-color: #1E6FEB; color: #fff; text-align: left; padding: 6px; }
          td { border-bottom: 1px solid #E1E5EB; padding: 5px 6px; word-break: break-word; }
          tr:nth-child(even) td { background-color: #F4F6FA; }
          tfoot td { background-color: #EEF4FF; font-weight: bold; border-top: 2px solid #1E6FEB; }
          .meta { color: #94A3B8; font-size: 10px; margin-top: 10px; }
        </style>
      </head>
      <body>
        <h1>TalentSphere</h1>
        <h2>${escapeHtml(title || '')}</h2>
        ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
        <table>
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
          ${tfoot}
        </table>
        <div class="meta">Imprimé le ${escapeHtml(new Date().toLocaleString('fr-FR'))}</div>
      </body>
    </html>
  `;

  printHtmlDocument(html, title || 'TalentSphere');
}

export async function downloadServerPdfEndpoint(url, params = {}, filename = 'rapport.pdf') {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );
  const { data } = await client.get(url, {
    params: cleanParams,
    responseType: 'blob',
  });
  const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/pdf' });
  const safeFile = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  triggerDownload(blob, safeFile);
}

export async function exportToPDF({
  title,
  subtitle,
  filename = 'rapport.pdf',
  headers = [],
  rows = [],
  orientation = 'auto',
  footerRow = null,
  kpis = undefined,
  footer = undefined,
}) {
  const safeFile = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  try {
    const columns = headers.map((label, idx) => ({
      key: `c${idx}`,
      label: String(label ?? ''),
    }));
    const mappedRows = rows.map((r) => {
      const obj = {};
      headers.forEach((_, idx) => {
        obj[`c${idx}`] = r?.[idx] ?? '';
      });
      return obj;
    });
    if (Array.isArray(footerRow) && footerRow.length > 0) {
      const fObj = {};
      headers.forEach((_, idx) => {
        fObj[`c${idx}`] = footerRow[idx] ?? '';
      });
      mappedRows.push(fObj);
    }
    const { data } = await client.post(
      '/api/rapports/pdf',
      {
        title: String(title || 'TalentSphere'),
        subtitle: subtitle ? String(subtitle) : undefined,
        filename: safeFile,
        kpis,
        columns,
        rows: mappedRows,
        footer: footer || undefined,
      },
      { responseType: 'blob' }
    );
    const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/pdf' });
    triggerDownload(blob, safeFile);
    return;
  } catch {
    // Repli hors-ligne local si serveur inaccessible
  }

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

  doc.save(safeFile);
}
