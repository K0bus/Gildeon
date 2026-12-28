# ⚒ Gildéon

Tableau de bord d'une guilde **WoW: Forever** : métiers, recettes (qui les connaît, qui ne les a pas), roster, fiches de personnages avec équipement, regroupement des personnages par joueur. Un bot Discord est inclus.

Les données viennent de l'API Blizzard. L'API de Forever n'est pas documentée officiellement : voir [ce fil du forum](https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334).

## Fonctionnalités

- **Roster** : filtres (classe, rang, métier), tri, avatar, métiers.
- **Fiche personnage** : portrait, métiers et recettes, équipement avec infobulles (stats, effets, composants).
- **Métiers** : toutes les recettes d'un métier, avec icônes, et pour chacune qui la connaît ou non.
- **Joueurs** : regroupement des personnages (suggestion par nom de famille, correction manuelle).
- **Donjons** : progression par donjon et par boss (qui l'a vaincu, qui ne l'a jamais fait), entrées en donjon et raids.
- **Réputations** : palier de chaque membre auprès de chaque faction.
- **Classements** : morts, chutes, poissons pêchés, quêtes, succès… une vingtaine de tops.
- **Activité** : fil d'évènements calculé en comparant chaque scan au précédent (niveaux, butin rare, boss, succès, réputations, arrivées/départs).
- **Stats** de guilde : métiers, composition tank/soin/DPS (déduite de la spécialisation), qualité de l'équipement, membres inactifs. **Recherche** par métier ou recette.
- **Bot Discord** : `/metier`, `/recette`, `/membre`, `/stats`, `/donjon`, `/classement`, `/compo`, `/activite`, `/inactifs`, `/scan`. Avec `DISCORD_CHANNEL_ID`, il annonce aussi les niveaux ronds, les objets épiques, les premiers boss et les arrivées/départs.

Limites : l'API Forever ne fournit pas les verrouillages de raid ; les boss n'apparaissent qu'après avoir été vaincus au moins une fois par un membre ; le niveau d'objet moyen n'est pas fiable (données d'objets incomplètes).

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
docker compose -f docker-compose.local.yml up -d --build
```

L'image est aussi publiée sur `ghcr.io/k0bus/gildeon` (voir `.github/workflows/docker.yml`). Les données (scan, caches d'icônes, joueurs) vivent dans `/app/data`.

### Déploiement sur un NAS (Arcane + Traefik)

`docker-compose.yml` (à la racine) est prêt pour une synchronisation Arcane (GitOps) directement sur ce dépôt : image `ghcr.io/k0bus/gildeon`, réseau `proxy`, labels Traefik. `docker-compose.local.yml` sert à construire l'image en local.

1. Dans Arcane, créer le projet en pointant sur ce dépôt, branche `main`, fichier `docker-compose.yml`.
2. Créer le `.env` du projet à partir de `.env.example` (identifiants Blizzard, `GUILD_SLUG`, et surtout `SCAN_KEY`, obligatoire : le démarrage échoue si elle manque).
3. Créer l'entrée DNS `gildeon.<domaine>`.

Aucune authentification n'est intégrée et le compose n'ajoute pas de proxy d'authentification : les données du roster sont en lecture publique, mais scanner ou assigner un joueur exige `SCAN_KEY`. Mets-en une longue et aléatoire.

## Développement

```bash
npm run dev:web   # Vite sur le front (proxy /api vers :3000)
npm start         # serveur API
```

Stack : Node (sans framework), Vue 3 + Vite, `discord.js` en dépendance optionnelle.
