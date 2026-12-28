// La méthode Drill's & Skills : critères, modèles d'événements, étapes de suivi.

// Fiche d'évaluation du Note Book Coach 2.0 (6 critères, 14 points, 2 niveaux), plus le respect de la Charte de la box.
// Enregistrée dans observations.scores : { ens1: 2, ens2: 1, … } avec 1 = À perfectionner, 2 = Efficace.
export const FICHE = [
  { n: 'Enseignement', items: [
    { k: 'ens1', n: 'Informations correctes/exhaustives', d: ['Démonstration'] },
    { k: 'ens2', n: 'Organisé/Succinct/Clair', d: ['Progression'] },
  ] },
  { n: 'Observation', d: ['Temps suffisant pour observer les répétitions', 'Reconnaissance des bons mouvements'], items: [
    { k: 'obs1', n: 'Statique' },
    { k: 'obs2', n: 'Dynamique' },
  ] },
  { n: 'Correction', items: [
    { k: 'cor1', n: 'Statique', d: ['Temps suffisant pour observer les répétitions', 'Astuces efficaces'] },
    { k: 'cor2', n: 'Dynamique', d: ['Temps suffisant pour observer les répétitions', 'Astuces efficaces'] },
    { k: 'cor3', n: 'Priorisation/Communication', d: ['Triage', 'Suivi/Astuces durables', 'Intransigeance'] },
  ] },
  { n: 'Gestion du groupe', items: [
    { k: 'grp1', n: 'Rythme/Autorité', d: ['Gestion du temps', 'Attention portée à chacun'] },
    { k: 'grp2', n: 'Organisation', d: ['Agencement', 'Sécurité'] },
  ] },
  { n: 'Présence & attitude', items: [
    { k: 'pre1', n: 'Engagement/Relations' },
    { k: 'pre2', n: 'Empathie/Respect' },
  ] },
  { n: 'Mise en œuvre', d: ['Optimise l’observation', 'Développe la virtuosité'], items: [
    { k: 'mev1', n: 'Entraînement par palier' },
    { k: 'mev2', n: 'Adaptation appropriée' },
    { k: 'mev3', n: 'Échauffement/récupération appropriés' },
  ] },
  { n: 'Respect de la Charte', items: [
    { k: 'cha1', n: 'Le cours suit le standard de la box' },
  ] },
]
export const POINTS = FICHE.flatMap((c) => c.items.map((i) => ({ ...i, crit: c.n })))
export const LVL = { 1: 'À perfectionner', 2: 'Efficace' }
/** Nombre de points « Efficace » d'une évaluation, et couleur associée. null si la fiche est vide. */
export function ficheScore(o) {
  const v = POINTS.map((p) => (o && o.scores ? o.scores[p.k] : 0)).filter(Boolean)
  if (!v.length) return null
  const ok = v.filter((x) => x === 2).length, r = ok / v.length
  return { ok, n: v.length, txt: ok + ' / ' + v.length, cls: r >= 0.8 ? 'good' : r >= 0.5 ? 'warn' : 'bad' }
}

// « Comment tu nous as connus ? »
export const SOURCES = { bouche: 'Bouche-à-oreille', google: 'Google', instagram: 'Instagram', passage: 'Passé devant', evenement: 'Événement', coach: 'Invité par un coach', autre: 'Autre' }
/** Essais terminés à partir desquels un taux par coach est solide. En dessous, c'est une tendance, pas un verdict. */
export const SOLID = 10

export const PALETTE = [
  ['#3F5A3A', '#FFFFFF'], ['#F2E64A', '#2B2A10'], ['#5B4C45', '#FFFFFF'], ['#7A3B22', '#FFFFFF'],
  ['#7A1F1C', '#FFFFFF'], ['#C9612E', '#FFFFFF'], ['#2F5E6B', '#FFFFFF'], ['#BDB8B0', '#2B2B2B'],
]
export const DEFAULT_TYPES = ['CrossFit', 'Hyrox', 'Condi', 'Haltéro', 'Gym']

export const ONB_STEPS = [
  ['j1', 0, 'Accueil du jour 1', 'Présenter les coachs et 2-3 membres, expliquer le planning'],
  ['s1', 7, 'Message de la 1re semaine', '« Comment tu te sens après ta 1re semaine ? »'],
  ['s2', 14, 'Point habitude', 'Moins de 2 séances par semaine ? On relance'],
  ['j30', 30, 'Bilan du 30e jour', 'Objectifs, premiers progrès, prochain cap'],
  ['j60', 60, 'Ancrage du 60e jour', "L'intégrer à un événement ou un défi"],
]

// Message prêt à copier pour chaque étape, à la place d'un envoi automatique
export const ONB_MSG = {
  j1: 'Salut {prenom} ! Bienvenue à {salle}. Pour ta première séance, arrive 10 minutes avant : je te présente l’équipe et je t’explique le planning.',
  s1: 'Salut {prenom} ! Ta première semaine à {salle} est passée. Comment tu te sens ? Des courbatures, des questions ?',
  s2: 'Salut {prenom} ! Deux semaines déjà. Tu arrives à venir deux fois par semaine ? Si les horaires coincent, dis-moi et on trouve un créneau.',
  j30: 'Salut {prenom} ! Ça fait un mois. On prend 5 minutes après ta prochaine séance pour parler de tes premiers progrès et de ton prochain objectif ?',
  j60: 'Salut {prenom} ! Deux mois à {salle}, bravo. J’aimerais te voir au prochain événement de la salle : tu serais partant ?',
}

// role : owner = l'owner, hc = head coach, coach = coachs en rotation, all = toute l'équipe
export const EVT_TYPES = {
  porte: { n: 'Porte ouverte', tasks: [
    [-21, 'owner', "Fixer la date et le format (WOD découverte, cours d'essai)"],
    [-18, 'coach', "Créer le visuel et l'annonce"],
    [-14, 'owner', "Demander à chaque adhérent d'inviter un proche ou un collègue"],
    [-10, 'owner', 'Contacter les commerces et entreprises voisines'],
    [-7, 'coach', 'Relancer sur les réseaux et par message aux adhérents'],
    [-3, 'hc', "Planning des coachs du jour et rappel de la séance d'essai en 3 phases"],
    [0, 'all', 'Accueil en 3 phases et noter chaque contact'],
    [1, 'owner', 'Relancer tous les contacts de la journée'],
    [3, 'owner', "Envoyer l'offre spéciale aux invités"],
    [7, 'owner', 'Bilan : essais générés et inscriptions'],
  ] },
  compet: { n: 'Compétition interne', tasks: [
    [-45, 'owner', 'Fixer la date, le format et les catégories'],
    [-40, 'owner', 'Trouver des partenaires locaux et des lots'],
    [-35, 'coach', 'Annoncer et ouvrir les inscriptions'],
    [-30, 'owner', "Commander le merch de l'événement"],
    [-21, 'hc', 'Écrire les WODs et les standards'],
    [-14, 'coach', 'Recruter les juges et les bénévoles'],
    [-10, 'coach', 'Relancer les inscriptions, teaser sur les réseaux'],
    [-7, 'hc', 'Plan du floor, heats et matériel'],
    [-3, 'hc', 'Briefer les juges'],
    [-1, 'all', 'Installer la salle'],
    [0, 'all', 'Accueillir les invités et noter les contacts'],
    [2, 'coach', 'Publier les résultats et les photos, remercier les partenaires'],
    [3, 'owner', 'Relancer les invités venus voir : proposer un essai'],
    [7, 'owner', 'Bilan : participants, CA, essais générés'],
  ] },
  semi: { n: 'Séminaire / atelier', tasks: [
    [-30, 'owner', "Choisir le thème, l'intervenant et le prix"],
    [-25, 'coach', 'Ouvrir les inscriptions'],
    [-21, 'coach', 'Visuel et publication'],
    [-14, 'coach', 'Relancer les adhérents'],
    [-7, 'hc', 'Préparer le contenu et le déroulé minuté'],
    [-2, 'coach', 'Préparer le matériel'],
    [0, 'all', "Animer l'atelier"],
    [1, 'coach', 'Envoyer un questionnaire de satisfaction'],
    [3, 'owner', 'Proposer la suite : programmation spécifique ou personal training'],
    [7, 'owner', 'Bilan : participants, CA, ventes de suivi'],
  ] },
  autre: { n: 'Autre projet', tasks: [
    [-14, 'owner', "Définir l'objectif et le responsable"],
    [-7, 'owner', "Point d'avancement"],
    [0, 'owner', 'Jour J'],
    [7, 'owner', 'Bilan'],
  ] },
}

export function assignRole(role, i, coaches) {
  const hc = coaches.find((c) => c.role_label === 'Head coach')
  const others = coaches.filter((c) => c !== hc && c.role_label !== 'Stagiaire')
  if (role === 'owner') return 'owner'
  if (role === 'hc') return hc ? hc.id : 'owner'
  if (role === 'all') return 'equipe'
  return others.length ? others[i % others.length].id : hc ? hc.id : 'owner'
}

export function whoName(w, coaches) {
  if (w === 'owner') return 'Owner'
  if (w === 'equipe') return "Toute l'équipe"
  const c = coaches.find((x) => x.id === w)
  return c ? c.name : '—'
}
