#!/bin/sh
# Construit le site statique publié par Render (dossier site/) :
# uniquement les fichiers de la web app, sans le projet iOS.
set -e
rm -rf site
mkdir -p site
cp index.html privacy.html manifest.json sw.js site/
cp -R css js icons site/
find site -name .DS_Store -delete
echo "site/ prêt"
