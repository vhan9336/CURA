#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

rm -rf build/server
mkdir -p build/server
find server/src -name '*.java' -print0 | xargs -0 javac --release 21 -Xlint:all -d build/server
echo "Java build complete: build/server"
