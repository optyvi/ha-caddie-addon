# Image de l'add-on : Node et les deux fichiers du service, rien d'autre. Les données (historique des commandes,
# carnet de recettes, réglages) sont dans /data, gardé et sauvegardé par Home Assistant.
FROM node:22-alpine
WORKDIR /app
COPY serveur.mjs carnet.html ./
ENV DATA_DIR=/data PORT=8588
CMD ["node", "serveur.mjs"]
