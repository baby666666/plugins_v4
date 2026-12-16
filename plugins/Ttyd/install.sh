#!/bin/bash
set -eu
base=$(cd "$(dirname "$0")" && pwd)
web=/usr/ikuai/www/plugins/Ttyd
service=/usr/ikuai/function/plugin_Ttyd
# Never edit accounts or replace system executables.
chmod 755 "$base/data/ttyd" "$base/script/Ttyd.sh" "$base/uninstall.sh"
for target in "$web" "$service"; do
    if [ -e "$target" ] && [ ! -L "$target" ]; then exit 1; fi
done
ln -sfn "$base/html" "$web"
ln -sfn "$base/script/Ttyd.sh" "$service"
