# Le Socle — Drill's & Skills

L'outil de pilotage des salles accompagnées par Drill's & Skills : planning et remplissage, séances d'essai et transformation, événements avec rétro-planning, équipe (observations, invitations) et ressources. Deux accès : **owner** (tout) et **coach** (ses missions, ses essais, les tâches d'événements, les ressources ; aucun chiffre).

Application web installable sur téléphone (PWA), construite avec Vite + React, données dans Supabase (projet `le-socle`, région Paris).

## Lancer en local

```bash
npm install
cp .env.example .env.local   # puis renseigner l'URL et la clé publique Supabase
npm run dev
```

## Mettre en ligne (Vercel, gratuit pour commencer)

1. Sur vercel.com, « Add New… → Project », importer ce dépôt GitHub.
2. Framework : Vite (détecté automatiquement).
3. Variables d'environnement : `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` (valeurs de `.env.example`).
4. Deploy. Chaque push sur `main` redéploie l'app.

## Réglages Supabase avant d'ouvrir aux salles

- **Authentication → URL Configuration** : mettre l'adresse Vercel (ex. `https://le-socle.vercel.app`) dans *Site URL* et dans *Redirect URLs*. Sans ça, les liens d'e-mail (confirmation, mot de passe oublié) pointent vers localhost.
- **Authentication → Emails → SMTP** : brancher un vrai expéditeur (Resend, Brevo…). L'envoi par défaut de Supabase est limité à quelques e-mails par heure.
- **Authentication → Providers → Email** : laisser « Confirm email » activé. Les comptes créés par code sont actifs sans e-mail, grâce à la fonction `signup`.
- **Authentication → Sign In / Providers** : « Allow new users to sign up » peut être coupé, l'inscription par code continue de marcher.

## Deux espaces, une seule connexion

- **Athlète** : chacun crée son compte et rejoint sa salle avec le code de la salle (ou le lien d'inscription).
- **Espace salle** (owner et coachs) : sur invitation uniquement. Seul l'administrateur Drill's & Skills (table `platform_admins`) crée les salles et envoie les invitations owner et coach depuis l'onglet **Équipe**. L'owner crée les fiches de ses coachs et demande leur accès.

Ouvrir une nouvelle salle : se connecter en espace salle avec le compte admin → « Créer une salle » → onglet Équipe → inviter l'owner (accès Owner) avec son e-mail → lui envoyer le lien copié.

## Base de données

Le schéma, les fonctions et les règles d'accès (RLS) sont dans `supabase/migrations/`. Les règles sont appliquées par la base elle-même : un coach ne peut pas lire les finances, la fréquentation, les observations ni les essais des autres, même en contournant l'interface.

## Réservations (étape 1)

- L'owner partage le lien d'inscription de sa salle (onglet **Adhérents**). L'adhérent crée son compte et réserve ses cours depuis son téléphone : places restantes, liste d'attente, annulation.
- Quand une place se libère, le premier de la liste d'attente monte automatiquement.
- L'owner règle l'ouverture des réservations (jours à l'avance) et le délai d'annulation sans pénalité ; une annulation plus tardive est comptée comme « annulé tard ».
- Dans **Aujourd'hui**, chaque cours affiche les inscrits en direct ; l'owner ou le coach fait l'appel (présent / absent, ou venu sans réserver). La fréquentation et la dernière venue de l'adhérent se mettent à jour toutes seules.
- Un adhérent ne voit que le planning, les places et ses propres réservations : jamais les autres adhérents, l'équipe ni les chiffres.

## Paiement en ligne (Stripe Connect)

- Chaque salle relie son propre compte Stripe (onglet **Formules → Activer le paiement en ligne**) ; les paiements arrivent directement chez elle.
- L'athlète paie par carte dans la Boutique : abonnement prélevé automatiquement (mois / trimestre / an) ou paiement unique (carnets). « Gérer mon paiement » ouvre l'espace client Stripe (carte, factures, résiliation en fin de période).
- Fonctions serveur : `supabase/functions/stripe-api` (inscription des salles, paiement, espace client, résiliation) et `supabase/functions/stripe-webhook` (active, renouvelle, suspend, termine les formules).
- La clé Stripe et le secret du webhook sont rangés dans le coffre chiffré Supabase (`vault`), lisibles uniquement par le serveur. En production, préférer les secrets Edge Functions `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET` (prioritaires sur le coffre).
- Commission de la plateforme : secret Edge Functions `PLATFORM_FEE_PERCENT` (0 par défaut).

## À savoir pour faire évoluer la base

- La table `boxes` est lue colonne par colonne (les notes privées de l'admin, `admin_notes`, ne sont jamais exposées). **Toute nouvelle colonne de `boxes` doit être ajoutée au `grant select (…)`** (voir `20261114225000_infos_salle.sql`).
- Seul l'admin plateforme peut changer le statut d'une salle ; seules les fonctions serveur peuvent changer les réglages Stripe.
- Les logos sont stockés dans le bucket public `box-logos`, dans un dossier par salle (écriture réservée à l'owner).

## Feuille de route

- Version pilote : Aujourd'hui, Planning, Séances d'essai, Événements, Équipe, Ressources.
- Étape 1 (fait) : réservations des adhérents, liste d'attente, appel en direct.
- Étape 2 (fait) : formules, boutique, paiement par carte avec prélèvement automatique.
- Étape 3 : aide à la migration depuis Deciplus, abonnement Le Socle pour les salles.
- Ensuite : suivi des nouveaux adhérents (60 jours), simulateur LTV, réunion d'équipe, document d'onboarding coach en PDF, rappels par e-mail, abonnement Stripe.

## Import du planning (Excel, CSV)

Onglet **Planning** (owner) : déposer l'export du logiciel de réservation. Une ligne par réservation ou une ligne par séance, les colonnes sont reconnues automatiquement et modifiables. Un aperçu s'affiche avant d'enregistrer : créneaux à créer, chiffres remplacés. Lecture dans le navigateur (`src/lib/importSheet.js`) : la liste des réservations ne part pas en base. Sont enregistrés : les totaux par cours, les séances d'essai repérées (« essai », « découverte » ; prénom et initiale du prospect, coach, résultat à vérifier) et la dernière venue des adhérents déjà en fiche. Redéposer le même fichier remplace, sans doubler. Correspondances des noms de cours mémorisées dans `boxes.settings.import_noms`.

## Suite donnée au taux de transformation

**Séances d'essai** (owner) : pour chaque coach, au choix de l'owner, « Donner une prime » (`coach_bonuses`, lisible par l'owner seul) ou « Continuer la formation » (évaluer un cours avec la fiche du Note Book Coach et le respect de la Charte : 15 points, `FICHE` dans `src/lib/method.js`, ou le prévoir : rappel « Évaluer un cours de … »). Sous 10 essais terminés (`SOLID`), le taux est grisé et présenté comme une tendance.

## Tableau de bord d'une salle

Onglet owner **Tableau de bord** : chiffres du moment, puis avant / après (`box_impact`). C'est la page qui s'ouvre quand l'admin clique sur une salle dans la console. La date de départ (`boxes.support_start`) se règle dans la console, « Gérer ». Avant = 90 jours précédents ; après = depuis le début, 90 derniers jours au plus. Transformation, essais par mois, rétention, cours évalués (premier et dernier), puis coach par coach.
- **Rétention** (`box_retention`) : personnes venues un mois et revenues le suivant, calculée dans le navigateur à l'import d'un fichier nominatif couvrant deux mois complets. Seuls les totaux partent en base.
- **Source des essais** (`trials.source`, `brought_by`) : « Comment tu nous as connus ? », et le coach qui a fait venir la personne.
- Démo : `private.demo_impact`.

## Bilan PDF

Bouton « Bilan en PDF » dans l'avant / après (`src/lib/bilan.js`, jsPDF chargé à la demande). Mêmes calculs que l'écran (`src/lib/impact.js`). Détail par coach en option, désactivé par défaut. Salle de démo : mention « Données de démonstration ».

## Suivi des 60 premiers jours

Table `onboarding`. Démarre par trigger quand un essai passe en « Inscrit » (`trials_onboarding`, coach de l'essai) ou à la première formule d'un nouvel adhérent (`subscriptions_z_onboarding`). Étapes `ONB_STEPS`, rappels dans « Aujourd'hui » du coach et de l'owner, message à copier (`ONB_MSG`) : aucun envoi automatique. Étape déjà dépassée de plus de 7 jours au démarrage = `passe`, sans rappel. Effacé après 180 jours.

## Formation des coachs, côté owner

`academy_progress` → `link_box_progress` (Academy) : avancée par mois, mises en pratique, dernière leçon. Ni e-mail, ni code, ni contenu des rendus.

## Espace personnalisé

Logo (`logo_url`) et deux couleurs par salle (`boxes.brand_color`, `brand_side`), réglables par l'admin (« Nouvelle salle », « Gérer ») et par l'owner (Infos de la salle). `src/lib/brand.js` en déduit des teintes lisibles, en clair comme en sombre ; vide = couleurs Drill's & Skills. La page ouverte par le lien d'invitation prend aussi l'identité de la salle (`invitation_brand`, avec le jeton du lien). La console et les écrans communs gardent la charte.

## Console : transformation et évaluation

`admin_box_quality` : par salle, taux de transformation sur 90 jours et part de points efficaces dans la dernière évaluation de chaque coach.

## Inscription par code, sans e-mail

Prénom, nom, e-mail, mot de passe et un seul champ code : code de la salle (`join_code`, adhérent, si le module réservations est ouvert) ou code owner / coach, **le même que dans l'Academy**. Compte actif tout de suite. Fonction serveur `signup` (contrôle JWT coupé, accès public) → `code_info`, `claim_code`. Un code owner / coach = une personne (`used_codes`), avec la même adresse que dans l'Academy. 20 codes ratés par heure et par connexion, 300 au total. Les liens d'invitation déjà envoyés marchent toujours (`claim_invitation`).
**L'adresse n'est pas vérifiée** : ne jamais ouvrir un droit sur la seule foi d'un e-mail. Mot de passe oublié : l'admin crée un lien dans la console.

## Salles jumelles

Une salle créée dans la console l'est aussi dans l'Academy (`admin_sync_academy` → `link_upsert_box`), et inversement (`sync_box` → `academy_upsert_box`) : nom, ville, une fiche coach = un code relié. Une salle du même nom pas encore reliée est rattachée, jamais doublée. Relancer ne crée pas de doublon. Le lien est gardé par l'Academy (`boxes.socle_box_id`). Une suppression n'est pas recopiée. Logo et couleurs restent ici.

## Lien avec l'Academy

`academy_coaches` et `academy_coach_stats` (migration `lien_academy`) donnent à l'Academy le taux de transformation (90 jours) et la dernière évaluation d'un coach, affichés sur son accueil de formation. Protégées par une clé : seule son empreinte est en base (`private.academy_link`). Le coach est relié à sa fiche par l'admin, dans l'Academy.

## Noms des prospects (RGPD)

L'import n'enregistre que le prénom et l'initiale. Chaque nuit, `private.erase_old_prospects()` (pg_cron, tâche `effacement-prospects`) efface le nom des essais non transformés de plus d'un an, y compris dans le journal ; la date, le coach et le résultat restent. Les fiches adhérents ne sont pas concernées.

## Contacter le support

Bouton WhatsApp dans le menu des owners et des coachs (pas des adhérents), message prérempli avec le nom et la salle. Numéro saisi dans la console admin (table `support_contact`) ; vide = bouton masqué.

## Module réservations (par salle)
`boxes.booking_module` : inscription des adhérents par code salle, réservation, formules en boutique, paiement en ligne.
- Désactivé par défaut pour toute nouvelle salle (Le Socle se pose à côté du logiciel de réservation de la salle).
- Seul le super admin l'active ou le coupe (console : colonne « Module réservations » ou fiche « Gérer »). Une salle de démo l'a toujours.
- Coupé : pas d'onglets Formules / Paiement en ligne côté owner, pas d'espace réservation côté adhérent. En base, inscription adhérent, réservation et achat sont refusés (triggers `require_booking_module`), sauf pour l'équipe de la salle. Rien n'est supprimé.

## Rentabilité (compte de résultat)
`box_private.settings.finance` : produits et charges rattachés aux comptes du PCG (706/707/708, 606…651, 635), personnel (641/645, coachs indépendants en 611), investissements amortis (681), emprunts (intérêts 661, capital en trésorerie), régime IS (15 % jusqu'à 42 500 € puis 25 %) ou IR.
Affichage en soldes intermédiaires de gestion (marge commerciale, CA, VA, EBE, résultat d'exploitation, RCAI, résultat net), CAF, trésorerie dégagée, TVA, point mort. Export CSV pour l'expert-comptable. Les anciennes lignes (`category`) sont converties à l'affichage. Démo : `private.demo_finance_json()`.
