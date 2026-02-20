#!/usr/bin/env bash

# Creates an app bundle for MacOS with ALL required binaries
#
# Usage:
#   ./scripts/create_bundle.sh                    # Universal binary (requires both arch builds)
#   ./scripts/create_bundle.sh target/release/loadfast  # Single arch binary

set -Eeuf -o pipefail

readonly TARGET_DIR=target/mac/LoadFast.app

main() {
  # Pass in the binary to bundle as "$1"; default to universal
  local loadfast_bin=${1:-universal}

  rm -rf -- "${TARGET_DIR}"

  local VERSION=$(awk -F '"' '/^version/ { print $2; exit }' loadfast/Cargo.toml)

  mkdir -p "${TARGET_DIR}"/Contents/MacOS
  mkdir -p "${TARGET_DIR}"/Contents/Resources

  sed -e "s/VERSION/${VERSION}/" loadfast/src/res/macos/Info.plist > "${TARGET_DIR}"/Contents/Info.plist

  /bin/echo "APPL????" > "${TARGET_DIR}"/Contents/PkgInfo

  # Use icon from Tauri UI if available, otherwise fall back to old location
  if [[ -f loadfast-ui-new/src-tauri/icons/icon.icns ]]; then
    cp -f loadfast-ui-new/src-tauri/icons/icon.icns "${TARGET_DIR}"/Contents/Resources/icon.icns
  else
    cp -f loadfast/src/res/macos/icon.icns "${TARGET_DIR}"/Contents/Resources/icon.icns
  fi

  # Copy main loadfast binary
  if [[ "${loadfast_bin}" != universal ]]; then
    cp "${loadfast_bin}" "${TARGET_DIR}/Contents/MacOS/loadfast"
  else
    lipo -create \
      -output "${TARGET_DIR}/Contents/MacOS/loadfast" \
      target/aarch64-apple-darwin/release/loadfast target/x86_64-apple-darwin/release/loadfast
  fi

  # Build and copy Tauri UI (desktoploadfast-ui-new)
  # Always rebuild to ensure frontend assets are fresh and embedded
  echo "Building Tauri UI..."
  (cd loadfast-ui-new && npm install && npm run tauri build)

  if [[ -f target/release/desktoploadfast-ui-new ]]; then
    cp target/release/desktoploadfast-ui-new "${TARGET_DIR}/Contents/MacOS/"
    echo "Tauri UI bundled successfully"
  else
    echo "WARNING: Tauri UI binary not found! Settings UI will not work."
  fi

  # Sign the bundle
  codesign --force --deep --sign - "${TARGET_DIR}"

  echo ""
  echo "Bundle created at: ${TARGET_DIR}"
  echo "Contents:"
  ls -la "${TARGET_DIR}/Contents/MacOS/"
}

main "$@"
