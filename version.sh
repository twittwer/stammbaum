#!/bin/sh
# Prüfsumme je Skript in index.html eintragen (gegen veraltete Browser-Caches)
cd "$(dirname "$0")" || exit 1
for f in *.js; do
  v=$(sha256sum "$f" | cut -c1-8)
  sed -i "s|src=\"$f[^\"]*\"|src=\"$f?v=$v\"|" index.html
done
