#!/usr/bin/env node
// Service « courses Leclerc » : fait le lien entre le serveur MCP E.Leclerc Drive et Home Assistant, sans IA.
//
// Deux façons de le faire tourner, avec le même fichier :
//   - en add-on Home Assistant (« Caddie ») : réglages lus dans /data/options.json, écran dans le menu de HA, état
//     envoyé à HA par le Superviseur ;
//   - en simple conteneur, à côté de la stack mcp-leclerc-drive : réglages par variables d'environnement.
// Dans les deux cas le navigateur et le serveur MCP sont ceux de la stack mcp-leclerc-drive (MCP_URL).
//
//   Chaque matin : lit les commandes passées, les produits habituels (prix, promotions) et le panier, calcule
//   la cadence d'achat de chaque produit, puis pousse le résultat à Home Assistant par un webhook.
//   Dans la journée et à la demande de HA (POST /actualiser) : relit seulement disponibilité, prix, promotions
//   et panier, et renvoie les listes.
//   À la demande de HA (POST /panier) : ajoute au panier Leclerc les articles de la liste de courses.
//   À la demande de HA (POST /vider-panier) : retire tout du panier Leclerc (bouton « Reset »).
//   Carnet (recettes.json, dans le dossier des données), relu à chaque calcul : les recettes (chaque plat est une
//   liste de produits) et les besoins de fond de maison (eau, coton, papier toilette…) dont la cadence est suivie
//   par famille de produits et non produit par produit. Il se modifie depuis l'écran servi à la racine (carnet.html,
//   API sous /api/) : plus besoin d'éditer le fichier à la main.
//   Menus de la semaine (menus.json) : les plats notés jour par jour dans l'écran. Un plat dont la recette est au
//   carnet met ses ingrédients dans la sélection ; rien ne part au panier pour autant.
//   Recette lue sur la page d'un lien (application Moulinex, sites de cuisine) : ses ingrédients, tels que la
//   page les annonce aux moteurs de recherche, avec les produits déjà achetés qui portent leur nom.
//   Réserves (reserves.json) : ce qu'il y a au frigo, au congélateur et dans les placards, noté dans l'écran ou
//   repris d'une commande. Elles disent quoi cuisiner : les recettes du carnet qui les utilisent, et des idées
//   cherchées sur un site de cuisine à partir de quelques ingrédients.
//
// Aucun secret de Home Assistant n'est stocké ici, à part l'adresse du webhook, qui ne permet que de
// remplacer le contenu des listes « À racheter », « Promos », « Recettes » et « Besoin de… ? ».
//
// Node 22, aucune dépendance.

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 8588);
const DONNEES = process.env.DATA_DIR ?? "/data";
// Réglages de l'add-on (écrits par le Superviseur de Home Assistant) ; absents hors add-on.
const OPTIONS = (() => {
  try {
    return JSON.parse(readFileSync(join(DONNEES, "options.json"), "utf8"));
  } catch {
    return {};
  }
})();
const reglage = (option, variable, defaut) =>
  OPTIONS[option] != null && OPTIONS[option] !== "" ? String(OPTIONS[option]) : (process.env[variable] ?? defaut);
const MCP_URL = reglage("mcp_url", "MCP_URL", "http://host.docker.internal:8587/mcp");
// En add-on, le webhook de HA est joint par le Superviseur (pas de certificat ni d'adresse à connaître) ; sinon par
// son adresse complète.
const JETON_SUPERVISEUR = process.env.SUPERVISOR_TOKEN ?? "";
const WEBHOOK =
  JETON_SUPERVISEUR && OPTIONS.webhook_id
    ? `http://supervisor/core/api/webhook/${encodeURIComponent(OPTIONS.webhook_id)}`
    : (process.env.HA_WEBHOOK_URL ?? "");
// Où écrire l'état du capteur du menu du jour : par le Superviseur en add-on ; en simple conteneur, par l'adresse
// de Home Assistant et un jeton d'accès de longue durée (HA_URL et HA_TOKEN). Sans l'un ni l'autre, pas de capteur.
const HA_ETATS = JETON_SUPERVISEUR
  ? { adresse: "http://supervisor/core/api/states/", jeton: JETON_SUPERVISEUR }
  : process.env.HA_URL && process.env.HA_TOKEN
    ? { adresse: process.env.HA_URL.replace(/\/$/, "") + "/api/states/", jeton: process.env.HA_TOKEN }
    : null;
// Reprise des données d'une autre installation du service (passage d'un conteneur à l'add-on) : son adresse.
const IMPORTER = reglage("importer_depuis", "IMPORTER_DEPUIS", "").replace(/\/$/, "");
// Le carnet vit dans les données (il est modifié depuis l'écran). GRAINE : carnet de départ, recopié une seule fois
// si les données n'en ont pas encore (c'était l'ancien emplacement, en lecture seule).
const RECETTES = join(DONNEES, "recettes.json");
const GRAINE = process.env.RECETTES ?? "/app/recettes.json";
const ECRAN = fileURLToPath(new URL("./carnet.html", import.meta.url));
// Facultatif : une base VictoriaMetrics (ou Prometheus qui accepte l'import) où écrire les prix relevés, pour en
// suivre l'évolution dans Grafana. Vide : rien n'est écrit.
const MESURES = reglage("victoriametrics_url", "VICTORIAMETRICS_URL", "").replace(/\/$/, "");
const HEURE_SYNC = reglage("heure_sync", "HEURE_SYNC", "06:15");
const HEURES_RELEVE = reglage("heures_releve", "HEURES_RELEVE", "08:30,11:00,13:30,16:00,18:30")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);
const FUSEAU = process.env.TZ ?? "Europe/Paris";
// Pause entre deux lectures de détail de commande : le premier chargement en lit plus de cent, il doit
// ressembler à quelqu'un qui feuillette son historique, pas à une rafale (DataDome).
const PAUSE_DETAIL_MS = Number(process.env.PAUSE_DETAIL_MS ?? 8000);
const MAX_A_RACHETER = 70;

const journal = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- stockage

mkdirSync(DONNEES, { recursive: true });
if (!existsSync(RECETTES) && existsSync(GRAINE)) copyFileSync(GRAINE, RECETTES);

// Premier démarrage avec « importer_depuis » : l'historique des commandes, l'état et le carnet sont repris de
// l'autre installation (GET /api/export) au lieu d'être relus sur le site (une centaine de commandes = une vingtaine de minutes).
let importRate = false;
if (IMPORTER && !existsSync(join(DONNEES, "commandes.json"))) {
  try {
    const r = await fetch(IMPORTER + "/api/export", { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const fichiers = await r.json();
    for (const nom of ["commandes.json", "etat.json", "listes.json", "recettes.json", "visuels.json", "prix.json", "menus.json", "reserves.json"]) {
      if (fichiers[nom] && (nom !== "recettes.json" || !existsSync(RECETTES))) {
        writeFileSync(join(DONNEES, nom), JSON.stringify(fichiers[nom]));
      }
    }
    journal(`données reprises de ${IMPORTER} : ${Object.keys(fichiers["commandes.json"] ?? {}).length} commandes`);
  } catch (e) {
    importRate = true;
    journal(`reprise des données de ${IMPORTER} impossible (${e.message}) : aucun chargement lancé, corriger puis redémarrer`);
  }
}
const lire = (nom, defaut) => {
  const f = join(DONNEES, nom);
  if (!existsSync(f)) return defaut;
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch (e) {
    journal(`fichier ${nom} illisible (${e.message}), ignoré`);
    return defaut;
  }
};
// Écriture atomique : un arrêt pendant l'écriture ne doit pas laisser un historique tronqué.
const ecrire = (nom, valeur) => {
  const f = join(DONNEES, nom);
  writeFileSync(f + ".tmp", JSON.stringify(valeur));
  renameSync(f + ".tmp", f);
};

/** { [order_id]: { numero, date: "AAAA-MM-JJ", total, nb, lignes: [{ id, libelle, qte, total }] | undefined } } */
const commandes = lire("commandes.json", {});
/** Dernier relevé du catalogue et du panier, dernier remplissage, état du service. */
const etat = lire("etat.json", { habituels: [], panier: null, remplissage: null, etat: "demarrage", message: "" });
let listes = lire("listes.json", { a_racheter: [], promos: [], recettes: [], besoins: [], maj: null });
/**
 * Photo, rayon et fiche de chaque produit vu : { [id]: { image, rayon, url } }. Gardés à part de l'état : un produit
 * sorti des « produits habituels » (plat d'hiver, ancienne recette) garde ainsi sa photo dans l'écran.
 */
const visuels = lire("visuels.json", {});
/**
 * Les rayons du magasin parcourus depuis l'écran : { rayons: { lu, liste }, noeuds: { [id]: { lu, nom, parent,
 * familles, produits } } }. Un rayon ou une famille n'est lu sur le site qu'à la demande, quand on l'ouvre, et une
 * fois par jour au plus : le magasin compte seize mille produits, il n'est pas question de tout relire chaque nuit.
 */
const magasin = lire("magasin.json", { rayons: null, noeuds: {} });
// Ce que le Drive répond quand on lui demande un produit sorti des « produits habituels » : { [id]: { lu, meme, autres } }.
magasin.verifs ??= {};
// Les produits sans photo déjà demandés au Drive, et quand : { [id]: date }. Voir chercherPhotosManquantes.
magasin.photos ??= {};
/** Photos cherchées après chaque relevé automatique (0 : jamais), et jours d'attente avant de redemander un produit resté sans photo. */
const PHOTOS_PAR_RELEVE = Number(process.env.PHOTOS_PAR_RELEVE ?? 1);
const PHOTO_REESSAI_J = 30;
/**
 * Le prix en rayon de chaque produit habituel au fil des jours : { [id]: [[jour, prix, prix remisé ?], …] }, un point
 * chaque fois qu'il change. Avec ce qui a été payé à chaque achat, c'est l'histoire du prix montrée dans l'écran.
 */
const prixVus = lire("prix.json", {});
/** Ce qui est choisi dans l'écran et pas encore envoyé au panier : partagé entre le téléphone et l'ordinateur. */
let selection = lire("selection.json", { produits: [], plats: [], sans: [], enPlus: [] });
selection.produits ??= [];
selection.plats ??= [];
/**
 * Les menus : { repas: [{ id, jour: "AAAA-MM-JJ", moment: "midi" | "soir", nom, courses, ajoutes?, envoyeLe? }] }.
 * « courses » dit où en sont les ingrédients du plat : « auto » (à mettre dans la sélection dès que sa recette est
 * connue), « selection » (ils y sont : « ajoutes » garde ce qui a été mis, pour le retirer tel quel), « envoye »
 * (partis au Drive le jour « envoyeLe ») ou « non » (pas dans les courses).
 */
const menus = lire("menus.json", { repas: [] });
if (!Array.isArray(menus.repas)) menus.repas = [];
/**
 * Les réserves de la maison : { articles: [{ id, nom, libelle?, produit?, lieu: "frigo" | "congelateur" | "placard",
 * qte, date?: "AAAA-MM-JJ" (à consommer avant), depuis: "AAAA-MM-JJ" (rangé là ce jour-là) }], rangees: [order_id] }.
 * « libelle » et « produit » relient l'article à un produit du Drive (photo, rapprochement avec les recettes) ; sans
 * eux c'est un texte libre (restes, légumes du marché). « rangees » : les commandes déjà rangées ou écartées.
 */
const reserves = lire("reserves.json", { articles: [], rangees: [] });
if (!Array.isArray(reserves.articles)) reserves.articles = [];
if (!Array.isArray(reserves.rangees)) reserves.rangees = [];
let activite = "au repos";
let releveDemande = false;

// ---------------------------------------------------------------- client MCP

/** Outils du serveur MCP qui ne font que lire : les seuls qu'on se permet de rejouer après un échec réseau. */
const LECTURES = new Set(["list_past_orders", "get_past_order", "list_usual_products", "get_cart", "search_product"]);

/** Ouvre une session MCP, appelle `fn(outil)` puis ferme la session (ce qui arrête son processus serveur). */
async function sessionMcp(fn) {
  let sid;
  let id = 0;
  const rpc = async (method, params, notification = false) => {
    const corps = { jsonrpc: "2.0", method, params };
    if (!notification) corps.id = ++id;
    const r = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(sid ? { "mcp-session-id": sid } : {}),
      },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(180_000),
    });
    sid ??= r.headers.get("mcp-session-id");
    const texte = await r.text();
    if (notification) return undefined;
    const ligne = texte.split("\n").filter((l) => l.startsWith("data:")).pop();
    try {
      return JSON.parse(ligne ? ligne.slice(5) : texte);
    } catch {
      throw new Error(`réponse illisible du serveur MCP (HTTP ${r.status})`);
    }
  };
  await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "leclerc-courses", version: "1" },
  });
  await rpc("notifications/initialized", {}, true);
  const appeler = async (nom, args) => {
    const r = await rpc("tools/call", { name: nom, arguments: args });
    if (r.error) throw new Error(r.error.message);
    const texte = (r.result?.content ?? []).map((c) => c.text).join("\n");
    if (r.result?.isError) throw new Error(texte.replace(/^Erreur : /, ""));
    return texte;
  };
  // Après une demi-heure sans rien demander au navigateur, sa première requête échoue (« Failed to fetch ») et la
  // suivante passe : constaté trois fois le 11/11/2026 (relevé, puis recherche au catalogue). Une lecture est donc
  // retentée une fois. Jamais une écriture (ajout ou retrait au panier) : on ne sait pas si elle est partie.
  const outil = async (nom, args = {}) => {
    try {
      return await appeler(nom, args);
    } catch (e) {
      if (!LECTURES.has(nom) || !/Failed to fetch/i.test(e.message)) throw e;
      journal(`${nom} : requête du navigateur échouée, nouvel essai`);
      await pause(1500);
      return appeler(nom, args);
    }
  };
  try {
    return await fn(outil);
  } finally {
    await fetch(MCP_URL, { method: "DELETE", headers: { "mcp-session-id": sid } }).catch(() => {});
  }
}

// Une seule tâche à la fois : la synchronisation et le remplissage du panier pilotent le même navigateur.
let file = Promise.resolve();
const enFile = (nom, fn) => {
  const tache = file.then(async () => {
    activite = nom;
    try {
      return await fn();
    } finally {
      activite = "au repos";
    }
  });
  file = tache.catch(() => {});
  return tache;
};

// ---------------------------------------------------------------- lecture des réponses du serveur MCP
// Le serveur répond en texte : une ligne par élément. Les formats viennent de src/index.ts (upstream + patches).

const euros = (s) => {
  const chiffres = String(s ?? "").replace(/[^\d,.]/g, "").replace(",", ".");
  // Number("") vaut 0 : un montant absent doit rester absent, pas devenir « 0,00 € ».
  const n = chiffres ? Number(chiffres) : NaN;
  return Number.isFinite(n) ? n : null;
};
const iso = (jjmmaaaa) => jjmmaaaa.replace(/(\d{2})\/(\d{2})\/(\d{4})/, "$3-$2-$1");

/** « • N°12345678 — 05/01/2026 — 54,20 € — 23 produits (order_id=…) » */
function lireCommandes(texte) {
  const out = [];
  for (const l of texte.split("\n")) {
    const id = /\(order_id=([^)]+)\)\s*$/.exec(l)?.[1];
    const date = /(\d{2}\/\d{2}\/\d{4})/.exec(l)?.[1];
    if (!l.startsWith("•") || !id || !date) continue;
    out.push({
      id,
      numero: /N°(\d+)/.exec(l)?.[1] ?? null,
      date: iso(date),
      total: euros(/— ([\d.,]+) €/.exec(l)?.[1]),
      nb: Number(/(\d+) produits?/.exec(l)?.[1]) || null,
    });
  }
  return out;
}

/** « • 2× Libellé — 7,58 € — 3,79 €/u id=120801 » */
function lireLignesCommande(texte) {
  const out = [];
  for (const l of texte.split("\n")) {
    const m = /^• (\d+)× (.*) id=(\d+)$/.exec(l);
    if (!m) continue;
    const morceaux = m[2].split(" — ");
    const iPrix = morceaux.findIndex((p) => /^[\d\s.,]+€(\/u)?$/.test(p.trim()));
    out.push({
      id: m[3],
      libelle: (iPrix < 0 ? morceaux : morceaux.slice(0, iPrix)).join(" — ").trim(),
      qte: Number(m[1]),
      total: iPrix < 0 ? null : euros(morceaux[iPrix]),
    });
  }
  return out;
}

/** Le nom que le connecteur donne à un produit dont le site ne dit rien : pas un vrai produit pour Caddie. */
const sansFiche = (p) => p?.libelle === `Produit ${p?.id}`;

/** « Libellé — 3.45 € [7,84 € / kg] 📦 2 × 125 g ⚠️ indisponible 🏷️ promo : 2.28 € remise déduite — Avantage… id=196686 » */
function lireProduits(texte) {
  const out = [];
  for (const l of texte.split("\n")) {
    const m = /^(.*?) — (\d+(?:\.\d+)?) €(.*) id=(\d+)$/.exec(l);
    if (!m) continue;
    // Un produit qu'on vient de mettre au panier sans qu'il soit un « produit habituel » est listé par le site sans
    // nom ni prix ; le connecteur l'appelle alors « Produit <numéro> », à 0 €. Ce n'est pas une fiche : on l'ignore,
    // et le produit reste connu par l'historique des commandes ou la recette, comme avant d'être au panier.
    if (sansFiche({ libelle: m[1].trim(), id: m[4] })) continue;
    const reste = m[3];
    const promo = /🏷️ promo : (.*)$/.exec(reste)?.[1]?.trim() ?? null;
    // Rayon, photo et fiche du produit : présents quand l'outil est appelé avec « details » (correctif 0009 de la
    // stack mcp-leclerc-drive). Sans eux, l'écran montre un emplacement vide à la place de la photo.
    const image = /🖼 (\S+)/.exec(reste)?.[1] ?? null;
    const url = /🔗 (\S+)/.exec(reste)?.[1] ?? null;
    const rayon = /🗂 (.*?)(?= 🖼| 🔗| Nutri-Score| ⚠️| 🏷️|$)/.exec(reste)?.[1]?.trim() || null;
    // Un prix remisé n'existe que pour les remises immédiates ; les tickets et les lots n'en ont pas.
    const remise = promo ? /^([\d.]+) € remise déduite/.exec(promo)?.[1] : null;
    out.push({
      id: m[4],
      libelle: m[1].trim(),
      prix: Number(m[2]),
      prixUnite: /\[([^\]]+)\]/.exec(reste)?.[1] ?? null,
      // Composition du paquet quand le site la donne (« 2 × 125 g ») : le libellé ne dit pas toujours combien de pièces.
      lot: /📦 (\d+ × [\d.,]+ [a-zA-Z]+)/.exec(reste)?.[1] ?? null,
      dispo: !reste.includes("⚠️ indisponible"),
      promo,
      prixPromo: remise ? Number(remise) : null,
      rayon,
      image,
      url,
    });
  }
  return out;
}

/** « • Boucherie (≈93 produits) 🖼 https://… id=284325 » : un rayon ou une famille de rayon (outil browse_aisle). */
function lireRayons(texte) {
  const out = [];
  for (const l of texte.split("\n")) {
    const m = /^• (.*?)(?: \(≈(\d+) produits\))?(?: 🖼 (\S+))? id=(\d+)$/.exec(l);
    if (m) out.push({ id: m[4], nom: m[1].trim(), nb: m[2] ? Number(m[2]) : null, image: m[3] ?? null });
  }
  return out;
}

/** « • 1× Libellé — 6.30 € (id=2613) » … « Total : 6.30 € » */
function lirePanier(texte) {
  const lignes = [];
  for (const l of texte.split("\n")) {
    const m = /^• (\d+)× (.*) — ([\d.]+) € \(id=(\d+)\)(.*)$/.exec(l);
    if (m) {
      lignes.push({
        id: m[4], libelle: m[2], qte: Number(m[1]), total: Number(m[3]),
        image: /🖼 (\S+)/.exec(m[5])?.[1] ?? null,
        url: /🔗 (\S+)/.exec(m[5])?.[1] ?? null,
        rayon: /🗂 (.*?)(?= 🖼| 🔗|$)/.exec(m[5])?.[1]?.trim() || null,
      });
    }
  }
  return { lignes, total: euros(/Total : ([\d.]+) €/.exec(texte)?.[1]) ?? 0 };
}

// ---------------------------------------------------------------- analyse de régularité

/** Clé de rapprochement d'un libellé : sans accents, sans ponctuation, en minuscules. */
const cle = (libelle) =>
  libelle
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const jour = (dateIso) => Math.round(Date.parse(dateIso + "T12:00:00Z") / 86_400_000);
const aujourdhui = () =>
  jour(new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU })); // sv-SE = AAAA-MM-JJ
const mediane = (v) => {
  if (!v.length) return null;
  const t = [...v].sort((a, b) => a - b);
  const m = t.length >> 1;
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
};

/**
 * Regroupe les achats par produit et calcule pour chacun sa cadence.
 *
 * Un produit change d'identifiant au fil du temps (nouvelle fiche au catalogue, même libellé) : les achats
 * sont donc réunis dès qu'ils partagent un identifiant OU un libellé, pas sur l'identifiant seul.
 *
 * Pour chaque produit :
 *   - intervalle  = médiane des écarts (en jours) entre ses neuf derniers achats ;
 *   - régulier    = au moins 4 achats, et des écarts assez stables (écart absolu médian ≤ 60 % de l'intervalle),
 *                   ou bien présent dans au moins 6 des 10 dernières commandes ;
 *   - abandonné   = plus acheté depuis plus de 2 intervalles, alors que 4 commandes au moins ont été passées sans lui ;
 *   - à racheter  = régulier, pas abandonné, encore au catalogue, et son échéance tombe avant la prochaine
 *                   commande probable.
 */
function analyser() {
  const parent = new Map();
  const racine = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r);
    parent.set(x, r);
    return r;
  };
  const unir = (a, b) => parent.set(racine(a), racine(b));

  const achats = [];
  const avecLignes = Object.entries(commandes)
    .filter(([, c]) => Array.isArray(c.lignes) && c.lignes.length)
    .sort(([, a], [, b]) => a.date.localeCompare(b.date));
  for (const [idCommande, c] of avecLignes) {
    for (const l of c.lignes) {
      unir("id:" + l.id, "l:" + cle(l.libelle));
      achats.push({ commande: idCommande, j: jour(c.date), ...l });
    }
  }
  etat.habituels.forEach((h, rang) => {
    unir("id:" + h.id, "l:" + cle(h.libelle));
    h.rang = rang; // l'ordre de la page « produits habituels » suit les rayons du magasin
  });

  const joursCommandes = [...new Set(avecLignes.map(([, c]) => jour(c.date)))];
  const ecartsCommandes = joursCommandes.slice(-21).map((j, i, t) => (i ? j - t[i - 1] : null)).filter((e) => e);
  const rythme = mediane(ecartsCommandes) ?? 7; // intervalle habituel entre deux commandes
  const dernieres = new Set(avecLignes.slice(-10).map(([id]) => id));
  const j0 = aujourdhui();

  const groupes = new Map();
  for (const a of achats) {
    const r = racine("id:" + a.id);
    if (!groupes.has(r)) groupes.set(r, { achats: [], habituel: null, cles: new Set() });
    groupes.get(r).achats.push(a);
    groupes.get(r).cles.add(cle(a.libelle));
  }
  for (const h of etat.habituels) {
    const r = racine("id:" + h.id);
    if (!groupes.has(r)) groupes.set(r, { achats: [], habituel: null, cles: new Set() });
    const g = groupes.get(r);
    g.cles.add(cle(h.libelle));
    // Plusieurs fiches pour un même groupe : on garde celle qui est disponible, sinon la première.
    if (!g.habituel || (!g.habituel.dispo && h.dispo)) g.habituel = h;
  }

  const produits = [];
  for (const g of groupes.values()) {
    const jours = [...new Set(g.achats.map((a) => a.j))].sort((a, b) => a - b);
    const dernierAchat = g.achats[g.achats.length - 1];
    const recents = jours.slice(-9);
    const ecarts = recents.slice(1).map((j, i) => j - recents[i]);
    const intervalle = mediane(ecarts);
    const dispersion = intervalle ? mediane(ecarts.map((e) => Math.abs(e - intervalle))) / intervalle : null;
    const presence = dernieres.size
      ? new Set(g.achats.filter((a) => dernieres.has(a.commande)).map((a) => a.commande)).size / dernieres.size
      : 0;
    const depuis = jours.length ? j0 - jours[jours.length - 1] : null;
    // Quatre achats au moins : avec trois, deux écarts qui se ressemblent par hasard suffisaient à faire
    // un « régulier tous les 150 jours » (constaté sur l'historique réel le 10/11/2026).
    const regulier = jours.length >= 4 && (dispersion <= 0.6 || presence >= 0.6);
    // Abandonné : deux intervalles ont passé ET au moins quatre commandes ont été faites sans lui. Avec une
    // commande tous les trois jours, sauter un cycle entier est un choix, pas un oubli : c'est un produit
    // remplacé (une eau par une autre) ou une saison finie (fruits d'été, grillades). La seconde condition
    // protège le retour de vacances : trois semaines sans commande ne font pas tout abandonner.
    const commandesDepuis = jours.length ? joursCommandes.filter((j) => j > jours[jours.length - 1]).length : 0;
    const abandonne = intervalle != null && depuis > 2 * intervalle && commandesDepuis >= 4;
    const qtes = g.achats.slice(-6).map((a) => a.qte);
    produits.push({
      id: g.habituel?.id ?? dernierAchat?.id,
      libelle: g.habituel?.libelle ?? dernierAchat?.libelle,
      cle: cle(g.habituel?.libelle ?? dernierAchat?.libelle ?? ""),
      // Tous les libellés sous lesquels ce produit a été vu (la fiche est parfois renommée) : une recette ou une
      // ligne de la liste de courses écrite avec un ancien libellé retrouve quand même le produit.
      alias: [...g.cles],
      rang: g.habituel?.rang ?? 1e6,
      auCatalogue: Boolean(g.habituel),
      prix: g.habituel?.prix ?? null,
      prixUnite: g.habituel?.prixUnite ?? null,
      lot: g.habituel?.lot ?? null,
      dispo: g.habituel?.dispo ?? null,
      promo: g.habituel?.promo ?? null,
      prixPromo: g.habituel?.prixPromo ?? null,
      nbAchats: jours.length,
      // Ce qui a été payé à chaque achat (prix d'une pièce = total de la ligne / quantité), du plus ancien au plus
      // récent : pour dire si le prix a monté ou baissé depuis, et pour l'historique des prix.
      paye: g.achats
        .filter((a) => a.total != null && a.qte > 0)
        .map((a) => ({ commande: a.commande, date: commandes[a.commande].date, prix: Math.round((a.total / a.qte) * 100) / 100, qte: a.qte })),
      jours, // jours d'achat (numéros de jour), pour calculer la cadence d'une famille de produits
      intervalle,
      depuis,
      presence,
      regulier,
      abandonne,
      commandesDepuis,
      // Hors catalogue (absent de la page « produits habituels ») : la fiche n'existe plus au magasin, on ne
      // peut ni la commander ni en connaître le prix, donc on ne la propose pas.
      aRacheter: regulier && !abandonne && Boolean(g.habituel) && depuis + rythme / 2 >= intervalle,
      qte: Math.max(1, Math.round(mediane(qtes) ?? 1)),
    });
  }
  return { produits, rythme, nbCommandes: avecLignes.length };
}

const fr = (n) => String(n).replace(".", ",");
const cadence = (p) =>
  p.intervalle == null
    ? null
    : `tous les ~${Math.round(p.intervalle)} j, dernier achat il y a ${p.depuis} j`;
const offre = (promo) =>
  promo
    .replace(/\s*Offre réservée aux porteurs de la Carte E\.Leclerc\.?/i, "")
    .replace(/,? profitez-en !?/i, "")
    .replace(/^([\d.]+) € remise déduite — /, "")
    .trim();

/** Les produits réguliers arrivés à échéance, dans l'ordre des rayons, les indisponibles du moment à la fin. */
function produitsARacheter(produits, famille) {
  return produits
    .filter((p) => p.aRacheter && p.id && p.libelle && !famille.has(p))
    .sort((a, b) => (a.dispo === false) - (b.dispo === false) || a.rang - b.rang)
    .slice(0, MAX_A_RACHETER);
}

/** Les produits déjà achetés qui sont en promotion : ceux à racheter d'abord, puis les réguliers, puis le reste. */
function produitsEnPromo(produits) {
  const poids = (p) => (p.aRacheter ? 0 : p.regulier && !p.abandonne ? 1 : 2);
  return produits
    .filter((p) => p.promo && p.auCatalogue && p.dispo !== false)
    .sort(
      (a, b) =>
        poids(a) - poids(b) ||
        (b.intervalle ? b.depuis / b.intervalle : 0) - (a.intervalle ? a.depuis / a.intervalle : 0) ||
        a.rang - b.rang,
    );
}

/** Construit les deux listes envoyées à Home Assistant : { s: texte de l'article, d: explication }. */
function construireListes() {
  const { produits, rythme, nbCommandes, carnet } = produitsConnus();
  // Carnet illisible (faute de frappe dans le JSON) : on garde les recettes et les besoins du dernier calcul.
  const recettes = carnet ? construireRecettes(carnet.recettes, produits) : (listes.recettes ?? []);
  const besoins = carnet
    ? construireBesoins(carnet.besoins, produits, rythme)
    : { liste: listes.besoins ?? [], famille: new Set() };

  // Dans l'ordre des rayons (celui de la page « produits habituels »), les indisponibles du moment à la fin.
  // Les produits d'une famille de besoins (eau, coton…) n'y figurent pas : la question est posée une seule fois,
  // pour la famille, dans « Besoin de… ? ».
  const aRacheter = produitsARacheter(produits, besoins.famille)
    .map((p) => ({
      s: p.libelle,
      d: [
        cadence(p),
        p.prix != null ? `${fr(p.prix.toFixed(2))} €` : null,
        p.qte > 1 ? `qté habituelle ${p.qte}` : null,
        p.promo ? `🏷️ ${offre(p.promo)}` : null,
        p.dispo === false ? "⚠️ indisponible en ce moment" : null,
      ]
        .filter(Boolean)
        .join(" · "),
    }));

  // Promotions : d'abord celles qui tombent sur un produit à racheter, puis sur un produit régulier
  // (le plus proche de son échéance en premier), puis le reste.
  const promos = produitsEnPromo(produits)
    .map((p) => ({
      s: p.libelle,
      d: [
        `🏷️ ${offre(p.promo)}`,
        p.prixPromo != null
          ? `${fr(p.prixPromo.toFixed(2))} € au lieu de ${fr(p.prix.toFixed(2))} €`
          : `${fr(p.prix.toFixed(2))} €`,
        p.aRacheter ? "à racheter" : null,
        p.regulier && !p.abandonne ? cadence(p) : p.nbAchats ? `acheté ${p.nbAchats} fois` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    }));

  listes = {
    a_racheter: aRacheter,
    promos,
    // « lignes » (le détail produit par produit) ne sert qu'à l'écran : Home Assistant n'en a pas besoin.
    recettes: recettes.map(({ lignes, ...r }) => r),
    besoins: besoins.liste,
    maj: new Date().toISOString(),
    rythme,
    nbCommandes,
    nbReguliers: produits.filter((p) => p.regulier && !p.abandonne).length,
  };
  ecrire("listes.json", listes);
  return listes;
}

// ---------------------------------------------------------------- carnet de recettes

/** Libellé sans le poids final (« Pâtes Torsades - 500g » → « Pâtes Torsades »), pour les explications. */
const court = (libelle) => libelle.replace(/\s+-\s*[^-]*$/, "").trim() || libelle;

/** Marque d'un article sans produit attitré : le service ne cherche pas à le deviner, il est à choisir sur le site. */
const A_CHOISIR = " (à choisir)";

/**
 * Les produits possibles d'un ingrédient, dans l'ordre de préférence : [{ libelle, id? }]. Dans le fichier,
 * « produit » est un libellé, ou une liste de libellés et de { libelle, id }. L'identifiant n'est noté que pour un
 * produit choisi au catalogue du Drive et jamais acheté : l'historique ne le connaît pas encore.
 */
const choixDe = (ing) =>
  [ing?.produit]
    .flat()
    .map((c) => (typeof c === "string" ? { libelle: c } : c))
    .filter((c) => typeof c?.libelle === "string" && c.libelle.trim())
    .map((c) => ({ libelle: c.libelle.trim(), ...(/^\d+$/.test(String(c.id ?? "")) ? { id: String(c.id) } : {}) }));

/**
 * L'analyse de l'historique, complétée par les produits du carnet que l'historique ne connaît pas (choisis au
 * catalogue, jamais achetés) : ils doivent être reconnus au moment de remplir le panier. Renvoie aussi le carnet.
 */
function produitsConnus() {
  const analyse = analyser();
  const carnet = lireCarnet();
  const connus = new Set(analyse.produits.flatMap((p) => p.alias));
  for (const r of carnet?.recettes ?? []) {
    for (const ing of Array.isArray(r?.ingredients) ? r.ingredients : []) {
      for (const c of choixDe(ing)) {
        const k = cle(c.libelle);
        if (!c.id || connus.has(k)) continue;
        connus.add(k);
        analyse.produits.push({
          id: c.id, libelle: c.libelle, cle: k, alias: [k], rang: 1e6, auCatalogue: false, prix: null, dispo: null,
          promo: null, prixPromo: null, nbAchats: 0, jours: [], intervalle: null, depuis: null, presence: 0,
          regulier: false, abandonne: false, commandesDepuis: 0, aRacheter: false, qte: 1, paye: [],
        });
      }
    }
  }
  return { ...analyse, carnet };
}

/** L'ordre des recettes, partout où on les montre (écran, liste envoyée à Home Assistant) : alphabétique, « é » avec « e ». */
const parNom = (a, b) => String(a?.nom ?? "").localeCompare(String(b?.nom ?? ""), "fr", { sensitivity: "base", numeric: true });

/** Lit recettes.json : { recettes: […], besoins: […] }, recettes rangées par nom. Renvoie null s'il est illisible. */
function lireCarnet() {
  if (!existsSync(RECETTES)) return { recettes: [], besoins: [] };
  try {
    const carnet = JSON.parse(readFileSync(RECETTES, "utf8"));
    if (!Array.isArray(carnet.recettes)) throw new Error('clé "recettes" absente');
    carnet.recettes.sort(parNom);
    return carnet;
  } catch (e) {
    journal(`recettes.json illisible (${e.message}) : les recettes et besoins précédents sont gardés`);
    return null;
  }
}

/**
 * Besoins de fond de maison (eau, coton, papier toilette…) : ce qu'on rachète sans cesse mais dont la marque ou le
 * format change. Suivre chaque produit séparément trompe : une eau en bonbonne ressort « à racheter » alors qu'une
 * autre eau a été achetée la veille. Ici la cadence est celle de la famille entière (les produits choisis dans
 * l'écran), et on propose le produit de la famille acheté le plus récemment parmi ceux qui sont en rayon. Pas de notion d'abandon : la liste des familles est choisie à la main.
 *
 * Depuis l'écran (0.3.0) une famille est une liste de produits choisis parmi ses achats, plus des mots-clés.
 *
 * Renvoie { liste: [{ s, d }] des besoins arrivés à échéance, famille: Set des produits de toutes les familles,
 * details: une ligne par famille (membres, cadence, échéance) pour l'écran }.
 */
function construireBesoins(definitions, produits, rythme) {
  const liste = [];
  const famille = new Set();
  const details = [];
  const j0 = aujourdhui();
  const parCle = new Map();
  for (const p of produits) if (p.id && p.libelle) for (const k of p.alias) parCle.set(k, p);
  for (const b of Array.isArray(definitions) ? definitions : []) {
    const nom = typeof b?.nom === "string" ? b.nom.trim() : "";
    if (!nom) continue;
    let membres;
    if (Array.isArray(b.produits)) {
      // Famille choisie produit par produit dans l'écran (libellés exacts, actuels ou anciens).
      membres = [...new Set(b.produits.map((l) => (typeof l === "string" ? parCle.get(cle(l)) : null)).filter(Boolean))];
    } else {
      // Ancienne écriture, par mots du libellé : gardée pour un carnet pas encore réenregistré depuis l'écran.
      const phrases = [b?.mots].flat().filter((x) => typeof x === "string").map(mots).filter((m) => m.length);
      const exclus = [b?.sauf].flat().filter((x) => typeof x === "string").flatMap(mots);
      membres = !phrases.length ? [] : produits.filter((p) => {
        if (!p.id || !p.libelle) return false;
        const dans = mots(p.libelle);
        return phrases.some((ph) => ph.every((m) => dans.includes(m))) && !exclus.some((m) => dans.includes(m));
      });
    }
    for (const p of membres) famille.add(p);
    const jours = [...new Set(membres.flatMap((p) => p.jours))].sort((x, y) => x - y);
    const recents = jours.slice(-9);
    const intervalle = jours.length >= 2 ? mediane(recents.slice(1).map((j, i) => j - recents[i])) : null;
    const depuis = jours.length ? j0 - jours[jours.length - 1] : null;
    // Quatre achats au moins pour parler de cadence ; à échéance quand elle tombe avant la prochaine commande probable.
    const du = jours.length >= 4 && depuis + rythme / 2 >= intervalle;
    const detail = { nom, membres, nbAchats: jours.length, intervalle, depuis, du, propose: null };
    details.push(detail);
    if (!du) continue;
    const p = membres
      .filter((x) => x.auCatalogue && x.nbAchats > 0)
      .sort((x, y) => (x.dispo === false) - (y.dispo === false) || x.depuis - y.depuis)[0];
    detail.propose = p ?? null;
    liste.push({
      s: p ? p.libelle : nom + A_CHOISIR,
      d: [
        `${nom} : tous les ~${Math.round(intervalle)} j, dernier achat il y a ${depuis} j`,
        p?.prix != null ? `${fr(p.prix.toFixed(2))} €` : null,
        p?.qte > 1 ? `qté habituelle ${p.qte}` : null,
        p?.promo ? `🏷️ ${offre(p.promo)}` : null,
        p?.dispo === false ? "⚠️ indisponible en ce moment" : null,
        p ? null : "plus aucun produit de cette famille dans mes produits habituels",
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return { liste, famille, details };
}

/**
 * Parmi les produits possibles d'un ingrédient (dans l'ordre de préférence), celui qu'on achèterait aujourd'hui.
 * Un produit jamais acheté (choisi au catalogue) est pris tel quel : on ne sait rien de lui, mais c'est un choix
 * délibéré. Un produit sorti des habituels cède la place à un produit de rechange qui y est.
 */
const produitRetenu = (connus) =>
  connus.find((x) => x.dispo !== false && (x.auCatalogue || x.nbAchats === 0)) ?? connus.find((x) => x.auCatalogue) ?? connus[0];

/**
 * Traduit le carnet en liste pour Home Assistant : { s: nom du plat, d: explication, a: articles à acheter,
 * p: articles du placard }. Les articles sont écrits comme dans « À racheter » (libellé exact, « 2x » devant si la
 * quantité de la recette n'est pas la quantité habituelle) : c'est ce texte que HA met dans la liste de courses.
 *
 * Un ingrédient désigne un produit par son libellé exact, ou plusieurs par ordre de préférence (légume de saison,
 * marque de rechange) : on prend le premier qui est dans les produits habituels du moment et disponible (ou jamais
 * acheté : choisi au catalogue), sinon le premier qui y est, sinon le premier connu. « placard » : produit qu'on a souvent déjà (épices, bouillon).
 * Un ingrédient jamais acheté au Drive s'écrit { texte: "Lentilles vertes 250 g" } : il part dans la liste avec la
 * mention « (à choisir) », comme pense-bête ; le service ne lui cherche aucun produit.
 */
function construireRecettes(carnet, produits) {
  const parCle = new Map();
  for (const p of produits) {
    if (p.id && p.libelle) for (const k of p.alias) parCle.set(k, p);
  }
  const noms = new Set();
  const recettes = [];
  for (const r of Array.isArray(carnet) ? carnet : []) {
    const nom = typeof r?.nom === "string" ? r.nom.trim() : "";
    if (!nom || !Array.isArray(r.ingredients) || noms.has(cle(nom))) continue;
    noms.add(cle(nom));
    const acheter = [];
    const placard = [];
    const lignes = []; // une par ingrédient retenu : { article, placard, texte } ou { article, placard, qte, remplace, …fiche }
    const notes = { placard: [], indispo: [], horsHabituels: [], inconnus: [], aChoisir: [] };
    let prix = 0;
    let sansPrix = 0;
    for (const ing of r.ingredients) {
      if (typeof ing?.texte === "string" && ing.texte.trim()) {
        const libre = ing.texte.trim();
        (ing.placard ? placard : acheter).push(libre + A_CHOISIR);
        (ing.placard ? notes.placard : notes.aChoisir).push(libre);
        lignes.push({ article: libre + A_CHOISIR, placard: Boolean(ing.placard), texte: libre });
        continue;
      }
      const choix = choixDe(ing);
      if (!choix.length) continue;
      const connus = choix.map((c) => parCle.get(cle(c.libelle))).filter(Boolean);
      if (!connus.length) {
        notes.inconnus.push(choix[0].libelle);
        continue;
      }
      const p = produitRetenu(connus);
      const qte = Number.isInteger(ing.qte) && ing.qte > 0 ? ing.qte : 1;
      const article = qte === p.qte ? p.libelle : `${qte}x ${p.libelle}`;
      // « remplace » : le produit préféré de l'ingrédient quand ce n'est pas lui qui a été retenu (indisponible, sorti des habituels).
      const prefere = parCle.get(cle(choix[0].libelle));
      lignes.push({
        ...fiche(p), article, qte, placard: Boolean(ing.placard),
        remplace: prefere && prefere !== p ? court(prefere.libelle) : null,
      });
      if (ing.placard) {
        placard.push(article);
        notes.placard.push(court(p.libelle));
        continue;
      }
      acheter.push(article);
      if (!p.auCatalogue) notes.horsHabituels.push(court(p.libelle));
      else if (p.dispo === false) notes.indispo.push(court(p.libelle));
      if (p.prix != null) prix += qte * (p.prixPromo ?? p.prix);
      else sansPrix++;
    }
    if (!acheter.length && !placard.length && !notes.inconnus.length) continue;
    recettes.push({
      s: nom,
      d: [
        (r.brouillon ? "brouillon à valider · " : "") +
          `${acheter.length} article${acheter.length > 1 ? "s" : ""}` +
          (Number.isFinite(r.personnes) ? ` pour ${r.personnes} personnes` : ""),
        prix
          ? `~${fr(prix.toFixed(2))} €` +
            (sansPrix + notes.aChoisir.length ? ` hors ${sansPrix + notes.aChoisir.length} sans prix connu` : "")
          : null,
        notes.aChoisir.length ? `à choisir sur le site : ${notes.aChoisir.join(", ")}` : null,
        notes.placard.length ? `placard, cochés d'avance : ${notes.placard.join(", ")}` : null,
        notes.indispo.length ? `⚠️ indisponible en ce moment : ${notes.indispo.join(", ")}` : null,
        notes.horsHabituels.length
          ? `❓ plus dans mes produits habituels, cherché au remplissage : ${notes.horsHabituels.join(", ")}`
          : null,
        notes.inconnus.length ? `⚠️ jamais acheté sous ce nom, ignoré : ${notes.inconnus.join(", ")}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      a: acheter,
      p: placard,
      lignes,
    });
  }
  return recettes;
}

// ---------------------------------------------------------------- écran du carnet (API sous /api/)

const fiche = (p) => ({
  libelle: p.libelle, id: p.id, prix: p.prix, lot: p.lot ?? null, dispo: p.dispo, habituel: p.auCatalogue, achats: p.nbAchats,
  depuis: p.depuis, qteHabituelle: p.qte, promo: p.promo ? offre(p.promo) : null,
  prixPromo: p.prixPromo ?? null, prixUnite: p.prixUnite ?? null, intervalle: p.intervalle ?? null,
  image: visuels[p.id]?.image ?? null, rayon: visuels[p.id]?.rayon ?? null, url: visuels[p.id]?.url ?? null,
  ...dernierAchat(p),
  tendance: tendanceDe(p),
});

/** Le prix payé au dernier achat, sa date, et l'écart du prix d'aujourd'hui (remise immédiate déduite) avec lui. */
function dernierAchat(p) {
  const d = p.paye?.[p.paye.length - 1];
  if (!d) return { dernierPrix: null, dernierAchat: null, ecartPrix: null };
  const actuel = p.prixPromo ?? p.prix;
  return { dernierPrix: d.prix, dernierAchat: d.date, ecartPrix: actuel == null ? null : Math.round((actuel - d.prix) * 100) / 100 };
}

/** Le carnet tel que l'écran l'affiche : chaque produit avec ce qu'on sait de lui aujourd'hui. */
function carnetPourEcran() {
  const { produits, rythme, carnet } = produitsConnus();
  if (!carnet) throw new Error("recettes.json est illisible : le corriger à la main avant d'utiliser l'écran");
  const parCle = new Map();
  for (const p of produits) if (p.id && p.libelle) for (const k of p.alias) parCle.set(k, p);
  const voir = (c) => {
    const p = parCle.get(cle(c.libelle));
    return p ? { ...fiche(p), libelle: c.libelle, actuel: p.libelle, connu: true } : { libelle: c.libelle, connu: false };
  };
  const { liste, famille, details } = construireBesoins(carnet.besoins, produits, rythme);
  // Ce que chaque plat enverrait au panier aujourd'hui (même calcul que pour Home Assistant) : l'écran s'en sert
  // pour « Mettre au panier ».
  const calcul = platsDuCarnet(carnet, produits);
  return {
    etat: etat.etat,
    message: etat.message,
    interface: etat.interface ?? null,
    panier: panierPourEcran(),
    menus: menusPourEcran(calcul),
    reserves: reservesPourEcran({ parCle, carnet }),
    recettes: carnet.recettes
      .filter((r) => typeof r?.nom === "string" && Array.isArray(r.ingredients))
      .map((r) => ({
        nom: r.nom, personnes: r.personnes ?? null, brouillon: Boolean(r.brouillon), proposer: r.proposer !== false, lien: r.lien ?? "", source: r.source ?? "",
        acheter: calcul.get(cle(r.nom))?.a ?? [], reserve: calcul.get(cle(r.nom))?.p ?? [],
        lignes: calcul.get(cle(r.nom))?.lignes ?? [],
        ingredients: r.ingredients
          .map((ing) =>
            typeof ing?.texte === "string"
              ? { texte: ing.texte, cherche: nomIngredient(ing.texte), placard: Boolean(ing.placard) }
              : { choix: choixDe(ing).map(voir), qte: Number.isInteger(ing?.qte) && ing.qte > 0 ? ing.qte : 1, placard: Boolean(ing?.placard) },
          )
          .filter((ing) => ing.texte || ing.choix.length),
      })),
    // Une famille = les produits qui la composent, avec sa cadence d'ensemble.
    besoins: details.map((d) => ({
      nom: d.nom,
      produits: [...d.membres].sort((x, y) => (x.depuis ?? 1e9) - (y.depuis ?? 1e9)).map(fiche),
      nbAchats: d.nbAchats,
      intervalle: d.intervalle,
      depuis: d.depuis,
      aEcheance: d.du,
    })),
    nbBesoinsAEcheance: liste.length,
    nbProduitsFamilles: famille.size,
    // L'écran « Faire mes courses » : les mêmes choix que les listes de Home Assistant, produit par produit.
    courses: {
      releve: etat.derniereSync ?? null,
      aRacheter: produitsARacheter(produits, famille).map(fiche),
      promos: produitsEnPromo(produits).map((p) => ({ ...fiche(p), aRacheter: p.aRacheter })),
      besoins: details
        .filter((d) => d.du)
        .map((d) => ({ nom: d.nom, intervalle: d.intervalle, depuis: d.depuis, produit: d.propose ? fiche(d.propose) : null })),
    },
    // La sélection en cours, avec ce qu'on sait aujourd'hui de chaque produit (prix, disponibilité, photo).
    selection: {
      ...selection,
      produits: selection.produits.map((x) => {
        const connu = produits.find((q) => q.id === x.id);
        return connu
          ? { ...fiche(connu), prix: connu.prix ?? x.prix ?? null, qte: x.qte, plat: x.plat ?? null }
          : { ...x, dispo: null, image: visuels[x.id]?.image ?? null, rayon: visuels[x.id]?.rayon ?? null, url: visuels[x.id]?.url ?? null };
      }),
    },
  };
}

/** La sélection reçue de l'écran, ramenée à sa forme : rien d'autre n'est gardé. */
function selectionDepuisEcran(recu) {
  const textes = (v, max) =>
    (Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, 200)).slice(0, max);
  return {
    produits: (Array.isArray(recu?.produits) ? recu.produits : [])
      .filter((x) => /^\d+$/.test(String(x?.id ?? "")) && typeof x?.libelle === "string" && x.libelle.trim())
      .map((x) => ({
        id: String(x.id),
        libelle: x.libelle.trim().slice(0, 200),
        qte: Math.min(30, Math.max(1, Math.round(Number(x.qte)) || 1)),
        prix: Number.isFinite(x.prix) ? x.prix : null,
        // Le plat qui a amené ce produit dans la sélection, pour le ranger sous son nom dans l'écran.
        plat: typeof x.plat === "string" && x.plat.trim() ? x.plat.trim().slice(0, 100) : null,
      }))
      .slice(0, 150),
    plats: textes(recu?.plats, 40),
    sans: textes(recu?.sans, 150),
    enPlus: textes(recu?.enPlus, 150),
  };
}

/** Le panier du Drive au dernier relevé : total, contenu ligne par ligne, et l'heure de ce relevé. */
function panierPourEcran() {
  if (!etat.panier) return null;
  return {
    total: etat.panier.total,
    articles: etat.panier.lignes.reduce((n, l) => n + l.qte, 0),
    lignes: etat.panier.lignes.map((l) => ({
      id: l.id, libelle: l.libelle, qte: l.qte, total: l.total,
      image: l.image ?? visuels[l.id]?.image ?? null, url: l.url ?? visuels[l.id]?.url ?? null,
    })),
    lu: etat.panierLu ?? etat.derniereSync ?? null,
  };
}

const texteCourt = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Vérifie ce que l'écran envoie et le range dans le format du fichier. Lève une erreur lisible sinon. */
function carnetDepuisEcran(recu) {
  if (!Array.isArray(recu?.recettes) || !Array.isArray(recu?.besoins)) throw new Error("carnet incomplet");
  // L'identifiant n'est gardé que pour un produit absent de l'historique d'achats (choisi au catalogue) : pour les
  // autres, le libellé suffit et suit le produit quand sa fiche change d'identifiant.
  const historique = new Set(analyser().produits.flatMap((p) => p.alias));
  if (recu.recettes.length > 300 || recu.besoins.length > 60) throw new Error("carnet trop long");
  const noms = new Set();
  const recettes = recu.recettes.map((r) => {
    const nom = texteCourt(r?.nom, 80);
    if (!nom) throw new Error("une recette n'a pas de nom");
    if (noms.has(cle(nom))) throw new Error(`deux recettes s'appellent « ${nom} »`);
    noms.add(cle(nom));
    if (!Array.isArray(r.ingredients) || r.ingredients.length > 80) throw new Error(`« ${nom} » : ingrédients invalides`);
    const ingredients = r.ingredients.map((ing) => {
      const placard = ing?.placard ? { placard: true } : {};
      if (typeof ing?.texte === "string") {
        const texte = texteCourt(ing.texte, 120);
        if (!texte) throw new Error(`« ${nom} » : un pense-bête est vide`);
        return { texte, ...placard };
      }
      const choix = choixDe({ produit: ing?.choix }).map((c) => (c.id && !historique.has(cle(c.libelle)) ? c : c.libelle));
      if (!choix.length) throw new Error(`« ${nom} » : un ingrédient n'a pas de produit`);
      const qte = Number.isInteger(ing.qte) && ing.qte > 1 && ing.qte <= 30 ? { qte: ing.qte } : {};
      return { produit: choix.length === 1 ? choix[0] : choix, ...qte, ...placard };
    });
    return {
      nom,
      ...(Number.isInteger(r.personnes) && r.personnes > 0 && r.personnes < 100 ? { personnes: r.personnes } : {}),
      ...(r.brouillon ? { brouillon: true } : {}),
      ...(r.proposer === false ? { proposer: false } : {}),
      ...(texteCourt(r.source) ? { source: texteCourt(r.source) } : {}),
      ...(texteCourt(r.lien, 500) ? { lien: texteCourt(r.lien, 500) } : {}),
      ingredients,
    };
  });
  const nomsBesoins = new Set();
  const besoins = recu.besoins.map((b) => {
    const nom = texteCourt(b?.nom, 60);
    if (!nom) throw new Error("un besoin n'a pas de nom");
    if (nomsBesoins.has(cle(nom))) throw new Error(`deux besoins s'appellent « ${nom} »`);
    nomsBesoins.add(cle(nom));
    if (!Array.isArray(b.produits) || b.produits.length > 80) throw new Error(`« ${nom} » : produits invalides`);
    return { nom, produits: [...new Set(b.produits.map((l) => texteCourt(l, 200)).filter(Boolean))] };
  });
  return { recettes: recettes.sort(parNom), besoins };
}

// L'écran enregistre le carnet tout seul, à chaque modification : une erreur de sa part ne doit jamais coûter les
// recettes. Deux protections : un enregistrement qui ferait disparaître plusieurs recettes ou besoins d'un coup est
// refusé (l'écran n'en supprime qu'un à la fois), et le carnet tel qu'il était avant la première modification de
// chaque jour est gardé un mois (recettes-AAAA-MM-JJ.json, dans le dossier des données, donc dans les sauvegardes
// de Home Assistant).
const PERTE_MAX = 2;
const JOURS_DE_CARNET_GARDES = 30;

function garderLeCarnetDuJour() {
  if (!existsSync(RECETTES)) return;
  const copie = join(DONNEES, `recettes-${dateDuJour()}.json`);
  if (existsSync(copie)) return;
  copyFileSync(RECETTES, copie);
  const copies = readdirSync(DONNEES).filter((n) => /^recettes-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  for (const n of copies.slice(0, -JOURS_DE_CARNET_GARDES)) rmSync(join(DONNEES, n), { force: true });
}

/** Home Assistant n'a pas besoin de chaque étape d'une recette qu'on écrit : les listes partent quand l'écran se calme. */
let publicationPrevue = null;
function publierBientot() {
  clearTimeout(publicationPrevue);
  publicationPrevue = setTimeout(() => {
    publicationPrevue = null;
    publier();
  }, 20_000);
}

/** Enregistre le carnet (l'ancien est gardé dans recettes.json.bak), recalcule les listes et les envoie à HA. */
async function enregistrerCarnet(recu) {
  const nouveau = carnetDepuisEcran(recu);
  const ancien = lireCarnet();
  for (const [liste, mot] of [["recettes", "recettes"], ["besoins", "besoins"]]) {
    const perte = (ancien?.[liste]?.length ?? 0) - nouveau[liste].length;
    if (perte > PERTE_MAX) throw new Error(`ce carnet compte ${perte} ${mot} de moins que celui qui est enregistré : refusé par sécurité`);
  }
  // Rien n'a changé (l'écran renvoie le carnet quand on quitte une recette sans y toucher) : on ne réécrit pas.
  const memes = ancien && JSON.stringify({ besoins: ancien.besoins, recettes: ancien.recettes }) === JSON.stringify({ besoins: nouveau.besoins, recettes: nouveau.recettes });
  if (memes) return carnetPourEcran();
  garderLeCarnetDuJour();
  if (existsSync(RECETTES)) copyFileSync(RECETTES, RECETTES + ".bak");
  const _aide = "Carnet du service « courses Leclerc », modifié depuis son écran. Format : voir LISEZMOI.md du service.";
  writeFileSync(RECETTES + ".tmp", JSON.stringify({ _aide, besoins: nouveau.besoins, recettes: nouveau.recettes }, null, 2) + "\n");
  renameSync(RECETTES + ".tmp", RECETTES);
  journal(`carnet enregistré : ${nouveau.recettes.length} recettes, ${nouveau.besoins.length} besoins`);
  // Un plat noté au menu dont la recette vient d'être écrite : ses ingrédients rejoignent la sélection.
  const { produits, carnet } = produitsConnus();
  if (carnet && appliquerMenus(platsDuCarnet(carnet, produits))) {
    ecrire("menus.json", menus);
    ecrire("selection.json", selection);
  }
  construireListes();
  publierBientot();
  publierMenu();
  return carnetPourEcran();
}

/** Nombre de fautes (lettre en trop, en moins, changée ou deux lettres inversées) entre deux mots, plafonné à `max` + 1. */
function fautes(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let avant = null;
  let ligne = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let x = 1; x <= a.length; x++) {
    const suivante = [x];
    let mini = x;
    for (let y = 1; y <= b.length; y++) {
      let d = Math.min(ligne[y] + 1, suivante[y - 1] + 1, ligne[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
      if (avant && x > 1 && y > 1 && a[x - 1] === b[y - 2] && a[x - 2] === b[y - 1]) d = Math.min(d, avant[y - 2] + 1);
      suivante.push(d);
      if (d < mini) mini = d;
    }
    if (mini > max) return max + 1;
    avant = ligne;
    ligne = suivante;
  }
  return ligne[b.length];
}

/**
 * À quel point un mot tapé correspond à un mot d'un libellé : 3 = le mot entier, 2 = son début, 1 = à une faute de
 * frappe près, 0 = non. Les accents, la casse et le pluriel sont déjà gommés par mots(). Tolérance : aucune faute
 * pour un mot de trois lettres ou moins, une de 4 à 7 lettres, deux au-delà ; la première lettre doit être la bonne,
 * sinon « pain » ramène « main » et « bain ». Un chiffre seul correspond aussi à un lot (« 4 » → « x4 », « 4x100g »).
 */
function accord(tape, mot) {
  if (mot === tape) return 3;
  if (/^\d+$/.test(tape)) return mot === "x" + tape || mot.startsWith(tape + "x") ? 3 : mot.startsWith(tape) ? 2 : 0;
  if (mot.startsWith(tape)) return 2;
  const tolerance = tape.length <= 3 ? 0 : tape.length <= 7 ? 1 : 2;
  if (!tolerance || mot[0] !== tape[0]) return 0;
  // Faute dans le mot entier (« steack » → « steak ») ou dans son début quand on n'a pas fini de taper (« chocla »).
  if (fautes(tape, mot, tolerance) <= tolerance) return 1;
  if (mot.length <= tape.length) return 0;
  return [tape.length - 1, tape.length, tape.length + 1].some((n) => fautes(tape, mot.slice(0, n), tolerance) <= tolerance) ? 1 : 0;
}

/**
 * Recherche dans les produits connus (historique d'achats), pour l'ajout d'un ingrédient ou d'un produit à un besoin.
 * Tous les mots tapés doivent se retrouver dans le libellé, dans n'importe quel ordre, sans tenir compte des accents
 * et en pardonnant une faute de frappe. Si aucun produit ne les réunit tous, on propose ceux à qui il en manque un.
 * Les meilleurs accords d'abord (mot entier, puis début de mot, puis faute), ensuite les produits en rayon et les
 * plus achetés. Cette tolérance ne vaut que pour l'écran, où l'on choisit soi-même dans la liste : le remplissage
 * du panier (trouver) reste strict.
 */
function chercherDansAchats(q) {
  const cherches = mots(q);
  if (!cherches.length) return [];
  const notes = [];
  for (const p of produitsConnus().produits) {
    if (!p.id || !p.libelle) continue;
    const dans = mots(p.libelle);
    const accords = cherches.map((c) => Math.max(0, ...dans.map((d) => accord(c, d))));
    // Un libellé qui commence par ce qu'on cherche passe devant : « lait » veut le lait, pas le chocolat au lait.
    const enTete = dans.length && accord(cherches[0], dans[0]) > 0 ? 1.5 : 0;
    notes.push({ p, trouves: accords.filter((a) => a > 0).length, score: accords.reduce((t, a) => t + a, 0) + enTete });
  }
  const complets = notes.filter((n) => n.trouves === cherches.length);
  const retenus = complets.length || cherches.length < 2 ? complets : notes.filter((n) => n.trouves === cherches.length - 1);
  return retenus
    .sort((a, b) => b.score - a.score || b.p.auCatalogue - a.p.auCatalogue || b.p.nbAchats - a.p.nbAchats)
    .slice(0, 30)
    .map((n) => fiche(n.p));
}

// ---------------------------------------------------------------- recette lue sur une page (lien Moulinex, Marmiton…)

/** Un lien que le service accepte d'ouvrir : une page publique en https, jamais une adresse du réseau de la maison. */
function lienPublic(texte) {
  let u;
  try {
    u = new URL(String(texte).trim());
  } catch {
    throw new Error("ce n'est pas un lien");
  }
  const hote = u.hostname.toLowerCase();
  const prive = /^[\d.]+$/.test(hote) || /\.(local|localhost|lan|home|internal|arpa)$/.test(hote);
  if (u.protocol !== "https:" || u.username || u.port || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(hote) || prive) {
    throw new Error("ce n'est pas le lien d'une page publique (https://…)");
  }
  return u;
}

/** Télécharge une page (3 Mo et 15 s au plus), en suivant les renvois un par un pour vérifier chaque adresse. */
async function lirePage(lien) {
  let u = lienPublic(lien);
  for (let saut = 0; saut < 6; saut++) {
    const r = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { "User-Agent": "Caddie", Accept: "text/html,application/xhtml+xml", "Accept-Language": "fr" },
    });
    const suite = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (suite) {
      await r.body?.cancel();
      u = lienPublic(new URL(suite, u).href);
      continue;
    }
    if (!r.ok) throw new Error(`la page répond « ${r.status} »`);
    const morceaux = [];
    let taille = 0;
    for await (const m of r.body) {
      morceaux.push(m);
      taille += m.length;
      if (taille > 3_000_000) break; // une page de recette n'est jamais aussi longue : on lit ce qu'on a
    }
    return { adresse: u, html: Buffer.concat(morceaux).toString("utf8") };
  }
  throw new Error("le lien renvoie de page en page sans fin");
}

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç", ugrave: "ù", ucirc: "û", icirc: "î", iuml: "ï", ocirc: "ô", oelig: "œ", rsquo: "’", deg: "°", frac12: "½", frac14: "¼" };
/** Un texte pris dans une page : sans balises, sans codes « &…; », sur une ligne. */
const texteDePage = (v, max = 200) =>
  (typeof v === "string" || typeof v === "number" ? String(v) : "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (tout, c) => {
      if (c[0] !== "#") return ENTITES[c.toLowerCase()] ?? tout;
      const n = c[1].toLowerCase() === "x" ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
      return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/**
 * La recette qu'une page décrit pour les moteurs de recherche (données « schema.org/Recipe », que publient Moulinex,
 * Marmiton et la plupart des sites de cuisine) : son nom, son nombre de parts, la liste de ses ingrédients. Rien
 * n'est deviné : une page qui ne les donne pas sous cette forme n'est pas lue.
 */
function recetteDeLaPage(html) {
  return donneeDeLaPage(html, (o) => [o["@type"]].flat().includes("Recipe") && Array.isArray(o.recipeIngredient));
}

/** Le premier objet des données « schema.org » d'une page (blocs « application/ld+json ») que « convient » accepte. */
function donneeDeLaPage(html, convient) {
  for (const [, brut] of html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    let donnees;
    try {
      donnees = JSON.parse(brut);
    } catch {
      continue;
    }
    const aVoir = [donnees];
    while (aVoir.length) {
      const o = aVoir.shift();
      if (Array.isArray(o)) aVoir.push(...o);
      else if (o && typeof o === "object") {
        if (convient(o)) return o;
        if (o["@graph"]) aVoir.push(o["@graph"]);
      }
    }
  }
  return null;
}

const UNITES = "kg|g|gr|mg|l|cl|dl|ml|c[àa]s|c[àa]c|cs|cc|c\\. ?à ?[sc]\\.?|cuill[eè]res? à (?:soupe|café)|cuill[eè]res?|pincées?|sachets?|bo[iî]tes?|tranches?|gousses?|brins?|verres?|tasses?|poignées?|bottes?|paquets?|pots?|briques?";
const QUANTITE = new RegExp(`^\\s*(?:\\d+(?:[.,/]\\d+)?|½|¼|¾)\\s*(?:(?:${UNITES})(?![a-zà-ÿ])\\.?\\s*(?:de\\s+|d['’]\\s*)?)?`, "i");
/** « 300g Carottes en tronçons » → « Carottes en tronçons » : l'ingrédient sans sa quantité, pour le chercher dans les achats. */
const nomIngredient = (texte) => texte.replace(/\([^)]*\)/g, " ").replace(QUANTITE, "").replace(/\s+/g, " ").trim() || texte;

/** Ce qu'on a toujours chez soi : rangé d'office dans la réserve d'une recette lue sur une page. */
const TOUJOURS_LA = new Set(["sel", "poivre", "sel poivre", "poivre sel", "sel et poivre", "sel fin", "poivre du moulin"]);

const ADJECTIFS = new Set(["double", "gros", "grosse", "petit", "petite", "grand", "grande", "beau", "belle", "bon", "bonne", "demi", "moyen", "moyenne", "jeune", "quelque"]);
/** Mots qui ne désignent pas un produit à eux seuls (« sauce » : laquelle ?) : il en faut un deuxième dans le libellé. */
const VAGUES = new Set(["sauce", "fromage", "epice", "herbe", "melange", "viande", "poisson", "pate", "jus", "creme", "huile", "vin", "farce", "legume", "fruit"]);
/**
 * Les produits déjà achetés qui peuvent convenir à un ingrédient écrit en toutes lettres, les plus probables
 * d'abord (trois au plus). Ce ne sont que des propositions : c'est à l'écran qu'on choisit, ou pas. Elles sont
 * plus strictes que la recherche de l'écran, qui pardonne les fautes de frappe : ici le texte vient d'une recette,
 * et « miel » ne doit ramener ni « melon » ni un savon « lait et miel ».
 */
function propositionsPour(texte) {
  // « Double concentré », « grosses courgettes » : l'adjectif de tête ne nomme pas l'ingrédient.
  const m = [...new Set(mots(nomIngredient(texte)))].filter((x, i, tous) => tous.length === 1 || !ADJECTIFS.has(x));
  if (!m.length) return [];
  // Le premier mot nomme l'ingrédient (« courgettes en demi-tronçons »), et un libellé commence par ce qu'est le produit.
  const convient = (p) => {
    const dans = mots(p.libelle);
    return dans.slice(0, 2).includes(m[0]) && (!VAGUES.has(m[0]) || m.filter((c) => dans.includes(c)).length > 1);
  };
  for (const essai of [m, m.slice(0, 2), m.slice(0, 1)]) {
    const trouves = chercherDansAchats(essai.join(" ")).filter(convient);
    if (trouves.length) return trouves.slice(0, 3);
  }
  return [];
}

/**
 * Lit la recette d'un lien : { nom, personnes, source, ingredients: [{ texte, cherche, placard, propositions }] }.
 * Chaque ingrédient reste un pense-bête tant qu'on ne lui a pas choisi un produit à l'écran.
 */
async function lireRecette(lien) {
  let { adresse, html } = await lirePage(lien);
  let r = recetteDeLaPage(html);
  if (!r) {
    // Page d'attente d'un lien de partage (elle propose d'ouvrir l'application) : la recette est derrière son bouton.
    const suite =
      html.match(/id=["']destination_url["'][^>]*href=["']([^"']+)["']/i)?.[1] ??
      html.match(/http-equiv=["']refresh["'][^>]*url=([^"'>\s]+)/i)?.[1];
    if (suite) {
      ({ adresse, html } = await lirePage(new URL(texteDePage(suite, 2000), adresse).href));
      r = recetteDeLaPage(html);
    }
  }
  if (!r) throw new Error("cette page ne donne pas sa recette sous une forme que Caddie sait lire");
  const parts = parseInt(String([r.recipeYield].flat()[0] ?? "").match(/\d+/)?.[0] ?? "", 10);
  const ingredients = [];
  for (const brut of r.recipeIngredient.slice(0, 80)) {
    const texte = texteDePage(brut, 120);
    const k = cle(nomIngredient(texte));
    if (!k || k === "eau" || ingredients.some((i) => cle(i.texte) === cle(texte))) continue;
    ingredients.push({
      texte,
      cherche: nomIngredient(texte),
      placard: TOUJOURS_LA.has(k),
      propositions: TOUJOURS_LA.has(k) ? [] : propositionsPour(texte),
    });
  }
  if (!ingredients.length) throw new Error("cette page ne donne aucun ingrédient");
  journal(`recette lue sur ${adresse.hostname} : ${ingredients.length} ingrédients`);
  return {
    // Certains sites ajoutent une formule à leurs titres (« … : la meilleure recette ») : elle ne fait pas partie du nom du plat.
    nom: texteDePage(r.name, 120).replace(/\s*:\s*la meilleure recette\s*$/i, "").slice(0, 80).trim(),
    personnes: parts > 0 && parts < 100 ? parts : null,
    source: adresse.hostname.replace(/^www\./, ""),
    ingredients,
  };
}

// ---------------------------------------------------------------- menus de la semaine

const MOMENTS = ["matin", "midi", "soir"]; // petit-déjeuner, déjeuner, dîner
const TYPES = ["principal", "garniture", "autre"]; // l'étiquette d'un plat dans le tableau de la semaine
const dateDuJour = () => new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const estUnJour = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
/** Ce qu'un plat fait acheter : ni la réserve, ni les pense-bêtes, ni ce qui manque en rayon. */
const aEnvoyer = (l) => !l.placard && Boolean(l.id) && l.dispo !== false;
/**
 * Les plats du carnet tels qu'ils se calculent aujourd'hui, par nom : { s: nom, lignes, … }. Un plat sans aucun
 * ingrédient n'y figure pas : pour les menus, sa recette reste à écrire.
 */
const platsDuCarnet = (carnet, produits) =>
  new Map(construireRecettes(carnet?.recettes ?? [], produits).map((r) => [cle(r.s), r]));

/**
 * Met dans la sélection ce qu'un plat fait acheter, comme le bouton « Ajouter les articles » de l'onglet Recettes.
 * Rend ce qui a été ajouté, produit par produit : c'est ce qui sera retiré si le plat quitte le menu. « sauf » :
 * les produits à ne pas acheter, parce que le repas les prend dans les réserves.
 */
function mettreDansLaSelection(plat, sauf = new Set()) {
  const ajoutes = [];
  for (const l of plat.lignes.filter(aEnvoyer)) {
    const id = String(l.id);
    if (sauf.has(id)) continue; // le repas compte sur les réserves pour ce produit
    const e = selection.produits.find((x) => x.id === id);
    const avant = e?.qte ?? 0;
    const apres = Math.min(30, avant + l.qte);
    if (e) e.qte = apres;
    else selection.produits.push({ id, libelle: l.libelle, qte: apres, prix: l.prixPromo ?? l.prix ?? null, plat: plat.s });
    if (apres > avant) ajoutes.push({ id, qte: apres - avant });
  }
  selection.plats.push(plat.s);
  return ajoutes;
}

/**
 * Retire de la sélection ce qu'un repas y avait mis. Une quantité baissée entre-temps à la main n'est pas dépassée.
 * Si le même plat reste noté à un autre repas, ses ingrédients restent : c'est cet autre repas qui les porte.
 */
function sortirDeLaSelection(m) {
  const k = cle(m.nom);
  const autre = menus.repas.find((x) => x !== m && x.courses === "selection" && cle(x.nom) === k);
  if (autre) {
    for (const a of m.ajoutes ?? []) {
      const e = (autre.ajoutes ??= []).find((x) => x.id === a.id);
      if (e) e.qte += a.qte;
      else autre.ajoutes.push(a);
    }
    delete m.ajoutes;
    return;
  }
  selection.plats = selection.plats.filter((n) => cle(n) !== k);
  for (const a of m.ajoutes ?? []) {
    const e = selection.produits.find((x) => x.id === a.id);
    if (!e) continue;
    e.qte -= a.qte;
    if (e.qte <= 0) {
      selection.produits.splice(selection.produits.indexOf(e), 1);
    } else if (e.plat && cle(e.plat) === k) {
      // Le produit reste pour un autre plat du menu : la ligne se range sous son nom.
      const reste = menus.repas.find((x) => x !== m && x.courses === "selection" && x.ajoutes?.some((y) => y.id === e.id));
      e.plat = reste ? reste.nom : null;
    }
  }
  delete m.ajoutes;
}

/**
 * Les ingrédients d'un repas rejoignent la sélection. Un plat qui y est déjà n'est pas compté une deuxième fois :
 * noté à plusieurs repas avant les prochaines courses (ou déjà ajouté depuis l'onglet Recettes), il n'y figure
 * qu'une fois, et les quantités se règlent dans la sélection.
 */
function prendrePourLeMenu(m, plat) {
  const k = cle(plat.s);
  if (!selection.plats.some((n) => cle(n) === k)) {
    // Un repas qui compte sur les réserves (m.pris) n'achète pas ce qu'elles couvrent, tant que l'article y est encore.
    const sauf = new Set((m.pris ?? []).filter((x) => x.produit && reserves.articles.some((a) => a.id === x.id)).map((x) => String(x.produit)));
    m.ajoutes = mettreDansLaSelection(plat, sauf);
  } else {
    // Le plat est déjà dans la sélection, en entier : ce repas n'a plus à compter sur les réserves.
    delete m.pris;
    m.ajoutes = menus.repas.some((x) => x !== m && x.courses === "selection" && cle(x.nom) === k)
      ? [] // un autre repas porte déjà ses ingrédients
      // Ajouté depuis l'onglet Recettes : c'est lui qu'on vient de dater, ce repas porte ses ingrédients.
      : plat.lignes.filter(aEnvoyer).map((l) => ({ id: String(l.id), qte: l.qte }));
  }
  m.nom = plat.s;
  m.courses = "selection";
  delete m.envoyeLe;
}

/**
 * Les repas dont les courses attendent (« auto ») : dès que la recette du plat est au carnet, ses ingrédients
 * rejoignent la sélection, pour un repas d'aujourd'hui ou à venir. Un repas déjà passé ne demande plus rien.
 * Rend vrai si quelque chose a changé.
 */
function appliquerMenus(plats) {
  const jourJ = dateDuJour();
  let change = false;
  for (const m of menus.repas) {
    if (m.courses !== "auto") continue;
    const plat = plats.get(cle(m.nom));
    if (!plat) continue;
    if (m.jour < jourJ) m.courses = "non";
    else prendrePourLeMenu(m, plat);
    change = true;
  }
  return change;
}

/**
 * La sélection vient d'être changée depuis l'écran (plat retiré, sélection vidée) : un repas ne reste « dans la
 * sélection » que si son plat y est encore. Rend vrai si un repas a changé.
 */
function accorderMenus() {
  const restants = new Set(selection.plats.map(cle));
  let change = false;
  for (const m of menus.repas) {
    if (m.courses !== "selection" || restants.has(cle(m.nom))) continue;
    m.courses = "non";
    delete m.ajoutes;
    change = true;
  }
  if (change) ecrire("menus.json", menus);
  return change;
}

/** Après un envoi au Drive : les repas dont les ingrédients étaient dans la sélection sont partis avec elle. */
function noterMenusEnvoyes() {
  const jourJ = dateDuJour();
  let n = 0;
  for (const m of menus.repas) {
    if (m.courses !== "selection") continue;
    m.courses = "envoye";
    m.envoyeLe = jourJ;
    delete m.ajoutes;
    n++;
  }
  if (n) {
    ecrire("menus.json", menus);
    journal(`menus : ${n} repas dont les ingrédients sont partis au Drive`);
  }
}

/**
 * Une demande de l'écran sur les menus :
 *   { op: "ajouter", jour, moment, nom, type, reserves? }  note un plat (ses ingrédients suivent s'il a une recette ;
 *                                          avec « reserves », seulement ceux que les réserves n'ont pas)
 *   { op: "retirer", id }                  l'enlève du menu, et ses ingrédients de la sélection s'ils y sont encore
 *   { op: "deplacer", id, jour, moment }   le change de jour ou de repas
 *   { op: "type", id, type }               change son étiquette (principal, garniture, autre)
 *   { op: "courses", id, voulu }           met ses ingrédients dans la sélection, ou les en retire
 * Lève une erreur lisible si la demande ne tient pas.
 */
/**
 * « Proposer des dîners » : note un plat aux dîners encore vides d'une semaine, pris dans les recettes du carnet.
 * Sans IA : les plats qu'on n'a pas mangés depuis le plus longtemps passent d'abord, le hasard départage, un plat
 * déjà prévu cette semaine n'est pas reproposé, et un plat qu'on n'a jamais noté qu'en garniture, en « autre » ou
 * au petit-déjeuner est laissé de côté. « remplace » : les repas d'une proposition précédente, à refaire
 * (« Proposer autre chose ») ; « sauf » : les plats qu'elle avait donnés, à éviter s'il en reste assez d'autres.
 * Avant ce tour habituel, les réserves passent d'abord (0.11.0) : pour chaque dîner vide, dans l'ordre des jours,
 * le plat qui finit le plus de ce qui presse, sinon celui dont on a déjà au moins la moitié de ce qu'il fait
 * acheter. Un tel repas « compte sur les réserves » (m.pris) : seul ce qui manque part dans la sélection, et ce
 * qu'il prend n'est plus compté pour le dîner suivant.
 */
function proposerDiners(recu, plats, carnet, parCle) {
  if (!estUnJour(recu.lundi)) throw new Error("semaine inconnue");
  const jourJ = dateDuJour();
  const semaine = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(recu.lundi + "T12:00:00Z") + i * 86_400_000).toISOString().slice(0, 10));
  const aRefaire = new Set(Array.isArray(recu.remplace) ? recu.remplace.slice(0, 20).map(String) : []);
  const restent = menus.repas.filter((m) => !(aRefaire.has(m.id) && m.courses !== "envoye"));
  const vides = semaine.filter((j) => j >= jourJ && !restent.some((m) => !m.attente && m.jour === j && m.moment === "soir"));
  if (!vides.length) throw new Error(semaine[6] < jourJ ? "cette semaine est passée" : "tous les dîners de cette semaine ont déjà un plat");
  // D'abord les plats notés mais pas mangés (« On ne l'a pas mangé ») : leurs ingrédients sont déjà là. Ils reprennent
  // une place dans la semaine, les plus anciens en premier, avant toute nouvelle proposition.
  const enAttente = restent
    .filter((m) => m.attente && (m.type ?? "principal") === "principal")
    .sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0))
    .slice(0, vides.length);
  const pourEux = vides.splice(0, enAttente.length);
  const vu = new Map();
  for (const m of restent) {
    if (m.attente) continue; // pas mangé : ne compte pas dans « la dernière fois qu'on en a mangé »
    const x = vu.get(cle(m.nom)) ?? { dernier: "", repas: 0, diners: 0 };
    if (m.jour > x.dernier) x.dernier = m.jour;
    x.repas++;
    if ((m.type ?? "principal") === "principal" && m.moment !== "matin") x.diners++;
    vu.set(cle(m.nom), x);
  }
  const prevus = new Set([
    ...restent.filter((m) => !m.attente && m.jour >= semaine[0] && m.jour <= semaine[6]).map((m) => cle(m.nom)),
    ...restent.filter((m) => m.attente).map((m) => cle(m.nom)), // déjà en attente d'être cuisiné : pas reproposé en plus
  ]);
  // Les recettes dont on a décoché « À proposer pour les dîners » (un brunch, le repas des enfants).
  const ecartes = new Set((carnet?.recettes ?? []).filter((r) => r?.proposer === false && typeof r.nom === "string").map((r) => cle(r.nom)));
  const possibles = [...plats.values()]
    .filter((p) => !prevus.has(cle(p.s)) && !ecartes.has(cle(p.s)) && !(vu.get(cle(p.s))?.repas > 0 && vu.get(cle(p.s)).diners === 0))
    .map((p) => ({ nom: p.s, dernier: vu.get(cle(p.s))?.dernier ?? "", hasard: Math.random() }));
  if (!possibles.length && vides.length && !enAttente.length) throw new Error("aucune recette à proposer : elles sont déjà au menu de cette semaine, ou écartées des propositions");
  const sauf = new Set((Array.isArray(recu.sauf) ? recu.sauf.slice(0, 300) : []).map((n) => cle(String(n))));
  const neufs = possibles.filter((p) => !sauf.has(cle(p.nom)));
  const bassin = neufs.length >= vides.length ? neufs : possibles;
  // Ce que les réserves permettent. Les repas qu'on refait ne comptent plus sur elles : ce qu'ils prenaient est libre.
  const stock = reservesLibres(parCle, (m) => aRefaire.has(m.id) && m.courses !== "envoye");
  const avecReserves = new Map(); // jour → { c: le plat, utiles: ce qu'il prend aux réserves }
  if (stock.some((x) => x.libre > 0)) {
    for (const j of vides) {
      let meilleur = null;
      for (const c of bassin) {
        if ([...avecReserves.values()].some((x) => x.c === c)) continue;
        const r = recetteDe(carnet, c.nom);
        if (!r) continue;
        const { la, manque } = recetteContreReserves(r, parCle, stock, jour(j));
        const utiles = la.filter((x) => !x.placard);
        const urgents = utiles.filter((x) => x.reste != null && x.reste <= BIENTOT_J).length;
        if (!urgents && !(utiles.length && utiles.length >= manque.length)) continue;
        const note = { c, utiles, urgents, manque: manque.length };
        const mieux = (a, b) =>
          a.urgents - b.urgents || b.manque - a.manque || a.utiles.length - b.utiles.length || (a.c.dernier < b.c.dernier ? 1 : a.c.dernier > b.c.dernier ? -1 : 0);
        if (!meilleur || mieux(note, meilleur) > 0) meilleur = note;
      }
      if (!meilleur) continue;
      avecReserves.set(j, meilleur);
      for (const x of meilleur.utiles) {
        const article = stock.find((y) => y.a.id === x.id);
        if (article) article.libre -= x.qte;
      }
    }
  }
  // Pour les dîners restants : les moins récents d'abord ; parmi les premiers, le hasard choisit, pour ne pas
  // resservir la même semaine.
  const autres = vides.filter((j) => !avecReserves.has(j));
  const choix = bassin
    .filter((p) => ![...avecReserves.values()].some((x) => x.c === p))
    .sort((a, b) => (a.dernier < b.dernier ? -1 : a.dernier > b.dernier ? 1 : a.hasard - b.hasard))
    .slice(0, autres.length + 3)
    .sort((a, b) => a.hasard - b.hasard)
    .slice(0, autres.length);
  oublierRepas([...aRefaire]);
  enAttente.forEach((m, i) => {
    Object.assign(m, { jour: pourEux[i], moment: "soir" });
    delete m.attente;
  });
  for (const jourRepas of vides) {
    const avec = avecReserves.get(jourRepas);
    const nom = avec ? avec.c.nom : choix[autres.indexOf(jourRepas)]?.nom;
    if (!nom) continue;
    const m = { id: randomUUID().slice(0, 8), jour: jourRepas, moment: "soir", type: "principal", nom, courses: "auto" };
    if (avec) m.pris = avec.utiles.map(prisSurReserves);
    menus.repas.push(m);
  }
}

/** Retire des repas du menu (une proposition qu'on annule), sauf ceux dont les ingrédients sont déjà partis au Drive. */
function oublierRepas(ids) {
  for (const id of ids) {
    const m = menus.repas.find((x) => x.id === id);
    if (!m || m.courses === "envoye") continue;
    if (m.courses === "selection") sortirDeLaSelection(m);
    menus.repas.splice(menus.repas.indexOf(m), 1);
  }
}

function changerMenus(recu) {
  const { produits, carnet } = produitsConnus();
  const plats = platsDuCarnet(carnet, produits);
  const parCle = produitsParCle(produits);
  const place = () => {
    if (!estUnJour(recu.jour) || !MOMENTS.includes(recu.moment)) throw new Error("jour ou repas inconnu");
    if (menus.repas.filter((m) => m.jour === recu.jour && m.moment === recu.moment && m.id !== recu.id).length >= 8) {
      throw new Error("ce repas compte déjà beaucoup de plats");
    }
    return { jour: recu.jour, moment: recu.moment };
  };
  if (recu?.op === "proposer") {
    proposerDiners(recu, plats, carnet, parCle);
  } else if (recu?.op === "oublier") {
    oublierRepas(Array.isArray(recu.ids) ? recu.ids.slice(0, 20).map(String) : []);
  } else if (recu?.op === "ajouter") {
    const nom = texteCourt(recu.nom, 80);
    if (!nom) throw new Error("le plat n'a pas de nom");
    const type = TYPES.includes(recu.type) ? recu.type : "principal";
    const m = { id: randomUUID().slice(0, 8), ...place(), type, nom: plats.get(cle(nom))?.s ?? nom, courses: "auto" };
    // Noté depuis « Que cuisiner ? » (« reserves ») : le repas compte sur les réserves, seul ce qui manque sera acheté.
    const r = recu.reserves === true && m.jour >= dateDuJour() ? recetteDe(carnet, m.nom) : null;
    if (r) compterSurLesReserves(m, r, parCle);
    menus.repas.push(m);
    // Les plus anciens repas sont oubliés au-delà de quelques années de menus.
    if (menus.repas.length > 4000) {
      menus.repas.sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0));
      menus.repas.splice(0, menus.repas.length - 4000);
    }
  } else {
    const m = menus.repas.find((x) => x.id === recu?.id);
    if (!m) throw new Error("ce plat n'est plus au menu");
    if (recu.op === "retirer") {
      if (m.courses === "selection") sortirDeLaSelection(m);
      menus.repas.splice(menus.repas.indexOf(m), 1);
    } else if (recu.op === "deplacer") {
      Object.assign(m, place());
      delete m.attente;
    } else if (recu.op === "pas-mange") {
      // Le plat était noté mais on a mangé autre chose : il quitte sa case et attend d'être replacé. Ses courses ne
      // bougent pas (ingrédients déjà achetés, ou encore dans la sélection).
      m.attente = true;
    } else if (recu.op === "type") {
      if (!TYPES.includes(recu.type)) throw new Error("étiquette inconnue");
      m.type = recu.type;
    } else if (recu.op === "courses" && recu.voulu) {
      const plat = plats.get(cle(m.nom));
      if (!plat) throw new Error("ce plat n'a pas encore de recette");
      if (m.courses !== "selection") prendrePourLeMenu(m, plat);
    } else if (recu.op === "courses") {
      if (m.courses === "selection") sortirDeLaSelection(m);
      m.courses = "non";
      delete m.envoyeLe;
    } else {
      throw new Error("demande inconnue");
    }
  }
  appliquerMenus(plats);
  ecrire("menus.json", menus);
  ecrire("selection.json", selection);
  publierMenu();
}

/**
 * Les menus tels que l'écran les affiche : les repas des trois derniers mois et ceux à venir, chacun avec le nom de
 * sa recette quand le carnet en a une (« plat »), et les plats déjà notés sans recette, pour les reproposer.
 */
function menusPourEcran(plats) {
  const jourJ = dateDuJour();
  const debut = new Date(Date.parse(jourJ + "T12:00:00Z") - 92 * 86_400_000).toISOString().slice(0, 10);
  const libres = new Map();
  for (const m of menus.repas) {
    const k = cle(m.nom);
    if (!k || plats.has(k)) continue;
    const x = libres.get(k) ?? { nom: m.nom, n: 0, dernier: "" };
    x.n++;
    if (m.jour > x.dernier) Object.assign(x, { dernier: m.jour, nom: m.nom });
    libres.set(k, x);
  }
  // Un plat noté à plusieurs repas n'est qu'une fois dans la sélection : chacun de ces repas annonce les mêmes articles.
  const ensemble = new Map();
  for (const m of menus.repas) {
    if (m.courses !== "selection") continue;
    const x = ensemble.get(cle(m.nom)) ?? { articles: 0, repas: 0 };
    x.articles += (m.ajoutes ?? []).reduce((n, a) => n + a.qte, 0);
    x.repas++;
    ensemble.set(cle(m.nom), x);
  }
  return {
    aujourdhui: jourJ,
    repas: menus.repas
      .filter((m) => m.jour >= debut)
      .map((m) => {
        const plat = plats.get(cle(m.nom));
        const pris = m.courses === "selection" ? ensemble.get(cle(m.nom)) : null;
        return {
          id: m.id, attente: Boolean(m.attente), jour: m.jour, moment: m.moment, type: TYPES.includes(m.type) ? m.type : "principal",
          nom: plat?.s ?? m.nom, plat: plat?.s ?? null, courses: m.courses, envoyeLe: m.envoyeLe ?? null,
          articles: pris?.articles ?? null, partage: (pris?.repas ?? 1) > 1,
          // Ce que ce repas prend dans les réserves au lieu de l'acheter, et si l'article y est encore.
          pris: (m.pris ?? []).map((x) => ({ nom: x.nom, la: reserves.articles.some((a) => a.id === x.id) })),
        };
      }),
    idees: [...libres.values()]
      .sort((a, b) => b.n - a.n || (a.dernier < b.dernier ? 1 : -1))
      .slice(0, 40)
      .map((x) => x.nom),
  };
}

// ---------------------------------------------------------------- réserves (frigo, congélateur, placard)
// Ce qu'il y a à la maison, noté à la main ou repris d'une commande, avec une date « à consommer avant » facultative.
// Sert à dire quoi cuisiner : les recettes du carnet dont on a déjà des ingrédients, puis des idées cherchées sur un
// site de cuisine. Sans IA : des rapprochements de noms, et ce que le site publie pour les moteurs de recherche.

const LIEUX = ["frigo", "congelateur", "placard"];
const MAX_RESERVES = 500;
/** À partir de combien de jours avant sa date un article est « à finir vite ». */
const BIENTOT_J = 3;
/** Une commande n'est proposée au rangement que pendant ce nombre de jours. */
const COMMANDE_A_RANGER_J = 10;
/** Pendant combien de jours après un repas Caddie propose de retirer des réserves ce qu'il a consommé. */
const MANGE_J = 7;
/**
 * Jusqu'à combien de jours à l'avance un repas peut compter sur un article du frigo qui n'a pas de date. Au-delà,
 * on ne sait pas s'il sera encore bon ni encore là : il est racheté. Le congélateur et le placard n'ont pas de limite.
 */
const FRAIS_J = 5;

/**
 * Où l'on range d'habitude un produit de ce rayon du Drive. Rien (null) pour ce qui ne se cuisine pas (hygiène,
 * entretien), les boissons et les produits pour bébé : ils ne sont pas cochés d'office quand on range une commande.
 */
function lieuDuRayon(rayon) {
  const k = cle(rayon ?? "");
  if (!k) return null;
  if (/surgel/.test(k)) return "congelateur";
  if (/bebe|hygiene|beaute|entretien|nettoyage|animal|maison|loisir|boisson|cave|sante|textile|jardin|brico/.test(k)) return null;
  if (/laitier|oeuf|cremerie|fromage|charcuterie|traiteur|viande|poisson|boucherie|volaille|fruit|legume/.test(k)) return "frigo";
  if (/epicerie|saveur|pain|patisserie|conserve/.test(k)) return "placard";
  return null;
}

const SIGLES = new Set(["aop", "aoc", "igp", "bio", "nrt", "msc"]);
/** Mots après lesquels un nom propre fait encore partie du nom (« Saucisses de Toulouse », « Préparation pour Crêpes »). */
const LIAISONS = new Set(["de", "du", "des", "d", "a", "au", "aux", "en", "et", "pour", "sur", "facon"]);
const SAINTS = new Set(["st", "ste", "saint", "sainte"]);
// Un premier mot qui ne nomme rien à lui seul (« Mini Pizza », « Les … ») : le suivant fait partie du nom.
const TAILLES = new Set([...ADJECTIFS, "mini", "maxi", "baby", "le", "la", "les", "un", "une", "mon", "ma", "mes"]);
/**
 * Le nom d'usage d'un produit, tiré de son libellé : ce qui précède la marque et le poids (« Steak haché 5%mg Marque
 * façon bouchère - 250g » → « Steak haché »). Dans un libellé du Drive, le nom du produit vient en premier et en
 * minuscules, la marque porte une majuscule. Ce n'est qu'un nom de départ : il se corrige dans l'écran.
 */
function nomDuProduit(libelle) {
  const jetons = court(String(libelle)).replace(/[*®™]/g, " ").split(/\s+/).filter(Boolean);
  while (jetons.length > 1 && SIGLES.has(cle(jetons[0]))) jetons.shift();
  const simple = (x) => mots(x)[0] ?? cle(x);
  const nom = [];
  for (const j of jetons) {
    if (!nom.length) {
      nom.push(j);
      continue;
    }
    if (/[\d%]/.test(j) || nom.length >= 6) break;
    const avant = cle(nom[nom.length - 1]);
    // « Fromage Raclette », « Mini Pizza » : un premier mot qui ne dit pas quel produit c'est appelle le suivant.
    const vague = nom.every((x) => VAGUES.has(simple(x)) || TAILLES.has(simple(x)));
    if (/^\p{Lu}/u.test(j) && !LIAISONS.has(avant) && !SAINTS.has(avant) && !vague) break;
    nom.push(j);
  }
  while (nom.length > 1 && LIAISONS.has(cle(nom[nom.length - 1]))) nom.pop();
  const texte = nom.join(" ").slice(0, 60).trim();
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

/**
 * Deux noms désignent-ils la même chose à manger ? Même premier mot, et tous les mots du plus court dans le plus long
 * (« Steak haché » et « Steak haché charolais », mais pas « Steak de bœuf »). Un mot vague seul (« fromage ») ne
 * suffit pas. Volontairement prudent : ce rapprochement est montré comme « proche », jamais comme une certitude.
 */
function seRessemblent(a, b) {
  if (!a.length || !b.length || a[0] !== b[0]) return false;
  const [petit, grand] = a.length <= b.length ? [a, b] : [b, a];
  if (petit.length === 1 && grand.length > 1 && VAGUES.has(petit[0])) return false;
  return petit.every((m) => grand.includes(m));
}

/** Tous les libellés connus (actuels et anciens) → leur produit. */
function produitsParCle(produits) {
  const parCle = new Map();
  for (const p of produits) if (p.id && p.libelle) for (const k of p.alias) parCle.set(k, p);
  return parCle;
}

/** La dernière commande, si elle est récente et pas encore rangée (ni écartée) : { id, date, produits }. */
function commandeARanger() {
  const derniere = Object.entries(commandes)
    .filter(([, c]) => Array.isArray(c.lignes) && c.lignes.length)
    .sort(([, a], [, b]) => b.date.localeCompare(a.date))[0];
  if (!derniere) return null;
  const [id, c] = derniere;
  if (reserves.rangees.includes(id) || aujourdhui() - jour(c.date) > COMMANDE_A_RANGER_J) return null;
  // Ce qui se range en cuisine d'après son rayon ; aucun rayon connu : on annonce toute la commande.
  const cuisine = c.lignes.filter((l) => lieuDuRayon(visuels[l.id]?.rayon)).length;
  return { id, date: c.date, produits: cuisine || c.lignes.length };
}

/** Les produits d'une commande, prêts à être rangés : ceux de la cuisine d'abord, chacun avec le lieu proposé. */
function lignesDeCommande(id) {
  const c = commandes[id];
  if (!c || !Array.isArray(c.lignes)) throw new Error("commande inconnue");
  const rang = (l) => (l.lieu ? LIEUX.indexOf(l.lieu) : LIEUX.length);
  return {
    id,
    date: c.date,
    lignes: c.lignes
      .map((l) => {
        const rayon = visuels[l.id]?.rayon ?? null;
        return {
          produit: String(l.id), libelle: l.libelle, nom: nomDuProduit(l.libelle), qte: l.qte, rayon,
          lieu: lieuDuRayon(rayon), image: visuels[l.id]?.image ?? null,
        };
      })
      .sort((a, b) => rang(a) - rang(b)),
  };
}

/** Un article reçu de l'écran, ramené à sa forme. Lève une erreur lisible s'il ne tient pas debout. */
function articleDeReserve(recu) {
  const libelle = texteCourt(recu?.libelle, 200);
  const nom = texteCourt(recu?.nom, 80) || (libelle ? nomDuProduit(libelle) : "");
  if (!nom) throw new Error("un article n'a pas de nom");
  if (!LIEUX.includes(recu?.lieu)) throw new Error("où le ranger ? frigo, congélateur ou placard");
  const date = recu.date == null || recu.date === "" ? null : recu.date;
  if (date != null && !estUnJour(date)) throw new Error("cette date n'en est pas une");
  return {
    nom,
    ...(libelle ? { libelle } : {}),
    ...(libelle && /^\d{1,12}$/.test(String(recu.produit ?? "")) ? { produit: String(recu.produit) } : {}),
    lieu: recu.lieu,
    qte: Math.min(99, Math.max(1, Math.round(Number(recu.qte)) || 1)),
    date,
    // Un article retiré par erreur et remis aussitôt garde le jour où il avait été rangé.
    ...(estUnJour(recu.depuis) && recu.depuis <= dateDuJour() ? { depuis: recu.depuis } : {}),
  };
}

/** Applique une demande de l'écran sur les réserves : « ajouter », « changer », « retirer », « ecarter » une commande, ou « manges » (un repas passé). */
function changerReserves(recu) {
  const jourJ = dateDuJour();
  const article = (id) => {
    const a = reserves.articles.find((x) => x.id === id);
    if (!a) throw new Error("cet article n'est plus dans tes réserves");
    return a;
  };
  const noterCommande = (id) => {
    if (typeof id !== "string" || !commandes[id] || reserves.rangees.includes(id)) return;
    reserves.rangees = [...reserves.rangees, id].slice(-60);
  };
  if (recu?.op === "ajouter") {
    const nouveaux = (Array.isArray(recu.articles) ? recu.articles : []).slice(0, 150).map(articleDeReserve);
    if (!nouveaux.length) throw new Error("rien à ajouter");
    // Le même produit, au même endroit et à la même date, est déjà là : c'est sa quantité qui monte.
    const meme = (a, n) =>
      a.lieu === n.lieu && (a.date ?? null) === n.date &&
      (a.libelle && n.libelle ? cle(a.libelle) === cle(n.libelle) : !a.libelle && !n.libelle && cle(a.nom) === cle(n.nom));
    const places = nouveaux.filter((n) => !reserves.articles.some((a) => meme(a, n))).length;
    if (reserves.articles.length + places > MAX_RESERVES) throw new Error("tes réserves sont pleines : retire d'abord ce qui est fini");
    // Ce qui vient d'une commande est là depuis le jour de la commande, pas depuis le jour où on la range.
    const achat = typeof recu.commande === "string" ? commandes[recu.commande]?.date : null;
    const depuis = estUnJour(achat) && achat <= jourJ ? achat : jourJ;
    for (const n of nouveaux) {
      const deja = reserves.articles.find((a) => meme(a, n));
      if (deja) deja.qte = Math.min(99, deja.qte + n.qte);
      else reserves.articles.push({ id: randomUUID().slice(0, 8), depuis, ...n });
    }
    noterCommande(recu.commande);
  } else if (recu?.op === "changer") {
    const a = article(recu.id);
    if (recu.nom !== undefined) {
      const nom = texteCourt(recu.nom, 80);
      if (!nom) throw new Error("un article a besoin d'un nom");
      a.nom = nom;
    }
    if (recu.lieu !== undefined && recu.lieu !== a.lieu) {
      if (!LIEUX.includes(recu.lieu)) throw new Error("où le ranger ? frigo, congélateur ou placard");
      a.lieu = recu.lieu;
      a.depuis = jourJ; // « au congélateur depuis… » repart du jour où on l'y met
    }
    if (recu.qte !== undefined) a.qte = Math.min(99, Math.max(1, Math.round(Number(recu.qte)) || 1));
    if (recu.date !== undefined) {
      const date = recu.date == null || recu.date === "" ? null : recu.date;
      if (date != null && !estUnJour(date)) throw new Error("cette date n'en est pas une");
      a.date = date;
    }
  } else if (recu?.op === "retirer") {
    const ids = new Set([recu.id, ...(Array.isArray(recu.ids) ? recu.ids : [])].filter((x) => typeof x === "string"));
    reserves.articles = reserves.articles.filter((a) => !ids.has(a.id));
  } else if (recu?.op === "ecarter") {
    noterCommande(recu.commande);
  } else if (recu?.op === "manges") {
    // Un repas passé : on retire des réserves ce qu'il a consommé (liste vide : tout y est encore), et on n'y revient plus.
    const m = menus.repas.find((x) => x.id === recu.repas);
    if (!m) throw new Error("ce repas n'est plus au menu");
    for (const x of (Array.isArray(recu.articles) ? recu.articles : []).slice(0, 80)) {
      const a = reserves.articles.find((y) => y.id === x?.id);
      if (!a) continue;
      const qte = Math.min(99, Math.max(1, Math.round(Number(x.qte)) || 1));
      if (a.qte > qte) a.qte -= qte;
      else reserves.articles.splice(reserves.articles.indexOf(a), 1);
    }
    m.reservesVues = true;
    delete m.pris;
    ecrire("menus.json", menus);
  } else {
    throw new Error("demande inconnue");
  }
  ecrire("reserves.json", reserves);
}

/** Ce qu'il faut pour rapprocher les réserves des recettes : tous les libellés connus, et le carnet. */
function contexteReserves() {
  const { produits, carnet } = produitsConnus();
  return { parCle: produitsParCle(produits), carnet };
}

/**
 * Les réserves telles que l'écran les affiche : chaque article avec ce qu'il lui reste de jours (« reste », négatif si
 * la date est passée), depuis combien de jours il est rangé là (« age »), sa photo et le produit du Drive qu'il est
 * aujourd'hui. Ce qui presse d'abord : les dates les plus proches, puis ce qui attend depuis le plus longtemps.
 */
function reservesPourEcran({ parCle, carnet } = contexteReserves()) {
  const j0 = aujourdhui();
  // Les repas notés qui comptent sur un article : « pour Hamburger », à côté de l'article.
  const pour = new Map();
  for (const m of menus.repas) {
    if (!Array.isArray(m.pris) || (!m.attente && j0 - jour(m.jour) > MANGE_J)) continue;
    for (const x of m.pris) pour.set(x.id, [...(pour.get(x.id) ?? []), m.nom]);
  }
  return {
    bientot: BIENTOT_J,
    commande: commandeARanger(),
    manges: repasManges(parCle, carnet),
    articles: reserves.articles
      .map((a) => {
        const p = a.libelle ? parCle.get(cle(a.libelle)) : null;
        const produit = p?.id ?? a.produit ?? null;
        return {
          id: a.id, nom: a.nom, libelle: a.libelle ?? null, produit, lieu: a.lieu, qte: a.qte, date: a.date ?? null, depuis: a.depuis,
          reste: a.date ? jour(a.date) - j0 : null,
          age: Math.max(0, j0 - jour(a.depuis)),
          image: visuels[produit]?.image ?? visuels[a.produit]?.image ?? null,
          pour: [...new Set(pour.get(a.id) ?? [])],
        };
      })
      .sort((a, b) => (a.reste ?? 1e6) - (b.reste ?? 1e6) || b.age - a.age || parNom(a, b)),
  };
}

/** La recette du carnet qui porte ce nom, si elle a des ingrédients. */
const recetteDe = (carnet, nom) =>
  (carnet?.recettes ?? []).find((r) => typeof r?.nom === "string" && cle(r.nom) === cle(nom) && Array.isArray(r.ingredients)) ?? null;

/**
 * Ce que les réserves ont de libre : chaque article avec son produit du Drive, les mots de son nom, ce qui presse, et
 * la quantité qu'aucun repas du menu n'a déjà comptée pour lui (« libre »). Un repas compte sur un article quand il a
 * été noté « avec les réserves » (m.pris) ; passé depuis plus d'une semaine sans qu'on ait rien retiré, il ne compte
 * plus. « sauf » : les repas à ne pas regarder (ceux qu'on remplace).
 */
function reservesLibres(parCle, sauf = () => false) {
  const j0 = aujourdhui();
  const promis = new Map();
  for (const m of menus.repas) {
    if (!Array.isArray(m.pris) || sauf(m) || (!m.attente && j0 - jour(m.jour) > MANGE_J)) continue;
    for (const x of m.pris) promis.set(x.id, (promis.get(x.id) ?? 0) + (x.qte ?? 1));
  }
  return reserves.articles.map((a) => ({
    a, p: a.libelle ? (parCle.get(cle(a.libelle)) ?? null) : null, m: mots(a.nom),
    reste: a.date ? jour(a.date) - j0 : null, age: Math.max(0, j0 - jour(a.depuis)),
    libre: Math.max(0, a.qte - (promis.get(a.id) ?? 0)),
  }));
}

/**
 * Une recette face à un état des réserves : ce qu'on a (« la » : le même produit, ou un produit « proche » d'après
 * son nom), ce qui manque (avec le produit qu'on achèterait) et ce que la recette range dans sa réserve (sel,
 * huile…), supposé là. « jourRepas » : le jour où on la cuisinerait ; pour un jour à venir, un article dont la date
 * tombe avant ne compte pas, ni un article du frigo sans date au-delà de FRAIS_J jours. Un article ne sert pas
 * au-delà de sa quantité : s'il en faut deux et qu'il en reste un,
 * l'ingrédient manque (on rachète, et la sélection rappelle qu'on en a déjà un).
 */
function recetteContreReserves(r, parCle, stock, jourRepas = aujourdhui()) {
  const j0 = aujourdhui();
  const la = [];
  const manque = [];
  let reserve = 0;
  const pris = new Map(); // article → quantité que cette recette lui prend déjà
  const encoreBon = (a) =>
    jourRepas <= j0 || (a.date != null ? jour(a.date) >= jourRepas : a.lieu !== "frigo" || jourRepas - j0 <= FRAIS_J);
  const libre = (s, besoin) => s.libre - (pris.get(s) ?? 0) >= besoin && encoreBon(s.a);
  for (const ing of r.ingredients) {
    const texte = typeof ing?.texte === "string" && ing.texte.trim() ? ing.texte.trim() : null;
    const choix = texte ? [] : choixDe(ing);
    if (!texte && !choix.length) continue;
    const connus = choix.map((c) => parCle.get(cle(c.libelle))).filter(Boolean);
    const retenu = connus.length ? produitRetenu(connus) : null;
    const pour = texte ? nomIngredient(texte) : nomDuProduit((retenu ?? choix[0]).libelle);
    const noms = texte ? [mots(pour)] : choix.map((c) => mots(nomDuProduit(c.libelle)));
    const qte = Number.isInteger(ing.qte) && ing.qte > 0 ? ing.qte : 1;
    const memes = stock.filter((s) => s.p && connus.includes(s.p));
    const exact = memes.find((s) => libre(s, qte));
    // Le produit de la recette est là mais pas en quantité suffisante : on ne se rabat pas sur un produit proche.
    const s = exact ?? (memes.length ? null : stock.find((x) => noms.some((n) => seRessemblent(x.m, n)) && libre(x, 1)));
    if (s) {
      const besoin = exact ? qte : 1;
      pris.set(s, (pris.get(s) ?? 0) + besoin);
      la.push({
        pour, id: s.a.id, nom: s.a.nom, lieu: s.a.lieu, reste: s.reste, age: s.age, proche: !exact, qte: besoin,
        produit: retenu?.id ?? null, placard: Boolean(ing.placard),
      });
    } else if (ing.placard) reserve++;
    else manque.push({ nom: pour, produit: retenu ? { ...fiche(retenu), qte } : null });
  }
  return { la, manque, reserve };
}

/** Ce qu'un repas prend à un article des réserves, tel qu'on le garde sur le repas. */
const prisSurReserves = (x) => ({ id: x.id, nom: x.nom, qte: x.qte, ...(x.produit ? { produit: String(x.produit) } : {}) });

/**
 * Fait compter un repas sur les réserves (plat noté depuis « Que cuisiner ? ») : ce qu'elles couvrent ne sera pas
 * acheté. Les ingrédients que la recette range dans sa réserve ne sont pas comptés : on ne les achète jamais, et un
 * paquet de riz ne part pas avec un seul repas.
 */
function compterSurLesReserves(m, r, parCle) {
  const { la } = recetteContreReserves(r, parCle, reservesLibres(parCle, (x) => x === m), jour(m.jour));
  const pris = la.filter((x) => !x.placard).map(prisSurReserves);
  if (pris.length) m.pris = pris;
  else delete m.pris;
}

/**
 * Les repas des derniers jours dont des ingrédients sont encore notés dans les réserves : l'écran propose de les
 * retirer d'un appui. Pour un repas qui comptait sur les réserves, ce sont les articles qu'il avait pris ; pour les
 * autres, ceux que sa recette demande et qui étaient déjà là le jour du repas. Cochés d'office, sauf ce qui est au
 * placard (un paquet de pâtes sert plusieurs fois).
 */
function repasManges(parCle, carnet) {
  const jourJ = dateDuJour();
  const j0 = aujourdhui();
  const liste = [];
  for (const m of menus.repas) {
    if (m.attente || m.reservesVues || m.jour >= jourJ || j0 - jour(m.jour) > MANGE_J) continue;
    let pris;
    if (Array.isArray(m.pris) && m.pris.length) {
      pris = m.pris;
    } else {
      const r = recetteDe(carnet, m.nom);
      if (!r) continue;
      const stock = reserves.articles
        .filter((a) => a.depuis <= m.jour)
        .map((a) => ({ a, p: a.libelle ? (parCle.get(cle(a.libelle)) ?? null) : null, m: mots(a.nom), reste: null, age: 0, libre: a.qte }));
      pris = recetteContreReserves(r, parCle, stock, jour(m.jour)).la.filter((x) => !x.placard);
    }
    const articles = [];
    for (const x of pris) {
      const a = reserves.articles.find((y) => y.id === x.id);
      const deja = articles.find((y) => y.id === x.id);
      if (!a) continue;
      if (deja) deja.qte = Math.min(a.qte, deja.qte + (x.qte ?? 1));
      else articles.push({ id: a.id, nom: a.nom, lieu: a.lieu, qte: Math.min(a.qte, x.qte ?? 1), sur: a.qte, coche: a.lieu !== "placard" });
    }
    if (articles.length) liste.push({ id: m.id, nom: m.nom, jour: m.jour, moment: m.moment, depuis: j0 - jour(m.jour), articles });
  }
  return liste.sort((a, b) => (a.jour < b.jour ? 1 : a.jour > b.jour ? -1 : 0)).slice(0, 6);
}

/**
 * Quoi cuisiner avec ce qu'on a : les recettes du carnet dont au moins un ingrédient est dans les réserves, sans
 * compter ce que les repas déjà notés leur prennent. D'abord les recettes qui utilisent ce qui est à finir vite,
 * puis celles où il manque le moins.
 */
function queCuisiner() {
  const { produits, carnet } = produitsConnus();
  if (!carnet) throw new Error("recettes.json est illisible");
  const parCle = produitsParCle(produits);
  const stock = reservesLibres(parCle);
  const recettes = [];
  for (const r of carnet.recettes) {
    const nom = typeof r?.nom === "string" ? r.nom.trim() : "";
    if (!nom || !Array.isArray(r.ingredients)) continue;
    const { la: tout, manque, reserve } = recetteContreReserves(r, parCle, stock);
    // Un même article peut servir à deux ingrédients (un oignon à acheter, un autre « en réserve ») : il n'est cité qu'une fois.
    const la = tout.filter((x, i) => tout.findIndex((y) => y.id === x.id) === i);
    if (!la.length) continue;
    recettes.push({
      nom, la, manque, reserve,
      urgents: la.filter((x) => x.reste != null && x.reste <= BIENTOT_J).length,
      plusAncien: Math.max(...la.map((x) => x.age)),
    });
  }
  return recettes
    .sort((a, b) => b.urgents - a.urgents || a.manque.length - b.manque.length || b.la.length - a.la.length || b.plusAncien - a.plusAncien || parNom(a, b))
    .slice(0, 40);
}

/**
 * Le site de cuisine où chercher des idées. Sa recherche répond à une liste d'ingrédients, annonce ses résultats aux
 * moteurs de recherche (liste « schema.org/ItemList ») et son fichier robots.txt laisse lire la première page à un
 * programme (pas les suivantes : on ne les demande jamais). Ses pages de recette se lisent par « Recette depuis un lien ».
 */
const SITE_IDEES = {
  nom: "Marmiton",
  hote: "marmiton.org",
  adresse: (termes) => "https://www.marmiton.org/recettes/recherche.aspx?aqt=" + termes.map(encodeURIComponent).join("-"),
  // Ses photos existent en plusieurs tailles : la vignette (225 px) plutôt que l'originale, qui pèse cent fois plus.
  vignette: (image) => image.replace(/_w\d+h\d+(?:c1)?(cx\d+cy\d+)[a-z0-9]*(\.\w+)$/, "_w225h225c1$1$2"),
};
/** Les recherches déjà faites aujourd'hui : « poireau lardons » → { jour, resultat }. Une page du site par recherche, pas plus. */
const ideesLues = new Map();

/** Des idées de recettes pour quelques ingrédients : { site, requete, recettes: [{ nom, lien, image }] }. */
async function ideesDeRecettes(q) {
  const termes = cle(texteCourt(q, 120)).split(" ").filter((m) => m.length > 1 && !MOTS_VIDES.has(m)).slice(0, 6);
  if (!termes.length) throw new Error("écris au moins un ingrédient");
  const requete = termes.join(" ");
  const jourJ = dateDuJour();
  const deja = ideesLues.get(requete);
  if (deja?.jour === jourJ) return deja.resultat;
  // Ces deux mots dans l'adresse désignent les pages suivantes de la recherche, que le site réserve aux visiteurs.
  if (/page|start/.test(requete)) throw new Error(`${SITE_IDEES.nom} ne laisse pas chercher ce mot à un programme`);
  const { html } = await lirePage(SITE_IDEES.adresse(termes));
  const liste = donneeDeLaPage(html, (o) => [o["@type"]].flat().includes("ItemList") && Array.isArray(o.itemListElement));
  const recettes = [];
  for (const e of liste?.itemListElement ?? []) {
    const nom = texteDePage(e?.name ?? e?.item?.name, 120);
    let lien;
    try {
      lien = lienPublic(e?.url ?? e?.item?.url ?? e?.item?.["@id"]);
    } catch {
      continue;
    }
    if (!nom || !(lien.hostname === SITE_IDEES.hote || lien.hostname.endsWith("." + SITE_IDEES.hote))) continue;
    let image = null;
    try {
      const brute = [e.image ?? e.item?.image].flat()[0];
      image = SITE_IDEES.vignette(lienPublic(brute?.url ?? brute).href);
    } catch {}
    recettes.push({ nom, lien: lien.href, image });
    if (recettes.length >= 12) break;
  }
  const resultat = { site: SITE_IDEES.nom, requete, recettes };
  if (ideesLues.size > 60) ideesLues.clear();
  ideesLues.set(requete, { jour: jourJ, resultat });
  journal(`idées de recettes « ${requete} » : ${recettes.length} sur ${SITE_IDEES.nom}`);
  return resultat;
}

// ---------------------------------------------------------------- menu du jour dans Home Assistant

/**
 * Le menu du jour, pour un tableau de bord : l'add-on écrit lui-même l'état de `sensor.caddie_menu` par le
 * Superviseur (rien à déclarer dans la configuration de Home Assistant) ; en simple conteneur, par HA_URL et
 * HA_TOKEN. État : le dîner de ce soir ; attributs :
 * les repas d'aujourd'hui et de demain, et la semaine à venir. Un état écrit ainsi ne survit pas à un redémarrage
 * de Home Assistant : il est donc renvoyé régulièrement, ce qui le fait aussi changer de jour à minuit.
 */
const ENTITE_MENU = "sensor.caddie_menu";
let menuPublie = "";
async function publierMenu({ force = false } = {}) {
  if (!HA_ETATS) return;
  const jourJ = dateDuJour();
  const jour = (i) => new Date(Date.parse(jourJ + "T12:00:00Z") + i * 86_400_000).toISOString().slice(0, 10);
  const ordre = (m) => TYPES.indexOf(m.type ?? "principal");
  const repas = (j, moment) =>
    menus.repas.filter((m) => !m.attente && m.jour === j && m.moment === moment).sort((a, b) => ordre(a) - ordre(b)).map((m) => m.nom).join(", ");
  const semaine = Array.from({ length: 7 }, (_, i) => ({ jour: jour(i), matin: repas(jour(i), "matin"), midi: repas(jour(i), "midi"), soir: repas(jour(i), "soir") }));
  const corps = {
    state: (semaine[0].soir || "rien de prévu").slice(0, 250),
    attributes: {
      friendly_name: "Menu de ce soir", icon: "mdi:silverware-fork-knife", jour: jourJ,
      matin: semaine[0].matin, midi: semaine[0].midi, soir: semaine[0].soir,
      demain_midi: semaine[1].midi, demain_soir: semaine[1].soir, semaine,
    },
  };
  const texte = JSON.stringify(corps);
  if (!force && texte === menuPublie) return;
  try {
    const r = await fetch(HA_ETATS.adresse + ENTITE_MENU, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${HA_ETATS.jeton}` },
      body: texte,
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) menuPublie = texte;
    else journal(`menu du jour : Home Assistant répond HTTP ${r.status}`);
  } catch (e) {
    journal(`menu du jour : Home Assistant injoignable (${e.message})`);
  }
}
// Toutes les dix minutes, même sans changement : Home Assistant a pu redémarrer et oublier l'état.
setInterval(() => publierMenu({ force: true }), 600_000);
setTimeout(() => publierMenu({ force: true }), 15_000);

// ---------------------------------------------------------------- webhook Home Assistant

async function publier() {
  const charge = {
    etat: etat.etat,
    message: etat.message,
    maj: new Date().toISOString(),
    listes_maj: listes.maj,
    a_racheter: listes.a_racheter,
    promos: listes.promos,
    recettes: listes.recettes ?? [],
    besoins: listes.besoins ?? [],
    commandes: listes.nbCommandes ?? 0,
    reguliers: listes.nbReguliers ?? 0,
    rythme: listes.rythme ?? null,
    panier_total: etat.panier?.total ?? null,
    panier_articles: etat.panier?.lignes?.reduce((n, l) => n + l.qte, 0) ?? null,
    // Contenu du panier pour la page Courses, en clés courtes comme les listes : l libellé, q quantité, t total.
    panier_lignes: etat.panier?.lignes?.map((l) => ({ l: l.libelle, q: l.qte, t: l.total })) ?? [],
    panier_lu: etat.panier ? (etat.panierLu ?? etat.derniereSync ?? null) : null,
    remplissage: etat.remplissage,
  };
  if (!WEBHOOK) {
    journal("HA_WEBHOOK_URL absent : rien n'est envoyé à Home Assistant");
    return false;
  }
  try {
    const r = await fetch(WEBHOOK, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(JETON_SUPERVISEUR && WEBHOOK.startsWith("http://supervisor/") ? { Authorization: `Bearer ${JETON_SUPERVISEUR}` } : {}),
      },
      body: JSON.stringify(charge),
      signal: AbortSignal.timeout(20_000),
    });
    journal(`webhook Home Assistant : HTTP ${r.status}`);
    return r.ok;
  } catch (e) {
    journal(`webhook Home Assistant injoignable : ${e.message}`);
    return false;
  }
}

/** Traduit une erreur du serveur MCP en état lisible dans Home Assistant. */
function noterErreur(e) {
  const m = e.message ?? String(e);
  // Quand il attend quelqu'un (captcha), le connecteur donne l'adresse de son navigateur : l'écran en fait un bouton.
  const interface_ = /\((https?:\/\/[^\s)]+)\)/.exec(m)?.[1];
  if (interface_) etat.interface = interface_;
  // « captcha » avant « bloque » : le serveur MCP nomme DataDome dans les deux messages, mais seul le premier
  // se règle en dix secondes dans le navigateur de la stack.
  etat.etat = /captcha/i.test(m)
    ? "captcha"
    : /session .*expir|non connect/i.test(m)
      ? "session_expiree"
      : /Bloqué par Leclerc|DataDome/i.test(m)
        ? "bloque"
        : "erreur";
  etat.message = m.slice(0, 300);
  // Heure de la perte : la reprise automatique ne croit le navigateur que pour une page chargée depuis.
  if (etat.etat === "session_expiree") etat.sessionPerdue = new Date().toISOString();
  journal(`erreur (${etat.etat}) : ${m}`);
}

// ---------------------------------------------------------------- historique des prix (VictoriaMetrics)

const etiquette = (v) => String(v ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\s+/g, " ").trim();

/**
 * Écrit dans la base de mesures les prix qui viennent d'être relevés, et les achats pas encore écrits :
 *   leclerc_prix                 prix en rayon de chaque produit habituel
 *   leclerc_prix_promo           son prix une fois la remise immédiate déduite, quand il y en a une
 *   leclerc_prix_dernier_achat   ce qu'il a coûté la dernière fois (pour l'écart, sans jointure dans Grafana)
 *   leclerc_disponible           1 en rayon, 0 indisponible
 *   leclerc_quantite_habituelle  la quantité prise d'habitude (pour chiffrer un « panier type »)
 *   leclerc_prix_paye, leclerc_achat_quantite   un point par achat, à la date de la commande
 * Étiquettes : id, produit (libellé du jour), rayon. Sans réglage « victoriametrics_url », rien n'est écrit.
 */
async function exporterPrix() {
  if (!MESURES) return;
  try {
    const { produits } = produitsConnus();
    const t = Date.now();
    const lignes = [];
    const deja = new Set(etat.achatsExportes ?? []);
    const nouvelles = new Set();
    for (const p of produits) {
      if (!p.id || !p.libelle) continue;
      const e = `{id="${etiquette(p.id)}",produit="${etiquette(p.libelle)}",rayon="${etiquette(visuels[p.id]?.rayon ?? "")}"}`;
      if (p.auCatalogue && p.prix != null) {
        lignes.push(`leclerc_prix${e} ${p.prix} ${t}`);
        if (p.prixPromo != null) lignes.push(`leclerc_prix_promo${e} ${p.prixPromo} ${t}`);
        lignes.push(`leclerc_disponible${e} ${p.dispo === false ? 0 : 1} ${t}`);
        lignes.push(`leclerc_quantite_habituelle${e} ${p.qte} ${t}`);
        const d = p.paye[p.paye.length - 1];
        if (d) lignes.push(`leclerc_prix_dernier_achat${e} ${d.prix} ${t}`);
      }
      // Achats : un point par commande, à midi le jour de la commande. Deux lignes du même produit dans une
      // commande (rare) sont réunies.
      const parCommande = new Map();
      for (const a of p.paye) {
        if (deja.has(a.commande)) continue;
        const c = parCommande.get(a.commande) ?? { date: a.date, total: 0, qte: 0 };
        c.total += a.prix * a.qte;
        c.qte += a.qte;
        parCommande.set(a.commande, c);
      }
      for (const [commande, c] of parCommande) {
        const quand = Date.parse(c.date + "T12:00:00+01:00");
        lignes.push(`leclerc_prix_paye${e} ${Math.round((c.total / c.qte) * 100) / 100} ${quand}`);
        lignes.push(`leclerc_achat_quantite${e} ${c.qte} ${quand}`);
        nouvelles.add(commande);
      }
    }
    if (!lignes.length) return;
    const r = await fetch(MESURES + "/api/v1/import/prometheus", { method: "POST", body: lignes.join("\n") + "\n", signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (nouvelles.size) {
      etat.achatsExportes = [...deja, ...nouvelles];
      ecrire("etat.json", etat);
    }
    journal(`prix écrits dans la base de mesures : ${lignes.length} points` + (nouvelles.size ? `, dont les achats de ${nouvelles.size} commande(s)` : ""));
  } catch (e) {
    journal(`prix non écrits dans la base de mesures (${MESURES}) : ${e.message}`);
  }
}

// ---------------------------------------------------------------- synchronisation

async function synchroniser({ complet = false } = {}) {
  try {
    await sessionMcp(async (outil) => {
      // 1. Liste des commandes. En routine, les cinq dernières suffisent ; si aucune n'est connue, il y a un
      //    trou dans l'historique et l'année entière est relue.
      const premier = Object.keys(commandes).length === 0;
      let texte = await outil("list_past_orders", premier || complet ? { all: true } : {});
      let vues = lireCommandes(texte);
      if (!premier && !complet && vues.length && vues.every((c) => !commandes[c.id])) {
        texte = await outil("list_past_orders", { all: true });
        vues = lireCommandes(texte);
      }
      if (premier || complet) {
        const annees = /Années disponibles[^:]*: ([\d, ]+)/.exec(texte)?.[1]?.split(", ") ?? [];
        const courante = /Commandes passées \((\d{4})\)/.exec(texte)?.[1];
        for (const a of annees.filter((x) => x !== courante)) {
          vues.push(...lireCommandes(await outil("list_past_orders", { year: Number(a), all: true })));
        }
      }
      if (!premier && !vues.length) throw new Error(SESSION_EXPIREE);
      let nouvelles = 0;
      for (const c of vues) {
        if (!commandes[c.id]) nouvelles++;
        commandes[c.id] = { ...commandes[c.id], numero: c.numero, date: c.date, total: c.total, nb: c.nb };
      }
      ecrire("commandes.json", commandes);
      journal(`commandes : ${vues.length} lues, ${nouvelles} nouvelles, ${Object.keys(commandes).length} connues`);

      // 2. Détail des commandes pas encore lues, les plus récentes d'abord.
      const aLire = Object.entries(commandes)
        .filter(([, c]) => !Array.isArray(c.lignes))
        .sort(([, a], [, b]) => b.date.localeCompare(a.date));
      for (const [i, [id, c]] of aLire.entries()) {
        activite = `lecture des commandes (${i + 1}/${aLire.length})`;
        const lignes = lireLignesCommande(await outil("get_past_order", { order_id: id }));
        // Une page sans ligne lisible n'est pas mémorisée comme « commande vide » : elle sera relue demain.
        if (lignes.length) {
          c.lignes = lignes;
          ecrire("commandes.json", commandes);
        } else {
          journal(`commande ${c.numero} (${c.date}) : aucune ligne lue`);
        }
        if (i < aLire.length - 1) await pause(PAUSE_DETAIL_MS);
      }

      // 3. Catalogue du moment et panier.
      await lireCatalogueEtPanier(outil);
    });
    etat.etat = "ok";
    etat.message = "";
  } catch (e) {
    noterErreur(e);
  }
  await conclure();
}

// Déconnecté du compte, le site ne renvoie pas d'erreur : il sert un panier anonyme, une poignée de « produits
// habituels » qui ne sont pas ceux du compte, et aucune commande. Sans ces deux garde-fous, le service remplaçait
// en silence les centaines de produits du compte par une poignée et remplissait un panier qui n'est pas le sien, tout en
// affichant « ok » (constaté le 11/11/2026, session perdue deux heures et demie après la connexion).
const SESSION_EXPIREE =
  "Session Leclerc Drive expirée : le navigateur de la stack mcp-leclerc-drive n'est plus connecté au compte.";

/** À appeler avant de toucher au panier : l'historique des commandes n'existe que connecté au compte. */
async function verifierConnexion(outil) {
  activite = "vérification de la connexion au compte";
  const vues = lireCommandes(await outil("list_past_orders"));
  if (!vues.length && Object.keys(commandes).length) throw new Error(SESSION_EXPIREE);
}

/** Produits habituels du moment (prix, disponibilité, promotions), puis panier : deux lectures sur le site. */
async function lireCatalogueEtPanier(outil) {
  activite = "lecture des produits habituels";
  const texte = await outil("list_usual_products", { details: true });
  const habituels = lireProduits(texte);
  const ignores = (texte.match(/^Produit \d+ — /gm) ?? []).length;
  if (ignores) journal(`produits habituels : ${ignores} ligne(s) sans nom ni prix ignorée(s) (produits du panier que le site ne décrit pas)`);
  // Une liste qui fond de plus de moitié d'un relevé à l'autre n'est plus celle du compte : on garde l'ancienne.
  if (etat.habituels.length >= 20 && habituels.length < etat.habituels.length / 2) {
    throw new Error(SESSION_EXPIREE);
  }
  if (habituels.length) etat.habituels = habituels;
  noterVisuels(habituels);
  noterPrix(habituels);
  noterPanier(lirePanier(await outil("get_cart", { details: true })));
}

/** Retient la photo, le rayon et la fiche des produits qui viennent d'être lus sur le site. */
function noterVisuels(produits) {
  let change = false;
  for (const p of produits) {
    if (!p?.id || !(p.image || p.rayon || p.url)) continue;
    const v = visuels[p.id] ?? {};
    const n = { image: p.image ?? v.image ?? null, rayon: p.rayon ?? v.rayon ?? null, url: p.url ?? v.url ?? null };
    if (n.image !== v.image || n.rayon !== v.rayon || n.url !== v.url) {
      visuels[p.id] = n;
      change = true;
    }
  }
  if (change) ecrire("visuels.json", visuels);
}

/** Retient le prix en rayon de chaque produit habituel quand il a changé depuis le dernier relevé. */
function noterPrix(habituels) {
  const jourJ = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  let change = false;
  for (const h of habituels) {
    if (!h.id || h.prix == null || h.prix <= 0) continue; // un prix nul n'est pas un prix
    const serie = (prixVus[h.id] ??= []);
    const d = serie[serie.length - 1];
    const remise = h.prixPromo ?? null;
    if (d && d[1] === h.prix && (d[2] ?? null) === remise) continue;
    // Plusieurs relevés le même jour : on ne garde que le dernier état de la journée.
    if (d && d[0] === jourJ) serie.pop();
    serie.push(remise == null ? [jourJ, h.prix] : [jourJ, h.prix, remise]);
    if (serie.length > 400) serie.splice(0, serie.length - 400);
    change = true;
  }
  if (change) ecrire("prix.json", prixVus);
}

/**
 * L'histoire du prix d'un produit, pour sa courbe dans l'écran : ce qui a été payé à chaque achat (a: 1), puis le
 * prix en rayon relevé jour après jour (remise immédiate déduite), jusqu'au prix d'aujourd'hui. Soixante points au plus.
 */
function tendanceDe(p) {
  const points = (p.paye ?? []).map((a) => ({ d: a.date, p: a.prix, a: 1 }));
  for (const [d, prix, remise] of prixVus[p.id] ?? []) points.push({ d, p: remise ?? prix });
  points.sort((x, y) => x.d.localeCompare(y.d));
  const actuel = p.prixPromo ?? p.prix;
  const jourJ = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  if (actuel != null && points.length && points[points.length - 1].d < jourJ) points.push({ d: jourJ, p: actuel });
  return points.slice(-60);
}

/** Le panier tel qu'il vient d'être lu sur le site, avec l'heure : l'écran dit de quand date ce qu'il montre. */
function noterPanier(panier) {
  etat.panier = panier;
  etat.panierLu = new Date().toISOString();
  noterVisuels(panier.lignes);
}

/**
 * Relit seulement le panier (bouton « Relire le panier » de l'écran), pour voir ce qui y a été mis depuis le site
 * ou l'appli E.Leclerc. La connexion au compte est vérifiée d'abord : déconnecté, le site sert un panier anonyme
 * qu'on prendrait pour le sien. Un succès ne remet pas l'état à « ok » : lire le panier ne prouve pas que le reste
 * (produits habituels, commandes) répond.
 */
async function relirePanier() {
  try {
    await sessionMcp(async (outil) => {
      await verifierConnexion(outil);
      activite = "lecture du panier";
      noterPanier(lirePanier(await outil("get_cart", { details: true })));
    });
    journal(`panier relu : ${etat.panier.lignes.length} ligne(s), ${etat.panier.total} €`);
  } catch (e) {
    noterErreur(e);
  }
  ecrire("etat.json", etat);
  await publier();
}

/**
 * Relevé léger, à la demande (bouton « Actualiser » de Home Assistant) et plusieurs fois par jour : l'historique
 * des commandes ne bouge pas dans la journée, seuls la disponibilité, les prix, les promotions et le panier
 * sont relus. Une quinzaine de secondes.
 */
async function actualiser() {
  try {
    await sessionMcp(lireCatalogueEtPanier);
    etat.etat = "ok";
    etat.message = "";
  } catch (e) {
    noterErreur(e);
  }
  await conclure();
}

// Suivi d'un captcha en attente : `vu` quand le navigateur l'a montré, `essai` quand un relevé a déjà été retenté
// sans l'avoir vu disparaître.
let suiviCaptcha = { vu: false, essai: false };
let dernierControleCaptcha = 0;

/**
 * Pendant qu'un captcha attend, demande au serveur MCP ce que montre le navigateur (outil get_session, qui
 * n'envoie rien au site) et relance un relevé dès que le captcha a disparu : la page Courses et la notification se
 * remettent à jour toutes seules une fois le captcha résolu. Un relevé n'est retenté qu'après avoir vu le captcha
 * disparaître ; s'il n'a jamais été vu à l'écran (add-on redémarré entre-temps), un seul essai, pas un toutes les
 * deux minutes auprès d'un site qui refuse.
 */
async function surveillerCaptcha() {
  let texte;
  try {
    texte = await sessionMcp((outil) => outil("get_session"));
  } catch (e) {
    // Serveur MCP sans l'outil get_session (correctif 0008 absent) ou injoignable : on attend un « Actualiser ».
    journal(`captcha : état du navigateur illisible (${e.message.slice(0, 120)})`);
    return;
  }
  if (/Captcha DataDome : en attente/.test(texte)) {
    suiviCaptcha.vu = true;
    return;
  }
  if (!suiviCaptcha.vu && suiviCaptcha.essai) return;
  journal(suiviCaptcha.vu ? "captcha résolu : relevé" : "captcha absent du navigateur : un essai de relevé");
  suiviCaptcha = { vu: false, essai: true };
  await actualiser();
}

// Suivi d'un compte déconnecté : `vuDeconnecte` quand le navigateur l'a montré déconnecté depuis la perte.
let suiviSession = { vuDeconnecte: false };
let dernierControleSession = 0;

/** Une date en « AAAA-MM-JJ HH:MM » dans le fuseau de la maison : des chaînes qui se comparent dans l'ordre. */
const minuteLocale = (d) => new Date(d).toLocaleString("sv-SE", { timeZone: FUSEAU }).slice(0, 16);

/**
 * Heure à laquelle la page de l'onglet a été chargée, d'après get_session (« page chargée le 03/12 à 09:20 »), au
 * format de minuteLocale. Le connecteur ne donne pas l'année : c'est celle de `reference`, à six mois près.
 */
function pageChargee(texte, reference) {
  const m = /page chargée le (\d{2})\/(\d{2}) à (\d{2}):(\d{2})/.exec(texte);
  if (!m) return null;
  const [, jour, mois, heure, minute] = m;
  let annee = Number(reference.slice(0, 4));
  const ecart = Number(mois) - Number(reference.slice(5, 7));
  if (ecart > 6) annee -= 1;
  else if (ecart < -6) annee += 1;
  return `${annee}-${mois}-${jour} ${heure}:${minute}`;
}

/**
 * Compte déconnecté : demande au serveur MCP si le navigateur montre le compte connecté (ligne « Compte : » de
 * get_session, correctif 0012 du connecteur, qui n'envoie rien au site) et refait un relevé dès qu'il l'est : après
 * la reconnexion dans le navigateur de la stack, plus besoin de toucher « Actualiser ».
 * La réponse du connecteur date du chargement de la page affichée. Elle n'est crue que pour une page chargée depuis
 * la perte de la session, ou après avoir vu le compte déconnecté : une page plus ancienne peut encore dire
 * « connecté », et un relevé raté sur cette foi en relancerait un toutes les deux minutes.
 */
async function surveillerSession() {
  let texte;
  try {
    texte = await sessionMcp((outil) => outil("get_session"));
  } catch (e) {
    journal(`connexion : état du navigateur illisible (${e.message.slice(0, 120)})`);
    return;
  }
  // Connecteur sans le correctif 0012 : pas de ligne « Compte : », on attend un « Actualiser ».
  const compte = /^Compte : (connecté|non connecté|inconnu)/m.exec(texte)?.[1];
  if (compte === "non connecté") {
    suiviSession.vuDeconnecte = true;
    // Le connecteur donne l'adresse de son navigateur : le bouton « Me reconnecter » de l'écran s'en sert.
    const lien = /\((https?:\/\/[^\s)]+)\)/.exec(texte)?.[1];
    if (lien && etat.interface !== lien) {
      etat.interface = lien;
      ecrire("etat.json", etat);
      await publier();
    }
  }
  if (compte !== "connecté") return;
  const perte = minuteLocale(etat.sessionPerdue ?? etat.derniereSync ?? 0);
  const chargee = pageChargee(texte, perte);
  if (!suiviSession.vuDeconnecte && !(chargee && chargee >= perte)) return;
  journal(`compte reconnecté dans le navigateur (page chargée ${chargee ?? "à une heure inconnue"}) : relevé`);
  suiviSession = { vuDeconnecte: false };
  await actualiser();
}

/** Enregistre l'état, recalcule les listes et les envoie à Home Assistant. */
async function conclure() {
  etat.derniereSync = new Date().toISOString();
  ecrire("etat.json", etat);
  // Même après une erreur, les listes sont recalculées avec ce qu'on a : l'échéance avance avec le calendrier.
  construireListes();
  journal(
    `listes : ${listes.a_racheter.length} à racheter, ${listes.promos.length} promos, ` +
      `${listes.recettes.length} recettes, ${listes.besoins.length} besoins, ` +
      `${listes.nbReguliers} réguliers sur ${listes.nbCommandes} commandes`,
  );
  await publier();
  // Les prix du relevé partent dans l'historique (si une base de mesures est réglée) : un relevé raté n'écrit rien.
  if (etat.etat === "ok") await exporterPrix();
}

// ---------------------------------------------------------------- remplissage du panier

const MOTS_VIDES = new Set(["de", "du", "des", "la", "le", "les", "a", "au", "aux", "et", "en", "d", "l", "un", "une"]);
const mots = (s) =>
  cle(s)
    .split(" ")
    .filter((m) => m && !MOTS_VIDES.has(m))
    .map((m) => (m.length > 3 ? m.replace(/[sx]$/, "") : m));

/**
 * Trouve le produit qui correspond à une ligne de la liste de courses.
 *   1. libellé exact d'un produit connu, actuel ou ancien (c'est le cas des articles cochés dans « À racheter » et
 *      « Promos » et des ingrédients d'une recette) ;
 *   2. sinon, texte libre (« lait », « 2x yaourts nature ») : parmi les produits déjà achetés dont le libellé
 *      contient tous les mots, celui qui a été acheté le plus souvent. Rien d'autre n'est deviné.
 */
function trouver(article, produits) {
  // Pense-bête d'une recette ou d'un besoin sans produit attitré : à choisir sur le site, rien n'est deviné.
  if (article.trim().endsWith(A_CHOISIR.trim())) return null;
  let texte = article.trim();
  let qte = null;
  const m = /^(\d{1,2})\s*[x×]\s*(.+)$/i.exec(texte);
  if (m) {
    qte = Number(m[1]);
    texte = m[2];
  }
  const k = cle(texte);
  const exact = produits.find((p) => p.cle === k && p.id) ?? produits.find((p) => p.id && p.alias.includes(k));
  if (exact) return { produit: exact, qte: qte ?? exact.qte, exact: true };

  const cherches = mots(texte);
  if (!cherches.length) return null;
  const candidats = produits
    .filter((p) => p.id && p.auCatalogue && p.dispo !== false && p.nbAchats > 0)
    .filter((p) => {
      const dans = mots(p.libelle);
      return cherches.every((c) => dans.some((d) => d === c || d.startsWith(c)));
    })
    .sort((a, b) => b.nbAchats - a.nbAchats || a.depuis - b.depuis);
  if (!candidats.length) return null;
  return { produit: candidats[0], qte: qte ?? candidats[0].qte, exact: false };
}

/**
 * Produit sorti des « produits habituels » (plat d'hiver, légume de saison) dont l'ancienne fiche n'a pas pu être
 * mise au panier : on le cherche au catalogue du magasin par son libellé, et on ne retient qu'un produit
 * disponible portant exactement un des libellés connus de ce produit. Rien d'approchant n'est accepté.
 */
async function chercherAuCatalogue(outil, produit) {
  for (const requete of new Set([produit.libelle, court(produit.libelle)])) {
    activite = `recherche au catalogue : ${requete}`;
    const resultats = lireProduits(await outil("search_product", { query: requete }));
    const bon = resultats.find((r) => r.dispo && produit.alias.includes(cle(r.libelle)));
    if (bon) return bon;
  }
  return null;
}

async function remplirPanier(articles, directs = []) {
  const { produits } = produitsConnus();
  const bilan = { date: new Date().toISOString(), ajoutes: [], choisis: [], limites: [], non_trouves: [], echecs: [] };
  const voulus = [];
  for (const article of articles) {
    const t = trouver(article, produits);
    if (!t) bilan.non_trouves.push(article);
    else voulus.push({ article, ...t });
  }
  // Produits choisis dans l'écran : l'identifiant est connu, rien à chercher. Un produit connu de l'historique garde
  // ses anciens libellés (utile s'il faut le retrouver au catalogue) ; un produit pris au catalogue, jamais acheté,
  // est envoyé tel quel.
  for (const d of directs) {
    const k = cle(d.libelle);
    const connu = produits.find((p) => p.id === d.id) ?? produits.find((p) => p.id && p.alias.includes(k));
    const deja = voulus.find((v) => v.produit.id === (connu?.id ?? d.id));
    if (deja) deja.qte += d.qte;
    else voulus.push({ article: d.libelle, produit: connu ?? { id: d.id, libelle: d.libelle, cle: k, alias: [k], auCatalogue: true }, qte: d.qte, exact: true });
  }
  try {
    await sessionMcp(async (outil) => {
      await verifierConnexion(outil);
      const avant = lirePanier(await outil("get_cart", { details: true }));
      for (const v of voulus) {
        const deja = avant.lignes.find((l) => l.id === v.produit.id);
        if (deja && deja.qte >= v.qte) continue; // déjà au panier, rien à faire
        try {
          await outil("add_to_cart", { product_id: v.produit.id, quantity: v.qte });
        } catch (e) {
          v.erreur = e.message.slice(0, 120);
        }
      }
      // Le récapitulatif renvoyé par add_to_cart peut être en retard : seul get_cart fait foi.
      let apres = lirePanier(await outil("get_cart", { details: true }));
      const absents = voulus.filter(
        (v) => !v.produit.auCatalogue && !apres.lignes.some((l) => l.id === v.produit.id),
      );
      for (const v of absents) {
        try {
          const fiche = await chercherAuCatalogue(outil, v.produit);
          if (!fiche) {
            v.erreur = "plus au catalogue du magasin (cherché par son libellé)";
            continue;
          }
          await outil("add_to_cart", { product_id: fiche.id, quantity: v.qte });
          v.idPanier = fiche.id;
          delete v.erreur;
        } catch (e) {
          v.erreur = e.message.slice(0, 120);
        }
      }
      if (absents.some((v) => v.idPanier)) apres = lirePanier(await outil("get_cart", { details: true }));
      for (const v of voulus) {
        const ligne = apres.lignes.find((l) => l.id === (v.idPanier ?? v.produit.id));
        if (ligne) {
          bilan.ajoutes.push(v.article);
          if (!v.exact) bilan.choisis.push({ s: v.article, l: v.produit.libelle });
          // Le site plafonne certains produits sans rien dire (stock restant, limite par commande) : constaté
          // le 11/11/2026 sur des pommes restées à 1 pour 2 demandées.
          if (ligne.qte < v.qte) bilan.limites.push({ s: v.article, v: v.qte, q: ligne.qte });
        } else {
          bilan.echecs.push({ s: v.article, r: v.erreur ?? "absent du panier après l'ajout (indisponible ?)" });
        }
      }
      noterPanier(apres);
    });
    etat.etat = "ok";
    etat.message = "";
  } catch (e) {
    noterErreur(e);
    for (const v of voulus) {
      if (!bilan.ajoutes.includes(v.article) && !bilan.echecs.some((x) => x.s === v.article)) {
        bilan.echecs.push({ s: v.article, r: "interrompu : " + etat.message.slice(0, 80) });
      }
    }
  }
  etat.remplissage = bilan;
  ecrire("etat.json", etat);
  journal(
    `panier : ${bilan.ajoutes.length} ajoutés, ${bilan.non_trouves.length} non trouvés, ${bilan.echecs.length} échecs`,
  );
  await publier();
}

/**
 * Vide le panier du Drive (bouton « Reset » de Home Assistant, qui vide aussi la liste de courses de son côté).
 * Tout ce qui s'y trouve est retiré, y compris ce qui a été ajouté à la main sur le site : c'est le but, repartir
 * de zéro. Les listes sont ensuite renvoyées à HA, ce qui remet dans « À racheter » les articles qui en étaient
 * sortis en passant dans la liste de courses.
 */
async function viderPanier() {
  try {
    await sessionMcp(async (outil) => {
      await verifierConnexion(outil);
      const avant = lirePanier(await outil("get_cart", { details: true }));
      for (const l of avant.lignes) await outil("remove_from_cart", { product_id: l.id });
      noterPanier(lirePanier(await outil("get_cart", { details: true })));
      journal(`panier vidé : ${avant.lignes.length} ligne(s) retirée(s), ${etat.panier.lignes.length} restante(s)`);
    });
    etat.etat = "ok";
    etat.message = "";
  } catch (e) {
    noterErreur(e);
  }
  etat.remplissage = null; // le bilan du dernier remplissage ne décrit plus le panier
  await conclure();
}

/**
 * Retire du panier du Drive les produits désignés par leur libellé (liste « Dans le panier » de la page Courses de
 * Home Assistant : cocher une ligne la retire). Le panier est relu avant, pour retrouver l'identifiant de chaque
 * ligne, et après : c'est le panier relu qui est renvoyé à Home Assistant, où la ligne disparaît si le site l'a
 * bien retirée. Le reste du panier n'est pas touché, et le bilan du dernier remplissage est laissé tel quel.
 */
async function retirerDuPanier(libelles) {
  const voulus = new Set(libelles.map(cle));
  try {
    await sessionMcp(async (outil) => {
      await verifierConnexion(outil);
      const avant = lirePanier(await outil("get_cart", { details: true }));
      const lignes = avant.lignes.filter((l) => voulus.has(cle(l.libelle)));
      for (const l of lignes) await outil("remove_from_cart", { product_id: l.id });
      noterPanier(lirePanier(await outil("get_cart", { details: true })));
      journal(
        `retrait du panier : ${lignes.length} ligne(s) retirée(s) sur ${libelles.length} demandée(s), ` +
          `${etat.panier.lignes.length} restante(s)`,
      );
    });
  } catch (e) {
    noterErreur(e);
  }
  ecrire("etat.json", etat);
  await publier();
}

// ---------------------------------------------------------------- tout le magasin, rayon par rayon

const jourDe = (isoDate) => new Date(isoDate).toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const luAujourdhui = (x) => Boolean(x?.lu) && jourDe(x.lu) === jourDe(new Date().toISOString());

function ecrireMagasin() {
  // Les familles ouvertes il y a plus de trois jours sont oubliées : elles seront relues si on y revient.
  const limite = Date.now() - 3 * 86_400_000;
  for (const [id, n] of Object.entries(magasin.noeuds)) if (Date.parse(n.lu) < limite) delete magasin.noeuds[id];
  for (const [id, v] of Object.entries(magasin.verifs)) if (Date.parse(v.lu) < limite) delete magasin.verifs[id];
  const ancien = Date.now() - PHOTO_REESSAI_J * 86_400_000;
  for (const [id, d] of Object.entries(magasin.photos)) if (visuels[id]?.image || Date.parse(d) < ancien) delete magasin.photos[id];
  ecrire("magasin.json", magasin);
}

/** Les rayons du magasin (Viandes Poissons, Fruits Légumes…), relus une fois par jour au plus. */
async function rayonsDuMagasin() {
  if (luAujourdhui(magasin.rayons)) return magasin.rayons;
  try {
    const liste = await enFile("lecture des rayons", () => sessionMcp(async (outil) => lireRayons(await outil("browse_aisle"))));
    if (!liste.length) throw new Error("aucun rayon lu (le correctif 0010 de la stack mcp-leclerc-drive est-il installé ?)");
    magasin.rayons = { lu: new Date().toISOString(), liste };
    ecrireMagasin();
    journal(`magasin : ${liste.length} rayons lus`);
    return magasin.rayons;
  } catch (e) {
    // Le Drive ne répond pas : on montre le dernier relevé, en le disant.
    if (magasin.rayons) return { ...magasin.rayons, ancien: true, erreur: e.message.slice(0, 200) };
    throw e;
  }
}

/** Ce que contient un rayon (ses familles) ou une famille (ses produits), relu une fois par jour au plus. */
async function noeudDuMagasin(id) {
  const connu = magasin.noeuds[id];
  // Son nom et son parent viennent de la liste où il figurait.
  const parentDe = () => Object.entries(magasin.noeuds).find(([, n]) => n.familles?.some((f) => f.id === id));
  const identite = () => {
    const rayon = magasin.rayons?.liste.find((r) => r.id === id);
    if (rayon) return { nom: rayon.nom, parent: null };
    const p = parentDe();
    return { nom: p?.[1].familles.find((f) => f.id === id)?.nom ?? connu?.nom ?? "Rayon", parent: p ? { id: p[0], nom: p[1].nom } : (connu?.parent ?? null) };
  };
  if (!luAujourdhui(connu)) {
    try {
      const texte = await enFile("lecture d'un rayon", () => sessionMcp(async (outil) => outil("browse_aisle", { aisle_id: id })));
      const produits = lireProduits(texte);
      // La photo et la fiche sont retenues ; pas le rayon, qui est ici une sous-famille (« Viande bovine »).
      noterVisuels(produits.map((p) => ({ id: p.id, image: p.image, url: p.url })));
      magasin.noeuds[id] = { lu: new Date().toISOString(), ...identite(), familles: lireRayons(texte), produits };
      ecrireMagasin();
      journal(`magasin : rayon ${id} lu, ${magasin.noeuds[id].familles.length} familles, ${produits.length} produits`);
    } catch (e) {
      if (!connu) throw e;
      return { ...noeudPourEcran(id), ancien: true, erreur: e.message.slice(0, 200) };
    }
  }
  return noeudPourEcran(id);
}

/**
 * Un produit sorti des « produits habituels » (pas racheté depuis longtemps) n'a plus ni prix ni disponibilité connus.
 * On le demande au Drive par son libellé : s'il y est toujours (même identifiant, parfois renommé), on rend ce que
 * le Drive en dit aujourd'hui ; sinon, ou s'il manque en rayon, les produits voisins que le Drive propose à la place.
 * Une recherche par produit et par jour au plus.
 */
async function propositionsDuDrive(id, libelle) {
  if (luAujourdhui(magasin.verifs[id])) return magasin.verifs[id];
  const vue = (p) => ({
    libelle: p.libelle, id: p.id, prix: p.prix, lot: p.lot ?? null, dispo: p.dispo, promo: p.promo ? offre(p.promo) : null,
    prixPromo: p.prixPromo ?? null, prixUnite: p.prixUnite ?? null, image: p.image ?? null, url: p.url ?? null, habituel: true,
  });
  const trouves = await enFile("recherche d'un produit sur le Drive", () =>
    sessionMcp(async (outil) => {
      let r = lireProduits(await outil("search_product", { query: libelle, details: true }));
      // Le libellé entier ne donne parfois rien (format changé) : second essai sans le poids final.
      if (!r.length && court(libelle) !== libelle) r = lireProduits(await outil("search_product", { query: court(libelle), details: true }));
      return r;
    }),
  );
  noterVisuels(trouves);
  const meme = trouves.find((p) => p.id === id);
  let autres = trouves.filter((p) => p.id !== id && p.dispo);
  // Produit absent ou manquant, et rien d'autre sous ce libellé précis : on élargit aux deux premiers mots
  // (« pomme terre », « jambon blanc ») pour avoir de quoi le remplacer.
  if (!autres.length && !meme?.dispo) {
    const large = mots(libelle).slice(0, 2).join(" ");
    if (large.length >= 3) {
      const voisins = await enFile("recherche d'un produit sur le Drive", () =>
        sessionMcp(async (outil) => lireProduits(await outil("search_product", { query: large, details: true }))),
      );
      noterVisuels(voisins);
      autres = voisins.filter((p) => p.id !== id && p.dispo);
    }
  }
  magasin.verifs[id] = {
    lu: new Date().toISOString(),
    meme: meme ? vue(meme) : null,
    autres: autres.slice(0, 8).map(vue),
  };
  ecrireMagasin();
  journal(`produit ${id} demandé au Drive : ${meme ? (meme.dispo ? "toujours en rayon" : "indisponible") : "introuvable"}, ${magasin.verifs[id].autres.length} proposition(s)`);
  return magasin.verifs[id];
}

/** Les produits que l'écran montre sans photo, les plus en vue d'abord : ceux des recettes, des besoins, puis « à racheter ». */
function produitsSansPhoto() {
  const { produits, rythme, carnet } = produitsConnus();
  if (!carnet) return [];
  const parCle = new Map();
  for (const p of produits) if (p.id && p.libelle) for (const k of p.alias) parCle.set(k, p);
  const { famille, details } = construireBesoins(carnet.besoins, produits, rythme);
  const montres = [
    ...carnet.recettes.flatMap((r) => (Array.isArray(r?.ingredients) ? r.ingredients : []).flatMap((ing) => choixDe(ing).map((c) => parCle.get(cle(c.libelle))))),
    ...details.flatMap((d) => d.membres),
    ...produitsARacheter(produits, famille),
  ];
  const recent = Date.now() - PHOTO_REESSAI_J * 86_400_000;
  const sans = new Map();
  for (const p of montres) {
    if (!p?.id || !p.libelle || visuels[p.id]?.image || sans.has(p.id)) continue;
    if (Date.parse(magasin.photos[p.id] ?? "") > recent) continue; // déjà demandé, le Drive ne l'a pas montré
    sans.set(p.id, p);
  }
  return [...sans.values()];
}

/**
 * Après un relevé automatique réussi : demande au Drive, par leur libellé, un ou deux produits que l'écran montre
 * sans photo. Ce sont des produits connus par l'historique des commandes et sortis des « produits habituels » : le
 * site ne les a jamais montrés à Caddie. Une recherche par produit (une seconde si le libellé entier ne donne rien),
 * PHOTOS_PAR_RELEVE produits au plus : les autres attendent les relevés suivants, pour ne pas multiplier les pages
 * demandées au site. Un produit que le Drive ne montre plus sous ce nom n'est redemandé qu'un mois plus tard.
 */
async function chercherPhotosManquantes() {
  if (etat.etat !== "ok" || PHOTOS_PAR_RELEVE <= 0) return;
  const sans = produitsSansPhoto();
  const lot = sans.slice(0, PHOTOS_PAR_RELEVE);
  if (!lot.length) return;
  let trouvees = 0;
  try {
    await sessionMcp(async (outil) => {
      for (const [i, p] of lot.entries()) {
        if (i) await pause(PAUSE_DETAIL_MS);
        let vus = lireProduits(await outil("search_product", { query: p.libelle, details: true }));
        if (!vus.length && court(p.libelle) !== p.libelle) vus = lireProduits(await outil("search_product", { query: court(p.libelle), details: true }));
        noterVisuels(vus);
        magasin.photos[p.id] = new Date().toISOString();
        if (visuels[p.id]?.image) trouvees++;
        else journal(`photo de « ${p.libelle} » (${p.id}) : le Drive ne montre pas ce produit sous ce nom, nouvel essai dans ${PHOTO_REESSAI_J} jours`);
      }
    });
  } catch (e) {
    journal(`photos manquantes : recherche interrompue (${e.message.slice(0, 200)})`);
    // Un captcha, une session perdue ou un refus du site arrêtent les relevés comme d'habitude ; une recherche ratée
    // pour une autre raison n'est pas une panne : le relevé qui précède était bon.
    if (/captcha|session .*expir|non connect|Bloqué par Leclerc|DataDome/i.test(e.message)) {
      noterErreur(e);
      ecrire("etat.json", etat);
      await publier();
    }
  }
  ecrireMagasin();
  journal(`photos manquantes : ${trouvees} trouvée(s) sur ${lot.length} cherchée(s), ${Math.max(0, sans.length - lot.length)} en attente`);
}

/** Un rayon tel que l'écran l'affiche : ses produits complétés par ce que l'historique sait d'eux. */
function noeudPourEcran(id) {
  const n = magasin.noeuds[id];
  const { produits } = produitsConnus();
  const parId = new Map(produits.filter((p) => p.id).map((p) => [p.id, p]));
  const parCle = new Map();
  for (const p of produits) if (p.id && p.libelle) for (const k of p.alias) parCle.set(k, p);
  return {
    id, nom: n.nom, parent: n.parent, lu: n.lu,
    familles: n.familles.map((f) => ({ id: f.id, nom: f.nom, image: f.image })),
    produits: n.produits.map((p) => {
      const connu = parId.get(p.id) ?? parCle.get(cle(p.libelle));
      return {
        libelle: p.libelle, id: p.id, prix: p.prix, lot: p.lot ?? null, dispo: p.dispo, promo: p.promo ? offre(p.promo) : null,
        prixPromo: p.prixPromo ?? null, prixUnite: p.prixUnite ?? null, image: p.image ?? null, url: p.url ?? null,
        rayon: p.rayon ?? null, habituel: true, achats: connu?.nbAchats ?? 0, qteHabituelle: connu?.qte ?? 1,
        depuis: connu?.depuis ?? null, intervalle: connu?.regulier ? (connu.intervalle ?? null) : null,
        ...(connu ? dernierAchat({ ...connu, prix: p.prix, prixPromo: p.prixPromo ?? null }) : { dernierPrix: null, dernierAchat: null, ecartPrix: null }),
        tendance: connu ? tendanceDe({ ...connu, prix: p.prix, prixPromo: p.prixPromo ?? null }) : [],
      };
    }),
  };
}

// ---------------------------------------------------------------- serveur HTTP (appelé par Home Assistant)

const repondre = (res, code, objet) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(objet));
};
const corpsJson = (req) =>
  new Promise((ok, ko) => {
    let brut = "";
    req.on("data", (d) => {
      brut += d;
      if (brut.length > 200_000) req.destroy();
    });
    req.on("end", () => {
      try {
        ok(brut ? JSON.parse(brut) : {});
      } catch (e) {
        ko(e);
      }
    });
    req.on("error", ko);
  });

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(readFileSync(ECRAN));
    }
    if (req.method === "GET" && url.pathname === "/api/export") {
      // Tout ce qu'il faut pour reprendre le service ailleurs (voir « importer_depuis »).
      return repondre(res, 200, {
        "commandes.json": commandes, "etat.json": etat, "listes.json": listes, "recettes.json": lireCarnet(),
        // Photos et historique des prix : pour qu'une copie (autre installation, copie d'essai) les ait tout de suite.
        "visuels.json": visuels, "prix.json": prixVus, "menus.json": menus, "reserves.json": reserves,
      });
    }
    if (req.method === "GET" && url.pathname === "/api/suivi") {
      // Où en est le service : l'écran l'interroge pendant un remplissage du panier.
      return repondre(res, 200, {
        activite, etat: etat.etat, message: etat.message, remplissage: etat.remplissage ?? null,
        panier: etat.panier ? { total: etat.panier.total, articles: etat.panier.lignes.reduce((n, l) => n + l.qte, 0) } : null,
      });
    }
    if (req.method === "GET" && url.pathname === "/api/carnet") return repondre(res, 200, carnetPourEcran());
    if (req.method === "GET" && url.pathname === "/api/a-completer") {
      // Écran « À compléter » : chaque pense-bête à acheter des recettes, et ce que les achats proposent pour lui.
      const carnet = lireCarnet();
      if (!carnet) return repondre(res, 400, { erreur: "recettes.json est illisible" });
      return repondre(res, 200, carnet.recettes.flatMap((r) =>
        (Array.isArray(r?.ingredients) ? r.ingredients : [])
          .filter((ing) => typeof ing?.texte === "string" && !ing.placard)
          .map((ing) => ({ recette: r.nom, texte: ing.texte, cherche: nomIngredient(ing.texte), propositions: propositionsPour(ing.texte) }))));
    }
    if (req.method === "PUT" && url.pathname === "/api/carnet") {
      try {
        return repondre(res, 200, await enregistrerCarnet(await corpsJson(req)));
      } catch (e) {
        return repondre(res, 400, { erreur: e.message });
      }
    }
    if (req.method === "POST" && url.pathname === "/api/recette/lire") {
      // Une recette lue sur la page d'un lien (Moulinex, Marmiton…) : rien n'est enregistré, l'écran la complète.
      try {
        return repondre(res, 200, await lireRecette((await corpsJson(req)).lien));
      } catch (e) {
        const lent = e.name === "TimeoutError" || e.name === "AbortError";
        return repondre(res, 400, { erreur: lent ? "la page met trop de temps à répondre" : e.cause ? "la page est injoignable" : e.message });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/magasin") {
      // Tout le magasin : sans « id » les rayons, avec « id » les familles d'un rayon ou les produits d'une famille.
      const id = url.searchParams.get("id");
      if (id != null && !/^\d{1,12}$/.test(id)) return repondre(res, 400, { erreur: "rayon inconnu" });
      try {
        if (id == null) {
          const r = await rayonsDuMagasin();
          return repondre(res, 200, { lu: r.lu, ancien: Boolean(r.ancien), erreur: r.erreur ?? "", rayons: r.liste });
        }
        return repondre(res, 200, await noeudDuMagasin(id));
      } catch (e) {
        journal(`magasin : lecture impossible (${e.message.slice(0, 200)})`);
        // Captcha, session perdue, blocage : l'état du service le dit (écran, page Courses, notification).
        // Une autre erreur ne concerne que ce rayon.
        if (/captcha|session .*expir|non connect|Bloqué par Leclerc|DataDome/i.test(e.message)) {
          noterErreur(e);
          ecrire("etat.json", etat);
          await publier();
        }
        return repondre(res, 502, { erreur: e.message.slice(0, 200) });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/propositions") {
      // Un produit sorti des habituels (ou indisponible) : ce que le Drive en dit aujourd'hui et ce qu'il propose à la place.
      const id = url.searchParams.get("id") ?? "";
      const libelle = texteCourt(url.searchParams.get("libelle") ?? "", 200);
      if (!/^\d{1,12}$/.test(id) || libelle.length < 2) return repondre(res, 400, { erreur: "produit inconnu" });
      try {
        return repondre(res, 200, await propositionsDuDrive(id, libelle));
      } catch (e) {
        journal(`produit ${id} : recherche impossible (${e.message.slice(0, 200)})`);
        if (/captcha|session .*expir|non connect|Bloqué par Leclerc|DataDome/i.test(e.message)) {
          noterErreur(e);
          ecrire("etat.json", etat);
          await publier();
        }
        return repondre(res, 502, { erreur: e.message.slice(0, 200) });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/produits") {
      return repondre(res, 200, chercherDansAchats(url.searchParams.get("q") ?? ""));
    }
    if (req.method === "GET" && url.pathname === "/api/catalogue") {
      // Recherche en direct sur le site (bouton de l'écran, pas à chaque frappe) : passe par la file comme le reste.
      const q = texteCourt(url.searchParams.get("q") ?? "", 80);
      if (q.length < 2) return repondre(res, 400, { erreur: "recherche trop courte" });
      try {
        const trouves = await enFile("recherche au catalogue", () =>
          sessionMcp(async (outil) => lireProduits(await outil("search_product", { query: q, details: true }))),
        );
        journal(`recherche au catalogue « ${q} » : ${trouves.length} produit(s)`);
        noterVisuels(trouves);
        return repondre(
          res,
          200,
          trouves.slice(0, 40).map((p) => ({
            libelle: p.libelle, id: p.id, prix: p.prix, lot: p.lot, dispo: p.dispo, promo: p.promo ? offre(p.promo) : null,
            prixPromo: p.prixPromo ?? null, prixUnite: p.prixUnite ?? null, image: p.image ?? null, rayon: p.rayon ?? null, url: p.url ?? null,
          })),
        );
      } catch (e) {
        journal(`recherche au catalogue « ${q} » impossible : ${e.message.slice(0, 200)}`);
        return repondre(res, 502, { erreur: e.message.slice(0, 200) });
      }
    }
    if (req.method === "GET" && url.pathname === "/etat") {
      const toutes = Object.values(commandes);
      return repondre(res, 200, {
        activite,
        etat: etat.etat,
        message: etat.message,
        derniere_sync: etat.derniereSync ?? null,
        commandes: toutes.length,
        commandes_lues: toutes.filter((c) => Array.isArray(c.lignes)).length,
        habituels: etat.habituels.length,
        a_racheter: listes.a_racheter.length,
        promos: listes.promos.length,
        recettes: (listes.recettes ?? []).length,
        besoins: (listes.besoins ?? []).length,
        reguliers: listes.nbReguliers ?? null,
        rythme_commandes_jours: listes.rythme ?? null,
        webhook_configure: Boolean(WEBHOOK),
      });
    }
    if (req.method === "GET" && url.pathname === "/listes") return repondre(res, 200, listes);
    if (req.method === "GET" && url.pathname === "/produits") {
      // Détail de l'analyse, pour comprendre pourquoi un produit est ou n'est pas proposé.
      const q = cle(url.searchParams.get("q") ?? "");
      const { produits } = produitsConnus();
      return repondre(
        res,
        200,
        produits.filter((p) => !q || p.cle.includes(q)).sort((a, b) => b.nbAchats - a.nbAchats),
      );
    }
    if (req.method === "POST" && url.pathname === "/synchroniser") {
      const complet = url.searchParams.get("complet") === "1";
      enFile("synchronisation", () => synchroniser({ complet }));
      return repondre(res, 202, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/actualiser") {
      // Plusieurs appuis de suite ne doivent pas empiler plusieurs relevés.
      if (releveDemande) return repondre(res, 202, { ok: true, deja_demande: true });
      releveDemande = true;
      enFile("relevé à la demande", actualiser).finally(() => {
        releveDemande = false;
      });
      return repondre(res, 202, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/actualiser") {
      // Depuis l'écran : attend la fin du relevé (disponibilité, prix, promotions, panier) et rend le carnet à jour.
      if (!releveDemande) {
        releveDemande = true;
        await enFile("relevé à la demande", actualiser).finally(() => {
          releveDemande = false;
        });
      }
      return repondre(res, 200, carnetPourEcran());
    }
    if (req.method === "POST" && url.pathname === "/vider-panier") {
      enFile("vidage du panier", viderPanier);
      return repondre(res, 202, { ok: true });
    }
    if (req.method === "PUT" && url.pathname === "/api/selection") {
      selection = selectionDepuisEcran(await corpsJson(req));
      ecrire("selection.json", selection);
      // Un plat sorti de la sélection n'y est plus pour les menus non plus : l'écran reçoit alors les menus à jour.
      if (!accorderMenus()) return repondre(res, 200, { ok: true });
      const { produits, carnet } = produitsConnus();
      return repondre(res, 200, { ok: true, menus: menusPourEcran(platsDuCarnet(carnet, produits)) });
    }
    if (req.method === "POST" && url.pathname === "/api/menus") {
      // Les menus de la semaine : un plat noté, retiré, déplacé, ou ses ingrédients mis dans la sélection.
      try {
        changerMenus(await corpsJson(req));
        return repondre(res, 200, carnetPourEcran());
      } catch (e) {
        return repondre(res, 400, { erreur: e.message });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/reserves") return repondre(res, 200, reservesPourEcran());
    if (req.method === "POST" && url.pathname === "/api/reserves") {
      // Les réserves : un article ajouté, changé (lieu, quantité, date), retiré, ou une commande rangée d'un coup.
      try {
        changerReserves(await corpsJson(req));
        return repondre(res, 200, reservesPourEcran());
      } catch (e) {
        return repondre(res, 400, { erreur: e.message });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/reserves/commande") {
      // Les produits d'une commande à ranger, avec le lieu proposé pour chacun d'après son rayon.
      try {
        return repondre(res, 200, lignesDeCommande(url.searchParams.get("id") ?? ""));
      } catch (e) {
        return repondre(res, 400, { erreur: e.message });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/reserves/cuisiner") {
      // Les recettes du carnet qu'on peut faire, en tout ou en partie, avec ce qu'il y a dans les réserves.
      try {
        return repondre(res, 200, queCuisiner());
      } catch (e) {
        return repondre(res, 400, { erreur: e.message });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/reserves/idees") {
      // Des idées cherchées sur un site de cuisine à partir de quelques ingrédients (bouton de l'écran, une page par recherche).
      try {
        return repondre(res, 200, await ideesDeRecettes(url.searchParams.get("q") ?? ""));
      } catch (e) {
        const lent = e.name === "TimeoutError" || e.name === "AbortError";
        return repondre(res, 400, { erreur: lent ? "le site met trop de temps à répondre" : e.cause ? "le site est injoignable" : e.message });
      }
    }
    if (req.method === "POST" && url.pathname === "/api/panier/retirer") {
      // Depuis l'écran : attend la fin du retrait et rend le panier relu.
      const { produits } = await corpsJson(req);
      if (!Array.isArray(produits) || produits.some((x) => typeof x !== "string")) {
        return repondre(res, 400, { erreur: 'attendu : {"produits": ["libellé", "…"]}' });
      }
      const liste = [...new Set(produits.map((x) => x.trim()).filter(Boolean))].slice(0, 150);
      if (liste.length) await enFile("retrait du panier", () => retirerDuPanier(liste));
      return repondre(res, 200, { etat: etat.etat, message: etat.message, panier: panierPourEcran() });
    }
    if (req.method === "POST" && url.pathname === "/panier/retirer") {
      const { produits } = await corpsJson(req);
      if (!Array.isArray(produits) || produits.some((x) => typeof x !== "string")) {
        return repondre(res, 400, { erreur: 'attendu : {"produits": ["libellé", "…"]}' });
      }
      const liste = [...new Set(produits.map((x) => x.trim()).filter(Boolean))].slice(0, 150);
      if (liste.length) enFile("retrait du panier", () => retirerDuPanier(liste));
      return repondre(res, 202, { ok: true, produits: liste.length });
    }
    if (req.method === "POST" && url.pathname === "/publier") {
      construireListes();
      return repondre(res, 200, { ok: await publier() });
    }
    if (req.method === "POST" && url.pathname === "/api/panier/relire") {
      // Attend la fin de la lecture (quelques secondes, plus si un relevé est déjà en cours) et rend le panier lu.
      await enFile("lecture du panier", relirePanier);
      return repondre(res, 200, { etat: etat.etat, message: etat.message, panier: panierPourEcran() });
    }
    if (req.method === "POST" && (url.pathname === "/panier" || url.pathname === "/api/panier")) {
      const { articles = [], produits = [] } = await corpsJson(req);
      if (!Array.isArray(articles) || articles.some((a) => typeof a !== "string") || !Array.isArray(produits)) {
        return repondre(res, 400, { erreur: 'attendu : {"articles": ["…"], "produits": [{"id": "…", "libelle": "…", "qte": 1}]}' });
      }
      const liste = [...new Set(articles.map((a) => a.trim()).filter(Boolean))].slice(0, 150);
      // « produits » : ceux de la sélection de l'écran, désignés par leur identifiant.
      const directs = selectionDepuisEcran({ produits }).produits;
      enFile("remplissage du panier", async () => {
        await remplirPanier(liste, directs);
        // La sélection de l'écran est partie au Drive : les repas du menu qui y étaient sont notés « envoyés ».
        if (directs.length && etat.remplissage?.ajoutes?.length) noterMenusEnvoyes();
      });
      return repondre(res, 202, { ok: true, articles: liste.length + directs.length });
    }
    repondre(res, 404, { erreur: "inconnu" });
  } catch (e) {
    repondre(res, 500, { erreur: e.message });
  }
}).listen(PORT, () => journal(`à l'écoute sur le port ${PORT}, serveur MCP ${MCP_URL}`));

// ---------------------------------------------------------------- planification

// Une synchronisation complète le matin (nouvelles commandes comprises), puis des relevés légers dans la journée
// pour que la page « Courses » soit rarement périmée quand on l'ouvre.
let dernierPassage = null;
setInterval(() => {
  const maintenant = new Date();
  const hhmm = maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: FUSEAU });
  const passage = maintenant.toLocaleDateString("sv-SE", { timeZone: FUSEAU }) + " " + hhmm;
  // Captcha en attente : toutes les deux minutes, on regarde s'il a été résolu (sans rien demander au site).
  if (etat.etat !== "captcha") {
    suiviCaptcha = { vu: false, essai: false };
  } else if (activite === "au repos" && Date.now() - dernierControleCaptcha >= 110_000) {
    dernierControleCaptcha = Date.now();
    enFile("contrôle du captcha", surveillerCaptcha);
  }
  // Compte déconnecté : toutes les deux minutes aussi, on regarde si quelqu'un s'est reconnecté (même question au
  // navigateur seul).
  if (etat.etat !== "session_expiree") {
    suiviSession = { vuDeconnecte: false };
  } else if (activite === "au repos" && Date.now() - dernierControleSession >= 110_000) {
    dernierControleSession = Date.now();
    enFile("contrôle de la connexion", surveillerSession);
  }
  if (passage === dernierPassage || importRate) return;
  // Session perdue ou contrôle anti-robot : les passages automatiques s'arrêtent, pour ne pas insister auprès d'un
  // site qui refuse déjà (le 11/11/2026, quatre relevés de suite ont buté sur un HTTP 403). Le service repart au
  // premier « Actualiser » réussi ; après un captcha (surveillerCaptcha) ou une reconnexion dans le navigateur de la
  // stack (surveillerSession), il repart tout seul.
  if ((hhmm === HEURE_SYNC || HEURES_RELEVE.includes(hhmm)) && ["bloque", "session_expiree", "captcha"].includes(etat.etat)) {
    dernierPassage = passage;
    journal(
      etat.etat === "captcha"
        ? `passage de ${hhmm} sauté : un captcha attend dans le navigateur de la stack`
        : etat.etat === "session_expiree"
          ? `passage de ${hhmm} sauté : compte déconnecté, reprise dès la reconnexion dans le navigateur de la stack`
          : `passage de ${hhmm} sauté : état « ${etat.etat} », en attente d'un « Actualiser »`,
    );
    return;
  }
  if (hhmm === HEURE_SYNC) {
    dernierPassage = passage;
    enFile("synchronisation", () => synchroniser());
    enFile("recherche de photos manquantes", chercherPhotosManquantes);
  } else if (HEURES_RELEVE.includes(hhmm)) {
    dernierPassage = passage;
    enFile("relevé", actualiser);
    enFile("recherche de photos manquantes", chercherPhotosManquantes);
  }
}, 30_000);

// Ménage au démarrage : avant la version 0.9.3, les produits que le site liste sans nom ni prix entraient dans
// l'état sous le nom « Produit <numéro> », à 0 €, et l'écran les montrait ainsi dans les recettes.
{
  const avant = etat.habituels.length;
  etat.habituels = etat.habituels.filter((p) => !sansFiche(p));
  let points = 0;
  for (const [id, serie] of Object.entries(prixVus)) {
    const vrais = serie.filter((x) => x[1] > 0);
    points += serie.length - vrais.length;
    if (vrais.length) prixVus[id] = vrais;
    else delete prixVus[id];
  }
  if (avant !== etat.habituels.length || points) {
    ecrire("etat.json", etat);
    ecrire("prix.json", prixVus);
    construireListes();
    publierBientot();
    journal(`ménage : ${avant - etat.habituels.length} produit(s) sans nom retiré(s) des habituels, ${points} prix à 0 € effacé(s)`);
  }
}

// Premier démarrage : pas encore d'historique, on le charge tout de suite (sauf si une reprise a échoué).
if (Object.keys(commandes).length === 0 && !importRate) {
  journal("aucun historique : premier chargement");
  enFile("premier chargement", () => synchroniser({ complet: true }));
}
