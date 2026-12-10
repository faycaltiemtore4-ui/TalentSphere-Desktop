# Proposition Révisée : Salaires, Jours Fériés Travaillés, Retenues & Présences / Rapports

Cette proposition révisée intègre la gestion complète des **employés qui travaillent les jours fériés** (`ferie_travaille`), en complément des **4 modes de rémunération**, du **calcul automatique du « moins à enlever »** et de l'amélioration de l'écran **Présences & Rapports**.

---

## Décisions à valider avant implémentation

> [!IMPORTANT]
> Merci de valider ou d'ajuster ces règles métier avant que je ne modifie le code :

1. **Règle de calcul du retard après tolérance** *(ex. tolérance de 15 min, arrivée à +20 min)* :
   - **Option A (Recommandée)** : Dépassement = déduction des **20 min complètes** (la tolérance couvre les micro-retards, mais est perdue en cas d'abus).
   - **Option B** : Déduction uniquement de l'excédent (`20 - 15 = 5 min`).
2. **Majoration des jours fériés travaillés (`ferie_travaille`)** :
   - Lorsqu'un employé pointe un jour enregistré dans **Jours fériés**, le système le détecte automatiquement comme **Férié travaillé**.
   - **Taux de majoration configurable** (défaut recommandé : **+100 % / tarif × 2**, modifiable dans les paramètres d'entreprise ou de paie entre `× 1` normal, `× 1,5 (+50 %)` et `× 2 (+100 %)`).
   - Aucune retenue de retard n'est appliquée un jour férié travaillé.
3. **Mode « À la tâche » et retards** :
   - Salaire = `Tâches validées × Prix par tâche` (avec majoration fériée optionnelle si tâche effectuée un jour férié). Pas de retenue horaire automatique sauf si une pénalité forfaitaire par retard est saisie sur la fiche.
4. **Devise & Compatibilité API** :
   - Devise par défaut en **FCFA**. Les nouveaux champs (`mode_remuneration`, `salaire_base`, `taux_majoration_ferie`, `taux_penalite_retard`) seront envoyés à l'API et gérés avec repli fluide côté client tant que le backend n'est pas encore mis à jour.

---

## 1. Gestion des Salaires dans la fiche Employé

Dans **Créer / Modifier un employé** (Web & Expo Go), ajout d'une section **Rémunération & Paie** proposant les 4 modes :

| Mode choisi | Montant saisi | Base de calcul horaire & retenue |
| :--- | :--- | :--- |
| **Par mois (`mensuel`)** | Salaire mensuel fixe | `Salaire mensuel ÷ Heures prévues du mois` *(d'après l'horaire attribué, défaut `173,33 h`)* |
| **Par semaine (`hebdomadaire`)** | Salaire hebdomadaire fixe | `Salaire hebdo ÷ Heures prévues de la semaine` *(défaut `40 h`)* |
| **Par heure (`horaire`)** | Tarif horaire | Paie = `Heures réelles travaillées × Tarif horaire` ; retenue sur retard = `Min × (Tarif ÷ 60)` |
| **Par tâche (`tache`)** | Prix par tâche effectuée | Paie = `Tâches validées × Prix unitaire` *(+ pénalité optionnelle par retard si définie)* |

- **Aperçu instantané** : la fiche affiche automatiquement le taux horaire et le coût par minute équivalent (ex. *« 150 000 FCFA/mois ≈ 865 FCFA/h • 14,4 FCFA/min »*).
- **Saisie des tâches (mode À la tâche)** : ajout d'un bouton rapide pour enregistrer/valider les tâches effectuées par un employé avec sa date (permettant aussi de savoir si la tâche a eu lieu un jour férié).

---

## 2. Moteur de Calcul : Retenues (« Moins à enlever ») & Jours Fériés Travaillés

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    DONNÉES DU JOUR & CALENDRIER FÉRIÉS                      │
│   Pointages (entrée/sortie) + Horaire + Table Jours Fériés + Justifications │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                   ARBRE DE DÉCISION PAIE JOURNALIÈRE                        │
│                                                                             │
│  ┌─ Est-ce un Jour Férié légal ?                                            │
│  │   ├─ NON pointé ──► Statut "Férié"        │ Retenue = 0 | Bonus = 0      │
│  │   └─ POINTÉ     ──► Statut "Férié trav."  │ Retenue = 0                  │
│  │                     Bonus = Heures travaillées × Taux horaire × Coeff    │
│  │                             (ou Prime forfaitaire jour férié)            │
│  │                                                                          │
│  └─ Jour ouvré normal :                                                     │
│      ├─ Justifié (RH) ──────────────► Retenue = 0                           │
│      ├─ Retard ≤ Tolérance ─────────► Retenue = 0                           │
│      ├─ Retard > Tolérance ─────────► Retenue = Min × (Taux horaire ÷ 60)   │
│      └─ Absent non justifié ────────► Retenue = Heures jour × Taux horaire  │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                  BILAN FINANCIER EMPLOYÉ (JOUR / PÉRIODE)                   │
│   Net estimé = Salaire de base + Bonus Fériés Travaillés − Total Retenues   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Prise en charge détaillée des Jours Fériés Travaillés
- **Détection automatique** : le module croise chaque date pointée avec la liste des **Jours fériés** de l'entreprise (ex. jours fériés du Burkina Faso déjà générés automatiquement).
- **Double distinction selon le mode de salaire** :
  - **Mensuel / Hebdomadaire** : le salaire de base couvre déjà le jour férié chômé. Si l'employé vient travailler ce jour-là, ses heures travaillées génèrent un **supplément (Bonus Férié Travaillé)** calculé selon le coefficient choisi (ex. `+100 %` du taux horaire par heure travaillée, ou `+50 %`), et **0 retenue** n'est appliquée.
  - **Horaire** : les heures effectuées un jour férié sont valorisées au **taux horaire majoré** (ex. `Tarif horaire × 2`).
  - **À la tâche** : possibilité d'appliquer le coefficient majoré aux tâches validées un jour férié.
- **Cas particulier d'une journée fériée sans sortie pointée** : alerte visuelle pour que le RH vérifie l'heure de sortie avant d'appliquer le bonus exact.

---

## 3. Mes Opinions & Propositions sur « Présences & Rapports »

### Diagnostic de l'écran actuel
1. **Limité à 1 seul jour** : impossible de voir le cumul hebdomadaire ou mensuel pour calculer une paie.
2. **Pas de recherche ni filtres de statut** : difficile d'isoler rapidement les *Retards*, *Absents* ou *Fériés travaillés* parmi des dizaines d'employés.
3. **Oubli de badgeage sortie invisible** : un employé qui oublie de pointer sa sortie affiche `—` en heures travaillées, ce qui fausse silencieusement les calculs horaires et les bonus fériés.
4. **Aucun indicateur financier** : l'écran affiche uniquement les comptes de présence sans montrer les retenues ni les primes fériées.

### Mes 6 recommandations concrètes pour Présences & Rapports
1. **Double vue « Journalier » et « Synthèse Paie (Semaine / Mois / Période) »** :
   - *Vue Journalier* : suivi de la date choisie avec statut (`Présent`, `Retard`, `Absent`, `Justifié`, **`Férié travaillé`**), retenue du jour (`− FCFA`) ou bonus férié (`+ FCFA`), et bouton *Justifier*.
   - *Vue Synthèse Paie (Période)* : **1 ligne consolidée par employé** montrant :
     - Mode & Salaire de base
     - Heures travaillées vs attendues
     - Cumul retards (min) & Absences injustifiées
     - **Jours / Heures fériés travaillés & Bonus (+ FCFA)**
     - **Total Retenues (− FCFA)**
     - **Net estimé à payer (FCFA)**
2. **Sélecteur rapide de coefficient Jour Férié** :
   - Un réglage simple en haut de la synthèse paie (`Normal ×1`, `Majoré +50 % ×1.5`, `Majoré +100 % ×2`) qui recalcule immédiatement l'impact financier des jours fériés travaillés.
3. **Barre de recherche + Puces filtres** :
   - Recherche par nom/matricule + filtres : `Tous`, `Présents`, `Retards`, `Absents`, `Justifiés`, `Fériés travaillés`, `Sortie manquante`.
4. **Alerte « Sortie manquante »** :
   - Badge d'avertissement orange lorsqu'une entrée n'a pas de sortie associée, évitant un calcul erroné de la paie horaire ou du bonus férié.
5. **KPI Financiers & Présence en haut d'écran** :
   - `Présents` | `Retards (cumul)` | `Absents` | `Bonus Fériés (+ FCFA)` | `Retenues (− FCFA)`.
6. **Exports CSV & PDF complets** :
   - Colonnes prêtes pour la comptabilité : `Employé | Site | Mode | Base | Retards (min) | Absences | Bonus Férié (+ FCFA) | Retenues (− FCFA) | Net estimé (FCFA)`.

---

## 4. Architecture & Cohérence Multi-Plateforme *(Référence)*

- **Moteur de calcul unique partagé (Web + Expo Go)** : toutes les formules (conversion mensuel/hebdo/horaire/tâche, tolérance, retenues, jours fériés travaillés, agrégation de période) seront écrites dans un module pur identique sur le Web et sur Expo Go afin de garantir exactement les mêmes montants sur téléphone et navigateur.
- **Respect total des filtres existants** : les deux vues (*Journalier* et *Synthèse Paie*) respecteront automatiquement la sélection globale `Entreprise → Site → Département`.
