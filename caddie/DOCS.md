# Caddie

Caddie prépare ton panier E.Leclerc Drive depuis Home Assistant. Il lit l'historique de tes commandes, en déduit ce
que tu achètes et à quel rythme, et met les produits dans le panier du Drive à ta place.

**Caddie ne commande jamais.** Il remplit le panier ; tu vérifies, tu choisis le créneau et tu paies sur le site ou
l'appli E.Leclerc.

Tout se passe dans **l'écran Caddie**, dans le menu latéral de Home Assistant : choisir ses produits et ses plats,
vérifier sa sélection, l'envoyer au panier du Drive, tenir son carnet (recettes, besoins). La **page Courses** du
tableau de bord, facultative, n'en est qu'un résumé avec un bouton pour y aller.

## Les mots à connaître

| Mot | Ce que c'est |
|---|---|
| **Mes achats** | tous les produits que tu as déjà commandés au Drive. Caddie ne propose presque que ceux-là. |
| **Recette** | un plat et la liste de ses ingrédients, chacun relié à un produit précis du Drive. |
| **Menus** | le tableau de la semaine : un jour par ligne, et pour chacun le petit-déjeuner, le déjeuner et le dîner. Un plat qui a sa recette met ses ingrédients dans ta sélection. |
| **Réserve** | un ingrédient que tu as souvent déjà chez toi (épices, bouillon, huile). Il n'est pas mis au panier, sauf si tu le demandes. |
| **Réserves** | ce que tu as noté avoir à la maison : au frigo, au congélateur, dans les placards. Elles servent à te dire quoi cuisiner. |
| **Pense-bête** | un ingrédient noté en toutes lettres, sans produit du Drive (« lentilles vertes »). Caddie ne le met jamais au panier : il te rappelle de le choisir toi-même sur le site. Il porte la mention « (à choisir) ». |
| **Besoin** | une famille de produits que tu rachètes sans cesse en changeant de marque ou de format : eau, coton, papier toilette. |
| **À racheter** | un produit que tu achètes régulièrement et dont c'est le moment. |
| **Sélection** | ce que tu as choisi dans l'écran et pas encore envoyé. Rien ne part au panier du Drive tant que tu n'as pas appuyé sur « Envoyer au Drive ». |
| **Panier du Drive** | le vrai panier, sur le site E.Leclerc. Caddie y ajoute et en retire des produits ; il ne commande jamais. |

## Le cas courant : les courses de la semaine

1. Ouvre **Caddie** dans le menu latéral : il s'ouvre sur **Menus**.
2. Dans **Menus**, note les plats de la semaine : leurs ingrédients rejoignent ta sélection.
3. Dans **Produits** (ses trois listes : À racheter, Promos, Besoins), appuie sur **« Ajouter »** sous ce qu'il te faut.
4. Appuie sur **« Voir ma sélection »** en bas de l'écran : vérifie, ajuste les quantités.
5. Appuie sur **« Envoyer au Drive »**, puis lis le bilan.
6. Va sur le site ou l'appli E.Leclerc : vérifie le panier, choisis le créneau, paie.

## L'écran Caddie

En haut : l'état (« connecté au Drive » quand tout va bien, les autres états sont expliqués dans « Quand ça ne
marche pas »), l'heure du dernier relevé des prix, et **« Actualiser »** qui relit tout de suite la disponibilité,
les prix, les promotions et le panier (une quinzaine de secondes). À droite du titre, le **panier** (avec le nombre
d'articles qu'il contient) et le bouton du **thème** : celui de l'appareil, sombre ou clair.

### Les produits : À racheter, Promos, Besoins

La rubrique **Produits** réunit trois listes, à choisir sous le champ de recherche : **À racheter**, **Promos** et
**Besoins**, chacune avec le nombre de produits qu'elle propose.

Chaque produit est une vignette : sa photo, son nom, son prix au kilo ou au litre, pourquoi il est proposé (« tous
les ~16 j · il y a 32 j »), son prix. Une pastille orange signale une promotion.

- **« Ajouter »** met le produit dans ta sélection. Le bouton devient **− 1 +** pour changer la quantité ; à zéro,
  le produit sort de la sélection. « Ajouter × 2 » : c'est ta quantité habituelle pour ce produit.
- **« Indisponible »** : le produit n'est pas en rayon en ce moment, il ne peut pas être ajouté.

| Onglet | Ce qu'il contient |
|---|---|
| **À racheter** | tes produits réguliers arrivés à échéance, rangés par rayon comme au magasin |
| **Promos** | les promotions du moment sur des produits que tu achètes, avec le texte de l'offre |
| **Besoins** | tes besoins de fond de maison arrivés à échéance (eau, coton, papier toilette…), un produit par besoin |

**Prix en hausse, prix en baisse** : sous le prix, Caddie dit s'il a changé depuis ton dernier achat de ce produit,
et de combien. Rien n'est affiché quand le prix est le même, ou quand tu ne l'as jamais acheté.

**La courbe du prix** : à côté du prix, une petite courbe montre comment il a évolué, d'achat en achat puis jour
après jour (rouge : il a monté ; verte : il a baissé). Elle n'apparaît que si le prix a bougé et qu'il y a au moins
trois points. Le zoom montre la grande courbe, avec le plus bas, le plus haut et la tendance par mois ; l'estimation
« dans un mois » prolonge simplement cette tendance, ce n'est pas une annonce du magasin.

**Voir un produit de près** : avec une souris, pose-la sur la photo, une grande version s'affiche à côté. Au doigt,
touche la photo : elle s'ouvre en grand, avec le nom, le prix et un lien « Voir sur le Drive ».

**Chercher un produit** : tape quelques lettres dans le champ en haut. Caddie cherche d'abord dans tes achats (il
pardonne les fautes de frappe). S'il n'y est pas, **« Chercher … sur le Drive »** interroge le site et propose des
produits que tu n'as jamais achetés : ils s'ajoutent de la même façon.

### Tout le magasin : Rayons

Le bouton **« Rayons »**, à côté de la recherche, ouvre les rayons du Drive (Viandes Poissons, Fruits Légumes…).
Un rayon s'ouvre sur ses familles (Boucherie, Poissonnerie…), une famille sur tous ses produits, rangés par
sous-famille ; les pastilles en haut de la liste n'en gardent qu'une. Tout produit s'ajoute à ta sélection comme
les autres, que tu l'aies déjà acheté ou non.

Caddie ne lit un rayon sur le Drive que quand tu l'ouvres (quelques secondes), puis le garde pour la journée : les
prix et les disponibilités d'un rayon datent donc de sa première ouverture du jour. Le magasin n'est jamais relu en
entier : il compte des milliers de produits, et le site prendrait ces lectures pour celles d'un robot.

### Les plats de la semaine : Menus

Un tableau de la semaine, du lundi au dimanche : un jour par ligne, et trois colonnes, **Petit-déjeuner**,
**Déjeuner** et **Dîner**. Les flèches en haut changent de semaine ; le jour d'aujourd'hui est en couleur.

**Noter un plat** : touche la case du repas voulu (le « + »). Choisis d'abord son étiquette, **Principal**,
**Garniture** ou **Autre**, puis :

- une de **tes recettes** : ses ingrédients rejoignent aussitôt ta sélection ;
- un plat **déjà noté** une autre fois (il reprend l'étiquette que tu lui avais donnée) ;
- ou écris un nom (« gratin », « restes », « restaurant ») et valide : le plat est noté tel quel.

Une case accepte autant de plats qu'on veut : le « + » sous les plats en ajoute un autre.

À côté du nom d'un plat, un pictogramme dit où en sont ses courses :

| Ce qu'on voit | Ce que ça veut dire |
|---|---|
| un petit panier | ses ingrédients attendent dans ta sélection ; ils partiront avec elle |
| une coche | ses ingrédients sont partis au panier du Drive |
| rien | rien n'est prévu pour ce plat : il n'a pas de recette, le repas était déjà passé, ou tu l'as sorti de tes courses |

**« Proposer des dîners »**, au-dessus du tableau, remplit les dîners encore vides de la semaine affichée avec tes
recettes. Si tu tiens tes Réserves, il commence par les plats qui finissent ce qui presse, puis ceux dont tu as déjà
au moins la moitié des ingrédients à acheter : pour ceux-là, seul ce qui manque rejoint ta sélection. Viennent
ensuite les recettes que vous n'avez pas mangées depuis longtemps ; leurs ingrédients rejoignent ta
sélection comme si tu les avais notés toi-même. La proposition ne touche jamais à un repas qui a déjà un plat.
Ensuite : « Proposer autre chose » la refait avec d'autres plats, « Annuler » la retire, et chaque plat se change
ou se retire d'un appui. Un plat que tu n'as jamais noté qu'en garniture ou au petit-déjeuner n'est pas proposé.
Pour écarter toi-même un plat des propositions (un brunch, le repas des enfants) : décoche « À proposer pour les
dîners » dans sa recette, ou touche le plat dans le tableau puis « Ne plus le proposer aux dîners ».

**Un appui sur un plat** ouvre ce qu'on peut en faire :

- changer son **étiquette** ;
- **« Ne pas compter ce repas dans mes courses »** (tu as déjà ce qu'il faut) ou **« Ajouter ses ingrédients à ma
  sélection »** ;
- **« Indiquer ses ingrédients »**, pour un plat sans recette : tu arrives sur sa recette, à son nom. Ajoute les
  ingrédients (ou colle le lien de la recette, voir plus bas), appuie sur « Terminé » : tu reviens aux menus
  et les ingrédients sont dans ta sélection. La recette reste dans ton carnet pour les prochaines fois ;
- **« On ne l'a pas mangé »** (ou, pour un plat à venir, « On ne le mangera pas ce jour-là ») : vous avez mangé, ou
  mangerez, autre chose. Le plat
  quitte sa case et passe dans la ligne « Pas encore mangés, à replacer », au-dessus du tableau. Ses courses ne
  changent pas : une coche verte rappelle que ses ingrédients sont déjà achetés. Un appui sur le plat de cette
  ligne permet de le remettre à un repas de la semaine affichée ; « Proposer des dîners » le replace de lui-même en
  premier, et il n'est pas compté comme « mangé récemment » ;
- **« Changer de jour »** : choisis un autre repas de la semaine ;
- **« Voir la recette »** ;
- **« Retirer du menu »** : le plat disparaît, et ses ingrédients sortent de ta sélection s'ils y étaient encore.

**Rien ne part au Drive depuis les menus.** Les ingrédients attendent dans ta sélection, où tu ajustes les
quantités ; c'est « Envoyer au Drive » qui les met au panier. Le même plat noté à plusieurs repas (des crêpes
mardi, jeudi et dimanche) n'est compté **qu'une fois** : s'il en faut davantage, augmente la
quantité dans ta sélection. Une fois la sélection envoyée, un plat noté de nouveau compte de nouveau. Les
ingrédients « en réserve » ne sont pas ajoutés, comme d'habitude : la sélection les rappelle.

### Les plats : Recettes

Les plats sont rangés par ordre alphabétique. Chaque plat est une carte : le nombre d'articles qu'il ajoute, ce qui
est déjà en réserve, un prix approximatif, et les photos de ses ingrédients. Des pastilles peuvent apparaître à
côté du nom :

- **brouillon** : recette pas encore vérifiée ;
- **1 indisponible** : un ingrédient n'est pas en rayon en ce moment (et n'a pas de produit de rechange disponible) ;
- **2 à choisir** : deux ingrédients sont des pense-bêtes, à prendre toi-même sur le Drive.

**« Ajouter les 4 articles »** met les ingrédients dans ta sélection, sans jour précis ; la carte indique alors
« Dans ma sélection », et « Retirer » les en ressort. « Au menu : lun. 23 (dîner) » rappelle les jours où le plat
est prévu dans Menus. Deux plats qui ont un ingrédient en commun l'ajoutent deux fois : la quantité se
corrige dans la sélection. « Modifier » ouvre la recette, « + Nouvelle recette » en crée une.

**« Recette depuis un lien »** crée une recette à partir de sa page, sans rien recopier :

1. Dans l'application Moulinex (Cookeo, Companion…) ou sur un site de cuisine, ouvre la recette, choisis
   « Partager », puis « Copier le lien ».
2. Dans Caddie, appuie sur « Recette depuis un lien », en haut de l'onglet Recettes, colle le lien, puis
   « Lire la recette ».
3. Caddie reprend le nom du plat, le nombre de personnes et la liste des ingrédients. Chaque ingrédient arrive en
   pense-bête (« 300g Carottes en tronçons »), avec en dessous les produits que tu as déjà achetés et qui portent
   ce nom : **touche celui qui convient**. S'il n'y en a pas, ou pas le bon, « Choisir un produit » ouvre la
   recherche. Le sel et le poivre vont d'office dans la réserve.
4. Vérifie, puis « Terminé » : la recette s'est enregistrée toute seule au fur et à mesure.

Caddie ne devine rien : un ingrédient auquel tu n'as pas donné de produit reste un pense-bête, jamais envoyé au
Drive. La lecture marche avec les liens de l'application Moulinex et avec la plupart des sites de cuisine (ceux
qui décrivent leurs recettes pour les moteurs de recherche) ; pour les autres, Caddie le dit et la recette se
saisit à la main.

### Ma sélection

Tout ce que tu as choisi, rangé par plat, avec les photos. **Rien n'est encore parti au Drive.**

- **− et +** changent la quantité d'un produit ; à zéro, il sort de la sélection.
- Une remarque sous un produit explique un remplacement (« Remplace … , qui n'est pas en rayon »).
- **« Compté pour 2 plats : Lasagnes et Chili »** : deux plats demandent le même produit. Il n'est qu'une fois dans
  la sélection, avec les quantités additionnées : baisse la quantité si un seul paquet suffit. Sous les autres
  plats, « Déjà compté ailleurs » rappelle où il se trouve.
- **« Acheté il y a 2 jours : tu en as peut-être encore »** : l'ingrédient d'un plat a été acheté dans la semaine.
  « Retirer » le sort de la sélection ; il reste rappelé plus bas si tu changes d'avis.
- **« Tu en as déjà au frigo, d'après tes réserves »** : l'ingrédient d'un plat est noté dans tes Réserves. Cette
  remarque remplace la précédente, puisqu'ici Caddie le sait au lieu de le supposer. Même bouton « Retirer ».
- **Un produit qui n'est plus dans tes produits habituels** (pas racheté depuis longtemps) : Caddie le demande au
  Drive à l'ouverture de la sélection. « Toujours au Drive » : la ligne prend son prix du jour, et son nouveau nom
  s'il a changé ; « Voir d'autres choix » montre les produits voisins. « Introuvable » ou « Indisponible » : le
  Drive propose d'autres produits, « Prendre » met celui que tu choisis à la place.
- **« Indisponible en ce moment, pas envoyé »** : les ingrédients qui manquent en rayon. « Remplacer » affiche ce
  que le Drive propose à la place.
- **« Déjà en réserve, pas envoyé »** : les ingrédients que tu as souvent chez toi, et ceux que tu viens de retirer.
  « Ajouter » s'il en manque.
- **« Vider ma sélection »** enlève tout. Le panier du Drive n'est pas touché.

La sélection est gardée par Caddie : tu peux la commencer sur l'ordinateur et la finir sur le téléphone.

**« Envoyer au Drive »** met les produits dans le panier du Drive. Compte une à deux secondes par produit. Un
produit déjà dans ton panier en quantité suffisante n'est pas ajouté une seconde fois.

### Le panier du Drive

Après l'envoi, un **bilan** s'affiche :

| Ligne du bilan | Ce que ça veut dire |
|---|---|
| « 9 produits mis au panier du Drive » | ce qui a bien été ajouté |
| « Pas ajoutés, gardés dans ta sélection » | le site a refusé le produit (le plus souvent : indisponible) ; il reste dans ta sélection |
| « Quantité limitée par le site » | tu en voulais 3, le site n'en a accepté que 2 |
| « Indisponibles, pas envoyés » | les ingrédients des plats qui n'étaient pas en rayon |
| « À prendre toi-même sur le Drive » | les pense-bêtes des plats choisis |

Dessous, le **contenu du panier** tel que Caddie l'a lu, avec le total. **La croix retire un produit du panier du
Drive** (une vingtaine de secondes), sans toucher au reste. Caddie ne voit pas en direct ce que tu ajoutes depuis le
site ou l'appli E.Leclerc : **« Relire le panier »** le met à jour. **« Ouvrir l'application Leclerc Drive »**, en haut du
panier, lance l'application E.Leclerc Drive sur un téléphone (Android ou iPhone), où il reste à choisir le créneau
et à payer. Si elle ne s'ouvre pas, ou si elle n'est pas installée, « Ouvrir le site du Drive » juste dessous mène
au site. Sur un ordinateur, le bouton s'appelle « Ouvrir le Drive pour payer » et ouvre le site.

### Ce qu'il y a à la maison : Réserves

L'onglet **Réserves** (le deuxième de la barre, après Menus) garde la liste de ce
que tu as au **frigo**, au **congélateur** et dans les **placards**.

**Pour la remplir :**

- **« Ranger dans mes réserves »** : après une commande, une carte apparaît en haut de l'onglet pendant dix jours.
  Elle ouvre la liste des produits de la commande, chacun avec la place que Caddie propose d'après son rayon
  (surgelés au congélateur, frais au frigo, épicerie au placard). Décoche ce que tu ne veux pas suivre, change la
  place si elle est fausse, puis « Ranger ». Les boissons, les produits d'entretien et ceux pour bébé sont en bas de
  la liste, décochés. « Pas cette fois » fait disparaître la carte.
- **« Ajouter »** : choisis la place, écris quelques lettres, règle la quantité, puis **touche le produit sous
  « Dans mes achats »** s'il y est. C'est le bon geste pour tout ce qui vient du Drive : le produit garde son
  libellé, tes recettes le reconnaissent exactement et ta sélection sait que tu l'as déjà. Pour ce qui vient
  d'ailleurs (viande du boucher, légumes du marché, restes), touche « Ajouter « … » tel quel », en dessous : tes
  recettes le retrouveront par son nom, donc écris-le comme dans une recette (« rôti de porc », « côtes de porc »).
  Tu peux donner une date avant de toucher. La fenêtre reste ouverte pour le suivant.

**Chaque ligne** montre le produit, sa quantité s'il y en a plusieurs, et depuis quand il est là, ou sa date si tu
en as noté une. Touche son nom pour ouvrir sa fiche :

| Dans la fiche | À quoi ça sert |
|---|---|
| Frigo, Congélateur, Placard | le changer de place. Mis au congélateur, il perd sa date : elle ne compte plus. |
| Quantité | le nombre de paquets ou de pièces |
| À consommer jusqu'au | la date de l'emballage. Les raccourcis (« Demain », « 3 jours », « 1 semaine », « 1 mois ») comptent à partir d'aujourd'hui. Facultatif. |
| Nom | le nom court affiché ; Caddie le tire du libellé du Drive, corrige-le s'il ne te parle pas |
| Chercher une recette avec | ouvre « Que cuisiner ? » avec ce produit |

**« Fini »** retire un produit de la liste. Si tu t'es trompé de ligne, « Annuler » le remet aussitôt.

**« Mangé hier : Lasagnes »** : pendant une semaine après un plat noté au menu, une carte liste ce que sa recette
demande et qui est encore dans tes réserves. Décoche ce qu'il en reste vraiment, puis « Retirer » ; « Tout y est
encore » ferme la carte sans rien retirer. Ce qui est au placard n'est pas coché d'office : un paquet de pâtes
sert plusieurs fois. S'il t'en restait deux et que le plat en demandait un, il n'en retire qu'un (« 1 sur 2 »).

**« pour Hamburger »**, sous un produit : un repas noté compte déjà dessus (voir « Que cuisiner ? »). Il n'est plus
proposé pour un autre plat.

**« À finir vite »**, en tête, regroupe ce dont la date est dans trois jours ou moins, ou déjà passée. Rien n'est
calculé à ta place : un produit sans date n'y apparaît jamais, il indique seulement depuis quand il est là.

Les réserves ne se vident pas toutes seules : ce sont « Fini » et les cartes « Mangé hier » qui les tiennent à
jour.

### Que cuisiner ?

Le bouton **« Que cuisiner ? »**, en haut des Réserves, répond en deux temps.

**Avec mes recettes** : les recettes de ton carnet dont tu as au moins un ingrédient. En tête, celles qui utilisent
ce qui est à finir vite ; ensuite celles où il manque le moins de choses.

| Sur la carte d'une recette | Ce que ça veut dire |
|---|---|
| « tu as tout » | tous les ingrédients à acheter sont dans tes réserves |
| « il manque 2 » | deux ingrédients n'y sont pas ; ils sont nommés dessous |
| « à finir vite » | la recette utilise un produit dont la date approche |
| « ≈ » après un produit | ce n'est pas le produit exact de la recette, mais il porte le même nom (un autre steak haché, une autre mozzarella) : à toi de juger |
| « que la recette suppose déjà à la maison » | les ingrédients rangés dans la réserve de la recette (sel, huile, épices) : Caddie ne les compte pas comme manquants |

- **« Noter au menu »** : choisis le repas, aujourd'hui ou dans les six jours qui suivent. Le plat est noté dans
  Menus et **seul ce qui manque rejoint ta sélection** : pour le reste, le repas compte sur tes réserves. Dans
  Menus, la fiche du plat rappelle ce qu'il y prend (« Avec tes réserves, donc pas racheté »), et te prévient si
  un de ces produits a quitté tes réserves entre-temps.
- **« + les manquants »** : met dans ta sélection seulement ce qui manque pour ce plat.

**Des idées sur Marmiton** : touche les produits que tu veux utiliser (ceux à finir vite sont déjà choisis à ta
première visite), ou écris des ingrédients dans le champ, puis « Chercher ». Caddie interroge le site Marmiton et
affiche ses recettes. Touche un titre pour lire la recette sur le site. **« Ajouter à mes recettes »** la recopie
dans ton carnet : il te reste à choisir tes produits pour ses ingrédients, comme pour une recette lue depuis un lien.
Deux ou trois ingrédients donnent de meilleurs résultats que six.

### Compléter les ingrédients sans produit

Un ingrédient resté en pense-bête (« 1 c. à s. de Maïzena ») ne part pas au Drive : c'est à toi de l'y ajouter à
chaque fois. Quand il y en a, une carte en tête de l'onglet Recettes le dit (« 8 ingrédients sans produit »), et
« **Compléter** » les montre tous, recette par recette. Pour chacun :

- **touche le produit** proposé, s'il y en a un dans tes achats ;
- **« Choisir un produit »** ouvre la recette avec la recherche prête ; « Terminé » te ramène à la liste ;
- **« → Réserve »** si tu en as toujours à la maison : il ne sera plus rappelé ;
- **« Retirer »** l'enlève de la recette.

### Créer ou modifier une recette

Dans l'onglet Recettes : « **+ Nouvelle recette** » en haut de l'onglet, ou « **Modifier** » sur un plat.

1. Donne le **nom du plat** et le nombre de personnes. Le lien vers la recette est facultatif.
2. **Ajoute les ingrédients un par un.** Tape quelques lettres dans la recherche (« lardons », « riz ») :
   - **« Dans mes achats »** : les produits que tu as déjà commandés. Touche celui que tu veux. La recherche
     pardonne les fautes de frappe et les accents.
   - S'il n'y est pas : **« Chercher … au catalogue du Drive »** interroge le site et propose des produits que tu
     n'as jamais achetés.
   - Si tu ne veux pas fixer de produit : **« Ajouter … comme pense-bête »**.
3. **Règle chaque ingrédient** avec ses boutons :
   - **− et +** : la quantité à mettre au panier ;
   - **« → Réserve »** : le range dans la réserve (et « → À acheter » l'en ressort) ;
   - **« + Produit de rechange »** : un second produit, pris si le premier n'est pas disponible (légume de saison,
     autre marque). Tu peux en mettre plusieurs, ils sont essayés dans l'ordre ;
   - **« Retirer »** : l'enlève de la recette.
4. Appuie sur **« Terminé »** quand tu as fini.

**Il n'y a rien à enregistrer** : chaque changement part tout seul un instant après, et la barre du bas l'annonce
(« Enregistrement… », puis « Enregistré »). Si elle dit « Pas encore enregistré », elle en donne la raison (deux
recettes du même nom, service injoignable) et propose « Réessayer ». Une recette sans nom n'est pas enregistrée :
donne-lui un nom d'abord. Si tu la quittes sans nom, elle disparaît quand elle est vide, et elle est gardée sous
« Recette sans nom » quand tu l'avais commencée.

« Supprimer cette recette » est tout en bas de la recette, et demande confirmation : la suppression est immédiate.
En cas d'erreur, le carnet de la veille est gardé (voir « Données »).

### Gérer ses besoins

Lien « **Gérer mes besoins** », en bas de l'onglet Besoins.

Un besoin sert à répondre à une question simple : « est-ce qu'il faut reprendre de l'eau ? ». Si Caddie suivait
chaque bouteille séparément, il te proposerait une eau alors que tu en as acheté une autre la veille. Il suit donc
la **famille entière**.

**Créer un besoin**

1. « **+ Nouveau besoin** », puis donne-lui un nom (« Eau »).
2. Caddie affiche tes achats qui ressemblent à ce nom. **Touche tous les produits qui répondent à ce besoin** :
   toutes les eaux que tu as achetées, quelles que soient la marque et la taille. Tu peux aussi taper quelques
   lettres pour en trouver d'autres. Seuls des produits déjà achetés peuvent être ajoutés.
3. « **Terminé** » : le besoin s'est enregistré tout seul.

**Ce qui se passe ensuite**

- Caddie calcule le rythme de la famille à partir de tous les achats de ses produits (par exemple « racheté tous
  les 10 jours »). Il lui faut **au moins quatre achats** pour le faire.
- Quand c'est le moment, le besoin porte la pastille **« à racheter »** dans cette liste, et il apparaît dans
  l'onglet **Besoins**. Caddie y propose un seul produit : celui de la famille que tu as acheté le plus récemment et
  qui est en rayon.
- Tu l'ajoutes s'il t'en faut ; sinon tu ne fais rien, et rien n'est acheté.
- Les produits d'un besoin ne sont plus proposés un par un dans « À racheter ».

**À ne pas confondre** : tu ne retires rien à chaque commande. Le bouton « Retirer » d'un produit le sort
définitivement de la famille (produit rangé là par erreur). Un besoin qui n'apparaît pas dans l'onglet Besoins
n'est simplement pas encore arrivé à échéance.

## La page Courses

Facultative : elle existe si l'exemple `home-assistant/page-courses.yaml` du dépôt a été installé. Elle résume la
situation (état du Drive, nombre de produits à racheter, de promos et de besoins, total du panier) et son bouton
**« Faire mes courses »** ouvre l'écran Caddie.

Le dossier `home-assistant/` du dépôt contient aussi des exemples plus anciens, toujours utilisables : des listes à
cocher dans Home Assistant (« À racheter », « Promos », « Besoin de… ? », « Recettes », « Dans le panier ») et les
scripts qui envoient la liste de courses de Home Assistant au panier. Ils servent surtout à qui veut piloter Caddie
à la voix ou depuis ses propres automatisations ; l'écran Caddie n'en a pas besoin.

## Le menu du jour sur un tableau de bord

L'add-on tient à jour l'entité `sensor.caddie_menu` : son état est le dîner de ce soir (« rien de prévu » s'il n'y
en a pas), ses attributs donnent `matin`, `midi`, `soir`, `demain_midi`, `demain_soir`, et `semaine` (les sept
jours à venir). Il n'y a rien à déclarer dans la configuration de Home Assistant ; l'entité apparaît au premier
démarrage de l'add-on et suit les menus à la minute. Exemple de carte (Markdown) :

```yaml
type: markdown
title: Au menu
content: >-
  {% set m = 'sensor.caddie_menu' %}
  **Ce soir** : {{ states(m) }}

  {% if state_attr(m, 'midi') %}**Ce midi** : {{ state_attr(m, 'midi') }}{% endif %}

  {% if state_attr(m, 'demain_soir') %}Demain soir : {{ state_attr(m, 'demain_soir') }}{% endif %}
```

## Comment Caddie décide

- **Un produit est « régulier »** quand tu l'as acheté au moins quatre fois, à intervalles assez réguliers ou dans
  la plupart de tes dernières commandes.
- **Il passe dans « À racheter »** quand son intervalle habituel est écoulé ou sur le point de l'être. Caddie
  connaît ton rythme de commande et anticipe d'une demi-période, pour ne pas te le proposer une commande trop tard.
- **Il n'est plus proposé** si tu l'as laissé de côté longtemps (deux intervalles écoulés et au moins quatre
  commandes passées sans lui) : Caddie considère que tu l'as remplacé ou que la saison est finie. Il ne l'est pas
  non plus s'il a disparu du magasin.
- **La quantité habituelle** est calculée sur tes six derniers achats du produit (la valeur du milieu).
- **Les promotions** viennent de tes produits habituels disponibles. En tête : celles qui tombent sur un produit à
  racheter, puis sur un produit régulier.
- **Un même produit qui change de fiche** au fil du temps (nouveau nom, nouvel identifiant) est suivi comme un seul
  produit.

- **Les réserves** ne devinent rien. La place proposée quand tu ranges une commande vient du rayon du produit ; le
  nom court vient du début de son libellé. Une recette « utilise ce que tu as » quand un de ses ingrédients est le
  même produit qu'une ligne de tes réserves, ou porte le même nom (signalé par « ≈ »). Les idées viennent de la
  recherche du site Marmiton, lue telle qu'il la publie : une page par recherche, gardée pour la journée.
- **Un repas qui compte sur tes réserves** (noté depuis « Que cuisiner ? », ou proposé pour ce que tu as) retient
  ce qu'il y prend : un autre repas ne comptera pas sur le même paquet. S'il faut deux paquets et qu'il n'en reste
  qu'un, Caddie rachète les deux et la sélection te rappelle que tu en as déjà un. Pour un repas à venir, un
  produit dont la date tombe avant ne compte pas ; un produit du frigo sans date ne compte que pour les repas des
  cinq prochains jours (au-delà, il est racheté). Le congélateur et le placard n'ont pas cette limite.

Caddie relit le site tout seul : une fois le matin pour les nouvelles commandes, puis plusieurs fois dans la journée
pour la disponibilité, les prix et les promotions (heures réglables, voir « Réglages »).

## Quand ça ne marche pas

La pastille en haut de l'écran Caddie indique l'état (la page Courses aussi).

| État affiché | Ce qui se passe | Ce que tu fais |
|---|---|---|
| **vérification demandée** | le site demande un captcha (un puzzle à faire glisser) au navigateur de la stack ; Caddie n'envoie plus rien au site | touche « Faire la vérification » dans la carte rouge de l'écran : elle ouvre le navigateur de la stack (port 3011 de sa machine, depuis le réseau de la maison). Caddie repart seul dans les deux minutes |
| **compte déconnecté** | le navigateur de la stack n'est plus connecté à ton compte | reconnecte-toi dans ce navigateur (bouton « Me reconnecter » de la carte rouge, quand Caddie connaît son adresse), puis « Actualiser » |
| **refusé par le Drive** | le site refuse les demandes, sans captcha | ouvre le navigateur de la stack, recharge la page du magasin, attends un peu, puis « Actualiser » |
| **relevé en panne** | autre problème ; le message est affiché dans l'écran | « Actualiser » ; si l'erreur revient, regarde le journal de l'add-on |

Dans ces états, les relevés automatiques sont en pause et les listes reposent sur le dernier relevé réussi : prix et
disponibilité peuvent avoir changé. Avec l'automatisation d'exemple `intervention.yaml`, tu reçois une notification
sur ton téléphone dès qu'un des trois premiers états apparaît.

Autres cas fréquents :

- **Un produit est resté dans ta sélection après l'envoi** : il n'a pas été ajouté au panier. Le bilan dit pourquoi
  (le plus souvent : indisponible). Tu peux le retirer, ou renvoyer la sélection plus tard.
- **Pas de photo sur un produit** : Caddie ne connaît la photo que des produits que le site lui a montrés. Pour un
  produit venu d'une ancienne commande, il la demande au Drive après un relevé automatique, un produit à la
  fois : elle arrive en quelques jours. Si elle n'arrive pas, le Drive ne propose plus ce produit sous ce nom.
  Aucune photo nulle part : la stack mcp-leclerc-drive n'a pas son correctif `0009`.
- **Un produit de recette est « plus dans mes habituels »** : le magasin l'a sorti de ta liste. Caddie tente quand
  même de l'ajouter, puis le cherche au catalogue par son nom exact. S'il n'existe plus, ajoute un produit de
  rechange à la recette.
- **Un besoin ou un produit n'est jamais proposé** : il lui manque des achats (quatre au minimum) ou ce n'est pas
  encore le moment.

## Ce qu'il faut à côté

- La stack [mcp-leclerc-drive](https://github.com/Plarkass/mcp-leclerc-drive) (navigateur connecté au compte
  E.Leclerc Drive + serveur MCP) sur une machine du réseau : Caddie s'appuie entièrement sur elle pour lire les
  commandes, les prix, la disponibilité et pour remplir le panier. Réglage `mcp_url`. Les photos, les rayons et les
  liens vers les fiches demandent son correctif `0009`, le bouton « Rayons » son correctif `0010`.
- Facultatif, pour une page « Courses » dans Home Assistant et pour recevoir le bilan en notification : un capteur
  et une page, fournis en exemples dans le dossier `home-assistant/` du dépôt (avec d'autres exemples plus anciens).

Installation pas à pas : README du dépôt.

## Réglages

| Réglage | Rôle |
|---|---|
| `mcp_url` | adresse du serveur MCP E.Leclerc Drive : `http://<machine de la stack>:8587/mcp` |
| `webhook_id` | facultatif : identifiant du webhook du capteur `sensor.leclerc_courses` (celui de `secrets.yaml`), pour la page « Courses » ; l'état est alors envoyé à HA par le Superviseur |
| `heure_sync` | heure de la synchronisation complète quotidienne (nouvelles commandes, cadences) |
| `heures_releve` | heures des relevés légers (disponibilité, prix, promotions, panier), séparées par des virgules. Pas de relevé le soir par défaut : sur une installation, c'est celui de 21 h qui recevait le captcha, et il bloquait les relevés du lendemain |
| `victoriametrics_url` | facultatif : adresse d'une base VictoriaMetrics (`http://<machine>:8428`) où écrire les prix à chaque relevé, pour en suivre l'évolution dans Grafana |
| `importer_depuis` | au tout premier démarrage : adresse d'une autre installation du service dont reprendre l'historique et le carnet, `http://<machine>:8588`. À vider ensuite. |

**En simple conteneur** (Home Assistant sans Superviseur, voir le `docker-compose.yml` du dépôt), les mêmes
réglages sont des variables d'environnement : `MCP_URL`, `HEURE_SYNC`, `HEURES_RELEVE`, `VICTORIAMETRICS_URL`,
`IMPORTER_DEPUIS`. `HA_WEBHOOK_URL` (l'adresse complète du webhook, `http://<home-assistant>:8123/api/webhook/<identifiant>`)
remplace `webhook_id`. Le capteur du menu du jour, `sensor.caddie_menu`, que l'add-on écrit par le Superviseur,
demande `HA_URL` (`http://<home-assistant>:8123`) et `HA_TOKEN` (un jeton d'accès de longue durée) ; sans eux, pas
de capteur. Les données sont dans le dossier monté sur `/data`, et l'écran, sans mot de passe, sur le port 8588.

## Ce que fait le service

| Quand | Quoi |
|---|---|
| `heure_sync` | nouvelles commandes, produits habituels, panier, recalcul des cadences |
| `heures_releve` | disponibilité, prix, promotions, panier |
| `POST /actualiser` | le même relevé, tout de suite |
| `POST /panier` `{"articles": […]}` | ajoute les articles au panier du Drive (texte de la liste de courses) ; l'écran envoie `{"produits": [{"id", "libelle", "qte"}]}` |
| `PUT /api/selection` | enregistre la sélection en cours de l'écran |
| `POST /api/menus` | les menus de la semaine : `{"op": "ajouter", "jour": "AAAA-MM-JJ", "moment": "matin", "midi" ou "soir", "nom", "type": "principal", "garniture" ou "autre", "reserves": true pour ne mettre dans la sélection que ce que les réserves n'ont pas}`, `{"op": "retirer", "id"}`, `{"op": "deplacer", "id", "jour", "moment"}`, `{"op": "type", "id", "type"}`, `{"op": "courses", "id", "voulu": true ou false}`, `{"op": "proposer", "lundi": "AAAA-MM-JJ", "remplace": [identifiants], "sauf": [noms]}` (remplit les dîners vides de la semaine), `{"op": "oublier", "ids": [identifiants]}` (retire ces repas), `{"op": "pas-mange", "id"}` (le plat quitte sa case et attend d'être replacé) ; rend le carnet à jour |
| `POST /api/reserves` | les réserves : `{"op": "ajouter", "articles": [{"nom" ou "libelle", "produit", "lieu": "frigo", "congelateur" ou "placard", "qte", "date": "AAAA-MM-JJ"}], "commande"}`, `{"op": "changer", "id", "nom", "lieu", "qte", "date"}`, `{"op": "retirer", "id"}`, `{"op": "ecarter", "commande"}`, `{"op": "manges", "repas": identifiant, "articles": [{"id", "qte"}]}` (retire ce qu'un repas passé a consommé ; liste vide : tout y est encore) ; rend les réserves à jour (`GET /api/reserves` les rend sans rien changer) |
| `GET /api/reserves/commande?id=…` | les produits d'une commande, avec la place proposée pour chacun |
| `GET /api/reserves/cuisiner` | les recettes du carnet qui utilisent ce qu'il y a dans les réserves : ce qu'on a, ce qui manque |
| `GET /api/reserves/idees?q=…` | des recettes cherchées sur Marmiton avec ces ingrédients (nom, lien, photo) ; une page du site par recherche et par jour |
| `GET /api/a-completer` | les ingrédients sans produit de toutes les recettes, avec pour chacun les produits déjà achetés qui portent son nom |
| `POST /api/recette/lire` `{"lien": "https://…"}` | lit la recette de la page (son nom, le nombre de personnes, ses ingrédients et, pour chacun, les produits déjà achetés qui portent ce nom) ; rien n'est enregistré |
| `POST /api/actualiser`, `POST /api/panier/retirer` | comme `/actualiser` et `/panier/retirer`, mais attendent la fin et rendent l'état à jour (pour l'écran) |
| `POST /api/panier/relire` | relit seulement le panier (bouton de l'écran) |
| `POST /vider-panier` | retire tout du panier |
| `POST /panier/retirer` | retire du panier les produits nommés : `{"produits": ["libellé"]}` |

Les passages automatiques s'arrêtent tant que le site refuse (session perdue, contrôle anti-robot) et reprennent au
premier « Actualiser » réussi. Cas particulier, le captcha : quand le navigateur de la stack en affiche un, l'état
passe à « captcha », plus rien n'est demandé au site, et l'add-on regarde toutes les deux minutes si le captcha a
été résolu (question posée au navigateur, pas au site) ; il refait alors un relevé de lui-même. Même chose pour un
compte déconnecté : toutes les deux minutes, l'add-on demande au navigateur si le compte est de nouveau connecté et
refait un relevé dès qu'il l'est, sans attendre « Actualiser ». Il faut pour cela un serveur MCP dont l'outil
`get_session` donne une ligne « Compte : » (correctif 0012 de mcp-leclerc-drive) ; sinon, il attend « Actualiser ».
Le navigateur ne dit l'état du compte qu'au chargement d'une page : sa réponse n'est crue que pour une page chargée
après la perte de la session, pour qu'un relevé raté n'en relance pas un toutes les deux minutes. Depuis Home Assistant, l'add-on se joint par son nom d'hôte interne, port 8588.

## Données

Dans `/data` (sauvegardé avec l'add-on) : `commandes.json` (historique lu), `etat.json`, `listes.json`,
`recettes.json` (le carnet ; l'ancien est gardé dans `recettes.json.bak` à chaque enregistrement, et le carnet d'avant
la première modification de chaque jour dans `recettes-AAAA-MM-JJ.json`, trente jours gardés : pour revenir en
arrière, remettre ce fichier à la place de `recettes.json` et redémarrer l'add-on), `selection.json`
(ce qui est choisi et pas encore envoyé), `menus.json` (les plats notés jour par jour), `reserves.json` (ce qu'il y a au frigo, au congélateur et dans les placards), `visuels.json` (photo, rayon et fiche de chaque produit vu), `magasin.json`
(les rayons ouverts ces trois derniers jours), `prix.json` (le prix en rayon de chaque produit, un point à chaque changement).
