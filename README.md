# Nocta — suivi du sommeil par couleurs

Web app (PWA) qui suit **l'heure de coucher**, **l'heure de réveil** et **la durée de sommeil**, colore chaque nuit et chaque semaine selon un barème personnalisable, et génère un tableau de bord : qualité, séries (streaks), conseils, courbes.

Pensée pour iPhone (installable sur l'écran d'accueil) et prête à être emballée en app native pour l'App Store.

## Lancer en local

Aucune dépendance, aucun build : du HTML/CSS/JS natif (modules ES).

```bash
python3 -m http.server 5173
```

Puis ouvrir http://localhost:5173. Sur iPhone (même Wi-Fi) : `http://<IP-du-Mac>:5173`, puis Safari → Partager → « Sur l'écran d'accueil ».

## Fonctionnalités

| Écran | Contenu |
|---|---|
| **Onboarding** | Prénom, choix du barème (Méthode couleurs, Objectif 8 h, Petit dormeur, Sur mesure), horaires visés, seuil des séries, explication de la détection |
| **Nuit** | Dernière nuit (durée, couleur, coucher, endormissement, réveil, fiabilité), frise des activations du téléphone, heure de coucher conseillée ce soir, 7 dernières nuits, série en cours, conseil du moment |
| **Calendrier** | Mois en cases colorées (comme le suivi de ton ami), bilan du mois, couleur de chaque semaine |
| **Stats** | Carte « Ajouter un widget » en haut (après 3 « Plus tard », ou si un widget est déjà installé, elle passe en bas avec l'aperçu complet). Plages 7/30/90 j : score de qualité, % de nuits réussies, durée moyenne, coucher/réveil moyens et régularité, série et record, conseils de la semaine, courbes (durée, horaires, semaines, répartition), tableau des données |
| **Réglages** | Barème, seuils au quart d'heure, objectifs, délai d'endormissement, export/import JSON, démo, remise à zéro |

### Barème par défaut (« Méthode couleurs »)

| Couleur | Durée |
|---|---|
| 🔴 Rouge | < 6h30 |
| 🟠 Orange | 6h30 – 6h45 |
| 🟡 Jaune | 6h45 – 7h00 |
| 🟢 Vert | 7h00 – 7h15 |
| 🔵 Bleu | ≥ 7h15 |

La couleur d'une **semaine** suit la durée moyenne de ses nuits. Le **score de qualité** est la moyenne des nuits (rouge 0, orange 25, jaune 50, vert 75, bleu 100).

## Comment la détection fonctionne — `js/estimate.js`

1. Les activations du téléphone (pick-ups, déverrouillages, ouvertures après notification) sont regroupées en **sessions** (moins de 4 min d'écart = même session).
2. Les trous entre sessions sont des périodes d'inactivité.
3. Un **coup d'œil nocturne** (5 min maximum, entre 00:00 et 06:30, entouré d'inactivité) est compté comme micro-réveil et fusionné dans la nuit.
4. La plus longue inactivité = le sommeil. **Coucher** = fin de la dernière session du soir. **Endormissement** = coucher + délai réglable (12 min par défaut). **Réveil** = première session du matin.
5. Un indice de **fiabilité** baisse avec les interruptions et les nuits atypiques.

Le moteur ne dépend d'aucune source précise : il prend une liste `{ t, dur, notif }`. Dans la version web, ces activations sont **simulées** (`js/demo.js`). Toute nuit peut être corrigée à la main.

## Limites de la version web

- **Safari n'expose ni Temps d'écran, ni les déverrouillages, ni Santé** à une page web : dans le navigateur, les nuits sont simulées ou saisies à la main.
- **Les widgets iPhone sont réservés aux apps natives** (WidgetKit). L'onglet Widgets montre le rendu final.
- Les données restent dans le `localStorage` de l'appareil (pas de compte, pas de serveur).

## App iPhone native — dossier `ios/`

Une app SwiftUI qui affiche cette même web app dans une WebView, avec en plus :

| Fonction | Fichier |
|---|---|
| Web app servie depuis le bundle via `nocta://` (modules ES, hors-ligne) | `ios/Nocta/WebAppView.swift` |
| Import des nuits **Apple Santé** : phases de l'Apple Watch, ou à défaut « Au lit » du programme Sommeil moins le délai d'endormissement. Les sources iPhone et Watch qui se chevauchent sont fusionnées et les siestes ignorées | `ios/Nocta/HealthSleep.swift` |
| Pont JS ↔ Swift : Santé, sauvegarde de l'état, widget, partage de l'export JSON, boîtes de dialogue | `ios/Nocta/NativeBridge.swift` ↔ `js/native.js` |
| **Widget** : petit et moyen sur l'écran d'accueil ; rond, rectangle et ligne sur l'écran verrouillé | `ios/NoctaWidget/NoctaWidget.swift` |
| Données partagées app ↔ widget (App Group), couleurs, formats | `ios/Shared/NoctaShared.swift` |
| Autorisations (Santé, App Group), Info.plist, manifestes de confidentialité | `ios/Config/`, `PrivacyInfo.xcprivacy` |

Dans l'app, l'inscription propose **« Connecter Apple Santé »**. Ensuite, la synchro se fait toute seule à l'ouverture et au retour dans l'app. Les nuits corrigées à la main ne sont jamais écrasées. La web app est copiée dans l'app à chaque build : modifier `js/` ou `css/` suffit, sans rien dupliquer.

### Filtres (contrôle du temps d'écran) et sobriété numérique

Onglet **Filtres** (en dégradé mint), juste après Nuit. Quatre types de règles :

| Règle | Fonctionnement |
|---|---|
| **Planning** | Apps bloquées sur une plage horaire (elle peut passer minuit), les jours choisis |
| **Limite de temps** | X min par jour sur des apps ou catégories, puis blocage jusqu'à minuit (seuils toutes les 5 min) |
| **Limite d'ouvertures** | X ouvertures par jour. Le bouton « Ouvrir » de l'écran de blocage débloque l'app 10 min |
| **Session** | Minuteur de focus (5 à 180 min) qui bloque une sélection ou toutes les apps |

- **Normal** : on peut se débloquer (pause 15 min, +15 min, +1 ouverture, arrêt de session). Chaque déblocage compte comme un écart.
- **Strict** : uniquement via les **exceptions** de la semaine (curseur de 0 à 5). La règle est verrouillée tant qu'elle agit, et les données ne peuvent pas être effacées.
- **Sobriété numérique** (sur 100) pour chaque nuit : temps d'écran nocturne (les 10 premières minutes sont tolérées), −10 points par écart, −15 par exception. **Score de la nuit** = 70 % sommeil + 30 % sobriété.
- **Séries en cours** (page Nuit) : nuits au-dessus du seuil de sommeil, et jours sous l'objectif de temps d'écran (réglable de 1 h à 6 h).
- Un tap sur la carte Sobriété ouvre une **fiche détaillée** : les 7 dernières nuits, les moyennes, le calcul de la note et les règles.

Côté iOS, quatre extensions :

| Extension | Rôle |
|---|---|
| `NoctaMonitor` (DeviceActivityMonitor) | Pose et lève les blocages aux bonnes heures (même app fermée), compte les minutes des limites, termine pauses, ouvertures et sessions, mesure le temps d'écran de la nuit et de la journée |
| `NoctaShield` (ShieldConfiguration) | Écran de blocage : nom de la règle, raison, heure de fin |
| `NoctaShieldAction` (ShieldAction) | Bouton « Ouvrir » des limites d'ouvertures |
| `ScreenTime/FilterEngine.swift` | Logique partagée : un `ManagedSettingsStore` par règle |

### Temps d'écran par app

- **Page Nuit**, carte « Temps d'écran » : les 5 apps les plus utilisées aujourd'hui, avec une barre mint, orange au-delà d'1 h, rouge au-delà d'1 h 30.
- **Écran Temps d'écran** (tap sur la carte), sur aujourd'hui ou 7 jours : temps total, ouvertures et notifications, puis classements des apps les plus chronophages, avec le plus de notifications, et les plus ouvertes.
- Côté iOS, Apple ne donne ces chiffres qu'à une extension **DeviceActivityReport** (`NoctaReport`), qui les affiche elle-même. Ils ne peuvent pas en sortir, même vers Nocta. La page web réserve donc un emplacement où l'app pose la vue native du top 5 (dans le contenu défilant de la WebView, pour qu'elle suive le défilement), et l'analyse est un écran natif. Dans le navigateur, des données de démonstration s'affichent.

### Apparence

Réglages › Apparence : **Auto** (suit l'iPhone), **Jour** ou **Nuit**. Le choix fait est le réglage par défaut. Si le mode clair/sombre de l'iPhone change (Centre de contrôle, réglage automatique), Nocta suit ce changement jusqu'au prochain choix fait dans Réglages. Couleurs : noir ou blanc, bleu électrique, violet et **vert mint** (systemMint d'Apple).

> **App Store** : Family Controls fonctionne en développement avec ton compte. Pour TestFlight et l'App Store, il faut demander à Apple l'autorisation « Family Controls (Distribution) » pour l'app **et** pour les deux extensions (`.monitor`, `.shield`), sur developer.apple.com/contact/request/family-controls-distribution.

Le projet Xcode est généré par `ios/tools/generate_project.py`. Relance-le après avoir ajouté une cible.

### Compiler et lancer

1. Installe **Xcode** (gratuit, Mac App Store, Xcode 16 ou plus récent).
2. Ouvre `ios/Nocta.xcodeproj`.
3. Dans les réglages du **projet** (pas des cibles), change `NOCTA_BUNDLE_ID` (`com.olascarl1.nocta` actuellement) pour un identifiant à toi. L'App Group et l'identifiant du widget en découlent automatiquement.
4. Cibles **Nocta** et **NoctaWidgetExtension** → *Signing & Capabilities* → choisis ton équipe (Apple ID).
5. Choisis un simulateur iPhone et lance (⌘R). Dans le simulateur, ajoute des données de sommeil dans l'app Santé pour tester l'import.

> Testé avec Xcode 27.2 : l'app et le widget compilent sans avertissement, sont signés avec l'équipe `MZPKPA566T` et tournent sur iPhone 17.

En ligne de commande, avec l'iPhone branché :

```bash
cd ios
xcodebuild -project Nocta.xcodeproj -scheme Nocta -destination 'id=<UDID>' -allowProvisioningUpdates build
```

## Feuille de route vers l'App Store

1. ✅ App native + import Apple Santé + widget (dossier `ios/`).
2. **Premier build dans Xcode**, test sur simulateur puis sur ton iPhone.
3. **Activité du téléphone (Screen Time API), en option.** `FamilyControls` et `DeviceActivity` demandent une **autorisation spéciale d'Apple** (non garantie). Apple **ne donne pas** la liste brute des pick-ups : une extension `DeviceActivityMonitor` reçoit seulement des événements de seuil (par exemple « première minute d'usage après 05:00 ») et les écrit dans l'App Group. `js/estimate.js` peut les traiter comme des activations.
4. **Publication.** Compte Apple Developer (99 $/an), fiche App Store et captures, étiquettes de confidentialité (« aucune donnée collectée » : tout reste sur l'appareil), TestFlight, puis soumission.

## Structure

```
index.html              coquille de l'app
manifest.json    installation PWA
sw.js                   cache hors-ligne
css/app.css             thème (noir, bleu électrique, violet, vert pomme, blanc)
js/app.js               état, navigation, infobulles, synchro auto
js/native.js            pont vers l'app iOS (Santé, widget)
js/estimate.js          moteur d'estimation (activations → coucher/réveil/durée)
js/thresholds.js        niveaux de couleur et préréglages
js/stats.js             qualité, streaks, semaines, conseils
js/storage.js           persistance + snapshot widget
js/charts.js            graphiques SVG
js/demo.js              données simulées
js/views/*.js           écrans
icons/                  icône de la web app
ios/                    app iPhone native (Xcode) + widget
```
