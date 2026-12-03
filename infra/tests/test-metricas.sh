#!/usr/bin/env bash
set -euo pipefail

raiz="$(cd "$(dirname "$0")/../.." && pwd)"
temporal="$(mktemp -d)"
trap 'rm -rf "$temporal"' EXIT

cat >"$temporal/docker" <<'EOF'
#!/usr/bin/env bash
if [[ $1 == ps ]]; then
    [[ $* == *service=api* ]] && echo api
    exit 0
fi
if [[ $1 == logs && ${*: -1} == api ]]; then
    for valor in $MUESTRA; do
        printf '{"message": "Petición atendida", "status": 200, "duration_ms": %s}\n' "$valor"
    done
fi
EOF
cat >"$temporal/aws" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$@" >"$RESULTADO_METRICAS"
EOF
cat >"$temporal/curl" <<'EOF'
#!/usr/bin/env bash
printf '200 0.1'
EOF
chmod +x "$temporal/docker" "$temporal/aws" "$temporal/curl"
export PATH="$temporal:$PATH" RESULTADO_METRICAS="$temporal/resultado"

comprobar() {
    local muestra=$1 esperado=$2
    MUESTRA="$muestra" bash "$raiz/infra/prod/metricas.sh"
    grep -Fxq "MetricName=LatenciaP95,Value=$esperado,Unit=Milliseconds" "$RESULTADO_METRICAS"
}

comprobar "10 100" 100
comprobar "10" 10
comprobar "$(seq -s ' ' 1 20)" 19
comprobar "$(seq -s ' ' 1 21)" 20
MUESTRA="" bash "$raiz/infra/prod/metricas.sh"
if grep -q 'MetricName=LatenciaP95,' "$RESULTADO_METRICAS"; then
    echo 'Se publicó una latencia sin peticiones.' >&2
    exit 1
fi
echo 'Percentil 95: muestras de 1, 2, 20 y 21 peticiones correctas.'
