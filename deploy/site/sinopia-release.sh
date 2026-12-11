#!/usr/bin/env bash
# sinopia-release - Sinopia statik site yayini (sunucu tarafi)
# Kurulum: install -o root -g root -m 755 sinopia-release.sh /usr/local/sbin/sinopia-release
# Cagri: yalniz /usr/local/sbin/sinopia-deploy-gate uzerinden:
#   sinopia-release <REL> <RUN_ID> <mock|live> [testnet|mainnet]
#   (site: testnet = testnet.sinopia.land, /var/www/sinopia (varsayilan); mainnet = sinopia.land, /var/www/sinopia-mainnet)
# Akis: payload kapilari -> releases/<REL> -> CSP snippet (yeni + onceki hash) + nginx -t
#       -> atomik symlink + nginx reload -> dogrulama -> basarisizsa geri al + yeniden dogrula -> budama
set -euo pipefail
umask 022
export LC_ALL=C

REL="${1:-}"; RUN_ID="${2:-}"; MODE="${3:-}"; SITE="${4:-testnet}"
[[ "$REL" =~ ^(v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?|manual-[0-9]+-[0-9a-f]{7})$ ]] || { echo "HATA: REL gecersiz"; exit 2; }
[[ "$RUN_ID" =~ ^[0-9]{1,20}$ ]] || { echo "HATA: RUN_ID gecersiz"; exit 2; }
[[ "$MODE" == mock || "$MODE" == live ]] || { echo "HATA: MODE mock|live olmali"; exit 2; }

case "$SITE" in
  testnet) SITE_HOST=testnet.sinopia.land; BASE=/var/www/sinopia; SNIP=/etc/nginx/snippets/sinopia-csp.conf ;;
  mainnet) SITE_HOST=sinopia.land; BASE=/var/www/sinopia-mainnet; SNIP=/etc/nginx/snippets/sinopia-mainnet-csp.conf ;;
  *) echo "HATA: SITE testnet|mainnet olmali"; exit 2 ;;
esac
RELEASES=$BASE/releases
LIVE=$BASE/current
INCOMING=/var/www/sinopia/incoming/run-$RUN_ID   # rsync her iki site icin ayni kapidan gelir
SNIP_PREV=/root/nginx-backups/sinopia/$(basename "$SNIP").prev
KEEP=3
MIN_FILES=50
BANNER='Preview data.'
HASH_RE="'sha256-[A-Za-z0-9+/=]+'"
CSP_LINE_RE="add_header Content-Security-Policy \"[A-Za-z0-9 :;/'+=._*-]+\" always;"

exec 9>/run/lock/sinopia-release.lock
flock -n 9 || { echo "HATA: baska bir sinopia yayini suruyor"; exit 1; }
install -d -m 700 /root/nginx-backups/sinopia

# yol|asgari_bayt|beklenen_metin. 31 Eki 2026 mock build olculeri: / 24935, /explore/ 14325,
# diger sayfalar ~13600, robots 23 bayt; asgari ~%60. Metinde '|' kullanilamaz.
CHECKS='/|15000|The chain draws every piece
/explore/|8500|<title>Explore
/collection/|8000|<title>Collection
/token/|8000|<title>Token
/mint/|8000|<title>Mint
/studio/|8000|<title>Studio
/robots.txt|15|User-agent'
NOTFOUND_PATH='/kesinlikle-yok-boyle-bir-sayfa-sinopia/'
NOTFOUND_NEEDLE='Nothing at this address'

abort() { echo "HATA: $*"; rm -rf -- "$INCOMING"; exit 1; }

valid_csp_file() {  # tek satir + nginx'e enjeksiyon yapamayan karakter seti + zorunlu direktifler
  local f="$1" d
  [ -f "$f" ] && [ ! -L "$f" ] || return 1
  [ "$(wc -l < "$f" | tr -d ' ')" = 1 ] || return 1
  grep -qxE "$CSP_LINE_RE" "$f" || return 1
  for d in "default-src 'self'" "object-src 'none'" "frame-ancestors 'none'" "base-uri 'none'"; do
    grep -qF -- "$d" "$f" || return 1
  done
}

fetch() {  # fetch <yol> <govde> <header> -> HTTP kodu (nginx'e dogrudan, Cloudflare atlanir)
  curl -s -k --max-time 15 -o "$2" -D "$3" -w '%{http_code}' \
    --resolve "$SITE_HOST:443:127.0.0.1" "https://$SITE_HOST$1" || echo 000
}

verify() {  # verify <full|basic> <mode|any> <beklenen_csp_dosyasi|"">
  local kind="$1" vmode="$2" cspf="$3" ok=0 tmp hdr code size p m n h asset missing
  tmp=$(mktemp); hdr=$(mktemp)
  if [ "$kind" = full ]; then
    while IFS='|' read -r p m n; do
      [ -n "$p" ] || continue
      code=$(fetch "$p" "$tmp" "$hdr"); size=$(wc -c < "$tmp" | tr -d ' ')
      if [ "$code" != 200 ]; then echo "  HATA $p -> kod $code"; ok=1; continue; fi
      if [ "$size" -lt "$m" ]; then echo "  HATA $p -> govde kucuk ($size < $m)"; ok=1; continue; fi
      if ! grep -qF -- "$n" "$tmp"; then echo "  HATA $p -> metin yok: '$n'"; ok=1; continue; fi
      echo "  OK   $p -> $code, $size bayt"
    done <<< "$CHECKS"
    fetch / "$tmp" "$hdr" > /dev/null
    if [ "$vmode" = mock ] && ! grep -qF "$BANNER" "$tmp"; then echo "  HATA mock ama banner yok"; ok=1; fi
    if [ "$vmode" = live ] && grep -qF "$BANNER" "$tmp"; then echo "  HATA live ama banner var"; ok=1; fi
    code=$(fetch /_csp.conf "$tmp" "$hdr")
    if [ "$code" != 404 ]; then echo "  HATA /_csp.conf -> $code (404 olmali)"; ok=1; fi
    asset=$(cd "$LIVE" && find _next/static -type f -name '*.js' -print -quit 2>/dev/null || true)
    if [ -z "$asset" ]; then echo "  HATA _next/static altinda js yok"; ok=1
    else
      code=$(fetch "/$asset" "$tmp" "$hdr")
      if [ "$code" != 200 ] || ! grep -qi '^cache-control: .*immutable' "$hdr"; then echo "  HATA /$asset -> $code / immutable yok"; ok=1; fi
    fi
  else
    code=$(fetch / "$tmp" "$hdr")
    if [ "$code" != 200 ]; then echo "  HATA / -> $code"; ok=1; fi
  fi
  code=$(fetch "$NOTFOUND_PATH" "$tmp" "$hdr")
  if [ "$code" != 404 ]; then echo "  HATA olmayan yol -> $code (404 olmali)"; ok=1
  elif [ "$kind" = full ] && ! grep -qF "$NOTFOUND_NEEDLE" "$tmp"; then echo "  HATA 404 govdesi markali degil"; ok=1
  else echo "  OK   olmayan yol -> 404"; fi
  fetch / "$tmp" "$hdr" > /dev/null
  for h in 'x-frame-options: DENY' 'x-content-type-options: nosniff' 'strict-transport-security: max-age=63072000'; do
    grep -qi -- "^$h" "$hdr" || { echo "  HATA header yok: $h"; ok=1; }
  done
  if ! grep -qi '^content-security-policy:' "$hdr"; then echo "  HATA CSP header yok"; ok=1
  elif [ -n "$cspf" ] && [ -f "$cspf" ]; then
    missing=0
    while read -r h; do grep -qF -- "$h" "$hdr" || missing=$((missing + 1)); done < <(grep -oE "$HASH_RE" "$cspf" | sort -u)
    if [ "$missing" != 0 ]; then echo "  HATA CSP'de $missing hash eksik (reload olmadi mi?)"; ok=1; else echo "  OK   CSP bu surumun tum hash'lerini tasiyor"; fi
  fi
  rm -f "$tmp" "$hdr"
  return "$ok"
}

PREV=$(readlink -f "$LIVE" 2>/dev/null || true); [ -d "$PREV" ] || PREV=""

rollback() {
  echo '!!! DOGRULAMA BASARISIZ - GERI ALINIYOR'
  if [ -z "$PREV" ]; then echo 'UYARI: onceki surum yok - elle bak'; exit 1; fi
  ln -sfn "$PREV" "$LIVE.new"; mv -T "$LIVE.new" "$LIVE"
  cp -p "$SNIP_PREV" "$SNIP"
  if nginx -t -q; then systemctl reload nginx; sleep 2
  else echo 'ACIL: geri almada nginx -t gecmedi - elle mudahale gerek'; exit 1; fi
  echo "Geri alindi -> $PREV"
  local kind=full; case "$(basename "$PREV")" in legacy-*) kind=basic ;; esac
  if verify "$kind" any "$PREV/_csp.conf"; then echo 'Onceki surum saglikli.'
  else echo 'ACIL: geri alma sonrasi da dogrulama gecmedi - elle mudahale gerek!'; fi
  exit 1
}

# 1) Payload kapilari (diskte, HTTP'ye guvenmeden)
{ [ -d "$INCOMING" ] && [ ! -L "$INCOMING" ]; } || { echo "HATA: $INCOMING yok"; exit 1; }
for f in index.html 404.html robots.txt _csp.conf theme-init.js; do
  [ -f "$INCOMING/$f" ] || abort "payload'da $f yok"
done
while IFS='|' read -r p m n; do
  [ -n "$p" ] || continue
  case "$p" in /) f=index.html ;; */) f="${p#/}index.html" ;; *) f="${p#/}" ;; esac
  [ -f "$INCOMING/$f" ] || abort "dogrulama hedefi payload'da yok: $p"
done <<< "$CHECKS"
[ -z "$(find "$INCOMING" ! -type f ! -type d -print -quit)" ] || abort "payload'da symlink/ozel dosya var"
[ -z "$(find "$INCOMING" -name '* *' -print -quit)" ] || abort "adinda bosluk olan dosya var (iCloud ' 2' kopyasi?)"
[ -z "$(find "$INCOMING" \( -name '.env*' -o -name '*.pem' -o -name '*.key' -o -iname '*secret*' \) -print -quit)" ] || abort "sir benzeri dosya var"
COUNT=$(find "$INCOMING" -type f | wc -l | tr -d ' ')
[ "$COUNT" -ge "$MIN_FILES" ] || abort "dosya sayisi az ($COUNT < $MIN_FILES)"
valid_csp_file "$INCOMING/_csp.conf" || abort "_csp.conf bicimi gecersiz"
if [ "$MODE" = mock ]; then grep -qF "$BANNER" "$INCOMING/index.html" || abort "mock ama banner yok"
elif grep -qF "$BANNER" "$INCOMING/index.html"; then abort "live ama Preview banner var"; fi
chown -R root:root "$INCOMING"
echo "Onceki: ${PREV:-yok}  Yeni: $REL ($COUNT dosya, mod $MODE)"
[ "$(basename "${PREV:-/yok}")" != "$REL" ] || abort "$REL zaten canli - surumu artir"

# 2) Release dizini
rm -rf -- "${RELEASES:?}/${REL:?}"
mv -T -- "$INCOMING" "$RELEASES/$REL"
NEW=$RELEASES/$REL

# 3) CSP snippet'i: yeni hash'ler + onceki surumun hash'leri (gecis penceresi). Mock'ta noindex.
NEW_LINE=$(cat "$NEW/_csp.conf")
EXTRA=""
if [ -n "$PREV" ] && valid_csp_file "$PREV/_csp.conf"; then
  EXTRA=$(comm -13 <(grep -oE "$HASH_RE" "$NEW/_csp.conf" | sort -u) <(grep -oE "$HASH_RE" "$PREV/_csp.conf" | sort -u) | tr '\n' ' ')
  EXTRA=${EXTRA% }
fi
MERGED=$NEW_LINE
if [ -n "$EXTRA" ]; then MERGED=${NEW_LINE/"script-src 'self'"/"script-src 'self' $EXTRA"}; fi
TMPL=$(mktemp); printf '%s\n' "$MERGED" > "$TMPL"
valid_csp_file "$TMPL" || { rm -f "$TMPL"; echo "HATA: birlesik CSP gecersiz - canliya dokunulmadi"; exit 1; }
{
  echo "# OTOMATIK: sinopia-release $REL $(date -u +%FT%TZ) mod=$MODE - elle duzenleme sonraki yayinda ezilir"
  cat "$TMPL"
  if [ "$MODE" = mock ]; then echo 'add_header X-Robots-Tag "noindex, nofollow" always;'; fi
} > "$SNIP.new"
rm -f "$TMPL"
cp -p "$SNIP" "$SNIP_PREV"
mv -f "$SNIP.new" "$SNIP"
if ! nginx -t -q 2> /tmp/sinopia-nginx-t.log; then
  cp -p "$SNIP_PREV" "$SNIP"; cat /tmp/sinopia-nginx-t.log
  echo "HATA: nginx -t gecmedi - snippet geri alindi, canliya dokunulmadi"; exit 1
fi

# 4) Atomik symlink + reload
ln -sfn "$NEW" "$LIVE.new"; mv -T "$LIVE.new" "$LIVE"
systemctl reload nginx
echo "Symlink -> $NEW, nginx reload"
# Wait until the live CSP carries EVERY hash of the new release: a hash shared with the previous
# release proves nothing (v0.8.1: the first hash was old, the check ran before the reload took).
HASHES=$(grep -oE "$HASH_RE" "$NEW/_csp.conf" | sort -u || true)
HDR=$(mktemp)
for i in 1 2 3 4 5 6 7 8 9 10; do
  fetch / /dev/null "$HDR" > /dev/null
  miss=0
  while read -r h; do [ -z "$h" ] || grep -qF -- "$h" "$HDR" || miss=$((miss + 1)); done <<< "$HASHES"
  [ "$miss" = 0 ] && break
  sleep 1
done
rm -f "$HDR"

# 5) Dogrulama
echo '--- yayin sonrasi dogrulama ---'
verify full "$MODE" "$NEW/_csp.conf" || rollback

# 6) Budama: legacy-* haric en yeni KEEP surum + canli kalir
CUR=$(basename "$(readlink -f "$LIVE")")
cd "$RELEASES"
{ ls -1dt -- */ 2>/dev/null || true; } | sed 's#/$##' | { grep -v '^legacy-' || true; } | tail -n +"$((KEEP + 1))" |
while read -r d; do
  [ "$d" != "$CUR" ] || continue
  echo "eski surum siliniyor: $d"; rm -rf -- "${RELEASES:?}/$d"
done
find /var/www/sinopia/incoming -mindepth 1 -maxdepth 1 -name 'run-*' -mmin +120 -exec rm -rf -- {} + 2>/dev/null || true
echo '--- surumler ---'; ls -1dt -- */ | sed 's#/$##'
echo "DEPLOY OK: $REL ($MODE)"
