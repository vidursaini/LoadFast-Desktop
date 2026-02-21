// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::State;
use std::path::PathBuf;
use std::fs;
use std::env;

mod token_storage;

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

// Define Snippet struct for Frontend (JSON)
#[derive(Debug, Serialize, Deserialize, Clone)]
struct Snippet {
    #[serde(default)]
    id: String,
    trigger: String,
    #[serde(default)]
    label: String,
    // No rename here, frontend expects "content"
    content: String,
    #[serde(default)]
    category: String,
    #[serde(rename = "type", default = "default_type")]
    snippet_type: String,
    #[serde(rename = "isFavorite", default)]
    is_favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    vars: Option<Vec<serde_json::Value>>,
}

// Define Snippet struct for YAML (File I/O)
// LoadFast uses different fields for different content types:
// - `replace` for plain text (typed literally)
// - `html` for HTML content (converted to plain text via html2text)
#[derive(Debug, Serialize, Deserialize, Clone)]
struct YamlSnippet {
    #[serde(default)]
    id: String,
    trigger: String,
    #[serde(default)]
    label: String,
    // Plain text content - typed literally by LoadFast
    #[serde(default, skip_serializing_if = "Option::is_none")]
    replace: Option<String>,
    // HTML content - converted to plain text by LoadFast's html2text before typing
    #[serde(default, skip_serializing_if = "Option::is_none")]
    html: Option<String>,
    #[serde(default)]
    category: String,
    #[serde(rename = "type", default = "default_type")]
    snippet_type: String,
    #[serde(rename = "isFavorite", default)]
    is_favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    vars: Option<Vec<serde_json::Value>>,
}

impl From<YamlSnippet> for Snippet {
    fn from(y: YamlSnippet) -> Self {
        // Read content from either `html` or `replace` field (html takes precedence)
        let content = y.html.or(y.replace).unwrap_or_default();
        Snippet {
            id: y.id,
            trigger: y.trigger,
            label: y.label,
            content,
            category: y.category,
            snippet_type: y.snippet_type,
            is_favorite: y.is_favorite,
            vars: y.vars,
        }
    }
}

impl From<Snippet> for YamlSnippet {
    fn from(s: Snippet) -> Self {
        // Route content to the correct field based on whether it contains HTML
        let (replace, html) = if is_html_content(&s.content) {
            (None, Some(s.content))
        } else {
            (Some(s.content), None)
        };

        YamlSnippet {
            id: s.id,
            trigger: s.trigger,
            label: s.label,
            replace,
            html,
            category: s.category,
            snippet_type: s.snippet_type,
            is_favorite: s.is_favorite,
            vars: s.vars,
        }
    }
}

fn default_type() -> String {
    "text".to_string()
}

/// Detect if content contains HTML tags that should be processed by LoadFast's HTML handler
fn is_html_content(content: &str) -> bool {
    if !content.contains('<') || !content.contains('>') {
        return false;
    }

    let html_tags = [
        "<p>", "<p ", "</p>",
        "<div>", "<div ", "</div>",
        "<span>", "<span ", "</span>",
        "<br>", "<br/>", "<br />",
        "<b>", "</b>",
        "<i>", "</i>",
        "<strong>", "</strong>",
        "<em>", "</em>",
        "<a ", "</a>",
        "<ul>", "</ul>",
        "<ol>", "</ol>",
        "<li>", "</li>",
        "<h1>", "<h1 ", "</h1>",
        "<h2>", "<h2 ", "</h2>",
        "<h3>", "<h3 ", "</h3>",
        "<h4>", "<h4 ", "</h4>",
        "<table>", "</table>",
        "<tr>", "</tr>",
        "<td>", "</td>",
        "<th>", "</th>",
    ];

    let content_lower = content.to_lowercase();
    html_tags.iter().any(|tag| content_lower.contains(tag))
}

#[derive(Debug, Serialize, Deserialize)]
struct MatchConfig {
    matches: Vec<YamlSnippet>,
}

// Category struct for API response
#[derive(Debug, Serialize, Deserialize, Clone)]
struct Category {
    #[serde(rename(deserialize = "_id"), alias = "id")]
    id: String,
    name: String,
    #[serde(default)]
    icon: String,
    #[serde(default)]
    color: String,
    #[serde(default)]
    order: i32,
}

// Wrapper for API response that returns { categories: [...] }
#[derive(Debug, Deserialize)]
struct CategoriesResponse {
    categories: Vec<Category>,
}

// Wrapper for single category API response { category: {...} }
#[derive(Debug, Deserialize)]
struct SingleCategoryResponse {
    category: Category,
}

// Response for delete category operation
#[derive(Debug, Serialize, Deserialize)]
struct DeleteCategoryResponse {
    #[serde(rename = "movedSnippets", default)]
    moved_snippets: i32,
    #[serde(default)]
    message: String,
}

// Category order for reordering
#[derive(Debug, Serialize, Deserialize, Clone)]
struct CategoryOrder {
    id: String,
    order: i32,
}

// API format for MongoDB (matches Chrome Extension format)
#[derive(Debug, Serialize, Deserialize, Clone)]
struct ApiSnippet {
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    trigger: String,
    #[serde(default)]
    label: String,
    content: String,
    #[serde(default)]
    category: String,
    #[serde(rename = "type", default = "default_type")]
    snippet_type: String,
    #[serde(rename = "isFavorite", default)]
    is_favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    vars: Option<Vec<serde_json::Value>>,
}

// App state to hold snippets (mock database for now)
struct AppState {
    snippets: Mutex<Vec<Snippet>>,
}

fn get_config_dir() -> Option<PathBuf> {
    if let Some(home_dir) = dirs::home_dir() {
        let config_loadfast_dir = home_dir.join(".loadfast");
        if config_loadfast_dir.is_dir() {
            return Some(config_loadfast_dir);
        }
        
        let home_config_loadfast_dir = home_dir.join(".config").join("loadfast");
        if home_config_loadfast_dir.is_dir() {
            return Some(home_config_loadfast_dir);
        }

        #[cfg(target_os = "macos")]
        {
            if let Some(library_dir) = home_dir.join("Library").join("Application Support").join("loadfast").into() {
                 if library_dir.is_dir() {
                    return Some(library_dir);
                }
            }
            
            // Legacy macOS location
            if let Some(preferences_dir) = dirs::preference_dir() {
                let loadfast_dir = preferences_dir.join("loadfast");
                if loadfast_dir.is_dir() {
                    return Some(loadfast_dir);
                }
            }
        }
    }
    
    // Fallback to default config dir
    dirs::config_dir().map(|d| d.join("loadfast"))
}

fn read_snippets_from_file(path: PathBuf) -> Vec<Snippet> {
    match fs::read_to_string(&path) {
        Ok(content) => {
            match serde_yaml::from_str::<MatchConfig>(&content) {
                Ok(config) => {
                    config.matches.into_iter().map(|mut s| {
                        if s.id.is_empty() {
                            s.id = uuid::Uuid::new_v4().to_string();
                        }
                        if s.label.is_empty() {
                            s.label = s.trigger.clone();
                        }
                        if s.category.is_empty() {
                            s.category = "General".to_string();
                        }
                        s.into()
                    }).collect()
                },
                Err(e) => {
                    eprintln!("Failed to parse YAML from {:?}: {}", path, e);
                    vec![]
                }
            }
        },
        Err(e) => {
            eprintln!("Failed to read file {:?}: {}", path, e);
            vec![]
        }
    }
}

fn write_snippets_to_file(path: PathBuf, snippets: Vec<Snippet>) {
    // DEBUG: Log snippets being written
    for s in &snippets {
        println!("[DEBUG] Writing snippet {} - vars: {:?}", s.trigger, s.vars);
    }

    let yaml_snippets: Vec<YamlSnippet> = snippets.into_iter().map(|s| s.into()).collect();

    // DEBUG: Log YAML snippets after conversion
    for y in &yaml_snippets {
        println!("[DEBUG] YamlSnippet {} - vars: {:?}", y.trigger, y.vars);
    }

    let config = MatchConfig { matches: yaml_snippets };
    if let Ok(content) = serde_yaml::to_string(&config) {
        // DEBUG: Log first 1000 chars of YAML
        let preview_len = content.len().min(1000);
        println!("[DEBUG] YAML output (first {} chars):\n{}", preview_len, &content[..preview_len]);

        if let Err(e) = fs::write(&path, &content) {
            eprintln!("Failed to write snippets: {}", e);
        } else {
            println!("[DEBUG] Successfully wrote to {:?}", path);
        }
    } else {
        eprintln!("[DEBUG] Failed to serialize to YAML");
    }
}

#[tauri::command]
fn get_snippets(state: State<AppState>) -> Vec<Snippet> {
    // In a real implementation, we might cache this or read fresh every time
    // For now, let's try to read from the real config file if it exists
    if let Some(config_dir) = get_config_dir() {
        let base_match_path = config_dir.join("match").join("base.yml");
        if base_match_path.exists() {
            println!("Reading snippets from {:?}", base_match_path);
            let snippets = read_snippets_from_file(base_match_path);
            // Update state cache
            let mut state_snippets = state.snippets.lock().unwrap();
            *state_snippets = snippets.clone();
            return snippets;
        }
    }
    
    // Fallback to in-memory state if file not found
    let snippets = state.snippets.lock().unwrap();
    snippets.clone()
}

#[tauri::command]
fn create_snippet(state: State<AppState>, snippet: Snippet) -> Snippet {
    // DEBUG: Log incoming vars
    println!("[DEBUG] create_snippet received - trigger: {}, vars: {:?}", snippet.trigger, snippet.vars);

    let mut snippets = state.snippets.lock().unwrap();
    let mut new_snippet = snippet.clone();
    if new_snippet.id.is_empty() {
        new_snippet.id = uuid::Uuid::new_v4().to_string();
    }
    snippets.push(new_snippet.clone());
    
    // Write back to YAML file
    if let Some(config_dir) = get_config_dir() {
        let base_match_path = config_dir.join("match").join("base.yml");
        // Ensure directory exists
        if let Some(parent) = base_match_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        write_snippets_to_file(base_match_path, snippets.clone());
    }
    
    new_snippet
}

#[tauri::command]
fn update_snippet(state: State<AppState>, snippet: Snippet) -> Snippet {
    let mut snippets = state.snippets.lock().unwrap();
    if let Some(index) = snippets.iter().position(|s| s.id == snippet.id) {
        snippets[index] = snippet.clone();
    }
    
    // Write back to YAML file
    if let Some(config_dir) = get_config_dir() {
        let base_match_path = config_dir.join("match").join("base.yml");
        write_snippets_to_file(base_match_path, snippets.clone());
    }
    
    snippet
}

#[tauri::command]
fn delete_snippet(state: State<AppState>, id: String) {
    let mut snippets = state.snippets.lock().unwrap();
    snippets.retain(|s| s.id != id);
    
    // Write back to YAML file
    if let Some(config_dir) = get_config_dir() {
        let base_match_path = config_dir.join("match").join("base.yml");
        write_snippets_to_file(base_match_path, snippets.clone());
    }
}

#[tauri::command]
fn get_auth_token() -> Option<String> {
    match token_storage::retrieve_token() {
        Ok(token) => Some(token),
        Err(_) => None,
    }
}

#[tauri::command]
fn set_auth_token(token: String) {
    if token.is_empty() {
        let _ = token_storage::delete_token();
    } else {
        let _ = token_storage::store_token(&token);
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct TokenVerifyResponse {
    #[serde(rename = "userId")]
    user_id: Option<String>,
    email: Option<String>,
    #[serde(rename = "hasAccess")]
    has_access: bool,
    #[serde(rename = "planType")]
    plan_type: Option<String>,
    #[serde(rename = "isSubscribed")]
    is_subscribed: Option<bool>,
    #[serde(rename = "subscriptionStatus")]
    subscription_status: Option<String>,
    #[serde(rename = "subscriptionPeriodEnd")]
    subscription_period_end: Option<String>,
    #[serde(rename = "isTrialing")]
    is_trialing: Option<bool>,
    #[serde(rename = "trialEndsAt")]
    trial_ends_at: Option<String>,
    #[serde(rename = "billingStartsAt")]
    billing_starts_at: Option<String>,
    #[serde(rename = "entitlementReason")]
    entitlement_reason: Option<String>,
}

#[tauri::command]
async fn verify_token(token: String) -> Result<TokenVerifyResponse, String> {
    let client = reqwest::Client::new();
    let response = client
        .get("https://loadfast.store/api/token")
        .header("x-api-token", token.clone())
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP error: {}", response.status()));
    }

    let data: TokenVerifyResponse = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse response: {}", e))?;

    // Store token for any valid authenticated user, even when entitlement is inactive.
    if data.user_id.is_some() {
        let _ = token_storage::store_token(&token);
    }

    Ok(data)
}

#[tauri::command]
async fn open_url(url: String) {
    if let Err(e) = open::that(url) {
        eprintln!("Failed to open URL: {}", e);
    }
}

#[tauri::command]
fn sync_snippets() {
    println!("Triggering sync...");
    // Execute `loadfast sync now`
    // We assume `loadfast` is in the PATH. If not, we might need to find it.
    // Since we are in dev, we might need to point to the debug binary if not installed.
    // But for now let's try the command.

    let status = std::process::Command::new("loadfast")
        .arg("sync")
        .arg("now")
        .status();

    match status {
        Ok(exit_status) => {
            if exit_status.success() {
                println!("Sync triggered successfully");
            } else {
                eprintln!("Sync command failed with status: {}", exit_status);
            }
        }
        Err(e) => {
            eprintln!("Failed to execute sync command: {}", e);
            // Fallback: try to find it in the target directory if running from dev
             let target_path = PathBuf::from("../target/debug/loadfast");
             if target_path.exists() {
                 let _ = std::process::Command::new(target_path)
                    .arg("sync")
                    .arg("now")
                    .status();
             }
        }
    }
}

// ============ NEW API SYNC COMMANDS ============

const API_BASE_URL: &str = "https://loadfast.store";

#[tauri::command]
async fn fetch_snippets_from_server(
    state: State<'_, AppState>,
    token: String
) -> Result<Vec<Snippet>, String> {
    println!("Fetching snippets from server...");
    let client = reqwest::Client::new();
    let response = client
        .get(format!("{}/api/snippets", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP error: {}", response.status()));
    }

    let api_snippets: Vec<ApiSnippet> = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Fetched {} snippets from server", api_snippets.len());

    // Convert to local Snippet format (preserving vars from server)
    let snippets: Vec<Snippet> = api_snippets.into_iter().map(|s| Snippet {
        id: s.id.unwrap_or_default(),
        trigger: s.trigger,
        label: s.label,
        content: s.content,
        category: s.category,
        snippet_type: s.snippet_type,
        is_favorite: s.is_favorite,
        vars: s.vars,
    }).collect();

    // Update AppState with fetched snippets
    {
        let mut state_snippets = state.snippets.lock().unwrap();
        *state_snippets = snippets.clone();
    }

    // Write to YAML file for LoadFast text expansion
    if let Some(config_dir) = get_config_dir() {
        let base_match_path = config_dir.join("match").join("base.yml");
        if let Some(parent) = base_match_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        write_snippets_to_file(base_match_path.clone(), snippets.clone());
        println!("Wrote {} snippets to {:?} for LoadFast", snippets.len(), base_match_path);
    }

    Ok(snippets)
}

#[tauri::command]
async fn create_snippet_on_server(snippet: Snippet, token: String) -> Result<Snippet, String> {
    println!("Creating snippet on server: {}", snippet.trigger);
    let api_snippet = ApiSnippet {
        id: None,  // Let server generate _id
        trigger: snippet.trigger.clone(),
        label: snippet.label.clone(),
        content: snippet.content.clone(),
        category: snippet.category.clone(),
        snippet_type: snippet.snippet_type.clone(),
        is_favorite: snippet.is_favorite,
        vars: snippet.vars.clone(),
    };

    let client = reqwest::Client::new();
    let response = client
        .post(format!("{}/api/snippets", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&api_snippet)
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    let created: ApiSnippet = response.json().await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Created snippet on server with id: {:?}", created.id);

    Ok(Snippet {
        id: created.id.unwrap_or(snippet.id),
        trigger: created.trigger,
        label: created.label,
        content: created.content,
        category: created.category,
        snippet_type: created.snippet_type,
        is_favorite: created.is_favorite,
        vars: created.vars.or(snippet.vars),
    })
}

#[tauri::command]
async fn update_snippet_on_server(snippet: Snippet, token: String) -> Result<Snippet, String> {
    println!("Updating snippet on server: {}", snippet.id);

    // Build the JSON payload, including vars if present
    let mut api_snippet = serde_json::json!({
        "_id": snippet.id,
        "trigger": snippet.trigger,
        "label": snippet.label,
        "content": snippet.content,
        "category": snippet.category,
        "type": snippet.snippet_type,
        "isFavorite": snippet.is_favorite,
    });

    // Add vars field if present
    if let Some(ref vars) = snippet.vars {
        if let serde_json::Value::Object(ref mut map) = api_snippet {
            map.insert("vars".to_string(), serde_json::to_value(vars).unwrap_or_default());
        }
    }

    let client = reqwest::Client::new();
    let response = client
        .put(format!("{}/api/snippets", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&api_snippet)
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    println!("Updated snippet on server: {}", snippet.id);
    Ok(snippet)
}

#[tauri::command]
async fn delete_snippet_on_server(id: String, token: String) -> Result<(), String> {
    println!("Deleting snippet from server: {}", id);
    let client = reqwest::Client::new();
    let response = client
        .delete(format!("{}/api/snippets", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&serde_json::json!({ "id": id }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    println!("Deleted snippet from server: {}", id);
    Ok(())
}

#[tauri::command]
async fn fetch_categories_from_server(token: String) -> Result<Vec<Category>, String> {
    println!("Fetching categories from server...");
    let client = reqwest::Client::new();
    let response = client
        .get(format!("{}/api/categories", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP error: {}", response.status()));
    }

    // API returns { categories: [...] }
    let api_response: CategoriesResponse = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Fetched {} categories from server", api_response.categories.len());
    Ok(api_response.categories)
}

#[tauri::command]
async fn create_category_on_server(
    name: String,
    icon: String,
    color: String,
    token: String
) -> Result<Category, String> {
    println!("Creating category on server: {}", name);
    let client = reqwest::Client::new();
    let response = client
        .post(format!("{}/api/categories", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&serde_json::json!({
            "name": name,
            "icon": icon,
            "color": color
        }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    let api_response: SingleCategoryResponse = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Created category on server: {:?}", api_response.category.id);
    Ok(api_response.category)
}

#[tauri::command]
async fn update_category_on_server(
    id: String,
    name: String,
    icon: String,
    color: String,
    token: String
) -> Result<Category, String> {
    println!("Updating category on server: {}", id);
    let client = reqwest::Client::new();
    let response = client
        .put(format!("{}/api/categories", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&serde_json::json!({
            "id": id,
            "name": name,
            "icon": icon,
            "color": color
        }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    let api_response: SingleCategoryResponse = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Updated category on server: {}", id);
    Ok(api_response.category)
}

#[tauri::command]
async fn delete_category_on_server(id: String, token: String) -> Result<DeleteCategoryResponse, String> {
    println!("Deleting category from server: {}", id);
    let client = reqwest::Client::new();
    let response = client
        .delete(format!("{}/api/categories", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&serde_json::json!({ "id": id }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    let api_response: DeleteCategoryResponse = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Deleted category from server: {}", id);
    Ok(api_response)
}

#[tauri::command]
async fn reorder_categories_on_server(
    categories: Vec<CategoryOrder>,
    token: String
) -> Result<Vec<Category>, String> {
    println!("Reordering {} categories on server...", categories.len());
    let client = reqwest::Client::new();
    let response = client
        .patch(format!("{}/api/categories", API_BASE_URL))
        .header("Authorization", format!("Bearer {}", token))
        .json(&serde_json::json!({ "categories": categories }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("HTTP error {}: {}", status, body));
    }

    let api_response: CategoriesResponse = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    println!("Reordered categories on server");
    Ok(api_response.categories)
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
    #[serde(default)]
    sync: Option<SyncConfig>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
struct SyncConfig {
    #[serde(default)]
    enabled: bool,
    #[serde(default)]
    sync_interval: Option<u64>,
    #[serde(default)]
    sync_on_startup: Option<bool>,
    #[serde(default)]
    api_url: Option<String>,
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

    let config_dir = get_config_dir();
    let initial_snippets = if let Some(dir) = config_dir {
        let snippets_path = dir.join("match").join("base.yml");
        println!("Reading snippets from {:?}", snippets_path);
        read_snippets_from_file(snippets_path)
    } else {
        println!("Could not find config directory");
        vec![]
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            snippets: Mutex::new(initial_snippets),
        })
        .manage(SearchModeState {
            is_search_mode,
            request_path,
        })
        .invoke_handler(tauri::generate_handler![
            get_snippets,
            create_snippet,
            update_snippet,
            delete_snippet,
            get_auth_token,
            set_auth_token,
            verify_token,
            open_url,
            sync_snippets,
            // API sync commands
            fetch_snippets_from_server,
            create_snippet_on_server,
            update_snippet_on_server,
            delete_snippet_on_server,
            fetch_categories_from_server,
            create_category_on_server,
            update_category_on_server,
            delete_category_on_server,
            reorder_categories_on_server,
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
