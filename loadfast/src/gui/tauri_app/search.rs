/*
 * This file is part of LoadFast.
 *
 * LoadFast is a fork of espanso, licensed under GPL-3.0.
 * This module provides the Tauri-based search UI implementation.
 */

use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

use crate::gui::{SearchItem, SearchUI};

const UI_BIN_PRIMARY: &str = "LoadFastUI";
const UI_BIN_LEGACY: &str = "desktoploadfast-ui-new";

/// Search request written to file for Tauri app to read
#[derive(Debug, Serialize)]
struct SearchRequest {
    items: Vec<SearchRequestItem>,
    hint: Option<String>,
}

#[derive(Debug, Serialize)]
struct SearchRequestItem {
    id: String,
    label: String,
    trigger: Option<String>,
    search_terms: Vec<String>,
    is_builtin: bool,
}

/// Search response read from file after Tauri app selection
#[derive(Debug, Deserialize)]
struct SearchResponse {
    selected: Option<String>,
}

pub struct TauriSearchUI {
    tauri_app_path: PathBuf,
    config_dir: PathBuf,
}

impl TauriSearchUI {
    pub fn new() -> Self {
        // Find the Tauri app binary
        let tauri_app_path = Self::find_tauri_app();

        // Get config directory for IPC files
        let config_dir = dirs::home_dir()
            .map(|h| h.join(".loadfast"))
            .unwrap_or_else(|| PathBuf::from("/tmp/.loadfast"));

        // Ensure config directory exists
        let _ = fs::create_dir_all(&config_dir);

        Self {
            tauri_app_path,
            config_dir,
        }
    }

    fn find_tauri_app() -> PathBuf {
        // Try common locations for the Tauri app
        let possible_paths = [
            // Installed macOS app bundle (unified build)
            PathBuf::from("/Applications/LoadFast.app/Contents/MacOS/LoadFastUI"),
            // Legacy installed macOS app bundle
            PathBuf::from("/Applications/LoadFast.app/Contents/MacOS/desktoploadfast-ui-new"),
            // Development build
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap_or(&PathBuf::from("."))
                .join("target/debug/LoadFastUI"),
            // Development build (legacy)
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap_or(&PathBuf::from("."))
                .join("target/debug/desktoploadfast-ui-new"),
            // Release build in same directory structure (unified)
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap_or(&PathBuf::from("."))
                .join("target/release/LoadFastUI"),
            // Release build in same directory structure
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap_or(&PathBuf::from("."))
                .join("target/release/desktoploadfast-ui-new"),
            // Linux/Windows installed location
            PathBuf::from("/usr/local/bin/loadfast-ui"),
            // Relative to current executable
            std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(|p| p.join(UI_BIN_PRIMARY)))
                .unwrap_or_default(),
            std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(|p| p.join(UI_BIN_LEGACY)))
                .unwrap_or_default(),
        ];

        for path in &possible_paths {
            if path.exists() {
                log::info!("[TauriSearchUI] Found Tauri app at: {:?}", path);
                return path.clone();
            }
        }

        // Fallback - assume unified binary is in PATH
        log::warn!(
            "[TauriSearchUI] Tauri app not found in expected locations, assuming '{}' is in PATH",
            UI_BIN_PRIMARY
        );
        PathBuf::from(UI_BIN_PRIMARY)
    }

    fn request_file_path(&self) -> PathBuf {
        self.config_dir.join("search_request.json")
    }

    fn response_file_path(&self) -> PathBuf {
        self.config_dir.join("search_response.json")
    }

    fn write_request(&self, items: &[SearchItem], hint: Option<&str>) -> Result<()> {
        let request = SearchRequest {
            items: items
                .iter()
                .map(|item| SearchRequestItem {
                    id: item.id.clone(),
                    label: item.label.clone(),
                    trigger: item.tag.clone(),
                    search_terms: item.additional_search_terms.clone(),
                    is_builtin: item.is_builtin,
                })
                .collect(),
            hint: hint.map(String::from),
        };

        let json = serde_json::to_string_pretty(&request)?;
        fs::write(self.request_file_path(), json)?;

        Ok(())
    }

    fn read_response(&self) -> Result<Option<String>> {
        let response_path = self.response_file_path();

        if !response_path.exists() {
            return Ok(None);
        }

        let content = fs::read_to_string(&response_path)?;
        let response: SearchResponse = serde_json::from_str(&content)?;

        // Clean up response file
        let _ = fs::remove_file(&response_path);

        Ok(response.selected)
    }

    fn cleanup_files(&self) {
        let _ = fs::remove_file(self.request_file_path());
        let _ = fs::remove_file(self.response_file_path());
    }

    /// Find the .app bundle from the binary path
    /// Binary is at: /path/to/App.app/Contents/MacOS/binary
    /// Returns: /path/to/App.app
    fn find_app_bundle(&self) -> Option<PathBuf> {
        let mut path = self.tauri_app_path.clone();
        // Go up 3 levels: binary -> MacOS -> Contents -> App.app
        for _ in 0..3 {
            path = path.parent()?.to_path_buf();
        }
        // Verify it's an .app bundle
        if path.extension().map(|e| e == "app").unwrap_or(false) {
            Some(path)
        } else {
            None
        }
    }
}

impl SearchUI for TauriSearchUI {
    fn show(&self, _items: &[SearchItem], _hint: Option<&str>) -> Result<Option<String>> {
        log::info!("[TauriSearchUI] Opening/focusing Tauri app");
        log::info!("[TauriSearchUI] Binary path: {:?}", self.tauri_app_path);

        // Check if the Tauri UI binary is already running.
        let is_running = [UI_BIN_PRIMARY, UI_BIN_LEGACY].iter().any(|name| {
            Command::new("pgrep")
                .arg("-x")
                .arg(name)
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false)
        });

        if is_running {
            // App is already running - activate/focus it using System Events
            // (System Events works with process names, unlike "tell application" which needs app names).
            log::info!("[TauriSearchUI] App already running, activating...");
            let activate_script = format!(
                "tell application \"System Events\"\n\
                 if exists (first process whose name is \"{primary}\") then\n\
                   set frontmost of (first process whose name is \"{primary}\") to true\n\
                 else if exists (first process whose name is \"{legacy}\") then\n\
                   set frontmost of (first process whose name is \"{legacy}\") to true\n\
                 end if\n\
                 end tell",
                primary = UI_BIN_PRIMARY,
                legacy = UI_BIN_LEGACY
            );
            match Command::new("osascript")
                .arg("-e")
                .arg(activate_script)
                .spawn()
            {
                Ok(_) => log::info!("[TauriSearchUI] Activated existing instance"),
                Err(e) => log::error!("[TauriSearchUI] Failed to activate: {}", e),
            }
        } else {
            // App not running - launch a new instance
            log::info!("[TauriSearchUI] App not running, launching...");
            match Command::new(&self.tauri_app_path).spawn() {
                Ok(_) => log::info!("[TauriSearchUI] Tauri app launched via binary"),
                Err(e) => log::error!("[TauriSearchUI] Failed to launch Tauri app: {}", e),
            }
        }

        // Return None immediately - no snippet selection
        Ok(None)
    }
}

impl Default for TauriSearchUI {
    fn default() -> Self {
        Self::new()
    }
}
