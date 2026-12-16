#!/bin/bash
# Shared read-only inspection for the installer and its UI helper. Never use
# the mere existence of a directory as proof that Docker has been installed.
docker_link_owned()
{
    [ -L "$2" ] && [ "$(readlink "$2")" = "$1" ]
}

docker_component_names()
{
    printf '%s\n' 'docker docker-compose docker-proxy docker-init dockerd containerd containerd-shim-runc-v2 runc'
}

# Enumerate the normal directory link, or exact child links for a real
# directory. Never replace that directory, and never follow a foreign link.
docker_component_paths()
{
    local visit=$1 src=$2 dst=$3 names=$4 child count=0 expected=0 name
    if [ -L "$dst" ] || [ ! -d "$dst" ]; then
        "$visit" "$src" "$dst"
        return $?
    fi
    if [ "$visit" = docker_path_inspect ]; then
        [ -r "$dst" ] && [ -x "$dst" ] && [ -w "$dst" ] || return 1
        awk -v p="$dst" '$2 == p { mounted=1 } END { exit mounted+0 }' /proc/mounts || return 1
        ls -A "$dst" >/dev/null 2>&1 || return 1
        for child in "$dst"/* "$dst"/.[!.]* "$dst"/..?*; do
            [ -e "$child" ] || [ -L "$child" ] || continue
            name=${child##*/}
            case " $names " in *" $name "*) ;; *) return 1 ;; esac
            docker_link_owned "$src/$name" "$child" || return 1
            count=$((count+1))
        done
        for name in $names; do expected=$((expected+1)); done
        if [ "$count" = 0 ]; then
            empty_dir=yes
        elif [ "$count" != "$expected" ]; then
            return 1
        fi
    fi
    for name in $names; do
        "$visit" "$src/$name" "$dst/$name" || return 1
    done
}

docker_paths()
{
    local root=$1 visit=$2 name bins
    bins=$(docker_component_names)
    docker_component_paths "$visit" "$root" /tmp/ikpkg/docker 'bin html script' || return 1
    docker_component_paths "$visit" "$root/bin" /tmp/ikpkg/docker-bin "$bins" || return 1
    docker_component_paths "$visit" "$root/bin" /tmp/ikpkg/container-bin "$bins" || return 1
    "$visit" /tmp/ikpkg/docker-bin/docker /usr/sbin/docker || return 1
    "$visit" /tmp/ikpkg/container-bin/docker-compose /usr/sbin/docker-compose || return 1
    "$visit" /tmp/ikpkg/container-bin/docker-compose /usr/local/lib/docker/cli-plugins/docker-compose || return 1
    "$visit" /tmp/ikpkg/docker/html /usr/ikuai/www/plugins/docker || return 1
    "$visit" /tmp/ikpkg/docker/script/ikdocker.lua /usr/sbin/ikdocker || return 1
    for name in container image network server; do
        "$visit" "/tmp/ikpkg/docker/script/docker_$name.sh" "/usr/ikuai/function/docker_$name" || return 1
    done
    "$visit" ./install.sh "$root/uninstall.sh"
}

docker_path_inspect()
{
    if [ -e "$2" ] || [ -L "$2" ]; then
        docker_link_owned "$1" "$2" || return 1
        case "$2" in
            /tmp/ikpkg/docker|/tmp/ikpkg/docker/script) owner=yes ;;
            */uninstall.sh) ;;
            *) linked=yes ;;
        esac
    fi
    return 0
}

docker_engine_state()
{
    local root=$1 owner=no linked=no empty_dir=no path
    if [ -S /var/run/docker.sock ] || pidof dockerd >/dev/null 2>&1; then
        echo running
        return 0
    fi
    case "$root" in /*/docker) ;; *) echo conflict; return 0 ;; esac
    if [ -L "$root" ] || { [ -e "$root" ] && [ ! -d "$root" ]; }; then
        echo conflict
        return 0
    fi
    for path in /var/run/docker.sock /usr/bin/docker /usr/bin/dockerd /usr/sbin/dockerd /usr/local/bin/docker; do
        if [ -e "$path" ] || [ -L "$path" ]; then echo conflict; return 0; fi
    done
    if ! docker_paths "$root" docker_path_inspect; then
        echo conflict
    elif [ "$owner" = yes ]; then
        echo owned
    elif [ "$linked" = yes ]; then
        echo conflict
    elif [ "$empty_dir" = yes ]; then
        echo empty
    else
        echo free
    fi
}
