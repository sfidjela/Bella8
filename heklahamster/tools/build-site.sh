#!/bin/sh
# Lager mappen dist/ med bare det som skal ut på nett (ingen tester, verktøy eller notater).
set -e
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
cp index.html hilsen.html adresse.html vilkar.html personvern.html products.json dist/
[ -f bestilling.html ] && cp bestilling.html dist/
cp -R css js assets frekk dist/   # frekk/ er den andre nettsiden, med felles js/ og assets/
[ -d verksted ] && cp -R verksted dist/
cp tools/hoder.txt dist/_headers
echo "dist/ er klar: $(du -sh dist | cut -f1)"
