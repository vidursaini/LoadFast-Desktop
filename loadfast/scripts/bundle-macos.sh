#!/bin/bash
# LoadFast macOS Bundle Script
# Creates a unified LoadFast.app bundle where the native daemon is the main entry point
# and the Tauri UI is bundled inside for launching from the menubar.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BUILD_DIR="$DESKTOP_DIR/target/release"
BUNDLE_DIR="$BUILD_DIR/bundle/LoadFast.app"

echo "=== LoadFast macOS Bundle Script ==="
echo "Desktop dir: $DESKTOP_DIR"
echo "Build dir: $BUILD_DIR"
echo "Bundle dir: $BUNDLE_DIR"
echo ""

# Step 1: Build the native daemon
echo "=== Step 1: Building native loadfast daemon ==="
cd "$DESKTOP_DIR/loadfast"
cargo build --release --features modulo
echo "Native daemon built successfully"
echo ""

# Step 2: Build the Tauri UI
echo "=== Step 2: Building Tauri UI ==="
cd "$DESKTOP_DIR/loadfast-ui-new"
pnpm install
pnpm tauri build
echo "Tauri UI built successfully"
echo ""

# Step 3: Create unified bundle structure
echo "=== Step 3: Creating unified bundle ==="
rm -rf "$BUNDLE_DIR"
mkdir -p "$BUNDLE_DIR/Contents/MacOS"
mkdir -p "$BUNDLE_DIR/Contents/Resources"

# Copy the native daemon as the main executable
echo "Copying native daemon as main executable..."
cp "$BUILD_DIR/loadfast" "$BUNDLE_DIR/Contents/MacOS/"

# Copy the Tauri UI binary
echo "Copying Tauri UI binary..."
TAURI_APP="$DESKTOP_DIR/loadfast-ui-new/src-tauri/target/release/bundle/macos/LoadFast.app"
if [ -d "$TAURI_APP" ]; then
    # Extract the binary from Tauri's bundle
    cp "$TAURI_APP/Contents/MacOS/"* "$BUNDLE_DIR/Contents/MacOS/LoadFastUI" 2>/dev/null || \
    cp "$DESKTOP_DIR/loadfast-ui-new/src-tauri/target/release/desktoploadfast-ui-new" "$BUNDLE_DIR/Contents/MacOS/LoadFastUI"
else
    # Fallback: use the release binary directly
    cp "$DESKTOP_DIR/loadfast-ui-new/src-tauri/target/release/desktoploadfast-ui-new" "$BUNDLE_DIR/Contents/MacOS/LoadFastUI"
fi

# Copy Info.plist
echo "Copying Info.plist..."
cp "$DESKTOP_DIR/loadfast/src/res/macos/Info.plist" "$BUNDLE_DIR/Contents/"

# Update version in Info.plist
VERSION=$(grep '^version' "$DESKTOP_DIR/loadfast/Cargo.toml" | head -1 | sed 's/.*"\(.*\)".*/\1/')
echo "Setting version to: $VERSION"
sed -i '' "s/VERSION/$VERSION/g" "$BUNDLE_DIR/Contents/Info.plist"

# Copy icons
echo "Copying resources..."
cp "$DESKTOP_DIR/loadfast/src/res/macos/icon.icns" "$BUNDLE_DIR/Contents/Resources/"
cp "$DESKTOP_DIR/loadfast/src/res/macos/icon.png" "$BUNDLE_DIR/Contents/Resources/" 2>/dev/null || true
cp "$DESKTOP_DIR/loadfast/src/res/macos/icondisabled.png" "$BUNDLE_DIR/Contents/Resources/" 2>/dev/null || true
cp "$DESKTOP_DIR/loadfast/src/res/macos/iconsystemdisabled.png" "$BUNDLE_DIR/Contents/Resources/" 2>/dev/null || true

# Copy accessibility images for wizard
cp "$DESKTOP_DIR/loadfast/src/res/macos/icon_explain_image.png" "$BUNDLE_DIR/Contents/Resources/" 2>/dev/null || true

echo ""
echo "=== Bundle created successfully! ==="
echo "Location: $BUNDLE_DIR"
echo ""
echo "Bundle contents:"
ls -la "$BUNDLE_DIR/Contents/MacOS/"
echo ""

# Step 4: Create DMG (optional)
if command -v hdiutil &> /dev/null; then
    echo "=== Step 4: Creating DMG ==="
    DMG_PATH="$BUILD_DIR/LoadFast.dmg"
    rm -f "$DMG_PATH"
    hdiutil create -volname "LoadFast" -srcfolder "$BUNDLE_DIR" -ov -format UDZO "$DMG_PATH"
    echo "DMG created: $DMG_PATH"
fi

echo ""
echo "=== Done! ==="
echo ""
echo "To install:"
echo "  1. Copy $BUNDLE_DIR to /Applications/"
echo "  2. Double-click LoadFast.app to start"
echo "  3. Grant Accessibility and Input Monitoring permissions when prompted"
echo "  4. Click the menubar icon and select 'Open Settings' to access the UI"
