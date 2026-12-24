#!/bin/sh
# Bygger en lagret versjon i en egen mappe, klar til å legges ut: sh tools/bygg-versjon.sh <versjon> [mappe]
# URL er adressen nettsiden skal ha. Står HH_KODE eller HH_DOR i miljøet, sjekkes det at de ikke havner på nett.
# Etterpå: be Netlify-verktøyet om en ny opplastingskommando (deploy-site), og kjør den i mappen som skrives ut til slutt.
set -e
versjon=${1:?Skriv hvilken versjon, for eksempel ff80991}; mappe=${2:-$(mktemp -d)}
cd "$(dirname "$0")/../.."
mkdir -p "$mappe"; git archive "$versjon" heklahamster | tar -x -C "$mappe"
cd "$mappe/heklahamster"; URL=${URL:-https://heklahamster-demo.netlify.app} sh tools/build-site.sh
for h in "$HH_KODE" "$HH_DOR"; do if [ -n "$h" ] && grep -rqF "$h" dist; then echo "STOPP: en hemmelighet ligger i dist/"; exit 1; fi; done
if find dist -name '*.sql' -o -name '*.mjs' | grep -q .; then echo "STOPP: verktøy eller databasefiler ligger i dist/"; exit 1; fi
echo "$(find dist -type f | wc -l) filer. Legg ut fra: $(pwd)"
