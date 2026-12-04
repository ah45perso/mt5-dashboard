# Règles du projet MT5Dash

- **Objectif** : Application Windows locale de statistiques de trading MT5 avec journal de captures d'écran.
- **Stack** : Backend Python 3.12 + FastAPI + SQLite ; Interface Electron + React + TypeScript + Tailwind CSS.
- **Sécurité MT5** : Lecture seule stricte. Interdiction absolue d'utiliser `order_send`, `order_check` ou toute fonction modifiant un ordre ou une position. Aucun identifiant ou mot de passe MT5 stocké ou demandé.
- **Réseau** : Le backend écoute uniquement sur `127.0.0.1` avec authentification par en-tête `Authorization: Bearer VOTRE_TOKEN` généré au démarrage. Aucun appel réseau sortant ni télémétrie.
- **Stockage local** : Base de données SQLite et captures d'écran enregistrées dans `%APPDATA%\MT5Dash\`, jamais dans le dépôt Git.
- **Architecture** : Toute lecture de données passe par une interface abstraite `DataSource` (implémentée par `MT5Source`). Typage strict (`mypy` en Python, `strict: true` en TypeScript) et tests `pytest` obligatoires.
