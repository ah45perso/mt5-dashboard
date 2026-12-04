# MT5Dash

Application desktop Windows **100 % locale** pour l'analyse statistique de performance **MetaTrader 5** et la tenue d'un **journal de trading avec captures d'écran**.

MT5Dash se connecte directement à votre terminal MetaTrader 5 ouvert sur votre poste, en **lecture seule stricte**, sans jamais stocker d'identifiants ni transmettre la moindre donnée vers l'extérieur.

---

## Fonctionnalités

- **Suivi temps réel (MT5 lecture seule)** : statut de connexion au terminal, solde, équité, marge libre et positions ouvertes rafraîchies automatiquement toutes les 3 secondes.
- **Synchronisation & reconstitution des trades** : récupération des deals MT5, filtrage des opérations de solde/dépôt, regroupement par `position_id` (y compris les clôtures partielles) et calcul du `net_pnl = gross_profit + swap + commission`. Les notes, tags, captures et réglages de risque manuels sont toujours préservés lors des resynchronisations.
- **Gestion du Risk/Reward (`R:R`)** :
  - Extraction automatique du Stop Loss initial et du Take Profit depuis l'historique MT5 lorsque disponibles.
  - Calcul du **R:R prévu** (`|TP - open| / |open - SL|`), estimation du **risque en devise** et calcul du **R-Multiple réalisé** (`net_pnl / risk_amount`).
  - Édition manuelle possible sur chaque trade (`SL initial`, `Take Profit`, `Risque en devise`) avec recalcul immédiat.
- **Moteur de statistiques complet** (filtrable par actif et par plage de dates) :
  - `Net PnL`, `Win Rate (%)`, `Profit Factor` (sans division par zéro à 0 perte), `Expectancy`, `Max Drawdown` (devise et `%`), `Gain moyen / Perte moyenne`, `Best / Worst trade`, `R-Multiple moyen`, `Total R` et `R:R prévu moyen`.
  - **Courbe d'équité** chronologique (`AreaChart`) et **répartition par actif** (`BarChart`).
- **Journal de trading & captures d'écran locales** :
  - Panneau latéral d'inspection détaillé pour chaque trade.
  - Édition des notes de structure et des tags personnalisés (ex. `BOS`, `London`, `FVG`).
  - Ajout de captures d'écran (`PNG`, `JPG`, `WEBP`, jusqu'à 15 Mo) par **sélection de fichier**, **glisser-déposer** ou **collage presse-papier (`Ctrl+V`)**, avec zoom plein écran et suppression.
- **Dashboard modulable** : grille personnalisable (`react-grid-layout`) avec mode édition (déplacement/redimensionnement verrouillable), sauvegarde automatique dans `localStorage` et bouton de réinitialisation.

---

## Architecture & Sécurité

```text
+-----------------------------------------------------------------------+
|  Electron (Renderer React + TypeScript strict + Tailwind CSS)         |
|  - contextIsolation: true | nodeIntegration: false | sandbox: true    |
|  - Navigation externe bloquée | CSP locale (127.0.0.1 + blob:)        |
|  - Bridge preload.ts : expose uniquement baseUrl + token de session   |
+-----------------------------------+-----------------------------------+
                                    |
        HTTP local 127.0.0.1:<PORT> | Authorization: Bearer <TOKEN_32B>
        (port libre aléatoire + jeton généré par crypto.randomBytes)
                                    v
+-----------------------------------------------------------------------+
|  Backend Python 3.12 (FastAPI + Uvicorn, 127.0.0.1 uniquement)        |
|  - Middleware Bearer obligatoire sur toutes les routes (dont /health) |
|  - Télémétrie désactivée | Aucun appel réseau sortant                 |
|  - Interface abstraite DataSource -> MT5Source (lecture seule)        |
+-------------------+-----------------------------------+---------------+
                    |                                   |
     Lecture seule  | (sans login/mdp)                  | Persistance locale
     (aucun order_  |                                   | (hors dépôt Git)
      send / check) v                                   v
         +---------------------+           +----------------------------+
         |  Terminal MT5 local |           |  %APPDATA%\MT5Dash\        |
         |  (MetaTrader 5)     |           |  ├── data.db  (SQLite)     |
         +---------------------+           |  └── shots\   (<uuid>.ext) |
                                           +----------------------------+
```

### Garanties de sécurité
- **Lecture seule stricte sur MT5** : un test statique dans `backend/tests/test_security.py` analyse tous les fichiers `.py` de `backend/` et échoue si `order_send` ou `order_check` apparaît dans le code.
- **Aucun identifiant MT5 stocké ou demandé** : connexion via `mt5.initialize()` sur le terminal déjà authentifié.
- **Réseau strictement local** : le backend écoute uniquement sur `127.0.0.1` avec authentification par jeton Bearer éphémère à chaque lancement. Les captures d'écran sont chargées côté interface via `fetch()` authentifié puis converties en `ObjectURL`.
- **Données privées locales** : base SQLite (`data.db`) et images (`shots/`) enregistrées dans `%APPDATA%\MT5Dash\` (surchargeable par `MT5DASH_DATA_DIR` pour les tests).

---

## Routes API exposées

Toutes les routes requièrent l'en-tête `Authorization: Bearer <TOKEN>`.

| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/health` | Vérifie la disponibilité du backend local |
| `GET` | `/account` | Informations du compte MT5 en lecture seule (`503` si MT5 fermé) |
| `GET` | `/positions` | Positions ouvertes en direct (`503` si MT5 fermé) |
| `GET` | `/deals` | Historique brut des deals MT5 (`from_dt`, `to_dt`) |
| `POST` | `/trades/sync` | Synchronise les deals MT5 vers SQLite en conservant notes/tags/captures/R:R manuels |
| `GET` | `/trades` | Liste des trades fermés (`symbol`, `from_dt`, `to_dt`) |
| `GET` | `/trades/{position_id}` | Détail d'un trade avec notes, tags, métriques R:R et captures |
| `PATCH` | `/trades/{position_id}/notes` | Met à jour les notes et la liste de tags d'un trade |
| `PATCH` | `/trades/{position_id}/risk` | Met à jour `initial_sl`, `take_profit`, `risk_amount` et recalcule `planned_rr` / `realized_r` |
| `POST` | `/trades/{position_id}/screenshots` | Ajoute une capture (`multipart/form-data`, PNG/JPG/WEBP, max 15 Mo) |
| `GET` | `/screenshots/{screenshot_id}` | Renvoie le fichier image local |
| `DELETE` | `/screenshots/{screenshot_id}` | Supprime la capture de SQLite et du disque |
| `GET` | `/stats` | Statistiques agrégées, courbe d'équité, stats par actif et métriques R (`symbol`, `from_dt`, `to_dt`) |

---

## Arborescence du projet

```text
DashboardTrading/
├── backend/
│   ├── app/
│   │   ├── main.py                  # Serveur FastAPI, middleware Bearer, routes API
│   │   ├── storage.py               # SQLite, migrations non destructives, stockage shots/
│   │   ├── sync.py                  # Reconstitution des trades par position_id + calcul R:R
│   │   ├── stats.py                 # Moteur de statistiques & courbe d'équité
│   │   └── sources/
│   │       ├── base.py              # Interface abstraite DataSource + modèles Pydantic
│   │       └── mt5_source.py        # Implémentation MetaTrader 5 en lecture seule
│   ├── tests/
│   │   ├── test_security.py         # Auth 401/200, HTTP 503 et analyse statique lecture seule
│   │   ├── test_sync_and_journal.py # Reconstitution trades, préservation notes, cycle captures
│   │   ├── test_stats.py            # Calculs statistiques (0 trade, 100 % gains, drawdown)
│   │   └── test_risk_reward.py      # Formules R:R, R-Multiple et migration SQLite
│   ├── pyproject.toml
│   ├── mt5dash-backend.spec         # Configuration PyInstaller (--onedir --noconsole)
│   └── build_backend.ps1            # Script de compilation du backend Windows
└── frontend/
    ├── electron/
    │   ├── main.ts                  # Gestion du processus Python, BrowserWindow sécurisée
    │   └── preload.ts               # Exposition contextBridge (baseUrl + token)
    ├── src/
    │   ├── App.tsx                  # Dashboard modulable (react-grid-layout)
    │   ├── api.ts                   # Client HTTP typé avec Bearer & ObjectURL
    │   ├── types.ts                 # Contrats TypeScript stricts
    │   ├── layout.ts                # Dispositions par défaut + persistance localStorage
    │   ├── format.ts                # Formatage devises, prix, dates, pourcentages
    │   └── components/
    │       ├── TopBar.tsx
    │       ├── KpiCard.tsx
    │       ├── WidgetCard.tsx
    │       ├── ChartsWidgets.tsx
    │       ├── LivePositionsWidget.tsx
    │       ├── TradesHistoryWidget.tsx
    │       └── TradeInspectorDrawer.tsx
    ├── package.json
    ├── tsconfig.json
    ├── tsconfig.electron.json
    └── vite.config.ts
```

---

## Prérequis

- **Système** : Windows 10 ou Windows 11 (64 bits).
  - *Note Windows 11* : pour exécuter l'exécutable non signé généré localement, **Smart App Control** doit être désactivé.
- **MetaTrader 5** : terminal Windows installé et connecté à votre compte (aucun réglage spécial requis).
- **Python 3.12** (pour le développement et la compilation du backend).
- **Node.js LTS** (pour le développement et le packaging Electron).

---

## Installation & Lancement en développement

### 1. Backend Python

Depuis la racine du projet :

```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".\backend[dev]"
```

### 2. Frontend Electron + React

```powershell
cd frontend
npm.cmd install
```

*(Note : dans PowerShell, utilisez `npm.cmd` si la politique d'exécution bloque `npm.ps1`.)*

### 3. Lancer l'application

Depuis `frontend/` :

```powershell
npm.cmd run dev
```

Cette commande démarre le serveur de développement Vite (`http://127.0.0.1:5173`), compile Electron et ouvre la fenêtre desktop qui lance automatiquement le backend Python en arrière-plan sur un port libre local.

---

## Tests & Qualité du code

### Backend (depuis la racine du projet)

```powershell
# Tests unitaires, sécurité et analyse statique lecture seule
.\.venv\Scripts\pytest.exe -v

# Vérification du typage strict
.\.venv\Scripts\mypy.exe --config-file backend/pyproject.toml backend/app

# Lint Python
.\.venv\Scripts\ruff.exe check backend
```

### Frontend (depuis `frontend/`)

```powershell
# Vérification TypeScript strict (Renderer + Electron)
npm.cmd run typecheck

# Build de production Vite + Electron
npm.cmd run build
```

---

## Compilation de l'exécutable Windows (`.exe`)

### 1. Compiler le backend autonome (PyInstaller)

Depuis la racine du projet (installer PyInstaller si ce n'est pas encore fait : `.\.venv\Scripts\pip.exe install pyinstaller`) :

```powershell
.\backend\build_backend.ps1
```

Le bundle autonome est généré dans `backend\dist\mt5dash-backend\mt5dash-backend.exe`.

### 2. Générer l'installeur Windows (electron-builder / NSIS)

```powershell
cd frontend
npm.cmd run dist:win
```

Les livrables sont générés dans `frontend\release\` :
- **Installeur Windows (NSIS)** : `frontend\release\MT5Dash Setup 0.1.0.exe`
- **Version décompressée portable** : `frontend\release\win-unpacked\MT5Dash.exe`
