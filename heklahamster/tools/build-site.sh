#!/bin/sh
# Lager mappen dist/ med bare det som skal ut på nett (ingen tester, verktøy eller notater).
# Med HH_APEN=ja (miljøvariabel hos Netlify) slipper søkemotorene til, og får en liste over sidene. Den samme bryteren tar bort kodelåsen.
# URL er adressen til nettsiden. Netlify fyller den inn selv.
set -e
cd "$(dirname "$0")/.."
rot=${URL:-https://heklahamster.no}
rm -rf dist && mkdir -p dist
cp index.html hilsen.html adresse.html bestilling.html vilkar.html angreskjema.html personvern.html 404.html products.json dist/
cp -R css js assets frekk verksted dist/   # frekk/ er den andre nettsiden, med felles js/ og assets/
for f in index.html frekk/index.html; do sed "s#https://heklahamster\.no/#$rot/#g" "$f" > "dist/$f"; done   # bildet som vises når noen deler lenken
if [ "$HH_APEN" = ja ]; then
  grep -v 'X-Robots-Tag' tools/hoder.txt > dist/_headers   # de private sidene og Verkstedet sier selv nei til søkemotorer
  printf 'User-agent: *\nDisallow: /api/\nSitemap: %s/sitemap.xml\n' "$rot" > dist/robots.txt
  { printf '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    for s in / /frekk/ /vilkar.html /personvern.html; do printf '<url><loc>%s%s</loc></url>\n' "$rot" "$s"; done; printf '</urlset>\n'; } > dist/sitemap.xml
else
  cp tools/hoder.txt dist/_headers
fi
echo "dist/ er klar: $(du -sh dist | cut -f1)"
