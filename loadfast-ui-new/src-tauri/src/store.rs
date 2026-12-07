// Local snippet storage for the LoadFast settings window.
//
// LoadFast is offline-only. Snippets live in `<config>/match/base.yml`, the same
// espanso-style YAML file the daemon reads. The daemon watches the config folder
// and reloads automatically when this file changes.
//
// Safety rules, because this file holds the user's only copy of their snippets:
// - Every write starts from the file currently on disk, never from a cached list.
// - If the file exists but cannot be read or parsed, all writes are refused.
// - Writes edit the parsed YAML document in place, so keys and match fields this
//   UI does not understand (global_vars, imports, regex matches, forms, ...) are kept.
// - Before the first write, the original file is copied to `base.yml.pre-1.1.0.bak`.
// - Writes go to a hidden temp file first and are then renamed over base.yml.

use serde::{Deserialize, Serialize};
use serde_yaml::{Mapping, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub const BACKUP_SUFFIX: &str = "pre-1.1.0.bak";

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct Snippet {
    #[serde(default)]
    pub id: String,
    pub trigger: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub category: String,
    #[serde(rename = "type", default = "default_type")]
    pub snippet_type: String,
    #[serde(rename = "isFavorite", default)]
    pub is_favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vars: Option<Vec<serde_json::Value>>,
}

fn default_type() -> String {
    "text".to_string()
}

#[derive(Debug, Serialize, Clone, PartialEq)]
pub struct ImportResult {
    pub added: usize,
    pub skipped: usize,
}

fn key(name: &str) -> Value {
    Value::String(name.to_string())
}

fn get_str<'a>(entry: &'a Mapping, name: &str) -> Option<&'a str> {
    entry.get(&key(name)).and_then(Value::as_str)
}

/// Detect if content contains HTML tags that should be processed by LoadFast's HTML handler
pub fn is_html_content(content: &str) -> bool {
    if !content.contains('<') || !content.contains('>') {
        return false;
    }

    let html_tags = [
        "<p>", "<p ", "</p>", "<div>", "<div ", "</div>", "<span>", "<span ", "</span>", "<br>",
        "<br/>", "<br />", "<b>", "</b>", "<i>", "</i>", "<strong>", "</strong>", "<em>", "</em>",
        "<a ", "</a>", "<ul>", "</ul>", "<ol>", "</ol>", "<li>", "</li>", "<h1>", "<h1 ", "</h1>",
        "<h2>", "<h2 ", "</h2>", "<h3>", "<h3 ", "</h3>", "<h4>", "<h4 ", "</h4>", "<table>",
        "</table>", "<tr>", "</tr>", "<td>", "</td>", "<th>", "</th>",
    ];

    let content_lower = content.to_lowercase();
    html_tags.iter().any(|tag| content_lower.contains(tag))
}

/// The trigger shown in the UI: `trigger`, or the first entry of `triggers`.
fn entry_trigger(entry: &Mapping) -> Option<String> {
    if let Some(trigger) = get_str(entry, "trigger") {
        return Some(trigger.to_string());
    }
    entry
        .get(&key("triggers"))
        .and_then(Value::as_sequence)
        .and_then(|seq| seq.first())
        .and_then(Value::as_str)
        .map(str::to_string)
}

/// The content shown in the UI: `html`, then `replace`, then `markdown`.
fn entry_content(entry: &Mapping) -> String {
    get_str(entry, "html")
        .or_else(|| get_str(entry, "replace"))
        .or_else(|| get_str(entry, "markdown"))
        .unwrap_or_default()
        .to_string()
}

fn entry_vars(entry: &Mapping) -> Option<Vec<serde_json::Value>> {
    let vars = entry.get(&key("vars"))?;
    match serde_json::to_value(vars) {
        Ok(serde_json::Value::Array(items)) => Some(items),
        _ => None,
    }
}

/// FNV-1a, used to derive a stable id for matches that do not have one yet.
fn fnv1a(data: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in data {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

/// Assign an id to every match entry. Entries with an `id` keep it. Entries without
/// one get a deterministic id derived from their content, so the same file always
/// yields the same ids between reads (the UI relies on this to edit the right entry).
/// Returns one id per entry (None for entries that are not mappings).
fn compute_ids(matches: &[Value]) -> Vec<Option<String>> {
    let mut seen: HashSet<String> = HashSet::new();
    for entry in matches {
        if let Some(id) = entry.as_mapping().and_then(|m| get_str(m, "id")) {
            if !id.is_empty() {
                seen.insert(id.to_string());
            }
        }
    }

    matches
        .iter()
        .map(|entry| {
            let map = entry.as_mapping()?;
            if let Some(id) = get_str(map, "id") {
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
            let serialized = serde_yaml::to_string(entry).unwrap_or_default();
            let base = format!("local-{:016x}", fnv1a(serialized.as_bytes()));
            let mut candidate = base.clone();
            let mut n = 2;
            while seen.contains(&candidate) {
                candidate = format!("{base}-{n}");
                n += 1;
            }
            seen.insert(candidate.clone());
            Some(candidate)
        })
        .collect()
}

fn snippet_from_entry(entry: &Mapping, id: String) -> Option<Snippet> {
    let trigger = entry_trigger(entry)?;
    let label = get_str(entry, "label")
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| trigger.clone());
    let category = get_str(entry, "category")
        .filter(|c| !c.is_empty())
        .unwrap_or("General")
        .to_string();
    Some(Snippet {
        id,
        trigger,
        label,
        content: entry_content(entry),
        category,
        snippet_type: get_str(entry, "type").unwrap_or("text").to_string(),
        is_favorite: entry
            .get(&key("isFavorite"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        vars: entry_vars(entry),
    })
}

/// Read and parse base.yml. Ok(None) means the file does not exist yet.
/// Any read or parse error is returned so callers never treat a broken file as empty.
pub fn load_doc(path: &Path) -> Result<Option<Value>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(path)
        .map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    if content.trim().is_empty() {
        return Ok(Some(Value::Null));
    }
    let doc: Value = serde_yaml::from_str(&content).map_err(|e| {
        format!(
            "Could not parse {}: {e}. LoadFast will not change this file until the error is fixed.",
            path.display()
        )
    })?;
    match doc {
        Value::Mapping(_) | Value::Null => Ok(Some(doc)),
        _ => Err(format!(
            "{} does not look like a LoadFast match file. LoadFast will not change it.",
            path.display()
        )),
    }
}

fn matches_of(doc: &Value) -> Result<&[Value], String> {
    match doc.as_mapping().and_then(|m| m.get(&key("matches"))) {
        None | Some(Value::Null) => Ok(&[]),
        Some(Value::Sequence(seq)) => Ok(seq.as_slice()),
        Some(_) => Err("`matches` in base.yml is not a list. LoadFast will not change it.".to_string()),
    }
}

/// List the snippets in base.yml. A missing file is an empty list.
pub fn read_snippets(path: &Path) -> Result<Vec<Snippet>, String> {
    let Some(doc) = load_doc(path)? else {
        return Ok(vec![]);
    };
    let matches = matches_of(&doc)?;
    let ids = compute_ids(matches);
    Ok(matches
        .iter()
        .zip(ids)
        .filter_map(|(entry, id)| snippet_from_entry(entry.as_mapping()?, id?))
        .collect())
}

fn write_atomically(path: &Path, content: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| format!("Invalid path {}", path.display()))?;
    fs::create_dir_all(parent).map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "base.yml".to_string());
    // Hidden temp file: the daemon's config watcher ignores dotfiles.
    let tmp = parent.join(format!(".{file_name}.tmp"));
    fs::write(&tmp, content).map_err(|e| format!("Could not write {}: {e}", tmp.display()))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Could not replace {}: {e}", path.display())
    })
}

pub fn backup_path(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "base.yml".to_string());
    path.with_file_name(format!("{name}.{BACKUP_SUFFIX}"))
}

/// Load base.yml, let `f` change the list of matches, then write it back.
/// `f` receives the matches and the id of each entry (see `compute_ids`).
fn modify<T>(
    path: &Path,
    f: impl FnOnce(&mut Vec<Value>, &[Option<String>]) -> Result<T, String>,
) -> Result<T, String> {
    let existed = path.exists();
    // Refuse to write if the current file cannot be parsed.
    let mut doc = load_doc(path)?.unwrap_or(Value::Null);
    if doc.is_null() {
        doc = Value::Mapping(Mapping::new());
    }
    let root = doc.as_mapping_mut().expect("checked by load_doc");
    let matches_key = key("matches");
    match root.get(&matches_key) {
        None | Some(Value::Null) => {
            root.insert(matches_key.clone(), Value::Sequence(vec![]));
        }
        Some(Value::Sequence(_)) => {}
        Some(_) => {
            return Err("`matches` in base.yml is not a list. LoadFast will not change it.".to_string())
        }
    }
    let matches = root
        .get_mut(&matches_key)
        .and_then(Value::as_sequence_mut)
        .expect("ensured above");

    // Persist ids so they stay stable after this write.
    let ids = compute_ids(matches);
    for (entry, id) in matches.iter_mut().zip(ids.iter()) {
        if let (Some(map), Some(id)) = (entry.as_mapping_mut(), id) {
            if snippet_from_entry(map, id.clone()).is_some() && get_str(map, "id").is_none() {
                map.insert(key("id"), Value::String(id.clone()));
            }
        }
    }

    let result = f(matches, &ids)?;

    let serialized =
        serde_yaml::to_string(&doc).map_err(|e| format!("Could not serialize snippets: {e}"))?;

    if existed {
        let backup = backup_path(path);
        if !backup.exists() {
            fs::copy(path, &backup)
                .map_err(|e| format!("Could not back up {}: {e}", path.display()))?;
        }
    }

    write_atomically(path, &serialized)?;
    Ok(result)
}

fn json_to_yaml(value: &serde_json::Value) -> Value {
    serde_yaml::to_value(value).unwrap_or(Value::Null)
}

/// Copy the fields the UI edits onto an existing (or new) match entry,
/// leaving every other key untouched.
fn apply_snippet(entry: &mut Mapping, snippet: &Snippet) {
    // Trigger
    let has_trigger = entry.contains_key(&key("trigger"));
    let triggers = entry
        .get_mut(&key("triggers"))
        .and_then(Value::as_sequence_mut);
    match triggers {
        Some(seq) if !has_trigger && !seq.is_empty() => {
            if seq[0].as_str() != Some(snippet.trigger.as_str()) {
                seq[0] = Value::String(snippet.trigger.clone());
            }
        }
        _ => {
            entry.insert(key("trigger"), Value::String(snippet.trigger.clone()));
        }
    }

    entry.insert(key("id"), Value::String(snippet.id.clone()));
    entry.insert(key("label"), Value::String(snippet.label.clone()));

    // Content: only touch it when it actually changed, so forms or markdown
    // entries the UI cannot represent are not rewritten by a label edit.
    if entry_content(entry) != snippet.content || !entry_has_content(entry) {
        entry.remove(&key("replace"));
        entry.remove(&key("html"));
        entry.remove(&key("markdown"));
        let field = if is_html_content(&snippet.content) { "html" } else { "replace" };
        entry.insert(key(field), Value::String(snippet.content.clone()));
    }

    entry.insert(key("category"), Value::String(snippet.category.clone()));
    entry.insert(key("type"), Value::String(snippet.snippet_type.clone()));
    entry.insert(key("isFavorite"), Value::Bool(snippet.is_favorite));

    let new_vars = snippet.vars.clone().filter(|v| !v.is_empty());
    if new_vars != entry_vars(entry).filter(|v| !v.is_empty()) {
        match new_vars {
            Some(vars) => {
                entry.insert(key("vars"), json_to_yaml(&serde_json::Value::Array(vars)));
            }
            None => {
                entry.remove(&key("vars"));
            }
        }
    }
}

fn entry_has_content(entry: &Mapping) -> bool {
    ["replace", "html", "markdown", "form", "image_path"]
        .iter()
        .any(|k| entry.contains_key(&key(k)))
}

fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn create_snippet(path: &Path, mut snippet: Snippet) -> Result<Snippet, String> {
    modify(path, |matches, ids| {
        if snippet.id.is_empty() || ids.iter().flatten().any(|id| *id == snippet.id) {
            snippet.id = new_id();
        }
        if snippet.label.is_empty() {
            snippet.label = snippet.trigger.clone();
        }
        let mut entry = Mapping::new();
        apply_snippet(&mut entry, &snippet);
        matches.push(Value::Mapping(entry));
        Ok(snippet)
    })
}

pub fn update_snippet(path: &Path, snippet: Snippet) -> Result<Snippet, String> {
    modify(path, |matches, ids| {
        let index = ids
            .iter()
            .position(|id| id.as_deref() == Some(snippet.id.as_str()))
            .ok_or_else(|| {
                "This snippet was changed outside LoadFast. Reopen the window and try again."
                    .to_string()
            })?;
        let entry = matches[index]
            .as_mapping_mut()
            .ok_or_else(|| "Unexpected entry in base.yml".to_string())?;
        apply_snippet(entry, &snippet);
        Ok(snippet)
    })
}

pub fn delete_snippet(path: &Path, id: &str) -> Result<(), String> {
    modify(path, |matches, ids| {
        let index = ids
            .iter()
            .position(|entry_id| entry_id.as_deref() == Some(id))
            .ok_or_else(|| {
                "This snippet was changed outside LoadFast. Reopen the window and try again."
                    .to_string()
            })?;
        matches.remove(index);
        Ok(())
    })
}

/// Move every snippet in category `from` to category `to`. Returns how many moved.
pub fn reassign_category(path: &Path, from: &str, to: &str) -> Result<usize, String> {
    // Avoid creating base.yml or a backup when nothing would change.
    let affected = read_snippets(path)?
        .iter()
        .filter(|s| s.category.eq_ignore_ascii_case(from))
        .count();
    if affected == 0 {
        return Ok(0);
    }
    modify(path, |matches, _ids| {
        let mut moved = 0;
        for entry in matches.iter_mut() {
            let Some(map) = entry.as_mapping_mut() else { continue };
            if entry_trigger(map).is_none() {
                continue;
            }
            let current = get_str(map, "category")
                .filter(|c| !c.is_empty())
                .unwrap_or("General");
            if current.eq_ignore_ascii_case(from) {
                map.insert(key("category"), Value::String(to.to_string()));
                moved += 1;
            }
        }
        Ok(moved)
    })
}

/// Add snippets from an export. Snippets whose trigger already exists are skipped,
/// so importing never overwrites or removes anything.
pub fn import_snippets(path: &Path, snippets: Vec<Snippet>) -> Result<ImportResult, String> {
    let existing: HashSet<String> = read_snippets(path)?.into_iter().map(|s| s.trigger).collect();
    let mut seen = existing;
    let mut to_add = vec![];
    let mut skipped = 0;
    for mut snippet in snippets {
        if snippet.trigger.trim().is_empty() || seen.contains(&snippet.trigger) {
            skipped += 1;
            continue;
        }
        seen.insert(snippet.trigger.clone());
        snippet.id = new_id();
        if snippet.label.is_empty() {
            snippet.label = snippet.trigger.clone();
        }
        if snippet.category.is_empty() {
            snippet.category = "General".to_string();
        }
        to_add.push(snippet);
    }
    if to_add.is_empty() {
        return Ok(ImportResult { added: 0, skipped });
    }
    modify(path, |matches, _ids| {
        let added = to_add.len();
        for snippet in &to_add {
            let mut entry = Mapping::new();
            apply_snippet(&mut entry, snippet);
            matches.push(Value::Mapping(entry));
        }
        Ok(ImportResult { added, skipped })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("loadfast-store-test-{name}-{}", new_id()));
            fs::create_dir_all(dir.join("match")).unwrap();
            TempDir(dir)
        }
        fn base(&self) -> PathBuf {
            self.0.join("match").join("base.yml")
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    // A base.yml as written by LoadFast 1.0.0 (synced from the server), plus
    // hand-written espanso entries the 1.0.0 UI did not understand.
    const LEGACY_FILE: &str = r#"
global_vars:
  - name: myname
    type: echo
    params:
      echo: Jon
matches:
- id: 64f1a2b3c4d5e6f708192a3b
  trigger: ":sig"
  label: Signature
  html: "<p>Best,</p><p>Jon</p>"
  category: Messages
  type: text
  isFavorite: true
- trigger: ":hello"
  replace: "Hello World!"
- triggers: [":addr", ":address"]
  replace: "1 Infinite Loop"
  word: true
- regex: ":date(?P<n>\\d+)"
  replace: "{{n}}"
- trigger: ":form"
  form: "Hi [[name]]"
  form_fields:
    name:
      type: text
"#;

    #[test]
    fn missing_file_is_empty_and_not_created_by_reads() {
        let dir = TempDir::new("missing");
        assert_eq!(read_snippets(&dir.base()).unwrap(), vec![]);
        assert!(!dir.base().exists());
    }

    #[test]
    fn reads_legacy_file_without_losing_entries() {
        let dir = TempDir::new("legacy-read");
        fs::write(dir.base(), LEGACY_FILE).unwrap();
        let snippets = read_snippets(&dir.base()).unwrap();
        let triggers: Vec<&str> = snippets.iter().map(|s| s.trigger.as_str()).collect();
        // The regex-only entry has no trigger, so it is not listed (but stays in the file).
        assert_eq!(triggers, vec![":sig", ":hello", ":addr", ":form"]);
        assert_eq!(snippets[0].id, "64f1a2b3c4d5e6f708192a3b");
        assert!(snippets[0].is_favorite);
        assert_eq!(snippets[0].category, "Messages");
        assert_eq!(snippets[1].category, "General");
        assert_eq!(snippets[1].label, ":hello");
    }

    #[test]
    fn ids_are_stable_between_reads() {
        let dir = TempDir::new("stable");
        fs::write(dir.base(), LEGACY_FILE).unwrap();
        let a = read_snippets(&dir.base()).unwrap();
        let b = read_snippets(&dir.base()).unwrap();
        assert_eq!(a, b);
        assert!(a[1].id.starts_with("local-"));
    }

    #[test]
    fn broken_yaml_is_an_error_and_never_overwritten() {
        let dir = TempDir::new("broken");
        let broken = "matches:\n  - trigger: \":a\"\n    replace: [unclosed\n";
        fs::write(dir.base(), broken).unwrap();
        assert!(read_snippets(&dir.base()).is_err());
        let snippet = Snippet {
            id: String::new(),
            trigger: ":new".into(),
            label: "New".into(),
            content: "x".into(),
            category: "General".into(),
            snippet_type: "text".into(),
            is_favorite: false,
            vars: None,
        };
        assert!(create_snippet(&dir.base(), snippet).is_err());
        assert!(delete_snippet(&dir.base(), "anything").is_err());
        assert_eq!(fs::read_to_string(dir.base()).unwrap(), broken);
        assert!(!backup_path(&dir.base()).exists());
    }

    #[test]
    fn create_keeps_everything_else_and_makes_a_backup() {
        let dir = TempDir::new("create");
        fs::write(dir.base(), LEGACY_FILE).unwrap();
        let created = create_snippet(
            &dir.base(),
            Snippet {
                id: String::new(),
                trigger: ":new".into(),
                label: "New one".into(),
                content: "<p>Hi <b>there</b></p>".into(),
                category: "Work".into(),
                snippet_type: "text".into(),
                is_favorite: false,
                vars: None,
            },
        )
        .unwrap();
        assert!(!created.id.is_empty());

        let after = read_snippets(&dir.base()).unwrap();
        assert_eq!(after.len(), 5);
        assert_eq!(after[4].trigger, ":new");

        let doc = load_doc(&dir.base()).unwrap().unwrap();
        let root = doc.as_mapping().unwrap();
        assert!(root.contains_key(&key("global_vars")));
        let matches = root.get(&key("matches")).unwrap().as_sequence().unwrap();
        assert_eq!(matches.len(), 6);
        let regex = matches[3].as_mapping().unwrap();
        assert!(regex.contains_key(&key("regex")));
        let addr = matches[2].as_mapping().unwrap();
        assert_eq!(addr.get(&key("word")), Some(&Value::Bool(true)));
        assert!(matches[4].as_mapping().unwrap().contains_key(&key("form_fields")));
        let new_entry = matches[5].as_mapping().unwrap();
        assert_eq!(get_str(new_entry, "html"), Some("<p>Hi <b>there</b></p>"));
        assert_eq!(get_str(new_entry, "replace"), None);

        assert_eq!(fs::read_to_string(backup_path(&dir.base())).unwrap(), LEGACY_FILE);
    }

    #[test]
    fn update_and_delete_use_stable_ids_for_entries_without_id() {
        let dir = TempDir::new("update");
        fs::write(dir.base(), LEGACY_FILE).unwrap();
        let before = read_snippets(&dir.base()).unwrap();
        let mut hello = before[1].clone();
        hello.label = "Greeting".into();
        update_snippet(&dir.base(), hello.clone()).unwrap();

        let after = read_snippets(&dir.base()).unwrap();
        assert_eq!(after.len(), before.len());
        assert_eq!(after[1].id, hello.id);
        assert_eq!(after[1].label, "Greeting");
        assert_eq!(after[1].content, "Hello World!");
        // The other entries kept their ids too.
        assert_eq!(after[2].id, before[2].id);

        // Editing the label of the form entry must not drop the form.
        let mut form = after[3].clone();
        form.label = "Form".into();
        update_snippet(&dir.base(), form).unwrap();
        let doc = load_doc(&dir.base()).unwrap().unwrap();
        let form_entry = doc.as_mapping().unwrap().get(&key("matches")).unwrap()[4]
            .as_mapping()
            .unwrap()
            .clone();
        assert_eq!(get_str(&form_entry, "form"), Some("Hi [[name]]"));
        assert_eq!(get_str(&form_entry, "label"), Some("Form"));
        assert!(form_entry.contains_key(&key("form_fields")));
        assert!(!form_entry.contains_key(&key("replace")));

        // Editing a `triggers:` entry keeps the other triggers.
        let mut addr = after[2].clone();
        addr.trigger = ":home".into();
        update_snippet(&dir.base(), addr).unwrap();
        let raw = fs::read_to_string(dir.base()).unwrap();
        assert!(raw.contains(":home"));
        assert!(raw.contains(":address"));

        delete_snippet(&dir.base(), &before[1].id).unwrap();
        let final_list = read_snippets(&dir.base()).unwrap();
        assert_eq!(final_list.len(), before.len() - 1);
        assert!(final_list.iter().all(|s| s.trigger != ":hello"));
    }

    #[test]
    fn update_with_unknown_id_fails_without_writing() {
        let dir = TempDir::new("unknown");
        fs::write(dir.base(), LEGACY_FILE).unwrap();
        let mut s = read_snippets(&dir.base()).unwrap()[0].clone();
        s.id = "does-not-exist".into();
        assert!(update_snippet(&dir.base(), s).is_err());
        assert_eq!(fs::read_to_string(dir.base()).unwrap(), LEGACY_FILE);
    }

    #[test]
    fn vars_round_trip() {
        let dir = TempDir::new("vars");
        let vars = vec![serde_json::json!({"name": "today", "type": "date", "params": {"format": "%Y-%m-%d"}})];
        create_snippet(
            &dir.base(),
            Snippet {
                id: String::new(),
                trigger: ":d".into(),
                label: "Date".into(),
                content: "Today is {{today}}".into(),
                category: "General".into(),
                snippet_type: "text".into(),
                is_favorite: false,
                vars: Some(vars.clone()),
            },
        )
        .unwrap();
        let s = read_snippets(&dir.base()).unwrap();
        assert_eq!(s[0].vars, Some(vars));
        assert_eq!(s[0].content, "Today is {{today}}");
    }

    #[test]
    fn reassign_category_and_import() {
        let dir = TempDir::new("cat");
        fs::write(dir.base(), LEGACY_FILE).unwrap();
        assert_eq!(reassign_category(&dir.base(), "messages", "Uncategorized").unwrap(), 1);
        let s = read_snippets(&dir.base()).unwrap();
        assert_eq!(s[0].category, "Uncategorized");

        let imported = import_snippets(
            &dir.base(),
            vec![
                Snippet {
                    id: "x".into(),
                    trigger: ":hello".into(), // already exists, skipped
                    label: String::new(),
                    content: "dup".into(),
                    category: String::new(),
                    snippet_type: "text".into(),
                    is_favorite: false,
                    vars: None,
                },
                Snippet {
                    id: "y".into(),
                    trigger: ":imported".into(),
                    label: String::new(),
                    content: "new".into(),
                    category: String::new(),
                    snippet_type: "text".into(),
                    is_favorite: false,
                    vars: None,
                },
            ],
        )
        .unwrap();
        assert_eq!(imported, ImportResult { added: 1, skipped: 1 });
        let s = read_snippets(&dir.base()).unwrap();
        assert_eq!(s.len(), 5);
        assert_eq!(s.iter().filter(|x| x.trigger == ":hello").count(), 1);
        let imp = s.iter().find(|x| x.trigger == ":imported").unwrap();
        assert_eq!(imp.category, "General");
        assert_ne!(imp.id, "y");
    }

    #[test]
    fn create_in_missing_file_creates_it() {
        let dir = TempDir::new("fresh");
        fs::remove_dir_all(dir.0.join("match")).unwrap();
        create_snippet(
            &dir.base(),
            Snippet {
                id: String::new(),
                trigger: ":a".into(),
                label: String::new(),
                content: "A".into(),
                category: "General".into(),
                snippet_type: "text".into(),
                is_favorite: false,
                vars: None,
            },
        )
        .unwrap();
        let s = read_snippets(&dir.base()).unwrap();
        assert_eq!(s.len(), 1);
        assert_eq!(s[0].label, ":a");
        assert!(!backup_path(&dir.base()).exists());
        assert!(!dir.0.join("match").join(".base.yml.tmp").exists());
    }
}
