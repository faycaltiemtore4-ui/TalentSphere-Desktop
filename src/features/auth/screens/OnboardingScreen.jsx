import React, { useState } from 'react';
import {
  Fingerprint,
  QrCode,
  CreditCard,
  Wrench,
  Building2,
  Smartphone,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { colors } from '../../../theme/colors';

const SLIDES = [
  {
    id: 'platform',
    badge: 'Première installation',
    title: 'Bienvenue sur TalentSphere',
    subtitle:
      'Votre plateforme centralisée pour le pointage multi-sites, le déploiement des terminaux et le suivi des présences en temps réel.',
    accent: colors.primary,
    accentSoft: colors.infoSoft,
    Icon: ShieldCheck,
    highlights: [
      {
        Icon: Fingerprint,
        label: 'Biométrie ESP32',
        desc: 'Enrôlement d’empreintes à distance et remontée automatique en direct.',
      },
      {
        Icon: QrCode,
        label: 'QR Code Mobile',
        desc: 'Pointage mobile rapide par scan QR Code sur site, avec file d’attente hors ligne.',
      },
      {
        Icon: CreditCard,
        label: 'RFID & Badges',
        desc: 'Capture de badges en direct, gestion des statuts et détection d’UID inconnus.',
      },
    ],
  },
  {
    id: 'technicien',
    badge: 'Espace Technicien',
    title: 'Déployez et maintenez le matériel',
    subtitle:
      'Un assistant guidé pas à pas pour installer les pointeuses biométriques et lecteurs RFID sur chaque site client.',
    accent: colors.primary,
    accentSoft: colors.infoSoft,
    Icon: Wrench,
    highlights: [
      {
        Icon: CheckCircle2,
        label: 'Assistant BIOS & Appairage',
        desc: 'Générez les codes BIOS, reliez les bornes aux sites et attribuez les modules.',
      },
      {
        Icon: CheckCircle2,
        label: 'Supervision réseau en direct',
        desc: 'Visualisez l’état en ligne/hors ligne, le signal Wi-Fi (RSSI) et la file locale.',
      },
      {
        Icon: CheckCircle2,
        label: 'Périmètre multi-entreprises',
        desc: 'Intervenez uniquement sur les entreprises clientes qui vous sont confiées.',
      },
    ],
  },
  {
    id: 'admin',
    badge: 'Espace Admin / Gérant & RH',
    title: 'Pilotez vos équipes et vos présences',
    subtitle:
      'Configurez vos sites, enrôlez vos collaborateurs et exploitez des feuilles de présence fiables au quotidien.',
    accent: colors.violet,
    accentSoft: colors.violetSoft,
    Icon: Building2,
    highlights: [
      {
        Icon: CheckCircle2,
        label: 'Sites GPS, départements & horaires',
        desc: 'Définissez les rayons autorisés, plages horaires et jours fériés par entreprise.',
      },
      {
        Icon: CheckCircle2,
        label: 'Enrôlement complet des employés',
        desc: 'Empreintes biométriques, QR d’inscription mobile ou badges RFID en quelques secondes.',
      },
      {
        Icon: CheckCircle2,
        label: 'Alertes & exports PDF / CSV',
        desc: 'Justifiez les retards ou absences et exportez vos rapports consolidés.',
      },
    ],
  },
  {
    id: 'employe',
    badge: 'Espace Employé',
    title: 'Pointez simplement depuis votre poste',
    subtitle:
      'Un parcours épuré pour enregistrer vos entrées et sorties en toute sécurité, même lorsque le réseau est faible.',
    accent: colors.teal,
    accentSoft: colors.tealSoft,
    Icon: Smartphone,
    highlights: [
      {
        Icon: CheckCircle2,
        label: 'Liaison rapide du téléphone',
        desc: 'Scannez votre QR Code personnel fourni par les RH pour associer votre appareil.',
      },
      {
        Icon: CheckCircle2,
        label: 'Scan sur site & contrôle GPS',
        desc: 'Vérification instantanée de la présence dans le périmètre du site.',
      },
      {
        Icon: CheckCircle2,
        label: 'Continuité hors connexion',
        desc: 'Vos pointages QR restent enregistrés localement et se synchronisent au retour réseau.',
      },
    ],
  },
];

export default function OnboardingScreen({ onFinish }) {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;
  const SlideIcon = current.Icon;

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: colors.background,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 560,
          backgroundColor: colors.card,
          borderRadius: 18,
          border: `1px solid ${colors.border}`,
          padding: 24,
          boxShadow: '0 8px 28px rgba(15, 23, 42, 0.06)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                backgroundColor: colors.primary,
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 16,
              }}
            >
              TS
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: colors.text }}>TalentSphere</div>
              <div style={{ fontSize: 11.5, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                Étape {step + 1} sur {SLIDES.length}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onFinish}
            style={{
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
              color: colors.textMuted,
              borderRadius: 8,
              padding: '6px 12px',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Passer
          </button>
        </div>

        {/* Sélecteur rapide par profil */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
          {[
            { idx: 0, label: 'Vue globale' },
            { idx: 1, label: 'Technicien' },
            { idx: 2, label: 'Admin / RH' },
            { idx: 3, label: 'Employé' },
          ].map((tab) => {
            const active = step === tab.idx;
            return (
              <button
                key={tab.idx}
                type="button"
                onClick={() => setStep(tab.idx)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: `1px solid ${active ? current.accent : colors.border}`,
                  backgroundColor: active ? current.accentSoft : colors.surfaceMuted,
                  color: active ? current.accent : colors.textMuted,
                  fontSize: 12,
                  fontWeight: active ? 700 : 600,
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* En-tête de l'étape */}
        <div
          style={{
            backgroundColor: current.accentSoft,
            borderRadius: 14,
            padding: 18,
            marginBottom: 18,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              fontWeight: 700,
              color: current.accent,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginBottom: 8,
            }}
          >
            <SlideIcon size={15} />
            <span>{current.badge}</span>
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: colors.text }}>
            {current.title}
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: '20px', color: colors.textMuted }}>
            {current.subtitle}
          </p>
        </div>

        {/* Points clés */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 22 }}>
          {current.highlights.map((item, idx) => {
            const ItemIcon = item.Icon;
            return (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    backgroundColor: current.accentSoft,
                    color: current.accent,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ItemIcon size={16} />
                </div>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.text }}>{item.label}</div>
                  <div style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2, lineHeight: '18px' }}>
                    {item.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Indicateurs de progression */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 16 }}>
          {SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Étape ${idx + 1}`}
              onClick={() => setStep(idx)}
              style={{
                width: step === idx ? 22 : 8,
                height: 8,
                borderRadius: 4,
                border: 'none',
                padding: 0,
                backgroundColor: step === idx ? current.accent : colors.border,
                cursor: 'pointer',
                transition: 'width 0.15s ease',
              }}
            />
          ))}
        </div>

        {/* Actions pied de carte */}
        <div style={{ display: 'flex', gap: 10 }}>
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '12px 16px',
                borderRadius: 10,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={16} />
              <span>Précédent</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) onFinish();
              else setStep((s) => Math.min(SLIDES.length - 1, s + 1));
            }}
            className="btn"
            style={{
              flex: 1,
              backgroundColor: current.accent,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <span>{isLast ? 'Accéder à la connexion' : 'Suivant'}</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
