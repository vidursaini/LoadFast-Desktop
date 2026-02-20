use crate::error::{Result, SyncError};
use crate::models::{ApiSnippet, SnippetType};
use loadfast_config::matches::MatchCause;
use loadfast_config::matches::{Match, MatchEffect, TextEffect, TextFormat, TriggerCause, UpperCasingStyle, Value, Variable};
use regex::Regex;
use std::collections::BTreeMap;

/// Convert an API snippet to an Espanso Match structure
pub fn api_to_match(snippet: ApiSnippet) -> Result<Match> {
    // Parse variables from content ({{varname}})
    let vars = extract_variables(&snippet.content)?;

    // Determine text format based on content
    let format = detect_format(&snippet.content);

    // Build trigger cause
    let cause = MatchCause::Trigger(TriggerCause {
        triggers: vec![snippet.trigger.clone()],
        left_word: true,
        right_word: true,
        propagate_case: true,
        uppercase_style: UpperCasingStyle::Uppercase,
    });

    // Build text effect
    let effect = MatchEffect::Text(TextEffect {
        replace: snippet.content.clone(),
        vars,
        format,
        force_mode: None,
    });

    // Generate a unique ID
    let id = snippet
        .id
        .clone()
        .unwrap_or_else(|| generate_id(&snippet.trigger));

    // Build the match
    Ok(Match {
        id: id.as_bytes().iter().map(|&b| b as i32).sum(),
        cause,
        effect,
        label: Some(snippet.label.clone()),
        search_terms: vec![snippet.category.clone()],
    })
}

/// Convert an Espanso Match to an API snippet
pub fn match_to_api(m: &Match) -> Result<ApiSnippet> {
    // Extract trigger from match cause
    let trigger = match &m.cause {
        MatchCause::Trigger(trigger_cause) => trigger_cause
            .triggers
            .first()
            .ok_or_else(|| SyncError::ConversionError("No trigger found".to_string()))?
            .clone(),
        MatchCause::Regex(regex_cause) => regex_cause.regex.clone(),
        _ => return Err(SyncError::ConversionError("Unsupported match cause".to_string())),
    };

    // Extract content from match effect
    let content = match &m.effect {
        MatchEffect::Text(text_effect) => text_effect.replace.clone(),
        MatchEffect::Image(_) => {
            return Err(SyncError::ConversionError(
                "Image snippets not yet supported for sync".to_string(),
            ))
        }
        _ => return Err(SyncError::ConversionError("Unsupported match effect".to_string())),
    };

    // Extract category from search terms
    let category = m
        .search_terms
        .first()
        .cloned()
        .unwrap_or_else(|| "Messages".to_string());

    // Determine snippet type
    let snippet_type = infer_snippet_type(&content, &category);

    Ok(ApiSnippet {
        id: None, // Will be set by server
        trigger: trigger.clone(),
        label: m.label.clone().unwrap_or_else(|| trigger.clone()),
        content,
        category,
        snippet_type,
        is_favorite: false,
        created_at: None,
        updated_at: None,
    })
}

/// Extract variables from content string (e.g., {{date}}, {{name}})
fn extract_variables(content: &str) -> Result<Vec<Variable>> {
    let re = Regex::new(r"\{\{(\w+)(?::([^}]+))?\}\}").map_err(|e| {
        SyncError::ConversionError(format!("Invalid regex pattern: {}", e))
    })?;

    let mut vars = Vec::new();
    let mut seen_vars = std::collections::HashSet::new();

    for cap in re.captures_iter(content) {
        let var_name = cap.get(1).unwrap().as_str();
        let var_params = cap.get(2).map(|m| m.as_str());

        // Skip if we've already seen this variable
        if !seen_vars.insert(var_name.to_string()) {
            continue;
        }

        // Determine variable type
        let (var_type, params) = match var_name {
            "date" => {
                let format = var_params.unwrap_or("%Y-%m-%d");
                let mut param_map = BTreeMap::new();
                param_map.insert("format".to_string(), Value::String(format.to_string()));
                ("date", param_map)
            }
            "time" => {
                let format = var_params.unwrap_or("%H:%M:%S");
                let mut param_map = BTreeMap::new();
                param_map.insert("format".to_string(), Value::String(format.to_string()));
                ("date", param_map)
            }
            "clipboard" => ("clipboard", BTreeMap::new()),
            _ => {
                // User-defined variable - use echo type
                let mut param_map = BTreeMap::new();
                param_map.insert("echo".to_string(), Value::String(var_name.to_string()));
                ("echo", param_map)
            }
        };

        vars.push(Variable {
            id: vars.len() as i32,
            name: var_name.to_string(),
            var_type: var_type.to_string(),
            params,
            inject_vars: true,
            depends_on: vec![],
        });
    }

    Ok(vars)
}

/// Detect text format from content
fn detect_format(content: &str) -> TextFormat {
    // Check for HTML tags
    if content.contains('<') && content.contains('>') {
        // Simple heuristic: if it has common HTML tags, treat as HTML
        let html_tags = ["<p>", "<div>", "<span>", "<br>", "<b>", "<i>", "<strong>", "<em>", "<a ", "<ul>", "<ol>", "<li>"];
        for tag in &html_tags {
            if content.contains(tag) {
                return TextFormat::Html;
            }
        }
    }

    // Check for Markdown syntax
    if content.contains("**") || content.contains("__") || content.contains("# ") || content.contains("- ") {
        return TextFormat::Markdown;
    }

    // Default to plain text
    TextFormat::Plain
}

/// Infer snippet type from content and category
fn infer_snippet_type(content: &str, category: &str) -> SnippetType {
    match category {
        "Code" => SnippetType::Code,
        "Templates" => SnippetType::Template,
        "Messages" => SnippetType::Message,
        _ => {
            // Heuristic: if it looks like code (has indentation, semicolons, etc.)
            if content.contains("    ") || content.contains('\t') || content.lines().count() > 5 {
                SnippetType::Code
            } else {
                SnippetType::Text
            }
        }
    }
}

/// Generate a unique ID from a trigger string
fn generate_id(trigger: &str) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};

    let mut hasher = DefaultHasher::new();
    trigger.hash(&mut hasher);
    format!("local_{:x}", hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_variables() {
        let content = "Hello {{name}}, today is {{date:%Y-%m-%d}}";
        let vars = extract_variables(content).unwrap();
        assert_eq!(vars.len(), 2);
        assert_eq!(vars[0].name, "name");
        assert_eq!(vars[1].name, "date");
    }

    #[test]
    fn test_detect_format_html() {
        let content = "<p>Hello <b>world</b></p>";
        assert_eq!(detect_format(content), TextFormat::Html);
    }

    #[test]
    fn test_detect_format_markdown() {
        let content = "# Heading\n\n**Bold text**";
        assert_eq!(detect_format(content), TextFormat::Markdown);
    }

    #[test]
    fn test_detect_format_plain() {
        let content = "Just plain text";
        assert_eq!(detect_format(content), TextFormat::Plain);
    }

    #[test]
    fn test_infer_snippet_type() {
        assert_eq!(infer_snippet_type("", "Code"), SnippetType::Code);
        assert_eq!(infer_snippet_type("", "Messages"), SnippetType::Message);
        assert_eq!(infer_snippet_type("function test() {\n    return true;\n}", "Other"), SnippetType::Code);
    }
}
