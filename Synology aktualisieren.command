#!/bin/bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NAS_HOST="${SYNOLOGY_HOST:-192.168.0.147}"
HOME_NAS_HOST="192.168.0.147"
TAILSCALE_NAS_HOST="100.75.14.0"
NETWORK_STATE_FILE="${SYNOLOGY_NETWORK_STATE_FILE:-$HOME/.config/bitpanda-dashboard/update-network}"
NETWORK_MODE=""
NAS_USER="Nico Hofer"
REMOTE_DIR="/volume1/docker/Bitpanda-Dashboard"
BACKUP_DIR="/volume1/docker/Bitpanda-Dashboard-backups"
SSH_KEY="$HOME/.ssh/synology_bitpanda"
SSH_OPTIONS=(-o ConnectTimeout=15 -o ConnectionAttempts=1 -o ServerAliveInterval=30 -o ServerAliveCountMax=2)
# Home and Tailscale addresses belong to the same NAS. Reuse its trusted
# home-network identity instead of waiting on a hidden first-connection prompt.
if [ "$NAS_HOST" = "$HOME_NAS_HOST" ] || [ "$NAS_HOST" = "$TAILSCALE_NAS_HOST" ]; then
  SSH_OPTIONS+=(-o "HostKeyAlias=$HOME_NAS_HOST")
fi
TEMP_DIR=""
SYNOLOGY_PASSWORD=""
KEYCHAIN_SERVICE="com.bitpanda-dashboard.synology-update.$HOME_NAS_HOST"

if [ -f "$SSH_KEY" ]; then
  SSH_OPTIONS+=(-i "$SSH_KEY" -o IdentitiesOnly=yes -o AddKeysToAgent=yes -o UseKeychain=yes)
fi

finish() {
  status=$?
  trap - EXIT INT TERM
  set +e
  unset SYNOLOGY_PASSWORD
  if [ -n "$TEMP_DIR" ] && [ -d "$TEMP_DIR" ]; then
    /bin/rm -rf -- "$TEMP_DIR"
  fi
  if [ "${RETURN_TO_TERMINAL:-0}" = "1" ]; then
    printf '\nUpdater beendet. Du bist jetzt im Terminal.\n'
    exec "${SHELL:-/bin/zsh}" -i
  fi
  if [ "$status" -ne 0 ]; then
    printf '\n✗ Synology-Update abgebrochen (Fehlercode %s).\n' "$status"
    printf 'Die Fehlermeldung oben bleibt sichtbar.\n'
    if [ -t 0 ]; then
      printf '\nEnter drücken, um dieses Fenster zu schließen: '
      IFS= read -r _finish_action
    fi
    exit "$status"
  fi
  # A .command file normally leaves Terminal's "process completed" window open,
  # depending on the user's profile settings. Close only the exact Terminal
  # window that ran this updater after the shell has had time to exit.
  if [ "${TERM_PROGRAM:-}" = "Apple_Terminal" ] && [ "${KEEP_UPDATE_WINDOW:-0}" != "1" ]; then
    terminal_tty="$(tty)"
    /usr/bin/osascript - "$terminal_tty" >/dev/null 2>&1 <<'APPLESCRIPT' &
on run argv
  delay 0.6
  set targetTty to item 1 of argv
  tell application "Terminal"
    repeat with terminalWindow in windows
      repeat with terminalTab in tabs of terminalWindow
        if tty of terminalTab is targetTty then
          close terminalWindow
          return
        end if
      end repeat
    end repeat
  end tell
end run
APPLESCRIPT
  fi
  exit "$status"
}

trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

cd "$SCRIPT_DIR"

if [ ! -f "scripts/package-release.py" ] || [ ! -f "docker-compose.yml" ]; then
  printf 'Dieses Script muss im Ordner „Bitpanda-Dashboard“ liegen.\n'
  exit 1
fi

for command in python3 node npm ditto tar ssh expect; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Benötigtes Programm fehlt: %s\n' "$command"
    exit 1
  fi
done

run_with_synology_password() {
  SYNOLOGY_PASSWORD="$SYNOLOGY_PASSWORD" expect -f - -- "$@" <<'EXPECT_SCRIPT'
set timeout -1
set password $env(SYNOLOGY_PASSWORD)
set command $argv
set prompts 0
spawn {*}$command
expect {
  -re {(?i)(permission denied|authentication failed|sorry, try again|incorrect password|falsches passwort)} {
    catch {close}
    catch {wait}
    exit 77
  }
  -re {(?i)(password|passwort):[ ]*$} {
    incr prompts
    if {$prompts > 3} {
      catch {close}
      catch {wait}
      exit 77
    }
    send -- "$password\r"
    exp_continue
  }
  eof
}
set result [wait]
exit [lindex $result 3]
EXPECT_SCRIPT
}

if [ -t 1 ]; then clear; fi
printf '\n╭────────────────────────────────────────╮\n'
printf '│  Bitpanda Dashboard · Synology-Update  │\n'
printf '╰────────────────────────────────────────╯\n\n'

read_action() {
  action=""
  if [ -t 0 ]; then
    IFS= read -r -n 1 action || return 1
    printf '\n'
  else
    IFS= read -r action || return 1
  fi
}

apply_network() {
  case "$NETWORK_MODE" in
    home) NAS_HOST="$HOME_NAS_HOST"; NETWORK_LABEL='Heimnetzwerk' ;;
    away) NAS_HOST="$TAILSCALE_NAS_HOST"; NETWORK_LABEL='Unterwegs · Tailscale';;
  esac
  printf '\nNetzwerk: %s · %s\n' "$NETWORK_LABEL" "$NAS_HOST"
  printf 'DSM öffnen: https://%s:5001\n' "$NAS_HOST"
  if [ "$NETWORK_MODE" = away ]; then
    printf 'Tailscale muss auf diesem Mac eingeschaltet sein.\n'
  fi
  if ! (umask 077; mkdir -p "$(dirname "$NETWORK_STATE_FILE")" && printf '%s\n' "$NETWORK_MODE" > "$NETWORK_STATE_FILE.tmp" && mv "$NETWORK_STATE_FILE.tmp" "$NETWORK_STATE_FILE"); then
    printf 'Die Netzwerkauswahl konnte nicht für den nächsten Start gespeichert werden.\n'
  fi
}

if [ -n "${SYNOLOGY_HOST:-}" ]; then
  NETWORK_LABEL='Vorgegebene Adresse'
  printf 'Ziel über SYNOLOGY_HOST: %s\n' "$NAS_HOST"
else
  if [ -f "$NETWORK_STATE_FILE" ]; then
    IFS= read -r NETWORK_MODE < "$NETWORK_STATE_FILE" || true
  fi
  case "$NETWORK_MODE" in home|away) ;; *) NETWORK_MODE="" ;; esac
  while true; do
    if [ -n "$NETWORK_MODE" ]; then
      case "$NETWORK_MODE" in home) previous_label='Heimnetzwerk';; away) previous_label='Unterwegs · Tailscale';; esac
      printf 'Letzte Auswahl: %s\n' "$previous_label"
      printf 'R = wie zuletzt starten · W = Netzwerk wechseln · H = Heimnetz · A = außerhalb · B = beenden zum Terminal · Enter = Fenster schließen: '
    else
      printf 'Wo bist du? H = Heimnetzwerk · A = außerhalb über Tailscale · B = beenden zum Terminal · Enter = Fenster schließen: '
    fi
    read_action || exit 0
    case "$action" in
      h|H) NETWORK_MODE=home; break ;;
      a|A) NETWORK_MODE=away; break ;;
      r|R) if [ -n "$NETWORK_MODE" ]; then break; fi ;;
      w|W) if [ "$NETWORK_MODE" = home ]; then NETWORK_MODE=away; break; elif [ "$NETWORK_MODE" = away ]; then NETWORK_MODE=home; break; fi ;;
      b|B) RETURN_TO_TERMINAL=1; exit 0 ;;
      '') exit 0 ;;
    esac
    printf 'Bitte eine der angezeigten Tasten wählen.\n'
  done
  apply_network
fi

# Use the same Keychain entry for home and Tailscale access to this NAS.
# Custom hosts get a separate entry, even when the login name is identical.
if [ "$NAS_HOST" != "$HOME_NAS_HOST" ] && [ "$NAS_HOST" != "$TAILSCALE_NAS_HOST" ]; then
  KEYCHAIN_SERVICE="com.bitpanda-dashboard.synology-update.$NAS_HOST"
fi

read_synology_password() {
  printf 'Synology-Passwort (Eingabe bleibt unsichtbar): '
  IFS= read -r -s SYNOLOGY_PASSWORD || return 1
  printf '\n'
  if [ -z "$SYNOLOGY_PASSWORD" ]; then
    printf 'Es wurde kein Passwort eingegeben.\n'
    return 1
  fi
}

save_synology_password() {
  command -v security >/dev/null 2>&1 || return 1
  # Feed the command through stdin so the password never appears in process
  # arguments, shell history, project files, or updater logs.
  local escaped_password escaped_account escaped_service saved_password
  escaped_password="${SYNOLOGY_PASSWORD//\\/\\\\}"
  escaped_password="${escaped_password//\"/\\\"}"
  escaped_account="${NAS_USER//\\/\\\\}"
  escaped_account="${escaped_account//\"/\\\"}"
  escaped_service="${KEYCHAIN_SERVICE//\\/\\\\}"
  escaped_service="${escaped_service//\"/\\\"}"
  printf 'add-generic-password -U -a "%s" -s "%s" -w "%s"\n' "$escaped_account" "$escaped_service" "$escaped_password" | security -i >/dev/null 2>&1 || return 1
  saved_password="$(security find-generic-password -a "$NAS_USER" -s "$KEYCHAIN_SERVICE" -w 2>/dev/null)" || return 1
  [ "$saved_password" = "$SYNOLOGY_PASSWORD" ]
}

password_from_keychain=0
if [ "${SYNOLOGY_PASSWORD_RESET:-0}" != "1" ] && command -v security >/dev/null 2>&1; then
  if SYNOLOGY_PASSWORD="$(security find-generic-password -a "$NAS_USER" -s "$KEYCHAIN_SERVICE" -w 2>/dev/null)" && [ -n "$SYNOLOGY_PASSWORD" ]; then
    password_from_keychain=1
    printf 'Synology-Passwort aus dem macOS-Schlüsselbund geladen.\n'
  fi
fi
if [ "$password_from_keychain" = 0 ]; then read_synology_password || exit 1; fi

while true; do
  printf 'Anmeldung an der Synology prüfen …\n'
  if auth_output="$(run_with_synology_password ssh -tt "${SSH_OPTIONS[@]}" -l "$NAS_USER" "$NAS_HOST" 'sudo -k; sudo -v' 2>&1)"; then
    break
  else
    auth_status=$?
    if [ "$auth_status" != 77 ]; then
      printf 'Synology nicht erreichbar oder Anmeldung nicht möglich (Fehlercode %s).\n' "$auth_status"
      printf 'Ziel: %s · Benutzer: %s\n' "$NAS_HOST" "$NAS_USER"
      printf 'Netzwerk und SSH-Zugang prüfen. Technische Details:\n'
      printf '%s\n' "${auth_output//"$SYNOLOGY_PASSWORD"/[ausgeblendet]}"
      unset auth_output
      exit 1
    fi
    printf 'Das Synology-Passwort wurde abgelehnt. Bitte erneut eingeben.\n'
    password_from_keychain=0
    read_synology_password || exit 1
  fi
done
if [ "$password_from_keychain" = 0 ]; then
  if save_synology_password; then
    printf 'Passwort im macOS-Schlüsselbund gespeichert. Künftig wird es automatisch geladen.\n'
  else
    printf 'Schlüsselbund nicht verfügbar. Das Passwort wird nur für diesen Durchlauf verwendet.\n'
  fi
fi

perform_update() (
set -euo pipefail
TEMP_DIR=""
UPDATE_LOG="$(mktemp /tmp/bitpanda-synology-update-log.XXXXXX)"
TOTAL_STEPS=15
case "${1:-nico}" in
  nico) PERSON='Nico'; CONTAINER='bitpanda-dashboard-nico'; DATA_NAME='data-nico'; COMPOSE_ENV='.env'; COMPOSE_PROJECT='bitpanda-dashboard' ;;
  josi) PERSON='Josi'; CONTAINER='bitpanda-dashboard-josi'; DATA_NAME='data-josi'; COMPOSE_ENV='.env.josi'; COMPOSE_PROJECT='bitpanda-josi' ;;
  *) printf 'Unbekanntes Update-Ziel.\n'; exit 1 ;;
esac
CURRENT_STEP=0
CURRENT_LABEL=""
cleanup_update() {
  if [ -n "$TEMP_DIR" ] && [ -d "$TEMP_DIR" ]; then
    /bin/rm -rf -- "$TEMP_DIR"
  fi
  if [ "${KEEP_UPDATE_LOG:-0}" != "1" ]; then
    /bin/rm -f -- "$UPDATE_LOG"
  fi
}
show_update_error() {
  status=$?
  if [ "$status" -ne 0 ]; then
    KEEP_UPDATE_LOG=1
    printf '\nFehler bei Schritt %s/%s: %s\n' "$CURRENT_STEP" "$TOTAL_STEPS" "$CURRENT_LABEL"
    printf 'Vollständiges Protokoll: %s\n' "$UPDATE_LOG"
    printf '\nTechnische Details (letzte Zeilen):\n'
    tail -n 24 "$UPDATE_LOG" 2>/dev/null || true
  fi
  cleanup_update
  exit "$status"
}
trap show_update_error EXIT INT TERM

draw_progress() {
  percent=$((CURRENT_STEP * 100 / TOTAL_STEPS))
  filled=$((percent / 5))
  empty=$((20 - filled))
  filled_bar="$(printf '%*s' "$filled" '' | tr ' ' '█')"
  empty_bar="$(printf '%*s' "$empty" '' | tr ' ' '░')"
  if [ -t 1 ]; then
    printf '\r\033[2K[%s%s] %3d%%  %s%s' "$filled_bar" "$empty_bar" "$percent" "$CURRENT_LABEL" "${1:-}"
  else
    printf '[%s%s] %3d%%  %s%s\n' "$filled_bar" "$empty_bar" "$percent" "$CURRENT_LABEL" "${1:-}"
  fi
}

progress() {
  CURRENT_STEP=$((CURRENT_STEP + 1))
  CURRENT_LABEL="$1"
  draw_progress
}

run_remote() {
  # Synology sudo requires a pseudo-terminal. Expect still answers all password
  # prompts from the single password kept for this updater window.
  run_with_synology_password ssh -tt "${SSH_OPTIONS[@]}" -l "$NAS_USER" "$NAS_HOST" "$1" >>"$UPDATE_LOG" 2>&1 &
  remote_pid=$!
  started_at=$SECONDS
  frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  frame=0
  while kill -0 "$remote_pid" 2>/dev/null; do
    elapsed=$((SECONDS - started_at))
    draw_progress "  ${frames[$frame]} aktiv · ${elapsed}s"
    frame=$(((frame + 1) % ${#frames[@]}))
    sleep 0.25
  done
  wait "$remote_pid"
  draw_progress
}

run_local() {
  "$@" >>"$UPDATE_LOG" 2>&1 &
  local_pid=$!
  started_at=$SECONDS
  frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  frame=0
  while kill -0 "$local_pid" 2>/dev/null; do
    elapsed=$((SECONDS - started_at))
    draw_progress "  ${frames[$frame]} aktiv · ${elapsed}s"
    frame=$(((frame + 1) % ${#frames[@]}))
    sleep 0.25
  done
  wait "$local_pid"
  draw_progress
}

progress 'Frontend auf dem Mac bauen und Release prüfen'
run_local python3 scripts/package-release.py --synology

progress 'Temporären Arbeitsordner anlegen'
TEMP_DIR="$(mktemp -d /tmp/bitpanda-synology-update.XXXXXX)"

progress 'Release-Paket entpacken'
ditto -x -k "$SCRIPT_DIR/release/Bitpanda-Dashboard.zip" "$TEMP_DIR" >>"$UPDATE_LOG" 2>&1

progress 'Release-Paket prüfen'
if [ ! -f "$TEMP_DIR/Bitpanda-Dashboard/docker-compose.yml" ] || [ ! -f "$TEMP_DIR/Bitpanda-Dashboard/synology-frontend/index.html" ]; then
  printf 'Die Release-ZIP konnte nicht korrekt entpackt werden.\n' >>"$UPDATE_LOG"
  exit 1
fi

progress 'Upload-Archiv erstellen'
UPLOAD_ARCHIVE="$TEMP_DIR/Bitpanda-Dashboard.tar"
COPYFILE_DISABLE=1 tar --no-xattrs -C "$TEMP_DIR/Bitpanda-Dashboard" -cf "$UPLOAD_ARCHIVE" . >>"$UPDATE_LOG" 2>&1

progress 'Verbindung zur Synology prüfen'
run_remote "true"

progress 'Programmdateien übertragen'
run_with_synology_password scp -O "${SSH_OPTIONS[@]}" "$UPLOAD_ARCHIVE" \
  "$NAS_USER@$NAS_HOST:/tmp/Bitpanda-Dashboard-update.tar" >>"$UPDATE_LOG" 2>&1

progress 'Programmdateien installieren'
run_remote "mkdir -p '$REMOTE_DIR' && rm -rf '$REMOTE_DIR/synology-frontend' && tar -xf /tmp/Bitpanda-Dashboard-update.tar -C '$REMOTE_DIR' && rm -f /tmp/Bitpanda-Dashboard-update.tar"

REMOTE_PATH="PATH='/var/packages/ContainerManager/target/usr/bin:/var/packages/Docker/target/usr/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin' && export PATH && cd '$REMOTE_DIR'"

progress 'Docker und Compose prüfen'
run_remote "$REMOTE_PATH && command -v docker >/dev/null && C=\"\$(command -v docker-compose)\" && sudo \"\$C\" --env-file '$COMPOSE_ENV' -p '$COMPOSE_PROJECT' -f docker-compose.yml -f docker-compose.synology.yml config --quiet"

progress 'Administratorzugriff bestätigen'
run_remote "$REMOTE_PATH && sudo -v"

progress "Datenordner von $PERSON prüfen"
run_remote "$REMOTE_PATH && D=\"\$(command -v docker)\" && M=\"\$(sudo \"\$D\" inspect '$CONTAINER' --format '{{range .Mounts}}{{if eq .Destination \"/data\"}}{{.Source}}{{end}}{{end}}' 2>/dev/null || true)\" && { [ -z \"\$M\" ] || [ \"\$M\" = '$REMOTE_DIR/$DATA_NAME' ]; }"

BACKUP_STAMP="$(date +%Y%m%d-%H%M%S)"
progress 'Backup-Ordner vorbereiten'
run_remote "$REMOTE_PATH && sudo mkdir -p '$BACKUP_DIR'"

progress "Daten von $PERSON sichern"
# Stop only the selected writer while creating a consistent archive. The exit
# trap restores its previous running state even when tar or the SSH session fails.
run_remote "$REMOTE_PATH && D=\"\$(command -v docker)\" && if [ -d '$DATA_NAME' ]; then RUNNING=\"\$(sudo \"\$D\" inspect --format '{{.State.Running}}' '$CONTAINER')\" || exit 1; restore_container() { R=\$?; trap - 0 HUP INT TERM; if [ \"\$RUNNING\" = true ]; then sudo \"\$D\" start '$CONTAINER' >/dev/null || exit 1; fi; exit \"\$R\"; }; trap restore_container 0; trap 'exit 1' HUP INT TERM; if [ \"\$RUNNING\" = true ]; then sudo \"\$D\" stop --time 30 '$CONTAINER' >/dev/null || exit 1; fi; sudo tar -czf '$BACKUP_DIR/$BACKUP_STAMP-$DATA_NAME.tar.gz' '$DATA_NAME' || exit 1; fi"

progress "Container von $PERSON aktualisieren · Docker-Cache verwenden"
run_remote "$REMOTE_PATH && C=\"\$(command -v docker-compose)\" && sudo \"\$C\" --env-file '$COMPOSE_ENV' -p '$COMPOSE_PROJECT' -f docker-compose.yml -f docker-compose.synology.yml up -d --build --no-deps bitpanda-dashboard"

progress "Erreichbarkeit von $PERSON prüfen"
run_remote "$REMOTE_PATH && D=\"\$(command -v docker)\" && N='$CONTAINER' && I=0 && while true; do S=\"\$(sudo \"\$D\" inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' \"\$N\")\" || exit 1; case \"\$S\" in 'running healthy') break ;; *unhealthy*|exited*|dead*|restarting*) sudo \"\$D\" logs --tail 20 \"\$N\"; exit 1 ;; esac; I=\$((I + 1)); if [ \"\$I\" -ge 60 ]; then sudo \"\$D\" logs --tail 20 \"\$N\"; exit 1; fi; sleep 2; done"
CURRENT_STEP=$TOTAL_STEPS
CURRENT_LABEL='Fertig'
draw_progress '  ✓'
if [ -t 1 ]; then printf '\n'; fi
)

UPDATE_TARGET="nico"
while true; do
  printf '\n'
  set +e
  perform_update "$UPDATE_TARGET"
  update_status=$?
  set -e
  if [ "$update_status" -eq 0 ]; then
    printf '\n✓ Update für %s erfolgreich abgeschlossen\n\n' "$UPDATE_TARGET"
    if [ "$UPDATE_TARGET" = 'nico' ]; then
      printf '  Nico  · http://%s:8085\n' "$NAS_HOST"
    else
      printf '  Josi  · http://%s:8086\n' "$NAS_HOST"
    fi
  else
    KEEP_UPDATE_WINDOW=1
    printf '\n✗ Das Update wurde mit einem Fehler beendet. Die vorhandenen Datenordner wurden nicht gelöscht.\n'
  fi

  printf '\nAktuelles Netzwerk: %s · %s\n' "$NETWORK_LABEL" "$NAS_HOST"
  printf 'R = Nico erneut aktualisieren · J = Josi aktualisieren'
  if [ -n "$NETWORK_MODE" ]; then printf ' · W = Netzwerk wechseln und erneut aktualisieren'; fi
  printf ' · B = beenden zum Terminal · Enter = Fenster schließen: '
  read_action || break
  case "$action" in
    b|B) RETURN_TO_TERMINAL=1; break ;;
    r|R) UPDATE_TARGET='nico'; printf '\nUpdate für Nico wird gestartet …\n'; continue ;;
    j|J) UPDATE_TARGET='josi'; printf '\nUpdate für Josi wird gestartet …\n'; continue ;;
    w|W)
      if [ -n "$NETWORK_MODE" ]; then
        if [ "$NETWORK_MODE" = home ]; then NETWORK_MODE=away; else NETWORK_MODE=home; fi
        apply_network
        continue
      fi ;;
  esac
  break
done

exit 0
