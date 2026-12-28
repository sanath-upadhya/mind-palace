#!/usr/bin/env bash
set -euo pipefail

MINDPALACE_URL="${MINDPALACE_URL:-http://localhost:8080}"
MINDPALACE_OWNER_TOKEN="${MINDPALACE_OWNER_TOKEN:-}"
OLLAMA_BASE_URL="${OLLAMA_BASE_URL:-http://localhost:11434}"
OLLAMA_EMBED_MODEL="${OLLAMA_EMBED_MODEL:-nomic-embed-text}"
OLLAMA_CHAT_MODEL="${OLLAMA_CHAT_MODEL:-qwen2.5:7b}"

NEURON_ID=""
LIMIT=""
SKIP_OLLAMA_CHECK="false"

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Batch-enriches PENDING Mind Palace neurons (or re-enriches a single neuron)
against a running Mind Palace backend configured with AI_PROVIDER=ollama.

Options:
  --neuron <id>         Re-enrich a single neuron (POST /api/enrichment/<id>)
  --limit <n>           Max PENDING neurons to process in one batch run
  --skip-ollama-check   Skip local preflight check against OLLAMA_BASE_URL
  -h, --help            Show this help message

Environment variables:
  MINDPALACE_URL          Mind Palace backend URL (default: http://localhost:8080)
  MINDPALACE_OWNER_TOKEN  Owner token sent as Authorization: Bearer <token> when set
  OLLAMA_BASE_URL         Local Ollama server URL (default: http://localhost:11434)
  OLLAMA_EMBED_MODEL      Expected embedding model (default: nomic-embed-text)
  OLLAMA_CHAT_MODEL       Expected chat threader model (default: qwen2.5:7b)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --neuron)
      NEURON_ID="${2:-}"
      if [[ -z "$NEURON_ID" ]]; then
        echo "Error: --neuron requires a neuron ID." >&2
        exit 1
      fi
      shift 2
      ;;
    --limit)
      LIMIT="${2:-}"
      if [[ -z "$LIMIT" ]]; then
        echo "Error: --limit requires a positive integer." >&2
        exit 1
      fi
      shift 2
      ;;
    --skip-ollama-check)
      SKIP_OLLAMA_CHECK="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

MINDPALACE_URL="${MINDPALACE_URL%/}"
OLLAMA_BASE_URL="${OLLAMA_BASE_URL%/}"

if [[ "$SKIP_OLLAMA_CHECK" != "true" ]]; then
  echo "Checking Ollama at ${OLLAMA_BASE_URL}..."
  if ! tags_json="$(curl -fsS --max-time 5 "${OLLAMA_BASE_URL}/api/tags")"; then
    echo "Error: Could not reach Ollama at ${OLLAMA_BASE_URL}." >&2
    echo "Start Ollama on your Mac ('ollama serve') and ensure models are pulled:" >&2
    echo "  ollama pull ${OLLAMA_EMBED_MODEL}" >&2
    echo "  ollama pull ${OLLAMA_CHAT_MODEL}" >&2
    exit 1
  fi
  if ! grep -q "${OLLAMA_EMBED_MODEL%%:*}" <<<"$tags_json"; then
    echo "Warning: '${OLLAMA_EMBED_MODEL}' not listed in Ollama tags. Run: ollama pull ${OLLAMA_EMBED_MODEL}" >&2
  fi
  if ! grep -q "${OLLAMA_CHAT_MODEL%%:*}" <<<"$tags_json"; then
    echo "Warning: '${OLLAMA_CHAT_MODEL}' not listed in Ollama tags. Run: ollama pull ${OLLAMA_CHAT_MODEL}" >&2
  fi
fi

tmp_body="$(umask 077 && mktemp)"
tmp_auth=""
cleanup() {
  rm -f "$tmp_body"
  if [[ -n "$tmp_auth" ]]; then
    rm -f "$tmp_auth"
  fi
}
trap cleanup EXIT

auth_args=()
if [[ -n "$MINDPALACE_OWNER_TOKEN" ]]; then
  tmp_auth="$(umask 077 && mktemp)"
  printf 'Authorization: Bearer %s\n' "$MINDPALACE_OWNER_TOKEN" >"$tmp_auth"
  auth_args=(-H "@${tmp_auth}")
fi

echo "Checking Mind Palace backend at ${MINDPALACE_URL}/api/health..."
if ! curl -fsS --max-time 5 "${auth_args[@]}" "${MINDPALACE_URL}/api/health" >/dev/null; then
  echo "Error: Mind Palace backend is unreachable at ${MINDPALACE_URL}." >&2
  exit 1
fi

if [[ -n "$NEURON_ID" ]]; then
  TARGET_ENDPOINT="${MINDPALACE_URL}/api/enrichment/${NEURON_ID}"
  echo "Triggering single-neuron enrichment: POST ${TARGET_ENDPOINT}"
else
  TARGET_ENDPOINT="${MINDPALACE_URL}/api/enrichment/run"
  if [[ -n "$LIMIT" ]]; then
    TARGET_ENDPOINT="${TARGET_ENDPOINT}?limit=${LIMIT}"
  fi
  echo "Triggering batch PENDING enrichment: POST ${TARGET_ENDPOINT}"
fi

http_code="$(curl -sS -o "$tmp_body" -w "%{http_code}" -X POST \
  -H "Accept: application/json" \
  "${auth_args[@]}" \
  "${TARGET_ENDPOINT}")"

if [[ "$http_code" -lt 200 || "$http_code" -ge 300 ]]; then
  echo "Enrichment request failed with HTTP ${http_code}:" >&2
  cat "$tmp_body" >&2
  echo >&2
  if [[ "$http_code" == "401" ]]; then
    echo "Hint: Owner authentication is enabled on ${MINDPALACE_URL}. Export MINDPALACE_OWNER_TOKEN before running $(basename "$0")." >&2
  fi
  exit 1
fi

if command -v jq >/dev/null 2>&1; then
  jq . "$tmp_body"
elif command -v python3 >/dev/null 2>&1; then
  python3 -m json.tool "$tmp_body"
else
  cat "$tmp_body"
  echo
fi
