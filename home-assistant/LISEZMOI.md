# Page « Courses » dans Home Assistant (facultatif)

L'écran Caddie suffit pour faire ses courses : produits en vignettes, plats, sélection, panier du Drive. Ces fichiers
sont des exemples à adapter, en deux niveaux.

**Le résumé (conseillé)** : `capteur.yaml` et `page-courses.yaml` ajoutent une page « Courses » qui dit ce qu'il y a
à racheter et combien vaut le panier, avec un bouton vers l'écran Caddie. Avec `automatisations/intervention.yaml`,
le téléphone prévient quand le site attend quelque chose de vous (captcha, reconnexion).

**Les listes à cocher (ancienne page, facultatif)** : tout le reste. « À racheter », « Promos », « Besoin de… ? »,
« Recettes » et « Dans le panier » en listes de Home Assistant, avec les scripts qui envoient la liste de courses de
Home Assistant au panier et la notification de bilan. Utile pour piloter Caddie à la voix ou depuis ses propres
automatisations ; l'écran Caddie n'en a pas besoin. Identifiants à adapter : votre liste de courses, votre téléphone.

## Ce que ça crée

| Fichier | Rôle |
|---|---|
| `capteur.yaml` | `sensor.leclerc_courses`, qui reçoit l'état de l'add-on par un webhook |
| `rest_command.yaml` | les trois commandes par lesquelles HA appelle l'add-on |
| `automatisations/listes-leclerc.yaml` | recopie l'état reçu dans les quatre listes à cocher |
| `automatisations/article-coche.yaml` | un article coché passe dans la liste de courses |
| `automatisations/recette-cochee.yaml` | un plat coché met ses ingrédients dans la liste de courses (il reste coché jusqu'à « Remplir le panier ») |
| `automatisations/dans-le-panier.yaml` | tient la liste « Dans le panier » ; cocher une ligne retire le produit du panier du Drive |
| `automatisations/panier-rempli.yaml` | coche dans la liste ce qui est au panier et envoie le bilan sur le téléphone |
| `automatisations/intervention.yaml` | prévient sur le téléphone quand le site attend quelque chose de vous (captcha, reconnexion) |
| `scripts/*.yaml` | Remplir le panier, Actualiser, Reset (vider liste et panier), Ajouter une recette |
| `page-courses.yaml` | la vue du tableau de bord : le résumé et le bouton vers l'écran Caddie |
| `page-courses-listes.yaml` | l'ancienne vue, avec les listes à cocher |

## Installation, dans l'ordre

1. **Les listes.** Paramètres > Appareils et services > Ajouter une intégration > « Liste de tâches locale », quatre
   fois, avec les noms `Leclerc à racheter`, `Leclerc promos`, `Leclerc besoins`, `Leclerc recettes` (ils donnent les
   entités `todo.leclerc_a_racheter`, `todo.leclerc_promos`, `todo.leclerc_besoins`, `todo.leclerc_recettes`).
   Il faut aussi une liste de courses : les exemples utilisent `todo.liste_dachats` (intégration « Liste de courses ») ;
   remplacer partout par l'identifiant de la vôtre.
2. **Le webhook.** Choisir un identifiant long et imprévisible, l'écrire dans `secrets.yaml`
   (`leclerc_courses_webhook: …`) et dans le réglage `webhook_id` de l'add-on, puis redémarrer l'add-on.
3. **Le capteur.** Ajouter `capteur.yaml` à la section `template:` et recharger les entités de modèle.
4. **Les commandes.** Ajouter `rest_command.yaml` à la section `rest_command:` en remplaçant `NOM-D-HOTE` par le nom
   d'hôte de l'add-on (affiché sur sa page), puis recharger.
5. **Les scripts, puis les automatisations.** Créer chacun en mode YAML. Remplacer `notify.mobile_app_mon_telephone`
   par le service de notification de votre téléphone et, dans `intervention.yaml`, `ADRESSE-DE-LA-STACK` par
   l'adresse de la machine qui porte la stack mcp-leclerc-drive. Garder les alias des scripts : les automatisations et la page
   les appellent par l'identifiant qui en découle (`script.courses_remplir_le_panier_leclerc`, etc.).
6. **La page.** Ajouter `page-courses.yaml` aux vues d'un tableau de bord.
7. Appuyer sur « Actualiser » : les listes se remplissent en une quinzaine de secondes.

## Comment ça s'utilise

- Cocher un article dans « Besoin de… ? », « À racheter » ou « Promos » l'ajoute à la liste de courses ;
  « Remplir le panier » envoie la liste dans le panier du Drive.
- Cocher un plat dans « Recettes » met ses ingrédients dans la liste de courses ; le plat reste coché. Rien ne part
  au panier avant « Remplir le panier », qui décoche ensuite les plats. Les produits de la réserve arrivent dans la
  liste déjà cochés et ne sont pas envoyés : décocher ce qui manque.
- Écrire « 2x » devant un article pour en demander deux.
- « Reset » vide la liste de courses et tout le panier du Drive.
