# ⚒ Gildéon

Tableau de bord d'une guilde **WoW: Forever** : métiers, recettes (qui les connaît, qui ne les a pas), roster, fiches de personnages avec équipement, regroupement des personnages par joueur. Un bot Discord est inclus.

Les données viennent de l'API Blizzard. L'API de Forever n'est pas documentée officiellement : voir [ce fil du forum](https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334).

## Fonctionnalités

- **Roster** : filtres (classe, rang, métier), tri, avatar, métiers.
- **Fiche personnage** : portrait, métiers et recettes, équipement avec infobulles (stats, effets, composants).
- **Métiers** : toutes les recettes d'un métier, avec icônes, et pour chacune qui la connaît ou non.
- **Joueurs** : regroupement des personnages (suggestion par nom de famille, correction manuelle).
- **Stats** de guilde et **recherche** par métier ou recette.
- **Bot Discord** : `/metier`, `/recette`, `/membre`, `/stats`, `/scan`.

## Configuration

Copier `.env.example` en `.env` puis renseigner :

| Variable | Rôle |
|---|---|
| `BLIZZARD_CLIENT_ID` / `BLIZZARD_CLIENT_SECRET` | Client créé sur [develop.battle.net](https://develop.battle.net/access/clients) |
| `REGION` | `eu`, `us`, `kr` ou `tw` |
| `GUILD_SLUG` | Slug de la guilde (celui de l'URL de l'armurerie, ex. `en-théorie-ça-passe`) |
| `SCAN_INTERVAL_MIN` | Re-scan automatique, en minutes (`0` pour désactiver) |
| `SCAN_KEY` | Clé demandée pour lancer un scan ou assigner un joueur (optionnel) |
| `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID` | Bot Discord (optionnel) |

Ne jamais commiter `.env`.

## Lancer

```bash
npm install
npm run build   # front Vue
npm start       # http://localhost:3000
```

Sans clés Blizzard : `npm run mock` (données de démonstration).

### Docker

```bash
docker compose up -d --build
```

L'image est aussi publiée sur `ghcr.io/k0bus/gildeon` (voir `.github/workflows/docker.yml`). Les données (scan, caches d'icônes, joueurs) vivent dans `/app/data`.

## Développement

```bash
npm run dev:web   # Vite sur le front (proxy /api vers :3000)
npm start         # serveur API
```

Stack : Node (sans framework), Vue 3 + Vite, `discord.js` en dépendance optionnelle.
