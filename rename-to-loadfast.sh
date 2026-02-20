#!/bin/bash

# Script to rename all loadfast references to loadfast
# This handles folder names, file contents, and imports

set -e

echo "🔄 Starting Espanso → LoadFast renaming process..."

# Step 1: Rename all folders from loadfast-* to loadfast-*
echo "📁 Renaming folders..."
for dir in loadfast-*; do
    if [ -d "$dir" ]; then
        newname="${dir/loadfast/loadfast}"
        echo "  $dir → $newname"
        mv "$dir" "$newname"
    fi
done

# Rename main loadfast folder to loadfast
if [ -d "loadfast" ]; then
    echo "  loadfast → loadfast"
    mv loadfast loadfast
fi

echo "✅ Folders renamed"

# Step 2: Update all Cargo.toml files
echo "📦 Updating Cargo.toml files..."

# Function to update a single Cargo.toml
update_cargo_toml() {
    local file="$1"
    echo "  Updating $file"

    # Use sed to replace all loadfast references with loadfast
    sed -i 's/name = "loadfast/name = "loadfast/g' "$file"
    sed -i 's/loadfast-/loadfast-/g' "$file"
    sed -i 's/package = "loadfast"/package = "loadfast"/g' "$file"
    sed -i 's/authors.*Federico Terzi.*/authors = ["LoadFast Team"]/g' "$file"
    sed -i 's/homepage.*loadfast.*/homepage = "https:\/\/loadfast.store"/g' "$file"
    sed -i 's/repository.*loadfast.*/repository = "https:\/\/github.com\/vidursaini\/LoadFast-Desktop"/g' "$file"
    sed -i 's/description.*loadfast.*/description = "LoadFast - Cloud-synced text expander for Mac and Windows"/g' "$file"
}

# Update root Cargo.toml
if [ -f "Cargo.toml" ]; then
    update_cargo_toml "Cargo.toml"
fi

# Update all crate Cargo.toml files
find . -name "Cargo.toml" -type f | while read -r file; do
    update_cargo_toml "$file"
done

echo "✅ Cargo.toml files updated"

# Step 3: Update Rust source files
echo "🦀 Updating Rust source files..."

# Replace loadfast:: with loadfast:: in all .rs files
find . -name "*.rs" -type f -exec sed -i 's/loadfast::/loadfast::/g' {} +
find . -name "*.rs" -type f -exec sed -i 's/use loadfast/use loadfast/g' {} +
find . -name "*.rs" -type f -exec sed -i 's/extern crate loadfast/extern crate loadfast/g' {} +
find . -name "*.rs" -type f -exec sed -i 's/"loadfast"/"loadfast"/g' {} +

echo "✅ Rust source files updated"

# Step 4: Update configuration paths
echo "⚙️  Updating config paths..."

# Update default config paths from loadfast to loadfast
find . -name "*.rs" -type f -exec sed -i 's/\.loadfast/.loadfast/g' {} +
find . -name "*.rs" -type f -exec sed -i 's/\/loadfast\//\/loadfast\//g' {} +
find . -name "*.rs" -type f -exec sed -i 's/"loadfast"/"loadfast"/g' {} +

echo "✅ Config paths updated"

# Step 5: Update documentation
echo "📚 Updating documentation..."

if [ -f "README.md" ]; then
    sed -i 's/loadfast/LoadFast/gi' README.md
    sed -i 's/Espanso/LoadFast/g' README.md
fi

# Update other markdown files
find . -name "*.md" -type f -exec sed -i 's/loadfast/loadfast/g' {} +
find . -name "*.md" -type f -exec sed -i 's/Espanso/LoadFast/g' {} +

echo "✅ Documentation updated"

# Step 6: Update build scripts
echo "🔨 Updating build scripts..."

find . -name "build.rs" -type f -exec sed -i 's/loadfast/loadfast/g' {} +
find . -name "*.sh" -type f -exec sed -i 's/loadfast/loadfast/g' {} +

echo "✅ Build scripts updated"

# Step 7: Update version and metadata
echo "📝 Updating version and metadata..."

# Update Cargo.lock if it exists (will be regenerated anyway)
if [ -f "Cargo.lock" ]; then
    sed -i 's/"loadfast/"loadfast/g' Cargo.lock
fi

echo "✅ Version and metadata updated"

echo ""
echo "🎉 Renaming complete!"
echo ""
echo "Next steps:"
echo "1. Review changes: git diff"
echo "2. Build the project: cargo build"
echo "3. Run tests: cargo test"
echo "4. Commit changes: git add . && git commit -m 'Rename loadfast to loadfast'"
