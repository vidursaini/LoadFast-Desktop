# macOS

After installing the prerequisites, you are ready to build LoadFast on macOS.

LoadFast supports two targets on macOS: plain executable and App Bundle. For most
cases, the App Bundle format is preferrable.

#### App Bundle

You can build the App Bundle by running:

```console
cargo build --no-default-features --features modulo,native-tls --release
bash ./scripts/create_bundle.sh
```

This will create the `LoadFast.app` bundle in the `target/mac` directory as a
universal binary that will run well on both Intel and Apple Silicon machines.

#### Shipping DMG (daemon + UI, recommended)

For production distribution, use the unified desktop bundling script from the
repository root:

```console
bash ./loadfast/scripts/bundle-macos.sh
```

This builds and packages:

- Native daemon (`loadfast`)
- Desktop UI (`LoadFastUI`)
- Final installer DMG at `target/release/LoadFast.dmg`

#### Packaging Notes (Lessons Learned)

- Use `target/release/LoadFast.dmg` as the canonical installer upload artifact.
- Do not upload temporary/alternative DMGs from `target/release/bundle/dmg/` or
  `target/release/LoadFast-*.dmg` unless explicitly needed for debugging.
- If Finder appears to show stale installer contents, unmount old images first:

```console
for v in /Volumes/LoadFast*; do hdiutil detach "$v" >/dev/null 2>&1 || true; done
```

- Verify the app bundle inside the built installer contains both executables:

```console
hdiutil attach target/release/LoadFast.dmg
ls -la /Volumes/LoadFast/LoadFast.app/Contents/MacOS/
hdiutil detach /Volumes/LoadFast
```

Expected binaries in `Contents/MacOS/`:

- `loadfast` (daemon entry point)
- `LoadFastUI` (desktop UI)
- If `.background` / `.VolumeIcon.icns` appear in Finder, check hidden-files
  visibility (`Cmd + Shift + .`) before assuming the DMG layout is broken.
