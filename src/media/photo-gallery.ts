import type { EventTheme, PhotoCuratedEntry } from './photo-bank.js';

/** Photo Pexels (licence Pexels, usage libre) a l'URL directe stable, largeur 1200. */
function pexels(id: number, caption: string): PhotoCuratedEntry {
  return {
    url: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`,
    credit: `Pexels ${id}`,
    caption,
  };
}

/**
 * Photos supplementaires par theme, utilisables en couverture comme en post : la banque d'origine
 * n'avait qu'une photo d'ouverture et une de bilan par theme, d'ou des posts identiques a la suite.
 * Chaque URL a ete verifiee (200, image de plus de 20 Ko) le 2026-12-09.
 */
export const THEME_GALLERY: Record<EventTheme, PhotoCuratedEntry[]> = {
  waste_collection: [
    pexels(39037911, 'Deux bénévoles ramassent les déchets dans le parc'),
    pexels(36713507, 'Toute l’équipe avec les sacs poubelle, le parc retrouve sa propreté'),
    pexels(9324302, 'Pince de ramassage et sac à la main, on ne laisse rien traîner'),
    pexels(9543735, 'Les plastiques collectés au sol partent au tri'),
    pexels(39038091, 'Un petit groupe motivé quadrille les allées du parc'),
    pexels(13453108, 'Duo de choc pour la journée de nettoyage'),
    pexels(36713464, 'Des sourires et des sacs bien remplis sous le soleil'),
    pexels(5029859, 'Ramassage collectif dans l’herbe en fin de journée'),
    pexels(11410847, 'Gants, sacs et bonne humeur malgré la grisaille'),
  ],
  solidarity_food: [
    pexels(6995298, 'Distribution des repas préparés par l’équipe'),
    pexels(29321559, 'Soupe bien chaude servie à la louche'),
    pexels(6646923, 'Repas et boissons distribués à celles et ceux qui en ont besoin'),
    pexels(40450343, 'L’équipe organise la distribution alimentaire'),
    pexels(6646878, 'Colis de nourriture remis de la main à la main'),
    pexels(20859655, 'Grande marmite et cuisine collective pour la soupe solidaire'),
    pexels(6590933, 'Colis alimentaires garnis de légumes frais et de conserves'),
    pexels(6646855, 'Préparation des denrées à côté de la camionnette'),
  ],
  urban_gardening: [
    pexels(39778110, 'Brouettes et outils, le jardin partagé prend forme'),
    pexels(5487075, 'Plantation de jeunes arbres en équipe'),
    pexels(8543576, 'Un bénévole s’apprête à mettre en terre un jeune plant'),
    pexels(5030010, 'Les mains dans la terre pour planter ensemble'),
    pexels(5029853, 'Jeunes pousses prêtes à rejoindre leurs bacs'),
    pexels(28662967, 'Plantation d’arbres sous un grand soleil'),
    pexels(16520685, 'Paillage au pied des arbres du verger'),
  ],
  animal_shelter: [
    pexels(9810416, 'Promenade avec les chiens du refuge, impatients de jouer'),
    pexels(16465626, 'Repas des chats du refuge'),
    pexels(35231854, 'Gamelles pour toute la meute du refuge'),
    pexels(17053008, 'Un moment de douceur avec un pensionnaire du refuge'),
    pexels(7474466, 'Câlins et sourires avec un chien en attente d’adoption'),
    pexels(6568492, 'Deux bénévoles et leur nouveau compagnon à quatre pattes'),
    pexels(7469219, 'Petit contrôle vétérinaire avant l’adoption'),
  ],
  bike_repair: [
    pexels(35305055, 'Atelier vélo : on répare ensemble'),
    pexels(36286647, 'Réglage de roue à l’atelier'),
    pexels(28100853, 'Démontage de roue et vérification des rayons'),
    pexels(33506466, 'On apprend à remettre une roue en état'),
    pexels(13122870, 'Graissage et réglage de la chaîne'),
    pexels(11526454, 'Redressage de jante au milieu des outils'),
    pexels(13064137, 'Changement de pneu à l’atelier solidaire'),
    pexels(10505926, 'Réparation de chaîne en plein air'),
    pexels(10505930, 'Les jeunes réparent leur vélo ensemble'),
  ],
  clothing_donation: [
    pexels(6995106, 'Toute l’équipe autour des bacs de vêtements triés'),
    pexels(6994869, 'Tri des vêtements donnés au local'),
    pexels(6994833, 'Pliage et rangement des dons'),
    pexels(6994963, 'Tri des dons de vêtements et de denrées'),
    pexels(6995109, 'Le local se remplit de vêtements prêts à repartir'),
    pexels(6994855, 'Tri en binôme des vêtements chauds'),
    pexels(6994870, 'Bonne ambiance au centre de dons'),
    pexels(6994831, 'Sourires et piles de vêtements bien rangées'),
    pexels(6995047, 'Mise en sacs des vêtements pour la distribution'),
  ],
  homework_support: [
    pexels(6986442, 'Aide aux devoirs sur l’ordinateur'),
    pexels(35745620, 'Séance de travail à deux sur les exercices'),
    pexels(35745339, 'Accompagnement pas à pas pour les devoirs'),
    pexels(7692564, 'Explications en petit comité'),
  ],
};
