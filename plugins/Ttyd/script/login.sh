#!/bin/bash
# This process owns one private PTY. Only a successful system login may
# start the account's configured shell. No web parameters are accepted.
set -eu
export LC_ALL=C
unset SSH_AUTH_SOCK SSH_ASKPASS DROPBEAR_PASSWORD
base=$(cd -P "$(dirname "$0")/.." && pwd)
[ -t 0 ] && [ -t 1 ] && [ -t 2 ] || exit 1
local_login() {
    printf 'iKuai  |  Local console\n'
    if [ -x /bin/login ]; then
        exec /bin/login
    fi
    exec "$base/data/busybox.static" login
}
# Keep the old SSH client as an explicit alternative only if the admin
# already enabled that service. Local login never needs it.
port=''
if [ -x /usr/bin/dbclient ] && [ -f /etc/mnt/ikuai/config.db ]; then
    port=$(sqlite3 /etc/mnt/ikuai/config.db 'SELECT sshd_port FROM remote_control WHERE open_sshd=1 LIMIT 1;' 2>/dev/null) || port=''
fi
case "$port" in ''|*[!0-9]*) local_login;; esac
[ "$port" -ge 1 ] && [ "$port" -le 65535 ] || local_login
printf 'Enter: local console    2: existing SSH on this router\nChoice [Enter]: '
IFS= read -r -t 90 choice || exit 1
[ "$choice" = 2 ] || local_login
printf 'iKuai  |  local SSH on port %s\nLogin: ' "$port"
IFS= read -r -t 90 login || exit 1
case "$login" in ''|-*|*[!a-zA-Z0-9_.-]*) echo "Invalid account name."; exit 1;; esac
[ "${#login}" -le 64 ] || exit 1
exec /usr/bin/dbclient -t -l "$login" -p "$port" 127.0.0.1
