#!/bin/sh
# Stellt die Seite in _site zusammen und trägt den Google-Zugang ein (GOOGLE_CLIENT, GOOGLE_KEY)
set -eu
cd "$(dirname "$0")/.."
rm -rf _site && mkdir _site
cp -R ./*.html ./*.js version.sh fonts logo LICENSE-lucide.txt _site/
node -e '
const {GOOGLE_CLIENT: client = "", GOOGLE_KEY: key = ""} = process.env;
if (!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(client)) throw "GOOGLE_CLIENT fehlt oder ist keine Client-ID";
if (!/^[\w.-]{20,200}$/.test(key)) throw "GOOGLE_KEY fehlt oder ist kein API-Schlüssel";
require("fs").writeFileSync("_site/config.js", "const GOOGLE = " + JSON.stringify({client, key}) + ";\n");'
sh _site/version.sh && rm _site/version.sh
