#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"

if [[ ${1:-} == --setup || ! -x .venv/bin/python || ! -f frontend/dist/index.html ]] ||
    ! .venv/bin/python -c 'import fastapi, pydantic, uvicorn' >/dev/null 2>&1; then
    echo "Préparation de MODSCOPE. L’installation initiale peut nécessiter Internet."
    bootstrap_python=${MODSCOPE_PYTHON:-python3}
    "$bootstrap_python" -c 'import sys; sys.exit(sys.version_info < (3, 11))' || {
        echo "Python 3.11 ou plus récent est requis. Consultez README.fr.md." >&2
        exit 1
    }
    if [[ ! -x .venv/bin/python ]]; then
        "$bootstrap_python" -m venv .venv
    fi
    .venv/bin/python -m pip install -r requirements.txt
    (cd frontend && npm ci && npm run build)
fi

exec .venv/bin/python -m backend.launch
