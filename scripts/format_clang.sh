#!/usr/bin/env bash

set -Eeuf -o pipefail

main() {
  local dirs
  dirs=(
    loadfast
    loadfast-detect
    loadfast-ui
    loadfast-inject
    loadfast-ipc
    loadfast-config
    loadfast-match
    loadfast-clipboard
    loadfast-render
    loadfast-info
    loadfast-modulo
    loadfast-mac-utils
    loadfast-kvs
    loadfast-engine
    loadfast-package
  )
  local exts
  exts=(c h cc hh cpp)

  local find_exts=("(")
  for ext in "${exts[@]}"; do
    find_exts+=('-name' "*.${ext}" '-o')
  done
  # remove last element
  unset 'find_exts[${#find_exts[@]}-1]'
  find_exts+=(")")

  find "${dirs[@]}" "${find_exts[@]}" -exec clang-format -i --verbose {} +
}
main "$@"
