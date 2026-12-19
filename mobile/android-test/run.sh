#!/usr/bin/env bash
# Pruebas de la parte nativa de Android que no necesitan teléfono (NetCache.java). Sólo hace falta Java 17+.
set -euo pipefail
cd "$(dirname "$0")"
OUT=$(mktemp -d)
javac -nowarn -d "$OUT" $(find stubs src -name '*.java') ../android/app/src/main/java/com/kashima/spotidown/NetCache.java
timeout 120 java -cp "$OUT" com.kashima.spotidown.NetCacheTest
