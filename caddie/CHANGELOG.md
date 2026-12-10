# Journal

## 0.11.3

- **Caddie sans Superviseur** (Home Assistant Container ou Core) : une image toute prête, `ghcr.io/optyvi/caddie`,
  et un `docker-compose.yml` d'exemple à la racine du dépôt. Mise à jour par `docker compose pull`. Mode d'emploi
  dans le README, « Sans Superviseur ».
- En simple conteneur, le capteur « Menu de ce soir » (`sensor.caddie_menu`) s'écrit par l'adresse de Home
  Assistant et un jeton : variables `HA_URL` et `HA_TOKEN`. Rien ne change pour l'add-on.

## 0.11.2

- **Après une reconnexion au compte E.Leclerc, Caddie repart tout seul** dans les deux minutes, comme après une
  vérification : plus besoin de toucher « Actualiser ». Il demande au navigateur, sans rien demander au Drive, si
  le compte est de nouveau connecté (il faut la version du connecteur qui le dit, sinon rien ne change).
- La carte « Le compte E.Leclerc est déconnecté » conseille de cocher « Rester connecté » en se reconnectant.

## 0.11.1

- **Ajouter aux réserves** : les produits de tes achats sont proposés en premier, le texte « tel quel » ensuite
  (pour ce qui vient d'ailleurs : boucher, marché, restes). Un produit touché dans tes achats garde son libellé du
  Drive : tes recettes le reconnaissent exactement et la sélection sait que tu l'as déjà.
- On choisit la **quantité** avant d'ajouter (six paquets de côtes d'un coup), au lieu de passer par la fiche.

## 0.11.0

- **Une rubrique « Produits »** réunit À racheter, Promos et Besoins : la barre ne compte plus que quatre rubriques
  (Menus, Réserves, Recettes, Produits) et tient entière sur un téléphone. Les trois listes se choisissent juste
  sous le champ de recherche, chacune avec son nombre de produits.
- **« Mangé hier »** : le lendemain d'un plat noté au menu, l'onglet Réserves propose de retirer ce qu'il a
  consommé. On décoche ce qu'il reste, « Retirer » fait le reste ; ce qui est au placard n'est pas coché d'office.
  Les réserves restent ainsi à jour sans passer chaque ligne en « Fini ».
- **« Noter au menu » depuis « Que cuisiner ? »** ne met plus dans la sélection que ce qui manque : pour le reste,
  le repas compte sur tes réserves. La fiche du plat, dans Menus, rappelle ce qu'il y prend.
- **« Proposer des dîners » regarde tes réserves** : d'abord les plats qui finissent ce qui presse, puis ceux dont
  tu as déjà au moins la moitié des ingrédients à acheter, enfin le tour habituel. Ce qu'un dîner prend aux
  réserves n'est pas compté une deuxième fois pour le suivant.
- Dans les réserves, « pour Hamburger » signale un produit sur lequel un repas noté compte déjà.
- Un produit rangé depuis une commande est daté du jour de la commande, pas du jour où on la range.

## 0.10.2

- Caddie s'ouvre maintenant sur **Menus**, la première rubrique, au lieu de « À racheter ». La carte « Comment ça
  marche » s'y affiche aussi, tant qu'on n'a pas touché « Compris ».

## 0.10.1

- Les rubriques changent d'ordre : **Menus, Réserves, Recettes**, puis **À racheter, Promos, Besoins**.

## 0.10.0

- **Réserves** : un nouvel onglet pour noter ce qu'il y a au frigo, au congélateur et dans les placards, avec la
  date à ne pas dépasser si on veut. On ajoute un produit de ses achats ou un texte libre (« restes de poulet ») ;
  ce qui presse remonte en tête, sous « À finir vite ». « Fini » retire un produit, et un appui malheureux s'annule.
- **Ranger sa commande** : après une commande, une carte propose de ranger ses produits d'un coup. Caddie propose
  une place pour chacun d'après son rayon (les surgelés au congélateur, le frais au frigo, l'épicerie au placard) ;
  on décoche, on corrige, on valide. Les boissons, l'entretien et les produits pour bébé ne sont pas cochés d'office.
- **« Que cuisiner ? »** : les recettes du carnet qui utilisent ce qu'on a, d'abord celles qui finissent ce qui
  presse, puis celles où il manque le moins. Pour chacune : ce qu'on a, ce qui manque, « Noter au menu » et un
  bouton pour mettre les manquants dans la sélection.
- **Des idées sur Marmiton** : on touche ce qu'on veut utiliser, Caddie cherche des recettes avec ces ingrédients
  (sans IA : il lit la liste de résultats que le site publie). Une idée qui plaît se recopie dans le carnet par
  « Ajouter à mes recettes », comme une recette lue depuis un lien.
- **Dans la sélection**, l'ingrédient d'un plat qui est déjà dans les réserves est signalé (« Tu en as déjà au
  frigo »), avec « Retirer ».
- Le titre d'une recette lue sur Marmiton ne garde plus la formule « : la meilleure recette ».
- Au téléphone, la barre des rubriques se resserre et glisse toute seule jusqu'à la rubrique ouverte.

## 0.9.4

- **« On ne l'a pas mangé »** : quand on a finalement mangé autre chose, un appui sur le plat propose ce bouton
  (« On ne le mangera pas ce jour-là » pour un plat à venir). Le plat quitte sa case et rejoint une ligne « Pas encore mangés, à replacer », au-dessus
  du tableau ; une coche verte rappelle que ses ingrédients sont déjà achetés. Un appui le remet au repas de son
  choix, et « Proposer des dîners » le replace d'office en premier, avant toute nouvelle proposition.

## 0.9.3

- Des produits apparaissaient sous le nom « Produit 123456 », à 0 €, dans les recettes et dans les courbes de
  prix. Ce sont des produits tout juste mis au panier qui ne sont pas encore des « produits habituels » : le site
  les liste alors sans nom ni prix. Caddie ignore désormais ces lignes, garde le vrai nom du produit, n'enregistre
  plus de prix à 0 €, et efface au démarrage ceux qui l'ont été.

## 0.9.2

- **Payer depuis le téléphone** : dans le panier, le bouton ouvre maintenant l'application E.Leclerc Drive, sur
  Android comme sur iPhone, au lieu d'une adresse du site qui n'existait pas. Un lien « Ouvrir le site du Drive »
  reste dessous si l'application ne s'ouvre pas. Le bouton est en haut du panier, avant la liste des produits.

## 0.9.1

- **« À proposer pour les dîners »** : une case sur chaque recette. Décochée (un brunch, le repas des enfants),
  « Proposer des dîners » laisse ce plat de côté. On peut aussi l'écarter d'un appui depuis un plat du menu :
  « Ne plus le proposer aux dîners ».
- **« À compléter »** : en tête des recettes, une carte annonce les ingrédients qui n'ont pas encore de produit, ceux
  qu'il faut aujourd'hui ajouter soi-même sur le Drive. L'écran les montre tous, recette par recette, avec les
  produits déjà achetés qui portent leur nom : on touche celui qui convient, on en cherche un autre, ou on range
  l'ingrédient dans la réserve.

## 0.9.0

- **Proposer des dîners** : au-dessus du tableau des menus, un bouton remplit les dîners encore vides de la semaine avec
  tes recettes, en commençant par celles que vous n'avez pas mangées depuis longtemps. « Proposer autre chose »
  refait la proposition avec d'autres plats, « Annuler » la retire ; chaque plat se change ou se retire comme
  d'habitude. Aucune IA : l'ancienneté trie, le hasard départage.
- **Une sélection plus facile à vérifier** : un produit demandé par plusieurs plats porte la mention « Compté pour
  2 plats : … », et chaque autre plat rappelle qu'il est « déjà compté ailleurs » ; un ingrédient acheté dans la
  semaine est signalé (« Acheté il y a 2 jours : tu en as peut-être encore ») avec un bouton « Retirer ». Ce qu'on
  a retiré reste rappelé en bas, sous « Déjà en réserve, pas envoyé », avec « Ajouter » pour le remettre.
- **Les recettes s'enregistrent toutes seules.** Plus de bouton « Enregistrer » ni de barre « Modifications non
  enregistrées » : chaque changement part un instant après, la barre du bas dit « Enregistré », et « Terminé »
  ramène à la liste. Une recette laissée sans nom et vide disparaît ; commencée, elle est gardée sous « Recette
  sans nom ». Même chose pour les besoins.
- **Le carnet est mieux protégé** : le service refuse un enregistrement qui ferait disparaître plusieurs recettes
  d'un coup, et garde pendant un mois le carnet tel qu'il était avant la première modification de chaque jour.
- **Le menu du jour dans Home Assistant** : l'add-on tient à jour `sensor.caddie_menu` (le dîner de ce soir, et
  en attributs les repas du jour, de demain et de la semaine), pour l'afficher sur un tableau de bord. Rien à
  déclarer dans la configuration.

## 0.8.2

- **Photos manquantes** : un produit connu seulement par d'anciennes commandes n'avait pas de photo tant que le site
  ne l'avait pas remontré. Après chaque relevé automatique, Caddie demande maintenant au Drive un de ces produits
  (ceux des recettes d'abord, puis des besoins et de « À racheter ») : les photos arrivent en quelques jours, sans
  multiplier les pages demandées au site. Un produit que le Drive ne propose plus reste sans photo.
- **Connexion au Drive** : plus de relevé à 21 h par défaut. C'est lui qui recevait le captcha du site, presque
  chaque soir, et tout restait bloqué jusqu'à ce que quelqu'un le résolve. Une installation existante garde son
  réglage `heures_releve` : y retirer `21:00`.
- Quand le site demande une vérification, l'écran le dit simplement (« Le Drive demande une vérification », « Le
  compte E.Leclerc est déconnecté ») et propose un bouton qui ouvre le navigateur de la stack, au lieu de parler de
  « captcha dans le navigateur de la stack ». On peut continuer à préparer sa sélection en attendant.

## 0.8.1

- Dans Recettes, les boutons « + Nouvelle recette » et « Recette depuis un lien » sont en haut de l'onglet, sous
  les rubriques : plus besoin de faire défiler toute la liste des plats pour créer une recette.
- Les recettes sont rangées par ordre alphabétique, dans l'onglet Recettes, dans les propositions de Menus et dans
  la liste envoyée à Home Assistant. Une recette créée ou renommée prend sa place dès qu'elle a un nom.

## 0.8.0

- **Menus de la semaine** : un nouvel onglet « Menus » montre la semaine en tableau, un jour par ligne et un repas
  par colonne (petit-déjeuner, déjeuner, dîner). On touche une case pour y noter un plat, avec son étiquette :
  Principal, Garniture ou Autre. Dès qu'un plat a sa recette au carnet, ses ingrédients rejoignent la sélection
  tout seuls. Rien ne part au Drive pour autant : c'est toujours « Envoyer au Drive » qui décide.
- Un plat qui n'a pas de recette se note quand même (« restes », « restaurant ») : un appui dessus propose
  d'indiquer ses ingrédients, et ils rejoignent la sélection à l'enregistrement de la recette.
- Un petit panier à côté d'un plat : ses ingrédients sont dans la sélection ; une coche : ils sont partis au
  Drive. Un appui sur le plat permet de changer son étiquette, de ne pas le compter dans les courses, de le
  changer de jour, d'ouvrir sa recette ou de le retirer du menu.
- Le même plat noté à plusieurs repas avant les prochaines courses n'est compté qu'une fois dans la sélection
  (des crêpes trois fois dans la semaine : leurs ingrédients une seule fois) ; les quantités se règlent dans la sélection. Un plat
  déjà ajouté depuis l'onglet Recettes puis noté au menu n'est pas doublé non plus.
- **Recette depuis un lien** : dans Recettes, on colle le lien d'une recette (application Moulinex, Marmiton et
  les sites qui décrivent leurs recettes pour les moteurs de recherche). Caddie lit son nom, le nombre de
  personnes et ses ingrédients, sans rien deviner, et propose pour chacun les produits déjà achetés qui portent
  ce nom : il reste à toucher le bon. Le bouton « Lire la recette » fait la même chose dans une recette ouverte.
- Un pense-bête d'une recette peut recevoir son produit après coup : « Choisir un produit ».
- L'onglet Recettes rappelle les jours où un plat est prévu (« Au menu : lun. 23 (dîner) »).
- Quand le Drive refuse tout un envoi (captcha, site fermé), la sélection reste entière, avec ses plats.
- L'écran resté ouvert dans l'appli reprend les menus, la sélection et les prix du moment quand on y revient.
- Pour les intégrateurs : `POST /api/menus` (`{"op": "ajouter", "jour", "moment", "nom", "type"}`, `retirer`,
  `deplacer`, `type`, `courses`), menus gardés dans `menus.json` et rendus par `GET /api/export` ;
  `POST /api/recette/lire` (`{"lien"}`) rend la recette lue sans rien enregistrer. `outils/faux-drive.mjs`
  simule le serveur MCP pour essayer un envoi sans toucher à un vrai panier.

## 0.7.2

- L'écran Caddie est aussi accessible aux comptes Home Assistant non administrateurs (`panel_admin: false`) :
  toute la famille peut faire les courses sans être admin.

## 0.7.1

- `GET /api/export` rend aussi les photos (`visuels.json`) et l'historique des prix (`prix.json`), repris par
  `importer_depuis` : une autre installation, ou une copie d'essai, les a tout de suite.

## 0.7.0

- **La courbe du prix de chaque produit** : une petite courbe à côté du prix sur la vignette (rouge quand il a monté,
  verte quand il a baissé), et dans le zoom la grande courbe avec un rond par achat, le plus bas, le plus haut et la
  tendance (« +0,03 € par mois ; à ce rythme, environ 2,81 € dans un mois »). Elle part de ce qui a été payé à
  chaque achat, puis se prolonge avec le prix en rayon relevé chaque jour (gardé dans `prix.json`).
- Corrigé : le mot « false » s'affichait à côté de l'icône du panier quand le panier du Drive était vide.

## 0.6.0 et 0.6.1

- **Prix en hausse, prix en baisse** : chaque vignette compare le prix du jour à ce que tu as payé la dernière fois
  (« En hausse : +0,30 € », « En baisse : −0,20 € », sous le prix). Le zoom rappelle le prix et la date du dernier achat.
- **Historique des prix** (facultatif) : réglage `victoriametrics_url`. À chaque relevé réussi, Caddie écrit dans
  cette base les prix en rayon de tes produits habituels, et une fois pour toutes ce que tu as payé à chaque
  commande passée, pour suivre l'évolution des prix dans Grafana (séries `leclerc_prix`, `leclerc_prix_promo`,
  `leclerc_prix_dernier_achat`, `leclerc_disponible`, `leclerc_quantite_habituelle`, `leclerc_prix_paye`,
  `leclerc_achat_quantite` ; étiquettes `id`, `produit`, `rayon`).

## 0.5.1

- **Ma sélection** : un produit sorti des « produits habituels » n'est plus un point d'interrogation jusqu'à
  l'envoi. Caddie le demande au Drive dès qu'on ouvre la sélection : s'il y est toujours (parfois sous un nouveau
  nom), la ligne prend son prix et sa photo du jour ; sinon, ou s'il manque en rayon, les produits que le Drive
  propose à la place s'affichent, avec un bouton « Prendre ». « Voir d'autres choix » les montre aussi quand le
  produit est disponible.
- Ingrédient indisponible d'un plat : le bouton « Remplacer » affiche de la même façon les propositions du Drive.
- Une recherche par produit et par jour au plus (`GET /api/propositions?id=…&libelle=…`).

## 0.5.0

- **Tout le magasin** : le bouton « Rayons », à côté de la recherche, ouvre les rayons du Drive (Viandes Poissons,
  Fruits Légumes…), puis leurs familles, puis tous leurs produits en vignettes, rangés par sous-famille avec un
  filtre. Tout produit s'ajoute à la sélection, qu'on l'ait déjà acheté ou non. Un rayon est lu sur le Drive quand
  on l'ouvre, puis gardé pour la journée : le magasin n'est jamais relu en entier. Demande le correctif `0010` de
  la stack mcp-leclerc-drive (outil `browse_aisle`).
- **Zoom sur les photos** : à la souris, survoler une photo affiche la grande version à côté ; au doigt (ou au
  clic), elle s'ouvre dans une fenêtre avec le nom, le prix et le lien « Voir sur le Drive ». Le lien dans le coin
  des photos disparaît : un appui sur la photo n'envoie plus sur le site.
- Pour les intégrateurs : `GET /api/magasin` (les rayons) et `GET /api/magasin?id=…` (les familles d'un rayon ou
  les produits d'une famille).

## 0.4.0

- Nouvel écran **« Faire mes courses »** : les produits en vignettes, avec leur photo, leur prix au kilo, la promotion
  en cours et un bouton Ajouter qui devient un − / +. Quatre onglets : À racheter (rangé par rayon), Promos, Besoins,
  Recettes. Une recherche trouve un produit dans ses achats, ou sur le Drive.
- **Ma sélection** : tout ce qu'on a choisi est rassemblé sur un écran, où l'on ajuste les quantités avant d'envoyer.
  Rien ne part au panier du Drive avant le bouton « Envoyer au Drive ». La sélection est gardée par l'add-on : on peut
  la commencer sur l'ordinateur et la finir sur le téléphone.
- **Panier du Drive** : son contenu avec les photos, une croix pour retirer un produit, un lien pour ouvrir le Drive.
- Thème clair ou sombre : celui de l'appareil par défaut, ou au choix avec le bouton en haut à droite.
- Photos, rayons et liens vers les fiches viennent du Drive : ils demandent le correctif `0009` de la stack
  mcp-leclerc-drive (`details: true` sur `list_usual_products`, `search_product` et `get_cart`). Sans lui, l'écran
  fonctionne avec un emplacement vide à la place des photos, et sans rangement par rayon.
- Pour les intégrateurs : `GET /api/carnet` rend aussi `courses` (produits à racheter, promos, besoins à échéance),
  `selection` et le détail `lignes` de chaque plat ; `PUT /api/selection` ; `POST /api/panier` accepte
  `{"produits": [{"id", "libelle", "qte"}]}` ; `POST /api/panier/retirer` et `POST /api/actualiser` attendent la fin
  et rendent l'état à jour.
- Deux plats qui ont un ingrédient en commun l'ajoutent maintenant deux fois à la sélection (la quantité se corrige
  dans « Ma sélection ») ; avant, il n'était envoyé qu'une fois.

## 0.3.7

- Retirer un produit du panier du Drive sans tout vider : `POST /panier/retirer` avec `{"produits": ["libellé"]}`.
  Sert à la liste « Dans le panier » de la page Courses, où cocher une ligne la retire du panier : voir
  `rest_command.yaml`, `automatisations/dans-le-panier.yaml` et `page-courses.yaml` dans les exemples.
- Exemples Home Assistant : cocher un plat dans « Recettes » ne remplit plus le panier tout seul. Ses ingrédients
  vont dans la liste de courses, le plat reste coché, et c'est « Remplir le panier » qui envoie.

## 0.3.6

- Le contenu du panier est aussi envoyé à Home Assistant (attributs `panier_lignes` et `panier_lu` du capteur),
  pour l'afficher sur la page Courses : voir `capteur.yaml` et `page-courses.yaml` dans les exemples.

## 0.3.5

- Accueil : le contenu du panier du Drive (« Voir le contenu »), avec l'heure du relevé, et un bouton « Relire le
  panier » pour voir ce qui y a été ajouté depuis le site ou l'appli E.Leclerc.
- Documentation réécrite en mode d'emploi (onglet Documentation de l'add-on).

## 0.3.4

- Captcha du site : quand le navigateur de la stack en affiche un, l'état passe à « captcha » (écran, page Courses,
  notification sur le téléphone avec l'exemple `automatisations/intervention.yaml`). Les relevés automatiques
  s'arrêtent, rien n'est plus demandé au site, et tout repart seul dans les deux minutes qui suivent la résolution
  du captcha. Demande le correctif `0008` de la stack mcp-leclerc-drive.

## 0.3.3

- Recherche : un produit dont le nom commence par ce qu'on cherche passe devant (« lait » propose d'abord le lait).

## 0.3.2

- Recherche dans ses achats plus tolérante : accents et pluriels ignorés (c'était déjà le cas), fautes de frappe
  pardonnées (« steack », « yahourt », « papier toilete »), mots dans n'importe quel ordre, « 4 » trouve « x4 » ;
  les meilleures correspondances d'abord. Si aucun produit ne réunit tous les mots, ceux à qui il en manque un.

## 0.3.1

- Préparation à une diffusion publique : adresse du serveur MCP à renseigner (plus de valeur propre à une
  installation), documentation d'installation, exemples de configuration Home Assistant dans `home-assistant/`.

## 0.3.0

- Besoins : plus de mots-clés. Un besoin (eau, coton…) est la liste des produits qu'on a achetés pour lui ; on les
  ajoute avec la même recherche que pour une recette, et le nom du besoin sert à en proposer. Les besoins écrits
  par mots-clés sont convertis au premier enregistrement.

## 0.2.2

- Composition du paquet affichée quand le site la donne (« 2 × 125 g » pour une barquette de deux steaks) : dans la
  recherche, au catalogue et sur les ingrédients. Demande le patch 0007 de la stack mcp-leclerc-drive.

## 0.2.1

- Une lecture sur le site qui échoue côté navigateur (« Failed to fetch », première requête après une longue pause)
  est retentée une fois : relevés et recherche au catalogue. Les recherches au catalogue sont notées au journal.
- Dans un plat, « Ajouter un ingrédient » est en haut, sous le nom, avec son mode d'emploi.

## 0.2.0

- L'accueil de l'écran sert à faire ses courses : cocher les plats de la semaine, « Mettre au panier », et leurs
  ingrédients partent dans le panier du Drive ; bilan affiché (ajoutés, indisponibles, à choisir, réserve non
  ajoutée). « Détail » pour retirer un article ou ajouter un produit de la réserve. « Modifier » ouvre le plat.

## 0.1.0

- Première version en add-on : le service « courses Leclerc » et son écran (recettes, besoins), réglages dans Home
  Assistant, état envoyé par le Superviseur, reprise des données d'une installation existante.
