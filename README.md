# ccdv-p

Site de révision de la certification Claude Certified Developer – Professional (leçons, exam traps, drill, examens blancs).

Projet créé par Thufir (demande n° 16), catégorie `formation`.

## Structure

- `run` : exécutable lancé par la unit systemd `ccdv-p.service` sur atreides. Il doit écouter sur
  `127.0.0.1:$PORT` (la unit fournit `PORT` et `HOST`). Le squelette sert `public/` avec Python ;
  le remplacer par le vrai serveur de l'app (Node, Bun, uv…), en gardant ce contrat.
- `public/` : page statique de démonstration.
- `deploy/activate.sh` : bascule de release sur atreides (lien `/opt/ccdv-p/app`, relance, contrôle
  HTTP local, retour à la release précédente si l'app ne répond pas).
- `.github/workflows/deploy.yml` : déploiement à chaque push sur `main` (ou à la main), via
  Tailscale (`tag:ci`, accès à atreides:22 seulement) en utilisateur `ccdv-p` (non-root, sudo limité
  à `systemctl restart ccdv-p`). Tant que l'app n'est pas publiée, le workflow ne fait rien.

## Publier, dépublier

Depuis Thufir (écran Projets, ou un agent via le MCP `propose_publish_app` / `propose_unpublish_app`),
avec une seule confirmation d'Hector : sous-domaine de hectorb.fr, public ou privé (Cloudflare Access),
utilisateur et unit sur atreides, bloc Caddy, ingress du tunnel `atreides`, secrets de CI, check Gatus.

Secrets de l'app (s'il en faut) : `/opt/ccdv-p/.env` sur atreides (lu par la unit), jamais dans le dépôt.

## Contenu

- `content/dN/` : les leçons (`X.Y.md`), le glossaire (`domain.json`) et les questions (`questions.json`)
  de chaque domaine ; le format est décrit dans `content/FORMAT.md`.
- `python3 build.py` valide le contenu et régénère `public/data.js` (à committer avec le contenu).
- `public/` : le site statique (aucune dépendance, progression gardée dans le navigateur).
