import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import { buildUniversalQrUrl } from '../../../utils/deviceGeo';
import { escapeHtml, printHtmlDocument } from '../../../utils/exportReports';

export function formatClockTime(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isTodayClock(raw) {
  if (!raw) return false;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export async function downloadSitePosterPdf({ entrepriseNom, site, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl, site) || payload;
  if (!qrContent) throw new Error("QR Code du site indisponible.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 720,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();

  doc.setFillColor(13, 148, 136);
  doc.rect(0, 0, w, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('TalentSphere • Borne de pointage QR', w / 2, 16, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  if (entrepriseNom) {
    doc.text(String(entrepriseNom), w / 2, 40, { align: 'center' });
  }
  doc.setFontSize(22);
  doc.text(String(site.nom || 'Site'), w / 2, 52, { align: 'center' });

  const sub = site.adresse || site.ville || '';
  if (sub) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(11);
    doc.text(String(sub), w / 2, 60, { align: 'center' });
  }

  const qrSize = 115;
  const qrX = (w - qrSize) / 2;
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(qrX - 6, 70, qrSize + 12, qrSize + 12, 4, 4, 'S');
  doc.addImage(dataUrl, 'PNG', qrX, 76, qrSize, qrSize);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(
    'Scannez ce QR Code avec Google Lens, la caméra du téléphone ou TalentSphere',
    w / 2,
    206,
    { align: 'center' }
  );
  doc.setTextColor(13, 148, 136);
  doc.setFontSize(10);
  const rayonLabel = Number(site.rayon_metres) > 0 ? Number(site.rayon_metres) : 100;
  doc.text(
    `QR permanent du site • Pointage autorisé uniquement sur place (GPS ±${rayonLabel} m)`,
    w / 2,
    213,
    { align: 'center' }
  );

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(9);
  doc.text(`Code secours : ${payload}`, w / 2, 222, { align: 'center' });

  const slug = String(site.nom || 'site')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`affiche-qr-${slug || 'site'}.pdf`);
}

export async function printSitePosterHtml({ entrepriseNom, site, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl, site) || payload;
  if (!qrContent) throw new Error("QR Code du site indisponible.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 720,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const rayonLabel = Number(site.rayon_metres) > 0 ? Number(site.rayon_metres) : 100;
  const html = `
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(`Affiche QR - ${site.nom || 'Site'}`)}</title>
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; text-align: center; margin: 0; }
          .banner { background: #0D9488; color: #fff; padding: 18px; border-radius: 10px; font-size: 20px; font-weight: 700; margin-bottom: 24px; }
          .ent { font-size: 14px; color: #475569; margin-bottom: 6px; }
          .site { font-size: 26px; font-weight: 700; margin: 0 0 6px; }
          .addr { font-size: 13px; color: #64748B; margin-bottom: 24px; }
          .box { display: inline-block; padding: 16px; border: 2px solid #E2E8F0; border-radius: 16px; background: #fff; margin-bottom: 22px; }
          .box img { width: 320px; height: 320px; display: block; }
          .hint { font-size: 14px; font-weight: 600; margin-bottom: 6px; }
          .geo { font-size: 12px; font-weight: 600; color: #0D9488; margin-bottom: 10px; }
          .meta { font-size: 11px; color: #64748B; word-break: break-all; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • Borne de pointage QR</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="site">${escapeHtml(site.nom || 'Site')}</div>
        ${site.adresse || site.ville ? `<div class="addr">${escapeHtml(site.adresse || site.ville)}</div>` : '<div class="addr"></div>'}
        <div class="box"><img src="${dataUrl}" alt="QR Code" /></div>
        <div class="hint">Scannez ce QR Code avec Google Lens, la caméra du téléphone ou TalentSphere</div>
        <div class="geo">QR permanent du site • Pointage autorisé uniquement sur place (GPS ±${rayonLabel} m)</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;
  printHtmlDocument(html, `Affiche QR - ${site.nom || 'Site'}`);
}

export async function downloadEmployeeEnrollPdf({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl) || payload;
  if (!qrContent) throw new Error("QR Code d'enrôlement indisponible.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 680,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const fullName = [emp?.prenom, emp?.nom].filter(Boolean).join(' ') || `Employé #${emp?.id || ''}`;

  doc.setFillColor(30, 111, 235);
  doc.rect(0, 0, w, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text('TalentSphere • Enrôlement mobile personnel', w / 2, 16, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  if (entrepriseNom) {
    doc.text(String(entrepriseNom), w / 2, 40, { align: 'center' });
  }
  doc.setFontSize(22);
  doc.text(fullName, w / 2, 52, { align: 'center' });

  const subParts = [emp?.matricule ? `Matricule : ${emp.matricule}` : null, emp?.poste || null].filter(Boolean);
  if (subParts.length > 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(11);
    doc.text(subParts.join(' • '), w / 2, 60, { align: 'center' });
  }

  const qrSize = 105;
  const qrX = (w - qrSize) / 2;
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(qrX - 6, 70, qrSize + 12, qrSize + 12, 4, 4, 'S');
  doc.addImage(dataUrl, 'PNG', qrX, 76, qrSize, qrSize);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11.5);
  doc.text(
    'Scannez ce QR avec Google Lens, la caméra du téléphone ou TalentSphere pour lier votre appareil',
    w / 2,
    196,
    { align: 'center' }
  );
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8.5);
  doc.text(`Code secours : ${payload}`, w / 2, 208, { align: 'center' });

  const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  doc.save(`qr-enrolement-${slug || emp?.id || 'employe'}.pdf`);
}

export async function printEmployeeEnrollCard({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl) || payload;
  if (!qrContent) throw new Error("QR Code d'enrôlement indisponible.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 680,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const fullName = [emp?.prenom, emp?.nom].filter(Boolean).join(' ') || `Employé #${emp?.id || ''}`;
  const subParts = [emp?.matricule ? `Matricule : ${emp.matricule}` : null, emp?.poste || null].filter(Boolean);
  const html = `
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(`QR Enrôlement - ${fullName}`)}</title>
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; text-align: center; margin: 0; }
          .banner { background: #1E6FEB; color: #fff; padding: 18px; border-radius: 10px; font-size: 19px; font-weight: 700; margin-bottom: 24px; }
          .ent { font-size: 14px; color: #475569; margin-bottom: 6px; }
          .emp { font-size: 25px; font-weight: 700; margin: 0 0 6px; }
          .sub { font-size: 13px; color: #64748B; margin-bottom: 22px; }
          .box { display: inline-block; padding: 16px; border: 2px solid #E2E8F0; border-radius: 16px; background: #fff; margin-bottom: 22px; }
          .box img { width: 300px; height: 300px; display: block; }
          .hint { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
          .meta { font-size: 11px; color: #64748B; word-break: break-all; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • QR d&apos;enrôlement mobile personnel</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="emp">${escapeHtml(fullName)}</div>
        ${subParts.length > 0 ? `<div class="sub">${escapeHtml(subParts.join(' • '))}</div>` : '<div class="sub"></div>'}
        <div class="box"><img src="${dataUrl}" alt="QR Enrôlement" /></div>
        <div class="hint">Scannez ce QR Code avec Google Lens, votre caméra ou TalentSphere pour lier cet appareil</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;
  printHtmlDocument(html, `QR Enrôlement - ${fullName}`);
}
