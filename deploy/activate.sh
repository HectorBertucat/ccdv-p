#!/bin/bash
# Exécuté sur atreides par la CI, en utilisateur ccdv-p : bascule vers la release <sha>, relance l'app,
# contrôle qu'elle répond, sinon revient à la release précédente.
set -euo pipefail
sha=$1
app=/opt/ccdv-p
r=$app/releases/$sha
[ -x "$r/run" ] || { echo "run absent ou non exécutable dans $r" >&2; exit 1; }
prev=$(readlink -f "$app/app" 2>/dev/null || true)
ln -sfn "$r" "$app/app.new" && mv -T "$app/app.new" "$app/app"
sudo -n /usr/bin/systemctl restart ccdv-p
port=$(systemctl show -p Environment --value ccdv-p | tr ' ' '\n' | sed -n 's/^PORT=//p')
for _ in $(seq 1 20); do
  if curl -fsS -o /dev/null --max-time 2 "http://127.0.0.1:$port/"; then
    echo "ccdv-p en service (release ${sha:0:7}, 127.0.0.1:$port)"
    ls -1dt "$app"/releases/*/ | tail -n +4 | xargs -r rm -rf
    exit 0
  fi
  sleep 1
done
echo "ccdv-p ne répond pas sur 127.0.0.1:$port : retour à la release précédente" >&2
if [ -n "$prev" ] && [ -d "$prev" ] && [ "$prev" != "$r" ]; then
  ln -sfn "$prev" "$app/app.new" && mv -T "$app/app.new" "$app/app"
  sudo -n /usr/bin/systemctl restart ccdv-p
fi
exit 1
