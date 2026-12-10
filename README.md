# Caddie

Add-on Home Assistant pour préparer ses courses **E.Leclerc Drive** depuis Home Assistant, sans IA au quotidien.

- **Un écran pour faire ses courses**, pensé pour le téléphone : les produits en vignettes avec leur photo, leur prix
  et un bouton Ajouter, comme sur le Drive. Thème clair ou sombre.
- **Produits**, en trois listes. **À racheter** et **Promos** : calculés sur l'historique des commandes (cadence d'achat de chaque produit,
  promotions sur les produits déjà achetés), rangés par rayon.
- **Besoins** : eau, coton, papier toilette… ce qu'on rachète sans cesse en changeant de marque. Caddie suit le
  rythme du groupe entier et signale quand il est temps d'en reprendre.
- **Recettes** : un plat = les produits qu'on achète pour le faire. Une recette se crée aussi depuis son lien
  (application Moulinex, sites de cuisine) : Caddie lit ses ingrédients, il reste à choisir ses produits.
- **Menus de la semaine** : un tableau, un jour par ligne, petit-déjeuner, déjeuner et dîner ; les ingrédients
  de chaque recette notée rejoignent la sélection tout seuls.
- **Réserves** : ce qu'il y a au frigo, au congélateur et dans les placards, avec la date à ne pas dépasser. Une
  commande se range d'un coup, et « Que cuisiner ? » propose les recettes du carnet qui utilisent ce qu'on a, puis
  des idées cherchées sur Marmiton avec ces ingrédients. Un plat noté de là n'achète que ce qui manque, et le
  lendemain Caddie propose de retirer des réserves ce qu'il a consommé.
- **Ma sélection** : tout ce qu'on a choisi, à vérifier avant l'envoi. Rien ne part au panier du Drive sans le
  bouton « Envoyer au Drive ». Il reste ensuite à vérifier le panier et à payer sur le site E.Leclerc.

Caddie ne passe aucune commande, ne choisit pas de créneau et ne paie rien.

## Construit sur mcp-leclerc-drive

Caddie ne parle pas au site E.Leclerc lui-même. Il s'appuie entièrement sur le serveur MCP
**mcp-leclerc-drive** :

- le serveur MCP est [skunkobi/mcp-leclerc-drive](https://github.com/skunkobi/mcp-leclerc-drive) : il pilote un vrai
  navigateur connecté au compte E.Leclerc Drive (le site est protégé contre les robots) ;
- la stack Docker [Plarkass/mcp-leclerc-drive](https://github.com/Plarkass/mcp-leclerc-drive) le fait tourner avec son
  navigateur sur un serveur domestique, et lui ajoute les outils dont Caddie a besoin : produits habituels, commandes
  passées (tout l'historique), promotions, composition des paquets.

Ces serveurs MCP ont été pensés pour un assistant comme Claude. Caddie en est un autre client : il appelle les mêmes
outils par de simples requêtes HTTP, à heures fixes et quand on appuie sur un bouton. Merci à leurs auteurs.

```
 Home Assistant                         Machine avec Docker (même réseau)
┌──────────────────────────┐           ┌──────────────────────────────────────┐
│ add-on Caddie            │   HTTP    │ stack mcp-leclerc-drive              │
│  écran : recettes,       │ ────────▶ │  serveur MCP ──▶ navigateur connecté │ ──▶ E.Leclerc Drive
│  besoins                 │           │                  au compte           │
│  historique, cadences    │           └──────────────────────────────────────┘
└──────────────────────────┘
```

Sans cette stack, Caddie ne fait rien : c'est elle qui lit les commandes passées, les prix, la disponibilité, et
qui remplit le panier.

## Ce qu'il faut

- Home Assistant avec le Superviseur (Home Assistant OS ou Supervised), pour installer un add-on. Sans Superviseur
  (Home Assistant Container ou Core), Caddie tourne en simple conteneur Docker : voir
  [Sans Superviseur](#sans-superviseur-home-assistant-container).
- Une machine du même réseau avec Docker, pour la stack mcp-leclerc-drive (elle demande un navigateur complet :
  compter 2 Go de mémoire).
- Un compte E.Leclerc Drive, avec si possible quelques commandes déjà passées : c'est d'elles que viennent les
  cadences et la recherche « dans mes achats ».
- La stack dans une version qui porte ses correctifs `0004` à `0012` (session du navigateur, promotions, historique
  complet des commandes, composition des paquets, captcha signalé, photos et rayons des produits, parcours des
  rayons, retour depuis le site mobile, état de la connexion au compte). Sans le `0012`, tout marche, mais après une
  reconnexion au compte il faut toucher « Actualiser » pour que Caddie reparte.

## Installation

1. **La stack mcp-leclerc-drive.** Suivre son README : démarrer les conteneurs, ouvrir l'interface du navigateur
   (port 3011), se connecter à son compte E.Leclerc Drive, choisir son magasin (outil `set_store` du serveur MCP).
   Noter l'adresse du serveur MCP : `http://<machine>:8587/mcp`.
2. **L'add-on.** Dans Home Assistant : Paramètres > Applications (ou Modules complémentaires) > boutique > ⋮ >
   Dépôts, ajouter `https://github.com/optyvi/ha-caddie-addon`, puis installer **Caddie** (la construction prend
   quelques minutes).
3. **Les réglages.** Dans l'onglet Configuration de l'add-on, renseigner `mcp_url` avec l'adresse notée à l'étape 1.
   Démarrer l'add-on et activer « Afficher dans la barre latérale ».
4. **Le premier démarrage.** Caddie lit tout l'historique des commandes, lentement pour ne pas ressembler à un robot :
   compter une vingtaine de minutes pour une centaine de commandes. L'onglet Journal de l'add-on montre l'avancement.
5. **L'écran Caddie.** Créer ses plats (« + Nouvelle recette », puis chercher chaque ingrédient dans ses achats ou au
   catalogue du Drive), ses besoins, et mettre des plats au panier.

À ce stade tout fonctionne depuis l'écran Caddie. La suite est facultative.

### Mettre à jour

Une nouvelle version apparaît d'elle-même dans Home Assistant : un bouton **Mettre à jour** sur la fiche de Caddie
(boutique > ⋮ > **Rechercher des mises à jour** pour ne pas attendre). Les données (historique, carnet, réserves)
sont gardées. Les nouveautés de chaque version sont dans [`caddie/CHANGELOG.md`](caddie/CHANGELOG.md).

### Sans Superviseur (Home Assistant Container)

Une installation « Container » ou « Core » de Home Assistant n'a pas de boutique d'add-ons (Paramètres > À propos
donne le type d'installation). Caddie tourne alors comme un conteneur de plus, à côté de la stack
mcp-leclerc-drive ; c'est le même programme, dans une image toute prête.

1. Sur la machine de la stack, créer un dossier `caddie` et y enregistrer le fichier
   [`docker-compose.yml`](docker-compose.yml) de ce dépôt. Si la stack est sur une autre machine, y corriger
   `MCP_URL`.
2. Dans ce dossier : `docker compose up -d`. L'écran Caddie est sur `http://<machine>:8588` ; le premier démarrage
   lit tout l'historique des commandes (`docker compose logs -f` montre l'avancement).
3. Pour l'avoir dans Home Assistant : Paramètres > Tableaux de bord > Ajouter un tableau de bord > **Page web**,
   avec l'adresse `http://<machine>:8588`. Caddie apparaît dans la barre latérale.

**Mettre à jour** : `docker compose pull && docker compose up -d`, dans le même dossier. Les données sont dans le
sous-dossier `donnees/`, à sauvegarder.

À savoir :

- **L'écran n'a pas de mot de passe.** En add-on, c'est Home Assistant qui le protège ; ici, quiconque joint le
  port 8588 sur le réseau de la maison peut s'en servir. Ne pas ouvrir ce port sur Internet.
- Si Home Assistant est ouvert en `https`, le navigateur refuse d'y afficher une page `http` : le tableau de bord
  « Page web » ne marche alors qu'avec l'adresse `http` de Home Assistant (à la maison), ou en plaçant Caddie
  derrière son propre proxy `https`.
- Les réglages de l'add-on deviennent des variables du `docker-compose.yml`. Pour la page « Courses » ci-dessous :
  `HA_WEBHOOK_URL` remplace le réglage `webhook_id`, le `NOM-D-HOTE` des commandes est le nom ou l'adresse de la
  machine, et le bouton vers l'écran Caddie pointe vers le tableau de bord « Page web ». Le capteur « Menu de ce
  soir » demande `HA_URL` et `HA_TOKEN`.

### Aller plus loin : une page « Courses » dans Home Assistant

Le dossier [`home-assistant/`](home-assistant/) contient de quoi afficher dans un tableau de bord un résumé (ce
qu'il y a à racheter, le total du panier) avec un bouton vers l'écran Caddie, et de quoi être prévenu sur le téléphone
quand le site demande un captcha. On y trouve aussi l'ancienne page faite de listes à cocher, pour qui veut piloter
Caddie depuis ses propres automatisations. Voir [`home-assistant/LISEZMOI.md`](home-assistant/LISEZMOI.md).

## Données et vie privée

- Ce dépôt ne contient que le programme. L'historique des commandes, le carnet de recettes et les réglages sont dans
  le dossier de données de l'add-on, sur votre Home Assistant, et sont compris dans ses sauvegardes.
- Rien n'est envoyé ailleurs que vers votre serveur MCP et votre Home Assistant.
- Les identifiants E.Leclerc ne passent jamais par Caddie : ils sont saisis dans le navigateur de la stack.

## Limites à connaître

- Projet personnel, sans lien avec E.Leclerc. Le site peut changer ou bloquer un usage automatisé à tout moment.
- Le site demande parfois un captcha au navigateur de la stack. Personne ne peut le résoudre à votre place : Caddie
  le signale (une notification sur le téléphone avec l'exemple fourni), n'envoie plus rien au site, et repart seul
  une fois le captcha résolu dans ce navigateur.
- La session du compte dans le navigateur de la stack peut se perdre : l'écran et la page Courses le signalent, il
  faut alors se reconnecter dans ce navigateur, en cochant **« Rester connecté »** (sans la case, la session ne
  tient pas d'une nuit à l'autre). Les relevés automatiques s'arrêtent d'ici là, et reprennent tout seuls dans les
  deux minutes qui suivent la reconnexion (avec le correctif `0012` de la stack).
- Le magasin se choisit une fois côté serveur MCP ; Caddie ne propose pas (encore) ce réglage.
- Interface et documentation en français.

Documentation de l'add-on (réglages, fonctionnement, données) : [`caddie/DOCS.md`](caddie/DOCS.md).
