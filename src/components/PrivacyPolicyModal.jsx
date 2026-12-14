import React from 'react';
import { Shield, X } from 'lucide-react';
import { colors } from '../theme/colors';

const PRIVACY_SECTIONS = [
  {
    title: '1. Données collectées par TalentSphere',
    body: "Dans le cadre du suivi des présences en entreprise, l'application traite uniquement les données nécessaires : identité professionnelle (nom, prénom, matricule, poste), horaires et pointages (entrées, sorties, retards, justifications), identifiant technique de l'appareil mobile enrôlé, position GPS ponctuelle au seul moment du scan QR sur site, et, lorsque le module matériel est activé, numéro de badge RFID ou gabarit biométrique chiffré sur borne.",
  },
  {
    title: '2. Utilisation de la géolocalisation et de la caméra',
    body: "La caméra est utilisée uniquement pour lire les QR Codes d'enrôlement et de site. La localisation GPS est relevée une seule fois lors de la validation d'un pointage QR pour vérifier la présence dans le périmètre autorisé du site. Aucun suivi GPS en arrière-plan n'est effectué.",
  },
  {
    title: '3. Finalité, partage et stockage',
    body: "Vos données servent exclusivement à la gestion des présences, des plannings et de la paie au sein de votre entreprise. Elles ne sont jamais vendues ni utilisées à des fins publicitaires. Les échanges avec le serveur sont chiffrés via HTTPS, et les consentements signés sont scellés par horodatage et empreinte SHA-256.",
  },
  {
    title: '4. Conservation, droits et suppression du compte',
    body: "Les données sont conservées pendant la durée de la relation professionnelle et selon les obligations légales applicables. Vous pouvez demander l'accès, la rectification, la dissociation de votre téléphone ou la suppression de votre compte directement depuis l'onglet Compte (« Demander la suppression de mon compte ») ou auprès de votre direction RH.",
  },
];

export default function PrivacyPolicyModal({ visible, onClose }) {
  if (!visible) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-sheet" style={{ maxWidth: 560, maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={20} color={colors.primary} />
            <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>
              Politique de confidentialité & données
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textMuted, padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 12 }}>
          Mise à jour : décembre 2026 • TalentSphere
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {PRIVACY_SECTIONS.map((sec) => (
            <div
              key={sec.title}
              style={{
                backgroundColor: colors.surfaceMuted,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                padding: '10px 12px',
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.text }}>
                {sec.title}
              </div>
              <div style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 4, lineHeight: '18px' }}>
                {sec.body}
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="btn"
          style={{ backgroundColor: colors.primary, marginTop: 14 }}
        >
          Fermer
        </button>
      </div>
    </div>
  );
}
