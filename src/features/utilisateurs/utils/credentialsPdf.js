import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { escapeHtml, printHtmlDocument } from '../../../utils/exportReports';

export function exportCredentialsPdf({ entrepriseNom = '', siteNom = 'Tous les sites', rows = [] }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(30, 111, 235);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('TalentSphere — Identifiants Employés', 14, 15);

  doc.setTextColor(27, 36, 48);
  doc.setFontSize(12);
  const titleParts = [entrepriseNom, siteNom].filter(Boolean).join(' • ');
  doc.text(titleParts || 'Liste des accès employés', 14, 33);

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(9);
  doc.text(
    `Généré le ${new Date().toLocaleString('fr-FR')} — ${rows.length} employé(s) • Document confidentiel`,
    14,
    39
  );

  const head = [['Matricule', 'Employé', 'Site', 'Identifiant', 'Mot de passe']];
  const body = rows.map((r) => [
    r.matricule || '—',
    r.fullName || '—',
    r.siteNom || siteNom || '—',
    r.loginDisplay || r.fullEmail || '—',
    r.password || 'Non visible (réinitialiser)',
  ]);

  autoTable(doc, {
    startY: 44,
    head,
    body,
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [30, 111, 235], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 246, 250] },
    columnStyles: {
      3: { fontStyle: 'bold' },
      4: { fontStyle: 'bold' },
    },
  });

  const slug = String(siteNom || entrepriseNom || 'site')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`identifiants-${slug || 'employes'}.pdf`);
}

export function printCredentialsSheet({ entrepriseNom = '', siteNom = 'Tous les sites', rows = [] }) {
  const title = `Identifiants employés — ${[entrepriseNom, siteNom].filter(Boolean).join(' • ')}`;
  const trs = rows
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.matricule || '—')}</td>
        <td><strong>${escapeHtml(r.fullName || '—')}</strong>${r.poste ? `<div style="font-size:10px;color:#64748B;">${escapeHtml(r.poste)}</div>` : ''}</td>
        <td>${escapeHtml(r.siteNom || siteNom || '—')}</td>
        <td><code>${escapeHtml(r.loginDisplay || r.fullEmail || '—')}</code></td>
        <td><code>${escapeHtml(r.password || 'Non visible (réinitialiser)')}</code></td>
      </tr>`
    )
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          @page { size: A4 portrait; margin: 14mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; margin: 0; padding: 8px; }
          h1 { color: #1E6FEB; font-size: 18px; margin: 0 0 4px; }
          .sub { font-size: 12px; color: #475569; margin-bottom: 14px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { background: #1E6FEB; color: #fff; text-align: left; padding: 7px 6px; }
          td { border-bottom: 1px solid #E2E8F0; padding: 6px; vertical-align: top; word-break: break-word; }
          tr:nth-child(even) td { background: #F8FAFC; }
          code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; background: #F1F5F9; padding: 2px 5px; border-radius: 4px; }
          .foot { margin-top: 12px; font-size: 10px; color: #64748B; }
        </style>
      </head>
      <body>
        <h1>TalentSphere — Fiche des identifiants employés</h1>
        <div class="sub">${escapeHtml([entrepriseNom, siteNom].filter(Boolean).join(' • '))} · ${rows.length} employé(s) · Document confidentiel</div>
        <table>
          <thead>
            <tr>
              <th>Matricule</th>
              <th>Employé</th>
              <th>Site</th>
              <th>Identifiant</th>
              <th>Mot de passe</th>
            </tr>
          </thead>
          <tbody>${trs}</tbody>
        </table>
        <div class="foot">Imprimé le ${escapeHtml(new Date().toLocaleString('fr-FR'))}</div>
      </body>
    </html>
  `;
  printHtmlDocument(html, title);
}
