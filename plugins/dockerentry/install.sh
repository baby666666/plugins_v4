#!/bin/bash
# The only system UI change is a three-entry import map for the verified 318
# market and installer modules. Auth, official downloads and dependency checks
# are left intact. Original modules are read-only and never shadowed in place.
set -eu
base=$(cd -P "$(dirname "$0")" && pwd)
[ "${base##*/}" = dockerentry ] || exit 1
www=/usr/ikuai/www
js=$www/static/js
web=$www/plugins/dockerentry
part=$base/script
read -r original modified < "$part/page"
umask 022
stage=$(mktemp -d /tmp/dockerentry.XXXXXX) || exit 1
trap 'rm -rf -- "$stage"' EXIT
sha() { sha256sum "$1" | cut -d' ' -f1; }
valid(){
    [ -f "$1" ] && [ ! -L "$1" ] && [ "$(sha "$1")" = "$2" ]
}
checkgz(){
    [ -f "$1" ] && [ ! -L "$1" ] && gzip -dc "$1" >"$stage/test" 2>/dev/null &&
        valid "$stage/test" "$2"
}
atomic(){
    local temp
    [ ! -L "$2" ] || return 1
    temp=$(mktemp "$2.dm.XXXXXX") || return 1
    if cp "$1" "$temp" && chmod 644 "$temp" && mv -f "$temp" "$2"; then return 0; fi
    rm -f "$temp"
    return 1
}
stage_page() {
    local mode=$1 want=$2
    sed -f "$part/$mode.sed" "$www/index.html" > "$stage/page" || return 1
    valid "$stage/page" "$want" || return 1
    if [ "$mode" = restore ] && checkgz "$saved" "$want"; then
        cp "$saved" "$stage/page.gz" || return 1
    else
        gzip -c "$stage/page" > "$stage/page.gz" || return 1
    fi
    checkgz "$stage/page.gz" "$want"
}
publish_page(){
    cp "$www/index.html" "$stage/before" || return 1
    atomic "$stage/page" "$www/index.html" || return 1
    if ! atomic "$stage/page.gz" "$www/index.html.gz"; then
        atomic "$stage/before" "$www/index.html" || :
        return 1
    fi
}
saved=/tmp/ikplugin-dockerentry-318/index.html.gz
ui_install() {
    local current k orig old name fresh
    [ -d "$js" ] && [ -w "$js" ] || return 1
    current=$(sha "$www/index.html")
    [ "$current" = "$original" ] || [ "$current" = "$modified" ] || return 1
    valid "$www/index.html" "$current" && checkgz "$www/index.html.gz" "$current" || return 1
    while read -r k orig old name fresh; do
        checkgz "$js/$orig.gz" "$old" || return 1
        if [ -e "$js/$orig" ]; then valid "$js/$orig" "$old" || return 1; fi
        if [ -e "$js/$name" ]; then valid "$js/$name" "$fresh" || return 1; fi
        sed -f "$part/$k.sed" "$stage/test" > "$stage/$name" || return 1
        valid "$stage/$name" "$fresh" || return 1
    done < "$part/modules"
    if [ "$current" = "$original" ]; then
        stage_page map "$modified" || return 1
        if ! mkdir -m 700 "${saved%/*}" 2>/dev/null; then
            [ -d "${saved%/*}" ] && [ ! -L "${saved%/*}" ] && [ -O "${saved%/*}" ] || return 1
        fi
        atomic "$www/index.html.gz" "$saved" || return 1
    fi
    while read -r k orig old name fresh; do
        atomic "$stage/$name" "$js/$name" || return 1
    done < "$part/modules"
    if [ "$current" = "$original" ]; then publish_page || return 1; fi
    return 0
}
ui_remove() {
    local k orig old name fresh
    if valid "$www/index.html" "$modified"; then
        checkgz "$www/index.html.gz" "$modified" || return 1
        stage_page restore "$original" || return 1
        publish_page || return 1
    elif grep -q 'ik-docker-' "$www/index.html"; then
        echo '管理页发生变化，请保留现有配置并重新核对版本。' >&2
        return 1
    fi
    while read -r k orig old name fresh; do
        if valid "$js/$name" "$fresh"; then rm -f "$js/$name"; fi
    done < "$part/modules"
    if [ ! -L "${saved%/*}" ] && checkgz "$saved" "$original"; then
        rm -f "$saved"
        rmdir "${saved%/*}" 2>/dev/null || :
    fi
}
if [ "${0##*/}" = uninstall.sh ]; then
    . /etc/mnt/plugins/configs/config.sh
    [ -n "${EXT_PLUGIN_INSTALL_DIR:-}" ] && [ ! -L "$EXT_PLUGIN_INSTALL_DIR/dockerentry" ] &&
        [ "$base" = "$(cd -P "$EXT_PLUGIN_INSTALL_DIR/dockerentry" && pwd)" ] || exit 1
    ui_remove
    if [ "$(readlink "$web" || :)" = "$base/html" ]; then rm -f "$web"; fi
    if [ -n "${EXT_PLUGIN_IPK_DIR:-}" ]; then rm -f "$EXT_PLUGIN_IPK_DIR/dockerentry.ipk"; fi
    rm -rf -- "$base"
    exit 0
fi
if [ -e "$web" ] || [ -L "$web" ]; then
    [ "$(readlink "$web" || :)" = "$base/html" ] || exit 1
fi
ln -sfn ./install.sh "$base/uninstall.sh"
ln -sfn "$base/html" "$web"
if ui_install; then
    printf '%s\n' '{"linked":true}' > "$base/html/entry-state.json"
else
    printf '%s\n' '{"linked":false}' > "$base/html/entry-state.json"
fi
