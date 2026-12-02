#!/usr/bin/env bash
set -euo pipefail

raiz="$(cd "$(dirname "$0")/../.." && pwd)"
source "$raiz/infra/prod/limpiar-imagenes.sh"
temporal="$(mktemp -d)"
trap 'rm -rf "$temporal"' EXIT
registro=ghcr.io/aletheia

id() { printf 'sha256:%064d\n' "$1"; }

docker() {
    case "$2" in
        inspect)
            case "$5" in
                actual) id 1 ;;
                anterior) id 2 ;;
                fallida) id 3 ;;
                *) return 1 ;;
            esac ;;
        ls)
            [[ $* == *until=168h* ]] || return 1
            for n in 1 2 3 4 5 6; do
                printf '%s/aletheia-api <none> %s\n' "$registro" "$(id "$n")"
            done
            printf '%s/aletheia-api vigente %s\n' "$registro" "$(id 5)"
            printf 'otra/imagen <none> %s\n' "$(id 6)" ;;
        rm)
            [[ $3 == --no-prune ]]
            printf '%s\n' "$4" >>"$temporal/retiradas" ;;
        *) return 1 ;;
    esac
}

for estado in actual anterior fallida; do
    printf 'ALETHEIA_API_IMAGEN=%s\nALETHEIA_WEB_IMAGEN=%s\n' "$estado" "$estado" >"$temporal/$estado"
done
limpiar_imagenes "$registro" "$temporal/actual" "$temporal/anterior" "$temporal/fallida"
[[ $(cat "$temporal/retiradas") == "$(id 4)" ]]

printf 'ALETHEIA_API_IMAGEN=falta\n' >"$temporal/anterior"
if limpiar_imagenes "$registro" "$temporal/actual" "$temporal/anterior"; then
    echo 'La limpieza debe detenerse si falta una referencia.' >&2
    exit 1
fi
[[ $(cat "$temporal/retiradas") == "$(id 4)" ]]
