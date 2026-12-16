#!/bin/bash
# The local SSH server is the only authority that may grant a shell.
# Nothing in this plugin creates an account or turns on remote maintenance.
set -eu
export LC_ALL=C
unset SSH_AUTH_SOCK SSH_ASKPASS DROPBEAR_PASSWORD
port=$(sqlite3 /etc/mnt/ikuai/config.db 'SELECT sshd_port FROM remote_control WHERE open_sshd=1 LIMIT 1;')
case "$port" in ''|*[!0-9]*) echo "SSH is disabled in iKuai."; exit 1;; esac
[ "$port" -ge 1 ] && [ "$port" -le 65535 ] || exit 1
printf 'iKuai  |  local SSH on port %s\r\n' "$port"
printf 'Login: '
IFS= read -r -t 90 login || exit 1
case "$login" in ''|-*|*[!a-zA-Z0-9_.-]*) echo "Invalid account name."; exit 1;; esac
[ "${#login}" -le 64 ] || exit 1
exec /usr/bin/dbclient -t -l "$login" -p "$port" 127.0.0.1

