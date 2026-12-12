#!/usr/bin/env bash
# Install the studio on the shared Caddy host. Build before changing live files.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
stack=/opt/stacks/cmdp
compose="$stack/compose.yml"
site=/opt/stacks/caddy/sites/cmdp.caddy
image=local/commandprompter-studio
caddy_config=/etc/caddy/Caddyfile

docker network inspect proxy >/dev/null
docker exec caddy caddy version
mkdir -p "$stack"
exec 9>"$stack/.deploy.lock"
flock 9
work=$(mktemp -d "$stack/.build.XXXXXXXX")
trap 'rm -f "$site.tmp.$$"; rm -rf -- "$work"' EXIT

docker build --tag "$image:candidate" .
digest=$(docker image inspect --format '{{.Id}}' "$image:candidate")
tag=${digest#sha256:}
tag=${tag:0:16}
docker image tag "$image:candidate" "$image:$tag"
sed "s|^    image: .*|    image: $image:$tag|" deploy/compose.yml > "$work/release.yml"
docker compose -f "$work/release.yml" config --quiet
if [[ -f $compose ]]; then cp "$compose" "$work/previous.yml"; fi
if [[ -f $site ]]; then cp "$site" "$work/previous.caddy"; fi

install_site() {
  install -m 0644 "$1" "$site.tmp.$$"
  mv "$site.tmp.$$" "$site"
}
rollback() {
  local status=$?
  trap - ERR
  set +e
  echo "Deployment failed. Restoring the previous release." >&2
  if [[ -e $work/previous.caddy ]]; then
    install_site "$work/previous.caddy"
  else
    rm -f "$site"
  fi
  if [[ -e $work/previous.yml ]]; then
    install -m 0644 "$work/previous.yml" "$compose"
    docker compose -f "$compose" up -d --wait --wait-timeout 90
  elif [[ -f $compose ]]; then
    docker compose -f "$compose" down
    rm -f "$compose"
  fi
  exit "$status"
}
trap rollback ERR
install -m 0644 "$work/release.yml" "$compose"
docker compose -f "$compose" up -d --wait --wait-timeout 90
docker exec caddy wget -qO- http://cmdp-studio:8080/ | grep 'Preset Studio' >/dev/null
install_site deploy/cmdp.caddy
docker exec caddy caddy validate --config "$caddy_config"
docker exec caddy caddy reload --config "$caddy_config"
trap - ERR
echo "Caddy is routing cmdp.cyr1en.dev to $image:$tag"
