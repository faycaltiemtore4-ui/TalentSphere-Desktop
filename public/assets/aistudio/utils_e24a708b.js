// ---------------------------------------------------------------
// utils.js : petites fonctions partagées (validation, noms, pagination)
// ---------------------------------------------------------------

// Vérifie qu'un ID est un UUID valide (format Turso)
function oid(v) {
  if (typeof v !== 'string') return null;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(v) ? v : null;
}

// Texte obligatoire : renvoie le texte nettoyé, ou null s'il est vide / trop long / pas du texte
function text(v, max = 120) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 && t.length <= max ? t : null;
}

// Texte facultatif : undefined si absent ; null si invalide ; sinon le texte nettoyé
function optText(v, max = 120) {
  if (v === undefined || v === null || v === '') return undefined;
  return text(v, max);
}

// finger_id 42 -> "FP0042" (même format que le firmware)
function fingerHash(id) {
  return 'FP' + String(id).padStart(4, '0');
}

// "FP0042" -> 42
function fingerIdOf(hash) {
  const n = parseInt(String(hash).replace(/\D/g, ''), 10);
  return Number.isNaN(n) ? null : n;
}

// Nom affiché à l'écran de la pointeuse
function fullName(e) {
  return [e.prenom, e.nom].filter(Boolean).join(' ').trim();
}

// ?limit=50&skip=100 (limite max 500)
function paging(q) {
  const limit = Math.min(Math.max(parseInt(q.limit) || 100, 1), 500);
  const skip = Math.max(parseInt(q.skip) || 0, 0);
  return { limit, skip };
}

// Vérifie le format strict "BIOS-123456" (préfixe + 6 chiffres)
function isValidBiosSerial(serial) {
  return typeof serial === 'string' && /^BIOS-\d{6}$/.test(serial);
}

module.exports = {
  oid,
  text,
  optText,
  fingerHash,
  fingerIdOf,
  fullName,
  paging,
  isValidBiosSerial,
};