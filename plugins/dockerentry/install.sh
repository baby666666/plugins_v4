#!/bin/bash
# Reversible navigation changes for verified 4.0.318 management pages only.
set -eu
base=$(cd -P "$(dirname "$0")" && pwd)
[ "${base##*/}" = dockerentry ] || exit 1
www=/usr/ikuai/www
js=$www/static/js
web=$www/plugins/dockerentry
part=$base/script
api=/usr/ikuai/function/plugin_dockerentry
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
    local mode=$1 want=$2 source=${3:-$www/index.html}
    sed -f "$part/$mode.sed" "$source" > "$stage/page" || return 1
    valid "$stage/page" "$want" || return 1
    if [[ "$mode" = *restore ]] && checkgz "$saved" "$want"; then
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
# Apply only to the exact plugin market version. Both representations of the
# page are verified before publishing. A mismatch leaves the page alone.
store_page() {
    local www="$www/plugins/02.pgstore" saved="${saved%/*}/pgstore.html.gz"
    local before after current
    # Keep the existing backup when moving from the previous market buttons.
    local restore_mode=""
    read -r before after < "$part/store-page" || return 1
    current=$(sha "$www/index.html")
    case "$current" in
        774f63d8a99efd9ecd876650f9c40f10c26d1e60fa9435b401d1c4b5706cf627) restore_mode=legacy-restore ;;
        e2b173a9253b536ea5bdcaab751260da841c445c08bac5aacea85ef86953d2e5) restore_mode=store-126-restore ;;
    esac
    if [ "$1" = restore ] && [ "$current" != "$after" ] && [ -z "$restore_mode" ]; then
        if grep -q 'dockerentry/index.html?from=pluginmarket' "$www/index.html" ||
            gzip -dc "$www/index.html.gz" 2>/dev/null | grep -q 'dockerentry/index.html?from=pluginmarket'; then return 1; fi
        return 0
    fi
    valid "$www/index.html" "$current" && checkgz "$www/index.html.gz" "$current" || return 1
    [ -d "${saved%/*}" ] && [ ! -L "${saved%/*}" ] && [ -O "${saved%/*}" ] || return 1
    if [ -n "$restore_mode" ]; then
        stage_page "$restore_mode" "$before" || return 1
        if [ "$1" = restore ]; then
            publish_page || return 1
            if checkgz "$saved" "$before"; then rm -f "$saved"; fi
        else
            mv "$stage/page" "$stage/legacy.html" || return 1
            stage_page store "$after" "$stage/legacy.html" && publish_page || return 1
        fi
    elif [ "$1" = restore ]; then
        stage_page store-restore "$before" && publish_page || return 1
        if checkgz "$saved" "$before"; then rm -f "$saved"; fi
    elif [ "$current" = "$before" ]; then
        stage_page store "$after" && atomic "$www/index.html.gz" "$saved" && publish_page || return 1
    elif [ "$current" != "$after" ]; then
        return 1
    fi
    return 0
}
# Match the exact import map published by 1.0.0–2 or 1.0.3–5. Both
# generations must restore to this build's unmodified management page.
legacy_restore() {
    local family baseline previous
    for family in previous legacy-103; do
        read -r baseline previous < "$part/$family-page" || return 1
        [ "$baseline" = "$original" ] || return 1
        if [ "$1" = "$previous" ]; then
            printf '%s-restore\n' "$family"
            return 0
        fi
    done
    return 1
}
ui_install() {
    local current k orig old name fresh mode=
    [ -d "$js" ] && [ -w "$js" ] || return 1
    current=$(sha "$www/index.html")
    if [ "$current" != "$original" ] && [ "$current" != "$modified" ]; then
        mode=$(legacy_restore "$current") || return 1
    fi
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
    elif [ -n "$mode" ]; then
        # Upgrade the previous helper in memory. Keep the original compressed
        # backup and publish only once all new UI files are present.
        stage_page "$mode" "$original" || return 1
        mv "$stage/page" "$stage/base.html" || return 1
        stage_page map "$modified" "$stage/base.html" || return 1
    fi
    while read -r k orig old name fresh; do
        atomic "$stage/$name" "$js/$name" || return 1
    done < "$part/modules"
    if [ "$current" != "$modified" ]; then publish_page || return 1; fi
    return 0
}
ui_remove() {
    local k orig old name fresh current list mode=
    current=$(sha "$www/index.html")
    if valid "$www/index.html" "$modified"; then
        checkgz "$www/index.html.gz" "$modified" || return 1
        mode=restore
    elif mode=$(legacy_restore "$current"); then
        valid "$www/index.html" "$current" && checkgz "$www/index.html.gz" "$current" || return 1
    elif grep -q 'ik-docker-' "$www/index.html" || gzip -dc "$www/index.html.gz" 2>/dev/null | grep -q 'ik-docker-'; then
        echo '管理页发生变化，请保留现有配置并重新核对版本。' >&2
        return 1
    fi
    store_page restore || return 1
    if [ -n "$mode" ]; then
        stage_page "$mode" "$original" || return 1
        publish_page || return 1
    fi
    for list in modules legacy-103-modules previous-modules; do
        while read -r k orig old name fresh; do
            if valid "$js/$name" "$fresh"; then rm -f "$js/$name"; fi
        done < "$part/$list"
    done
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
    if [ "$(readlink "$api" || :)" = "$part/preflight.sh" ]; then rm -f "$api"; fi
    if [ "$(readlink "$web" || :)" = "$base/html" ]; then rm -f "$web"; fi
    if [ -n "${EXT_PLUGIN_IPK_DIR:-}" ]; then
        rm -f "$EXT_PLUGIN_IPK_DIR/dockerentry.ipk" "$EXT_PLUGIN_IPK_DIR/.dockerentry-ready"
    fi
    rm -rf -- "$base"
    exit 0
fi
if [ -e "$web" ] || [ -L "$web" ]; then
    [ "$(readlink "$web" || :)" = "$base/html" ] || exit 1
fi
if [ -e "$api" ] || [ -L "$api" ]; then
    [ "$(readlink "$api" || :)" = "$part/preflight.sh" ] || exit 1
fi
[ -s "$part/requirements" ] && [ -f "$part/paths.sh" ] && [ -x "$part/preflight.sh" ] || exit 1
ln -sfn "$part/preflight.sh" "$api"
ln -sfn ./install.sh "$base/uninstall.sh"
ln -sfn "$base/html" "$web"
if ui_install; then
    store=false
    if store_page install; then store=true; fi
    printf '{"linked":true,"store":%s}\n' "$store" > "$base/html/entry-state.json"
else
    printf '%s\n' '{"linked":false}' > "$base/html/entry-state.json"
fi
