#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf '%s\n' "$1" >&2
  exit 2
}

if [[ $# -ne 1 || ! "$1" =~ ^[0-9a-f]{40}$ ]]; then
  fail 'Missing or invalid full 40-character PR base SHA.'
fi

target="$1"
if ! git cat-file -e "${target}^{commit}" 2>/dev/null; then
  fail 'Cannot resolve the full PR base SHA to a commit.'
fi

if ! merge_bases="$(git merge-base --all HEAD "$target" 2>/dev/null)" || [[ -z "$merge_bases" ]]; then
  fail 'Cannot resolve exactly one unique PR merge base.'
fi

mapfile -t resolved <<< "$merge_bases"
if [[ ${#resolved[@]} -ne 1 || ! "${resolved[0]}" =~ ^[0-9a-f]{40}$ ]]; then
  fail 'Cannot resolve exactly one unique PR merge base.'
fi

printf '%s\n' "${resolved[0]}"
