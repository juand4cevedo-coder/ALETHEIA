#!/usr/bin/env bash
# El despliegue llama esta función con el candado tomado, después de comprobar la salud.
limpiar_imagenes() {
    local registro=$1 archivo referencia id repositorio inventario servicio etiqueta
    shift
    local -A conservar=()

    for archivo in "$@"; do
        [[ -f $archivo ]] || continue
        for servicio in API WEB; do
            referencia="$(sed -n "s/^ALETHEIA_${servicio}_IMAGEN=//p" "$archivo")"
            [[ -n $referencia ]] || return 1
            id="$(docker image inspect --format '{{.Id}}' "$referencia")" || return 1
            [[ $id =~ ^sha256:[a-f0-9]{64}$ ]] || return 1
            conservar[$id]=1
        done
    done

    ((${#conservar[@]})) || return 1
    inventario="$(docker image ls --no-trunc --filter until=168h \
        --format '{{.Repository}} {{.Tag}} {{.ID}}')" || return 1
    while read -r repositorio etiqueta id; do
        [[ $id =~ ^sha256:[a-f0-9]{64}$ ]] || continue
        if [[ $etiqueta != '<none>' || ( $repositorio != "$registro/aletheia-api" && $repositorio != "$registro/aletheia-web" ) ]]; then
            conservar[$id]=1
        fi
    done <<<"$inventario"

    while read -r repositorio etiqueta id; do
        [[ $etiqueta == '<none>' && $id =~ ^sha256:[a-f0-9]{64}$ ]] || continue
        [[ $repositorio == "$registro/aletheia-api" || $repositorio == "$registro/aletheia-web" ]] || continue
        [[ ${conservar[$id]:-} ]] && continue
        docker image rm --no-prune "$id" || return 1
        conservar[$id]=1
    done <<<"$inventario"
}
