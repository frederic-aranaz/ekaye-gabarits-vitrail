# Consigne à coller dans Claude Code

Ouvrez Claude Code **dans le dossier du Portail EKAYE**, après avoir copié le dossier `ekaye-gabarits-vitrail`
à côté (ou dedans), puis collez le texte ci-dessous.

---

Je veux intégrer l'outil « EKAYE Gabarits Vitrail » dans ce portail.

Le dossier `ekaye-gabarits-vitrail/` contient l'outil complet, créé avec Claude (Cowork). Lis d'abord
`ekaye-gabarits-vitrail/CLAUDE.md` : il décrit le métier, l'architecture, les commandes et les points à valider.

À faire :
1. Examine la structure du portail (framework ou pages statiques, navigation, style, déploiement) et propose-moi
   en quelques lignes la meilleure façon d'intégrer l'outil avant de modifier quoi que ce soit.
2. Intègre l'outil comme un module du portail (dossier dédié, par exemple `gabarits/`), en gardant ses sources
   (`src/`, `build.py`, `tests/`) pour pouvoir le faire évoluer. Ne réécris pas le moteur `src/core.js`.
3. Ajoute l'entrée dans le menu / la tuile d'accueil du portail, et harmonise l'en-tête et les couleurs
   avec le reste du portail si c'est simple (variables CSS en haut de `src/app.html`).
4. Vérifie que le bouton « Imprimer… » ouvre bien la fenêtre d'impression, que « Tout exporter (.zip) »
   télécharge le fichier, et que l'exemple se charge au démarrage.
5. Lance les tests (`node tests/unit_lecture.js`, `node tests/unit_imbrication.js`, et les tests Playwright
   si c'est possible), puis prépare un commit clair en français.

Réponds-moi en français, de façon concise.
