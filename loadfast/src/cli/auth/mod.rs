/*
 * LoadFast Authentication CLI
 *
 * Manages JWT token authentication with loadfast.store
 */

use super::{CliModule, CliModuleArgs};
use colored::Colorize;
use dialoguer::{Input, Password};

pub fn new() -> CliModule {
    CliModule {
        requires_paths: false,
        subcommand: "auth".to_string(),
        entry: auth_main,
        ..Default::default()
    }
}

fn auth_main(args: CliModuleArgs) -> i32 {
    let cli_args = args.cli_args.expect("missing cli_args");

    if let Some(matches) = cli_args.subcommand_matches("login") {
        return handle_login(matches);
    } else if cli_args.subcommand_matches("logout").is_some() {
        return handle_logout();
    } else if cli_args.subcommand_matches("status").is_some() {
        return handle_status();
    } else {
        eprintln!("Unknown auth command. Run `loadfast auth --help` for usage.");
        return 1;
    }
}

fn handle_login(matches: &clap::ArgMatches) -> i32 {
    println!("{}", "LoadFast Authentication".bold().blue());
    println!();

    // Check if token is provided via --token flag
    let token = if let Some(token_arg) = matches.value_of("token") {
        token_arg.to_string()
    } else {
        // Interactive token input
        println!("To authenticate, you need a JWT token from loadfast.store");
        println!("Visit {} to get your token", "https://loadfast.store/account".cyan());
        println!();

        match Password::new()
            .with_prompt("Enter your JWT token")
            .interact()
        {
            Ok(token) => token,
            Err(e) => {
                eprintln!("{} Failed to read token: {}", "✗".red(), e);
                return 1;
            }
        }
    };

    if token.trim().is_empty() {
        eprintln!("{} Token cannot be empty", "✗".red());
        return 1;
    }

    // Verify token with API
    println!();
    println!("{}", "Verifying token...".yellow());

    let sync_config = loadfast_config::config::sync::SyncConfig::production();

    match loadfast_api_sync::ApiClient::new(sync_config.api_url.clone(), token.clone()) {
        Ok(client) => {
            let runtime = tokio::runtime::Runtime::new().unwrap();
            match runtime.block_on(client.verify_token()) {
                Ok(response) => {
                    if response.has_access {
                        // Store token securely
                        match crate::sync::store_token(&token) {
                            Ok(_) => {
                                println!();
                                println!("{} {}", "✓".green().bold(), "Authentication successful!".green().bold());
                                if let Some(email) = response.email {
                                    println!("  Logged in as: {}", email.cyan());
                                }
                                println!();
                                println!("LoadFast will now sync your snippets from loadfast.store");
                                println!("Restart LoadFast for changes to take effect.");
                                0
                            }
                            Err(e) => {
                                eprintln!("{} Failed to store token: {}", "✗".red(), e);
                                1
                            }
                        }
                    } else {
                        eprintln!();
                        eprintln!("{} {}", "✗".red(), "Access denied: Your account does not have sync access".red());
                        eprintln!("Please check your subscription at https://loadfast.store/account");
                        1
                    }
                }
                Err(e) => {
                    eprintln!();
                    eprintln!("{} Token verification failed: {}", "✗".red(), e);
                    eprintln!("Please check your token and try again.");
                    1
                }
            }
        }
        Err(e) => {
            eprintln!("{} Failed to create API client: {}", "✗".red(), e);
            1
        }
    }
}

fn handle_logout() -> i32 {
    println!("{}", "LoadFast Logout".bold().blue());
    println!();

    match crate::sync::delete_token() {
        Ok(_) => {
            println!("{} {}", "✓".green().bold(), "Successfully logged out".green().bold());
            println!();
            println!("Your authentication token has been removed.");
            println!("LoadFast will no longer sync with loadfast.store");
            println!("Restart LoadFast for changes to take effect.");
            0
        }
        Err(crate::sync::TokenStorageError::NotFound) => {
            println!("{} You are not logged in", "ℹ".blue());
            0
        }
        Err(e) => {
            eprintln!("{} Failed to logout: {}", "✗".red(), e);
            1
        }
    }
}

fn handle_status() -> i32 {
    println!("{}", "LoadFast Authentication Status".bold().blue());
    println!();

    match crate::sync::retrieve_token() {
        Ok(token) => {
            println!("{} {}", "✓".green(), "Authenticated".green().bold());
            println!();

            // Verify token and show user info
            let sync_config = loadfast_config::config::sync::SyncConfig::production();
            match loadfast_api_sync::ApiClient::new(sync_config.api_url.clone(), token) {
                Ok(client) => {
                    let runtime = tokio::runtime::Runtime::new().unwrap();
                    match runtime.block_on(client.verify_token()) {
                        Ok(response) => {
                            if let Some(email) = response.email {
                                println!("  Account: {}", email.cyan());
                            }
                            if response.has_access {
                                println!("  Sync Access: {}", "✓ Enabled".green());
                            } else {
                                println!("  Sync Access: {}", "✗ Disabled".red());
                                println!();
                                println!("  Your account does not have sync access.");
                                println!("  Visit https://loadfast.store/account to enable it.");
                            }
                            println!("  API Endpoint: {}", sync_config.api_url);
                        }
                        Err(e) => {
                            println!("  Token Status: {}", "⚠ Invalid or expired".yellow());
                            println!("  Error: {}", e);
                            println!();
                            println!("  Please log in again with `loadfast auth login`");
                        }
                    }
                }
                Err(e) => {
                    eprintln!("{} Failed to create API client: {}", "✗".red(), e);
                }
            }

            0
        }
        Err(_) => {
            println!("{} {}", "ℹ".blue(), "Not authenticated".bold());
            println!();
            println!("You are not logged in to LoadFast.");
            println!("Run `loadfast auth login` to authenticate and enable sync.");
            0
        }
    }
}
