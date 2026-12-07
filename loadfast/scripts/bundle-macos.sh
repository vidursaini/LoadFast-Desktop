#!/bin/bash
# LoadFast macOS Bundle Script
# Creates a unified LoadFast.app bundle where the native daemon is the main entry point
# and the Tauri UI is bundled inside for launching from the menubar.
#
# Both executables are built as universal binaries (arm64 + x86_64).
#
# Optional environment variables:
#   LOADFAST_SIGN_IDENTITY   Developer ID identity (name or SHA-1). When set, the
#                            app is signed with the hardened runtime before the DMG
#                            is created, and the DMG is signed too.
#   LOADFAST_NOTARY_ENV_FILE File defining ASC_KEY_ID, ASC_ISSUER_ID and
#                            ASC_KEY_FILEPATH (App Store Connect API key). When set
#                            together with LOADFAST_SIGN_IDENTITY, the DMG is
#                            notarized and stapled. Values are never printed.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BUILD_DIR="$DESKTOP_DIR/target/release"
UNIVERSAL_DIR="$DESKTOP_DIR/target/universal-apple-darwin/release"
BUNDLE_DIR="$BUILD_DIR/bundle/LoadFast.app"
ENTITLEMENTS="$DESKTOP_DIR/loadfast/src/res/macos/loadfast.entitlements"
DMG_STAGING_DIR="$BUILD_DIR/bundle/dmg-staging"

echo "=== LoadFast macOS Bundle Script ==="
echo "Desktop dir: $DESKTOP_DIR"
echo "Build dir: $BUILD_DIR"
echo "Bundle dir: $BUNDLE_DIR"
echo ""

# Step 1: Build the native daemon for both architectures and merge them
echo "=== Step 1: Building native loadfast daemon (universal) ==="
cd "$DESKTOP_DIR/loadfast"
for TARGET in aarch64-apple-darwin x86_64-apple-darwin; do
    # wxWidgets is compiled once per architecture and reused across builds
    WX_WIDGETS_BUILD_OUT_DIR="$DESKTOP_DIR/target/wx-build-${TARGET%%-*}" \
        cargo build --release --features modulo --target "$TARGET"
done
mkdir -p "$BUILD_DIR"
lipo -create \
    "$DESKTOP_DIR/target/aarch64-apple-darwin/release/loadfast" \
    "$DESKTOP_DIR/target/x86_64-apple-darwin/release/loadfast" \
    -output "$BUILD_DIR/loadfast"
lipo -info "$BUILD_DIR/loadfast"
echo "Native daemon built successfully"
echo ""

# Step 2: Build the Tauri UI (universal)
echo "=== Step 2: Building Tauri UI (universal) ==="
cd "$DESKTOP_DIR/loadfast-ui-new"
pnpm install --frozen-lockfile
# Only the UI executable is needed; it is copied into the daemon's bundle below.
pnpm tauri build --target universal-apple-darwin --no-bundle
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
cp "$UNIVERSAL_DIR/desktoploadfast-ui-new" "$BUNDLE_DIR/Contents/MacOS/LoadFastUI"
lipo -info "$BUNDLE_DIR/Contents/MacOS/LoadFastUI"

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

# Step 3b: Sign with Developer ID and the hardened runtime (optional)
if [ -n "${LOADFAST_SIGN_IDENTITY:-}" ]; then
    echo "=== Step 3b: Signing app bundle ==="
    xattr -cr "$BUNDLE_DIR"
    # Inner executable first, then the bundle (which signs the main executable).
    codesign --force --options runtime --timestamp \
        --identifier com.vidur.loadfast.ui \
        --sign "$LOADFAST_SIGN_IDENTITY" "$BUNDLE_DIR/Contents/MacOS/LoadFastUI"
    codesign --force --options runtime --timestamp \
        --entitlements "$ENTITLEMENTS" \
        --sign "$LOADFAST_SIGN_IDENTITY" "$BUNDLE_DIR"
    codesign --verify --deep --strict --verbose=2 "$BUNDLE_DIR"
    echo ""

    # Notarize and staple the app itself too, so the ticket travels with the
    # app after it is copied out of the DMG (Gatekeeper then needs no network).
    if [ -n "${LOADFAST_NOTARY_ENV_FILE:-}" ]; then
        echo "=== Step 3c: Notarizing app bundle ==="
        APP_ZIP="$BUILD_DIR/bundle/LoadFast-notarize.zip"
        rm -f "$APP_ZIP"
        ditto -c -k --keepParent "$BUNDLE_DIR" "$APP_ZIP"
        (
            set +x
            eval "$(grep -E '^(export )?ASC_(KEY_ID|ISSUER_ID|KEY_FILEPATH)=' "$LOADFAST_NOTARY_ENV_FILE")"
            xcrun notarytool submit "$APP_ZIP" \
                --key "$ASC_KEY_FILEPATH" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" \
                --wait
        )
        rm -f "$APP_ZIP"
        xcrun stapler staple "$BUNDLE_DIR"
        xcrun stapler validate "$BUNDLE_DIR"
        spctl -a -vv "$BUNDLE_DIR"
        echo ""
    fi
fi

# Step 4: Create DMG (optional)
if command -v hdiutil &> /dev/null; then
    echo "=== Step 4: Creating DMG ==="
    DMG_PATH="$BUILD_DIR/LoadFast.dmg"
    # Plain DMG (app + Applications link). The old polished layout used Tauri's
    # bundle_dmg.sh, which drives Finder through AppleScript (opens windows and
    # needs Automation permission). Set LOADFAST_TAURI_DMG_SCRIPT to use it anyway.
    TAURI_DMG_SCRIPT="${LOADFAST_TAURI_DMG_SCRIPT:-}"
    DMG_BACKGROUND="$DESKTOP_DIR/loadfast-ui-new/src-tauri/dmg-background.png"
    rm -f "$DMG_PATH"

    # Create staging folder for DMG contents.
    rm -rf "$DMG_STAGING_DIR"
    mkdir -p "$DMG_STAGING_DIR"
    ditto "$BUNDLE_DIR" "$DMG_STAGING_DIR/LoadFast.app"

    if [ -x "$TAURI_DMG_SCRIPT" ] && [ -f "$DMG_BACKGROUND" ]; then
        # Use Tauri's create-dmg wrapper to get the polished Finder installer.
        # Do not pre-create an Applications symlink here; bundle_dmg.sh creates it.
        "$TAURI_DMG_SCRIPT" \
            --volname "LoadFast" \
            --background "$DMG_BACKGROUND" \
            --window-size 660 400 \
            --icon-size 128 \
            --icon "LoadFast.app" 180 170 \
            --app-drop-link 480 170 \
            "$DMG_PATH" "$DMG_STAGING_DIR"
    else
        # Fallback plain DMG if helper/background are unavailable.
        ln -s /Applications "$DMG_STAGING_DIR/Applications"
        hdiutil create -volname "LoadFast" -srcfolder "$DMG_STAGING_DIR" -ov -format UDZO -fs HFS+ "$DMG_PATH"
    fi
    echo "DMG created: $DMG_PATH"

    if [ -n "${LOADFAST_SIGN_IDENTITY:-}" ]; then
        echo "=== Step 5: Signing DMG ==="
        codesign --force --timestamp --sign "$LOADFAST_SIGN_IDENTITY" "$DMG_PATH"
        codesign --verify --verbose=2 "$DMG_PATH"

        if [ -n "${LOADFAST_NOTARY_ENV_FILE:-}" ]; then
            echo "=== Step 6: Notarizing DMG ==="
            (
                set +x
                # Read only the three variables we need from the env file.
                eval "$(grep -E '^(export )?ASC_(KEY_ID|ISSUER_ID|KEY_FILEPATH)=' "$LOADFAST_NOTARY_ENV_FILE")"
                xcrun notarytool submit "$DMG_PATH" \
                    --key "$ASC_KEY_FILEPATH" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" \
                    --wait
            )
            xcrun stapler staple "$DMG_PATH"
            xcrun stapler validate "$DMG_PATH"
            spctl -a -vv -t install "$DMG_PATH"
        fi
    fi
fi

echo ""
echo "=== Done! ==="
echo ""
echo "To install:"
echo "  1. Copy $BUNDLE_DIR to /Applications/"
echo "  2. Double-click LoadFast.app to start"
echo "  3. Grant Accessibility and Input Monitoring permissions when prompted"
echo "  4. Click the menubar icon and select 'Open Settings' to access the UI"
