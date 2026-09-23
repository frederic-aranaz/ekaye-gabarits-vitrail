# EKAYE Gabarits Vitrail — contexte pour Claude Code

Outil web d'atelier pour **EKAYE** (studio de vitrail : Frédéric à la fabrication, Manuela au design, région de Bergerac).
Il transforme l'esquisse des pièces d'un vitrail exportée de **Fusion 360 (DXF)** en **gabarits papier** numérotés,
imbriqués sur des feuilles, et exportés pour une **Silhouette Cameo Pro MK-II** (stylo + lame).

Créé dans Claude (Cowork) sous forme d'artifact claude.ai, puis transféré ici pour être **intégré au Portail EKAYE**.

## Utilisateur

- Frédéric, artisan d'art (Tiffany, plomb, fusing, mosaïque). Parle **français** : interface, messages et échanges en français.
- Préfère des réponses **courtes et pratiques**, attentif aux coûts.
- Utilise Fusion 360, Silhouette Studio (édition gratuite), rouleau Fabriano 200 g en 1,50 m (coupé en bandes de 60 cm).

## Flux de travail métier

1. Dans Fusion 360 : le panneau est extrudé, les lignes de plomb sont retirées par **extrusion mince** (épaisseur = cœur du plomb ou ~1 mm pour le ruban de cuivre), chaque pièce devient un corps. On projette les faces dans une esquisse → **Enregistrer en DXF**. Le DXF contient donc des contours fermés, déjà réduits (l'outil ne recalcule pas la largeur du plomb).
2. Dans l'outil : lecture du DXF → numérotation → attribution verre + veinage → quantités → imbrication → exports.
3. Silhouette Studio : ouvrir le DXF d'une feuille, action par couleur de ligne : **rouge = Couper**, **bleu = Esquisse (stylo)**.
4. Carton 1:1 imprimé en reprographie (PDF avec barre témoin de 100 mm).

## Structure

```
src/app.html     Interface (HTML + CSS + JS). Placeholders /*CORE*/, /*FONT*/, /*SAMPLE*/ remplacés au build.
src/core.js      Moteur sans dépendance (objet global VC) : utilisable dans le navigateur ET dans Node (module.exports).
src/font.json    Police à trait simple Hershey "futural" (ASCII 32-126) : {g:{car:[[x1,y1,x2,y2]…]}, a:{car:avance}}.
                 Hauteur de capitale 0,75 unité, ligne de base à y=0,25. Les accents sont retirés (NFD).
src/exemple.dxf  Panneau d'exemple (640 × 1000 mm, 26 pièces) affiché au démarrage.
build.py         -> index.html (version autonome) + dist/gabarits-vitrail.html (version artifact claude.ai).
tests/           Tests Node (unit_*.js) et navigateur Playwright (e2e, fill, qty, dims, print, standalone). fixtures/ = DXF de test.
                 gen.py / sample.py régénèrent les DXF de test (python : ezdxf + shapely).
```

**Toujours modifier `src/`, puis `python build.py`.** Ne jamais éditer `index.html` à la main.
Le code embarqué ne doit jamais contenir la chaîne `</script` (le build le vérifie).

## Moteur (src/core.js) — points clés

- `VC.parseDXF` / `VC.entitiesToPaths` : LINE, ARC, CIRCLE, LWPOLYLINE (bulges), POLYLINE, SPLINE (NURBS rationnelles, de Boor ; repli sur points d'ajustement), ELLIPSE, INSERT (blocs). Tolérance de corde 0,03 mm.
- Unités : `$INSUNITS` (4 = mm, 5 = cm, 1 = pouce ; 0 = mm supposé). L'interface permet de forcer l'unité.
- `VC.buildLoops` : chaîne les segments ouverts en contours fermés (tolérance 0,05 mm). Les tracés non fermés sont signalés en rouge pointillé.
- `VC.loadPieces` : arbre d'inclusion (pièces / trous par parité), détection d'un **contour extérieur** qui entoure tout (ignoré par défaut).
- `VC.numberPieces` : zones horizontales A, B, C… du haut vers le bas, puis ordre de lecture (rangées de haut en bas, gauche → droite).
- `VC.annotate` : numéro + code verre + flèche de veinage en police à trait simple, placés au pôle d'inaccessibilité (`VC.polylabel`), texte réduit jusqu'à la hauteur mini si la pièce est petite.
  Flèche : angle en degrés **dans le sens horaire depuis le haut** (0 = ↑, 90 = →, 45 = ↗, 315 = ↖).
- Imbrication **raster bottom-left** en forme réelle (`VC.nest`) : grille de 2 mm (ou 1 mm), dilatation = espacement/2 par pièce, sommes préfixes par ligne, saut de position sur collision. Rotations 4 ou 8. Les trous des pièces peuvent accueillir d'autres pièces.
  - `VC.nestBest` : plusieurs stratégies (score top / y / mix, 4 et 8 rotations), garde le moins de feuilles puis la dernière feuille la plus courte.
  - Mode remplissage `opts.fill` + `VC.fillBest` : une seule feuille, copies en tourniquet, « hints » de position (l'occupation ne fait que croître), plusieurs stratégies puis affinage à 1 mm.
  - Les copies d'une même pièce partagent le même `id` (cache de rastérisation `prepCache`).
- `VC.writeDXF` : DXF **R12** (POLYLINE/VERTEX/SEQEND), calques `DECOUPE` (couleur 1, rouge) et `STYLO` (couleur 5, bleu), $INSUNITS = mm.

## Interface (src/app.html)

- État global `S` : pièces, verres `{code, name, color, grain}`, réglages, sélection, résultat d'imbrication `S.nest` (+ `S.nestOpts`, `S.nestStale`).
- Pièce : `glass` (code), `grain` ('inherit' | 'none' | angle en texte), `qty` (exemplaires, 0 = exclue).
- Modes d'imbrication : **Nombre choisi** (colonne Qté) ou **Remplir une feuille au maximum**.
- Orientation des feuilles exportées : rotation de 180° pour que le remplissage commence **en haut = entrée de la machine** : export `(W - x, used - y)`.
- Vue Feuilles : cotes (largeur, longueur, utilisé, reste), zone restante hachurée, taux de remplissage.
- Imbrication dans un **Web Worker** créé à partir du texte de `<script id="coreScript">`.
- Exports (sans dépendance) : ZIP « store » maison (CRC32), DXF par feuille + `calques-separes/` (avec croix de repérage identiques dans la marge), SVG par feuille, carton PDF 1:1 (PDF vectoriel écrit à la main, Helvetica WinAnsi), CSV `;` UTF-8 avec BOM (Excel FR), LISEZMOI.txt.
- Bouton **Imprimer…** : PDF A4/A3 à l'échelle ronde (1:N). Version autonome : le PDF est chargé dans une iframe cachée puis `print()` ; repli : nouvel onglet puis téléchargement. Dans claude.ai (`window.claude` présent) : téléchargement seulement (le cadre bloque l'impression).
- `saveFile()` : capacité `downloads` de claude.ai si présente, sinon lien `<a download>` classique.
- Projet : enregistrement/chargement JSON (DXF + réglages + verres + attributions) ; mémorisation locale (localStorage) par nom de fichier.
- Thèmes clair/sombre par variables CSS ; polices IBM Plex via Google Fonts (repli système si hors ligne).

## Commandes

```
python build.py            # construit index.html et dist/gabarits-vitrail.html
node tests/unit_lecture.js # lecture DXF (fixtures)
node tests/unit_imbrication.js
npm i && npx playwright install chromium && npm run test:e2e
```

## Points à valider avec Frédéric (non testés en réel)

- Silhouette Studio reprend-il les **couleurs** du DXF R12 ? Sinon, utiliser `calques-separes/`.
- **Échelle** à l'import dans Silhouette Studio (unités mm) : découper une petite feuille et mesurer.
- Lecture d'un **vrai DXF exporté de Fusion 360** (splines, unités) : les tests utilisent des DXF générés.
- Impression directe (iframe + print) dans son navigateur (Chrome/Edge sous Windows).

## Intégration au Portail EKAYE (23/09/2026)

- Dépôt public propre `frederic-aranaz/ekaye-gabarits-vitrail`, servi par GitHub Pages sur
  https://frederic-aranaz.github.io/ekaye-gabarits-vitrail/ (fichier servi : `index.html`).
- Tuile « Gabarits vitrail » en fin de « À l'atelier » du portail (`frederic-aranaz.github.io`).
  Sur le domaine : pas de `target`, l'outil s'ouvre dans la fenêtre du portail ; `data-reseau` : grisée hors ligne.
- Harmonisation : palette du portail (neutres chauds, ambre `#c9882a`), sélection passée en violet
  pour ne pas se confondre avec l'ambre des boutons, emblème EKAYE en tête = lien de retour au portail.
- Copie de travail : `memory/projets/gabarits-vitrail/notes/github-pages/` du dépôt Claude Machin.
  Modifier là, `python build.py`, puis recopier dans le clone du dépôt et pousser.
