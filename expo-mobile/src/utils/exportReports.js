import { Alert, Share } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import client from '../services/http/client';
import { buildXlsxBase64, bytesToBase64 } from './xlsxPure';

export function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSpreadsheetCell(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export async function exportToCSV(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = String(sanitizeSpreadsheetCell(val));
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv =
    '\uFEFF' +
    [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))].join(
      '\r\n'
    );

  let uri = null;
  try {
    uri = `${FileSystem.cacheDirectory}${filename}`;
    await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: filename });
    } else {
      await Share.share({ message: csv, title: filename });
    }
  } catch (e) {
    Alert.alert('Erreur export CSV', e.message || 'Impossible de générer le CSV');
  } finally {
    if (uri) {
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

function buildWorksheetData(headers = [], rows = [], footerRow = null) {
  const safeHeaders = headers.map(sanitizeSpreadsheetCell);
  const safeRows = rows.map((r) => (Array.isArray(r) ? r.map(sanitizeSpreadsheetCell) : []));
  const safeFooter =
    Array.isArray(footerRow) && footerRow.length > 0 ? footerRow.map(sanitizeSpreadsheetCell) : null;
  const aoa = [safeHeaders, ...safeRows];
  if (safeFooter) {
    aoa.push(safeFooter);
  }
  const colWidths = safeHeaders.map((h, colIdx) => {
    let maxLen = String(h ?? '').length;
    for (const r of safeRows) {
      const cellLen = String(r?.[colIdx] ?? '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    if (safeFooter) {
      const fLen = String(safeFooter[colIdx] ?? '').length;
      if (fLen > maxLen) maxLen = fLen;
    }
    return Math.min(42, Math.max(10, maxLen + 3));
  });
  return { rows: aoa, colWidths };
}

export async function exportToXLSX({
  filename = 'rapport.xlsx',
  sheetName = 'Rapport',
  headers = [],
  rows = [],
  footerRow = null,
  sheets = null,
}) {
  let uri = null;
  try {
    const targetSheets =
      Array.isArray(sheets) && sheets.length > 0
        ? sheets
        : [{ name: sheetName, headers, rows, footerRow }];

    const prepared = targetSheets.map((sh, idx) => {
      const safeName =
        String(sh?.name || `Feuille_${idx + 1}`)
          .replace(/[\\/*?:[\]]/g, ' ')
          .trim()
          .slice(0, 31) || `Feuille_${idx + 1}`;
      const wsData = buildWorksheetData(sh?.headers || [], sh?.rows || [], sh?.footerRow || null);
      return { name: safeName, ...wsData };
    });

    const safeFile = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
    const b64 = buildXlsxBase64(prepared);
    uri = `${FileSystem.cacheDirectory}${safeFile}`;
    await FileSystem.writeAsStringAsync(uri, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: safeFile,
      });
    } else {
      Alert.alert('Export prêt', `Fichier généré : ${safeFile}`);
    }
  } catch (e) {
    Alert.alert('Erreur export Excel', e.message || 'Impossible de générer le fichier Excel');
  } finally {
    if (uri) {
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

export async function downloadServerPdfEndpoint(
  endpoint,
  { method = 'GET', params = {}, data = undefined, filename = 'rapport.pdf' } = {}
) {
  let uri = null;
  try {
    const res = await client.request({
      url: endpoint,
      method,
      params,
      data,
      responseType: 'arraybuffer',
    });
    const bytes = new Uint8Array(res.data || []);
    if (!bytes.byteLength) return false;
    const b64 = bytesToBase64(bytes);
    const safeFile = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
    uri = `${FileSystem.cacheDirectory}${safeFile}`;
    await FileSystem.writeAsStringAsync(uri, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: safeFile });
    }
    return true;
  } catch {
    return false;
  } finally {
    if (uri) {
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

function buildTableHtml({
  title,
  subtitle,
  headers = [],
  rows = [],
  orientation = 'auto',
  footerRow = null,
}) {
  const isLandscape =
    orientation === 'landscape' || (orientation === 'auto' && (headers?.length || 0) >= 9);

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
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: ${isLandscape ? 'A4 landscape' : 'A4 portrait'}; margin: 14mm; }
          body { font-family: Helvetica, Arial, sans-serif; padding: 12px; color: #1B2430; }
          h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
          h2 { margin: 0 0 6px; font-size: 15px; }
          p { color: #6B7684; font-size: 11px; margin: 0 0 14px; line-height: 1.4; }
          table { width: 100%; border-collapse: collapse; font-size: ${isLandscape ? '9.5px' : '11px'}; }
          th { background-color: #1E6FEB; color: #fff; text-align: left; padding: 6px; }
          td { border-bottom: 1px solid #E1E5EB; padding: 5px 6px; }
          tr:nth-child(even) td { background-color: #F4F6FA; }
          tfoot td { background-color: #EEF4FF; font-weight: bold; border-top: 2px solid #1E6FEB; }
        </style>
      </head>
      <body>
        <h1>TalentSphere</h1>
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
        <table>
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
          ${tfoot}
        </table>
      </body>
    </html>
  `;

  return { html, isLandscape };
}

export async function printHtmlDocument(html) {
  try {
    await Print.printAsync({ html });
  } catch (e) {
    Alert.alert('Erreur impression', e.message || "Impossible d'imprimer le document");
  }
}

export async function exportHtmlToPDF({ html, filename = 'document.pdf', isLandscape = false }) {
  let uri = null;
  try {
    ({ uri } = await Print.printToFileAsync({
      html,
      ...(isLandscape ? { width: 842, height: 595 } : {}),
    }));
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: filename });
    } else {
      await Print.printAsync({ html });
    }
  } catch (e) {
    Alert.alert('Erreur export PDF', e.message || 'Impossible de générer le PDF');
  } finally {
    if (uri) {
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

export async function printTableDocument(opts) {
  const { html } = buildTableHtml(opts);
  await printHtmlDocument(html);
}

export async function exportToPDF({
  title,
  subtitle,
  filename = 'rapport.pdf',
  headers,
  rows,
  orientation = 'auto',
  footerRow = null,
}) {
  const safeRows = Array.isArray(rows) ? rows : [];
  if (safeRows.length <= 450) {
    const ok = await downloadServerPdfEndpoint('/api/rapports/pdf', {
      method: 'POST',
      data: {
        title: title || 'Rapport TalentSphere',
        subtitle: subtitle || '',
        headers: headers || [],
        rows: safeRows,
        footerRow: Array.isArray(footerRow) && footerRow.length > 0 ? footerRow : undefined,
        orientation,
        filename,
      },
      filename,
    });
    if (ok) return;
  }

  const { html, isLandscape } = buildTableHtml({
    title,
    subtitle,
    headers,
    rows,
    orientation,
    footerRow,
  });
  await exportHtmlToPDF({ html, filename, isLandscape });
}
