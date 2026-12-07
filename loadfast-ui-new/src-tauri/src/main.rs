// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::env;
use std::fs;
use std::path::PathBuf;
use tauri::State;

mod store;
use store::{ImportResult, Snippet};

// LoadFast is offline-only. This settings window never talks to a server:
// snippets are read from and written to <config>/match/base.yml (see store.rs),
// and categories are kept in <config>/categories.json.

// NOTE: The Tauri UI no longer spawns the daemon.
// In the inverted architecture, the native LoadFast daemon is the main app.
// When user double-clicks LoadFast.app, the daemon starts and shows the menubar icon.
// The daemon launches this Tauri UI when user clicks "Open Settings" in the menubar.

// Search mode structures for IPC with LoadFast
#[derive(Debug, Serialize, Deserialize, Clone)]
struct SearchRequestItem {
    id: String,
    label: String,
    trigger: Option<String>,
    search_terms: Vec<String>,
    is_builtin: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct SearchRequest {
    items: Vec<SearchRequestItem>,
    hint: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct SearchResponse {
    selected: Option<String>,
}

// App state for search mode
struct SearchModeState {
    is_search_mode: bool,
    request_path: Option<PathBuf>,
}

// Category as stored in <config>/categories.json
#[derive(Debug, Serialize, Deserialize, Clone)]
struct Category {
    id: String,
    name: String,
    #[serde(default)]
    icon: String,
    #[serde(default)]
    color: String,
    #[serde(default)]
    order: i32,
}

/// Find the LoadFast config folder, in the same order the daemon uses
/// (see loadfast/src/path/mod.rs), so both read the same base.yml.
fn get_config_dir() -> Option<PathBuf> {
    // Portable mode: a `.loadfast` folder next to the executable
    if let Ok(exe) = env::current_exe() {
        if let Some(parent) = exe.parent() {
            let portable = parent.join(".loadfast");
            if portable.is_dir() {
                return Some(portable);
            }
        }
    }

    if let Some(home_dir) = dirs::home_dir() {
        let home_loadfast_dir = home_dir.join(".loadfast");
        if home_loadfast_dir.is_dir() {
            return Some(home_loadfast_dir);
        }

        let home_config_loadfast_dir = home_dir.join(".config").join("loadfast");
        if home_config_loadfast_dir.is_dir() {
            return Some(home_config_loadfast_dir);
        }
    }

    // Legacy macOS location (~/Library/Preferences/loadfast)
    if cfg!(target_os = "macos") {
        if let Some(preferences_dir) = dirs::preference_dir() {
            let legacy = preferences_dir.join("loadfast");
            if legacy.is_dir() {
                return Some(legacy);
            }
        }
    }

    // Default: ~/Library/Application Support/loadfast on macOS
    dirs::config_dir().map(|d| d.join("loadfast"))
}

fn base_yml_path() -> Result<PathBuf, String> {
    get_config_dir()
        .map(|dir| dir.join("match").join("base.yml"))
        .ok_or_else(|| "Could not find the LoadFast config folder".to_string())
}

fn categories_path() -> Result<PathBuf, String> {
    get_config_dir()
        .map(|dir| dir.join("categories.json"))
        .ok_or_else(|| "Could not find the LoadFast config folder".to_string())
}

// ============ SNIPPET COMMANDS (local only) ============

#[tauri::command]
fn get_snippets() -> Result<Vec<Snippet>, String> {
    store::read_snippets(&base_yml_path()?)
}

#[tauri::command]
fn create_snippet(snippet: Snippet) -> Result<Snippet, String> {
    store::create_snippet(&base_yml_path()?, snippet)
}

#[tauri::command]
fn update_snippet(snippet: Snippet) -> Result<Snippet, String> {
    store::update_snippet(&base_yml_path()?, snippet)
}

#[tauri::command]
fn delete_snippet(id: String) -> Result<(), String> {
    store::delete_snippet(&base_yml_path()?, &id)
}

#[tauri::command]
fn reassign_snippet_category(from: String, to: String) -> Result<usize, String> {
    store::reassign_category(&base_yml_path()?, &from, &to)
}

#[tauri::command]
fn import_snippets(snippets: Vec<Snippet>) -> Result<ImportResult, String> {
    store::import_snippets(&base_yml_path()?, snippets)
}

// ============ CATEGORY COMMANDS (local only) ============

/// Ok(None) means no categories file exists yet (first launch of 1.1.0).
#[tauri::command]
fn get_categories() -> Result<Option<Vec<Category>>, String> {
    let path = categories_path()?;
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("Could not read categories: {e}"))?;
    serde_json::from_str(&content)
        .map(Some)
        .map_err(|e| format!("Could not parse categories: {e}"))
}

#[tauri::command]
fn save_categories(categories: Vec<Category>) -> Result<(), String> {
    let path = categories_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create config folder: {e}"))?;
    }
    let json = serde_json::to_string_pretty(&categories)
        .map_err(|e| format!("Could not serialize categories: {e}"))?;
    let tmp = path.with_file_name(".categories.json.tmp");
    fs::write(&tmp, json).map_err(|e| format!("Could not write categories: {e}"))?;
    fs::rename(&tmp, &path).map_err(|e| format!("Could not save categories: {e}"))
}

// ============ STORAGE INFO, FINDER AND EXPORT ============

#[derive(Debug, Serialize)]
struct StorageInfo {
    #[serde(rename = "configDir")]
    config_dir: String,
    #[serde(rename = "snippetsPath")]
    snippets_path: String,
    #[serde(rename = "snippetsFolder")]
    snippets_folder: String,
}

#[tauri::command]
fn get_storage_info() -> Result<StorageInfo, String> {
    let config_dir = get_config_dir().ok_or("Could not find the LoadFast config folder")?;
    let base = base_yml_path()?;
    let folder = base.parent().map(PathBuf::from).unwrap_or_else(|| config_dir.clone());
    Ok(StorageInfo {
        config_dir: config_dir.to_string_lossy().to_string(),
        snippets_path: base.to_string_lossy().to_string(),
        snippets_folder: folder.to_string_lossy().to_string(),
    })
}

fn reveal_in_file_manager(path: &std::path::Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let result = if path.is_file() {
        std::process::Command::new("open").arg("-R").arg(path).spawn()
    } else {
        std::process::Command::new("open").arg(path).spawn()
    };
    #[cfg(target_os = "windows")]
    let result = if path.is_file() {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", path.display()))
            .spawn()
    } else {
        std::process::Command::new("explorer").arg(path).spawn()
    };
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let result = std::process::Command::new("xdg-open")
        .arg(if path.is_file() { path.parent().unwrap_or(path) } else { path })
        .spawn();
    result.map(|_| ()).map_err(|e| format!("Could not open folder: {e}"))
}

#[tauri::command]
fn reveal_snippets_folder() -> Result<(), String> {
    let base = base_yml_path()?;
    if base.exists() {
        return reveal_in_file_manager(&base);
    }
    let folder = base.parent().ok_or("Invalid snippets path")?;
    fs::create_dir_all(folder).map_err(|e| format!("Could not create folder: {e}"))?;
    reveal_in_file_manager(folder)
}

/// Write an export file to the Downloads folder (never overwriting an existing
/// file), reveal it in Finder and return its path.
#[tauri::command]
fn export_snippets_json(contents: String, file_name: String) -> Result<String, String> {
    let safe_name: String = file_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '-' })
        .collect();
    let safe_name = if safe_name.ends_with(".json") { safe_name } else { format!("{safe_name}.json") };
    let dir = dirs::download_dir()
        .or_else(dirs::home_dir)
        .ok_or("Could not find the Downloads folder")?;
    let stem = safe_name.trim_end_matches(".json").to_string();
    let mut path = dir.join(&safe_name);
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem}-{n}.json"));
        n += 1;
    }
    fs::write(&path, contents).map_err(|e| format!("Could not write export: {e}"))?;
    let _ = reveal_in_file_manager(&path);
    Ok(path.to_string_lossy().to_string())
}

// ============ CONFIG COMMANDS ============

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
struct LoadFastConfig {
    #[serde(default)]
    search_shortcut: Option<String>,
    #[serde(default)]
    toggle_key: Option<String>,
    #[serde(default)]
    backend: Option<String>,
}

fn get_config_path() -> Option<PathBuf> {
    if let Some(config_dir) = get_config_dir() {
        return Some(config_dir.join("config").join("default.yml"));
    }
    None
}

#[tauri::command]
fn get_config() -> Result<LoadFastConfig, String> {
    if let Some(config_path) = get_config_path() {
        if config_path.exists() {
            match fs::read_to_string(&config_path) {
                Ok(content) => {
                    match serde_yaml::from_str::<LoadFastConfig>(&content) {
                        Ok(config) => return Ok(config),
                        Err(e) => {
                            println!("Failed to parse config: {}", e);
                            // Return default config instead of error
                            return Ok(LoadFastConfig::default());
                        }
                    }
                }
                Err(e) => return Err(format!("Failed to read config: {}", e)),
            }
        }
    }
    // Return default config if file doesn't exist
    Ok(LoadFastConfig::default())
}

#[tauri::command]
fn update_config(key: String, value: String) -> Result<(), String> {
    let config_path = get_config_path().ok_or("Could not find config directory")?;

    // Read existing config file content
    let content = if config_path.exists() {
        fs::read_to_string(&config_path).unwrap_or_default()
    } else {
        String::new()
    };

    // Parse as YAML value to preserve comments and structure
    let mut doc: serde_yaml::Value = serde_yaml::from_str(&content).unwrap_or(serde_yaml::Value::Mapping(serde_yaml::Mapping::new()));

    // Store for logging before move
    let value_for_log = value.clone();

    // Update the specific key
    if let serde_yaml::Value::Mapping(ref mut map) = doc {
        let yaml_key = serde_yaml::Value::String(key.clone());
        if value.is_empty() {
            map.remove(&yaml_key);
        } else {
            map.insert(yaml_key, serde_yaml::Value::String(value));
        }
    }

    // Ensure parent directory exists
    if let Some(parent) = config_path.parent() {
        let _ = fs::create_dir_all(parent);
    }

    // Write back
    let yaml_str = serde_yaml::to_string(&doc).map_err(|e| format!("Failed to serialize: {}", e))?;
    fs::write(&config_path, yaml_str).map_err(|e| format!("Failed to write config: {}", e))?;

    println!("Updated config {} = {}", key, if value_for_log.is_empty() { "(removed)" } else { &value_for_log });
    Ok(())
}

#[tauri::command]
fn restart_loadfast() -> Result<(), String> {
    println!("Restarting LoadFast daemon...");

    // Try to restart using loadfast command
    let result = std::process::Command::new("loadfast")
        .arg("restart")
        .status();

    match result {
        Ok(status) if status.success() => {
            println!("LoadFast daemon restarted successfully");
            Ok(())
        }
        _ => {
            // Try alternative: stop then start
            let _ = std::process::Command::new("loadfast").arg("stop").status();
            std::thread::sleep(std::time::Duration::from_millis(500));
            let _ = std::process::Command::new("loadfast").arg("start").status();
            Ok(())
        }
    }
}

// ============ SEARCH MODE COMMANDS ============

#[tauri::command]
fn get_is_search_mode(search_state: State<SearchModeState>) -> bool {
    search_state.is_search_mode
}

#[tauri::command]
fn get_search_request(search_state: State<SearchModeState>) -> Result<Option<SearchRequest>, String> {
    if !search_state.is_search_mode {
        return Ok(None);
    }

    if let Some(ref path) = search_state.request_path {
        match fs::read_to_string(path) {
            Ok(content) => {
                match serde_json::from_str::<SearchRequest>(&content) {
                    Ok(request) => Ok(Some(request)),
                    Err(e) => Err(format!("Failed to parse search request: {}", e)),
                }
            }
            Err(e) => Err(format!("Failed to read search request file: {}", e)),
        }
    } else {
        Ok(None)
    }
}

#[tauri::command]
fn submit_search_selection(selected_id: Option<String>, search_state: State<SearchModeState>) -> Result<(), String> {
    if !search_state.is_search_mode {
        return Err("Not in search mode".to_string());
    }

    // Write response to the response file (same directory as request, different name)
    if let Some(ref request_path) = search_state.request_path {
        let response_path = request_path
            .parent()
            .unwrap_or(&PathBuf::from("."))
            .join("search_response.json");

        let response = SearchResponse { selected: selected_id };
        let json = serde_json::to_string(&response)
            .map_err(|e| format!("Failed to serialize response: {}", e))?;

        fs::write(&response_path, json)
            .map_err(|e| format!("Failed to write response file: {}", e))?;

        println!("Search response written to {:?}", response_path);
    }

    Ok(())
}

fn main() {
    // Parse CLI arguments for search mode
    let args: Vec<String> = env::args().collect();
    let mut is_search_mode = false;
    let mut request_path: Option<PathBuf> = None;

    let mut i = 1;
    while i < args.len() {
        if args[i] == "--search" && i + 1 < args.len() {
            is_search_mode = true;
            request_path = Some(PathBuf::from(&args[i + 1]));
            println!("[LoadFast] Starting in search mode with request: {:?}", request_path);
            i += 2;
        } else {
            i += 1;
        }
    }

    // NOTE: In the inverted architecture, the daemon launches this UI.
    // We no longer spawn the daemon from here.
    if !is_search_mode {
        println!("[LoadFast UI] Running as standalone settings window");
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(SearchModeState {
            is_search_mode,
            request_path,
        })
        .invoke_handler(tauri::generate_handler![
            // Snippets (local base.yml only)
            get_snippets,
            create_snippet,
            update_snippet,
            delete_snippet,
            reassign_snippet_category,
            import_snippets,
            // Categories (local categories.json only)
            get_categories,
            save_categories,
            // Storage info, Finder and export
            get_storage_info,
            reveal_snippets_folder,
            export_snippets_json,
            // Config commands
            get_config,
            update_config,
            restart_loadfast,
            // Search mode commands
            get_is_search_mode,
            get_search_request,
            submit_search_selection
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
