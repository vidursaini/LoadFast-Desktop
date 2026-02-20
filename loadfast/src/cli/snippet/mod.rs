/*
 * LoadFast Snippet Management CLI
 *
 * Commands to create, edit, delete, list, and search snippets
 */

use super::{CliModule, CliModuleArgs};
use colored::Colorize;
use loadfast_config::matches::Match;
use loadfast_api_sync::{ApiClient, ApiSnippet, match_to_api, api_to_match};
use std::io::{self, Write};

pub fn new() -> CliModule {
    CliModule {
        requires_paths: false,
        subcommand: "snippet".to_string(),
        entry: snippet_main,
        ..Default::default()
    }
}

fn snippet_main(args: CliModuleArgs) -> i32 {
    let cli_args = args.cli_args.expect("missing cli_args");

    if let Some(matches) = cli_args.subcommand_matches("list") {
        return handle_list(matches);
    } else if let Some(matches) = cli_args.subcommand_matches("create") {
        return handle_create(matches);
    } else if let Some(matches) = cli_args.subcommand_matches("edit") {
        return handle_edit(matches);
    } else if let Some(matches) = cli_args.subcommand_matches("delete") {
        return handle_delete(matches);
    } else if let Some(matches) = cli_args.subcommand_matches("search") {
        return handle_search(matches);
    } else {
        eprintln!("Unknown snippet command. Run `loadfast snippet --help` for usage.");
        return 1;
    }
}

fn handle_list(matches: &clap::ArgMatches) -> i32 {
    println!("{}", "LoadFast Snippets".bold().blue());
    println!();

    // Check authentication
    let token = match crate::sync::retrieve_token() {
        Ok(token) => token,
        Err(_) => {
            eprintln!("{} Not authenticated", "✗".red());
            eprintln!("Please log in first with: loadfast auth login");
            return 1;
        }
    };

    // Get API client
    let sync_config = loadfast_config::config::sync::SyncConfig::production();
    let client = match ApiClient::new(sync_config.api_url, token) {
        Ok(client) => client,
        Err(e) => {
            eprintln!("{} Failed to create API client: {}", "✗".red(), e);
            return 1;
        }
    };

    // Fetch snippets
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let snippets = match runtime.block_on(client.fetch_snippets()) {
        Ok(snippets) => snippets,
        Err(e) => {
            eprintln!("{} Failed to fetch snippets: {}", "✗".red(), e);
            return 1;
        }
    };

    if snippets.is_empty() {
        println!("No snippets found.");
        println!();
        println!("Create your first snippet with: loadfast snippet create");
        return 0;
    }

    // Display snippets
    println!("Found {} snippets:", snippets.len());
    println!();

    let json_output = matches.is_present("json");

    if json_output {
        println!("{}", serde_json::to_string_pretty(&snippets).unwrap());
    } else {
        for snippet in &snippets {
            println!("{} {}", "•".cyan(), snippet.label.bold());
            println!("  Trigger: {}", snippet.trigger.yellow());

            // Truncate content if too long
            let content_preview = if snippet.content.len() > 60 {
                format!("{}...", &snippet.content[..60])
            } else {
                snippet.content.clone()
            };
            println!("  Content: {}", content_preview);

            if let Some(id) = &snippet.id {
                println!("  ID: {}", id.dimmed());
            }
            println!();
        }
    }

    0
}

fn handle_create(matches: &clap::ArgMatches) -> i32 {
    println!("{}", "Create New Snippet".bold().blue());
    println!();

    // Get parameters
    let trigger = matches.value_of("trigger").map(|s| s.to_string());
    let label = matches.value_of("label").map(|s| s.to_string());
    let content = matches.value_of("content").map(|s| s.to_string());

    // Interactive input if not provided
    let trigger = match trigger {
        Some(t) => t,
        None => {
            print!("Trigger (e.g., :hello): ");
            io::stdout().flush().unwrap();
            let mut input = String::new();
            io::stdin().read_line(&mut input).unwrap();
            input.trim().to_string()
        }
    };

    let label = match label {
        Some(l) => l,
        None => {
            print!("Label: ");
            io::stdout().flush().unwrap();
            let mut input = String::new();
            io::stdin().read_line(&mut input).unwrap();
            input.trim().to_string()
        }
    };

    let content = match content {
        Some(c) => c,
        None => {
            print!("Content: ");
            io::stdout().flush().unwrap();
            let mut input = String::new();
            io::stdin().read_line(&mut input).unwrap();
            input.trim().to_string()
        }
    };

    if trigger.is_empty() || content.is_empty() {
        eprintln!();
        eprintln!("{} Trigger and content are required", "✗".red());
        return 1;
    }

    // Check authentication
    let token = match crate::sync::retrieve_token() {
        Ok(token) => token,
        Err(_) => {
            eprintln!();
            eprintln!("{} Not authenticated", "✗".red());
            eprintln!("Please log in first with: loadfast auth login");
            return 1;
        }
    };

    // Create snippet
    let snippet = ApiSnippet {
        id: None,
        trigger,
        label: if label.is_empty() { content.clone() } else { label },
        content,
        variables: Vec::new(),
    };

    // Get API client
    let sync_config = loadfast_config::config::sync::SyncConfig::production();
    let client = match ApiClient::new(sync_config.api_url, token) {
        Ok(client) => client,
        Err(e) => {
            eprintln!("{} Failed to create API client: {}", "✗".red(), e);
            return 1;
        }
    };

    // Create via API
    println!();
    println!("{}", "Creating snippet...".yellow());

    let runtime = tokio::runtime::Runtime::new().unwrap();
    match runtime.block_on(client.create_snippet(&snippet)) {
        Ok(created) => {
            println!();
            println!("{} {}", "✓".green().bold(), "Snippet created successfully!".green().bold());
            println!();
            println!("  Trigger: {}", created.trigger.yellow());
            println!("  Label: {}", created.label);
            if let Some(id) = created.id {
                println!("  ID: {}", id);
            }
            println!();
            println!("The snippet will sync automatically on your LoadFast desktop app.");
            0
        }
        Err(e) => {
            eprintln!();
            eprintln!("{} Failed to create snippet: {}", "✗".red(), e);
            1
        }
    }
}

fn handle_edit(matches: &clap::ArgMatches) -> i32 {
    let id = match matches.value_of("id") {
        Some(id) => id,
        None => {
            eprintln!("{} Snippet ID is required", "✗".red());
            eprintln!("Usage: loadfast snippet edit <ID> [--trigger TRIGGER] [--label LABEL] [--content CONTENT]");
            return 1;
        }
    };

    println!("{}", "Edit Snippet".bold().blue());
    println!();

    // Check authentication
    let token = match crate::sync::retrieve_token() {
        Ok(token) => token,
        Err(_) => {
            eprintln!("{} Not authenticated", "✗".red());
            eprintln!("Please log in first with: loadfast auth login");
            return 1;
        }
    };

    // Get API client
    let sync_config = loadfast_config::config::sync::SyncConfig::production();
    let client = match ApiClient::new(sync_config.api_url, token) {
        Ok(client) => client,
        Err(e) => {
            eprintln!("{} Failed to create API client: {}", "✗".red(), e);
            return 1;
        }
    };

    // Fetch current snippet
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let snippets = match runtime.block_on(client.fetch_snippets()) {
        Ok(snippets) => snippets,
        Err(e) => {
            eprintln!("{} Failed to fetch snippets: {}", "✗".red(), e);
            return 1;
        }
    };

    let mut snippet = match snippets.into_iter().find(|s| s.id.as_ref().map(|i| i == id).unwrap_or(false)) {
        Some(s) => s,
        None => {
            eprintln!("{} Snippet with ID '{}' not found", "✗".red(), id);
            return 1;
        }
    };

    println!("Current snippet:");
    println!("  Trigger: {}", snippet.trigger.yellow());
    println!("  Label: {}", snippet.label);
    println!("  Content: {}", snippet.content);
    println!();

    // Update fields if provided
    if let Some(trigger) = matches.value_of("trigger") {
        snippet.trigger = trigger.to_string();
    }
    if let Some(label) = matches.value_of("label") {
        snippet.label = label.to_string();
    }
    if let Some(content) = matches.value_of("content") {
        snippet.content = content.to_string();
    }

    println!("{}", "Updating snippet...".yellow());

    match runtime.block_on(client.update_snippet(&snippet)) {
        Ok(updated) => {
            println!();
            println!("{} {}", "✓".green().bold(), "Snippet updated successfully!".green().bold());
            println!();
            println!("  Trigger: {}", updated.trigger.yellow());
            println!("  Label: {}", updated.label);
            println!("  Content: {}", updated.content);
            println!();
            println!("The changes will sync automatically on your LoadFast desktop app.");
            0
        }
        Err(e) => {
            eprintln!();
            eprintln!("{} Failed to update snippet: {}", "✗".red(), e);
            1
        }
    }
}

fn handle_delete(matches: &clap::ArgMatches) -> i32 {
    let id = match matches.value_of("id") {
        Some(id) => id,
        None => {
            eprintln!("{} Snippet ID is required", "✗".red());
            eprintln!("Usage: loadfast snippet delete <ID>");
            return 1;
        }
    };

    println!("{}", "Delete Snippet".bold().blue());
    println!();

    // Confirm deletion
    if !matches.is_present("yes") {
        print!("Are you sure you want to delete snippet '{}'? (y/N): ", id);
        io::stdout().flush().unwrap();
        let mut input = String::new();
        io::stdin().read_line(&mut input).unwrap();

        if !input.trim().eq_ignore_ascii_case("y") {
            println!("Deletion cancelled.");
            return 0;
        }
    }

    // Check authentication
    let token = match crate::sync::retrieve_token() {
        Ok(token) => token,
        Err(_) => {
            eprintln!();
            eprintln!("{} Not authenticated", "✗".red());
            eprintln!("Please log in first with: loadfast auth login");
            return 1;
        }
    };

    // Get API client
    let sync_config = loadfast_config::config::sync::SyncConfig::production();
    let client = match ApiClient::new(sync_config.api_url, token) {
        Ok(client) => client,
        Err(e) => {
            eprintln!("{} Failed to create API client: {}", "✗".red(), e);
            return 1;
        }
    };

    println!("{}", "Deleting snippet...".yellow());

    let runtime = tokio::runtime::Runtime::new().unwrap();
    match runtime.block_on(client.delete_snippet(id)) {
        Ok(_) => {
            println!();
            println!("{} {}", "✓".green().bold(), "Snippet deleted successfully!".green().bold());
            println!();
            println!("The deletion will sync automatically on your LoadFast desktop app.");
            0
        }
        Err(e) => {
            eprintln!();
            eprintln!("{} Failed to delete snippet: {}", "✗".red(), e);
            1
        }
    }
}

fn handle_search(matches: &clap::ArgMatches) -> i32 {
    let query = match matches.value_of("query") {
        Some(q) => q,
        None => {
            eprintln!("{} Search query is required", "✗".red());
            eprintln!("Usage: loadfast snippet search <QUERY>");
            return 1;
        }
    };

    println!("{} \"{}\"", "Searching for:".bold().blue(), query.cyan());
    println!();

    // Check authentication
    let token = match crate::sync::retrieve_token() {
        Ok(token) => token,
        Err(_) => {
            eprintln!("{} Not authenticated", "✗".red());
            eprintln!("Please log in first with: loadfast auth login");
            return 1;
        }
    };

    // Get API client
    let sync_config = loadfast_config::config::sync::SyncConfig::production();
    let client = match ApiClient::new(sync_config.api_url, token) {
        Ok(client) => client,
        Err(e) => {
            eprintln!("{} Failed to create API client: {}", "✗".red(), e);
            return 1;
        }
    };

    // Fetch all snippets and filter
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let snippets = match runtime.block_on(client.fetch_snippets()) {
        Ok(snippets) => snippets,
        Err(e) => {
            eprintln!("{} Failed to fetch snippets: {}", "✗".red(), e);
            return 1;
        }
    };

    let query_lower = query.to_lowercase();
    let results: Vec<_> = snippets
        .into_iter()
        .filter(|s| {
            s.trigger.to_lowercase().contains(&query_lower)
                || s.label.to_lowercase().contains(&query_lower)
                || s.content.to_lowercase().contains(&query_lower)
        })
        .collect();

    if results.is_empty() {
        println!("No snippets found matching '{}'", query);
        return 0;
    }

    println!("Found {} matching snippet(s):", results.len());
    println!();

    for snippet in results {
        println!("{} {}", "•".cyan(), snippet.label.bold());
        println!("  Trigger: {}", snippet.trigger.yellow());

        // Truncate content if too long
        let content_preview = if snippet.content.len() > 60 {
            format!("{}...", &snippet.content[..60])
        } else {
            snippet.content.clone()
        };
        println!("  Content: {}", content_preview);

        if let Some(id) = &snippet.id {
            println!("  ID: {}", id.dimmed());
        }
        println!();
    }

    0
}
