#!/bin/bash
set -euo pipefail
umask 077
finish() {
  status=$?
  unset NAS_SUDO_PASSWORD
  if [ "$status" -ne 0 ]; then
    printf '\nExport fehlgeschlagen (Code %s). Bitte die Fehlermeldung im Chat nennen.\n' "$status"
    read -r -p 'Enter zum Schließen … ' _ || true
  fi
}
trap finish EXIT
OUT="$HOME/.bitpanda-history-recovery"
mkdir -p "$OUT"
HOST="${SYNOLOGY_HOST:-192.168.0.147}"
KEY="$HOME/.ssh/synology_bitpanda"
OPTIONS=(-o ServerAliveInterval=30)
if [ -f "$KEY" ]; then OPTIONS+=(-i "$KEY"); fi
printf '\nSicherungen direkt zum Mac übertragen; kein Export-Zwischenspeicher auf der NAS.\n'
printf 'Originaldaten und Backups bleiben unverändert.\n'
printf 'Nur temporäre /tmp/bitpanda-history-recovery-*.tar.gz aus den vorigen Versuchen werden entfernt.\n\n'
read -r -s -p 'NAS-Passwort für sudo (Eingabe unsichtbar): ' NAS_SUDO_PASSWORD
printf '\nNun folgt gegebenenfalls nochmals die SSH-Passwortabfrage.\n'
# SSH reads its login password from the terminal; sudo receives its password
# through stdin. Only the tar stream goes to the local private export file.
printf '%s\n' "$NAS_SUDO_PASSWORD" | ssh -T "${OPTIONS[@]}" -l 'Nico Hofer' "$HOST" "cd /volume1/docker && set --; if [ -d Bitpanda-Dashboard/data-nico ]; then set -- \"\$@\" Bitpanda-Dashboard/data-nico; fi; for f in Bitpanda-Dashboard-backups/*-data-nico.tar.gz; do if [ -f \"\$f\" ]; then set -- \"\$@\" \"\$f\"; fi; done; [ \"\$#\" -gt 0 ] && sudo -S -p '' sh -c 'rm -f /tmp/bitpanda-history-recovery-*.tar.gz; exec tar -czf - \"\$@\"' sh \"\$@\"" > "$OUT/nico-backups.tar.gz.partial"
unset NAS_SUDO_PASSWORD
mv "$OUT/nico-backups.tar.gz.partial" "$OUT/nico-backups.tar.gz"
printf '\nExport gespeichert: %s/nico-backups.tar.gz\n' "$OUT"
printf 'Du kannst jetzt im Chat Bescheid geben.\n'
read -r -p 'Enter zum Schließen … ' _
