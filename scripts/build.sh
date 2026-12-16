#!/bin/sh
# Builds the app's package for a release: dist/team-quiz-<version>.zip.
# Needs Leafen's command (`leafen`, or LEAFEN=<path>) and Go 1.24 or later.
set -eu
cd "$(dirname "$0")/.."
version=$(node -e 'console.log(require("./leafen-service-app.json").version)')
mkdir -p dist
"${LEAFEN:-leafen}" app build . -o "dist/team-quiz-$version.zip"
