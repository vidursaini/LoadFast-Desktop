/*
 * LoadFast Sync CLI
 *
 * Commands to manage cloud synchronization with loadfast.store
 */

use super::{CliModule, CliModuleArgs};
use crate::{
    ipc::{create_ipc_client_to_worker, IPCEvent},
    lock::acquire_worker_lock,
};
use loadfast_ipc::IPCClient;
use colored::Colorize;
use anyhow::{bail, Result};
use std::path::Path;

pub fn new() -> CliModule {
    CliModule {
        requires_paths: true,
        subcommand: "sync".to_string(),
        entry: sync_main,
        ..Default::default()
    }
}

fn sync_main(args: CliModuleArgs) -> i32 {
    let cli_args = args.cli_args.expect("missing cli_args");
    let paths = args.paths.expect("missing paths");

    if cli_args.subcommand_matches("now").is_some() {
        return handle_sync_now(&paths);
    } else if cli_args.subcommand_matches("status").is_some() {
        return handle_sync_status(&paths);
    } else if cli_args.subcommand_matches("enable").is_some() {
        return handle_sync_enable(&paths);
    } else if cli_args.subcommand_matches("disable").is_some() {
        return handle_sync_disable(&paths);
    } else {
        eprintln!("Unknown sync command. Run `loadfast sync --help` for usage.");
        return 1;
    }
}

fn handle_sync_now(paths: &crate::path::Paths) -> i32 {
    println!("{}", "Triggering sync...".yellow());

    // Check if worker is running
    if acquire_worker_lock(&paths.runtime).is_some() {
        eprintln!();
        eprintln!("{} LoadFast is not running", "✗".red());
        eprintln!("Please start LoadFast first with: loadfast daemon");
        return 1;
    }

    // Check if user is authenticated
    match crate::sync::retrieve_token() {
        Ok(_) => {
            // Send sync command to worker via IPC
            if let Err(e) = send_sync_event(&paths.runtime, IPCEvent::SyncRequest) {
                eprintln!();
                eprintln!("{} Failed to send sync command: {:?}", "✗".red(), e);
                return 1;
            }

            println!();
            println!("{} {}", "✓".green().bold(), "Sync request sent successfully".green().bold());
            println!();
            println!("LoadFast is synchronizing your snippets from loadfast.store");
            println!("Check the logs for details: loadfast log");
            0
        }
        Err(_) => {
            eprintln!();
            eprintln!("{} {}", "✗".red(), "Not authenticated".red());
            eprintln!("Please log in first with: loadfast auth login");
            1
        }
    }
}

fn handle_sync_status(paths: &crate::path::Paths) -> i32 {
    println!("{}", "LoadFast Sync Status".bold().blue());
    println!();

    // Check authentication status
    print!("Authentication: ");
    match crate::sync::retrieve_token() {
        Ok(token) => {
            println!("{}", "✓ Logged in".green());

            // Verify token
            let sync_config = loadfast_config::config::sync::SyncConfig::production();
            if let Ok(client) = loadfast_api_sync::ApiClient::new(sync_config.api_url.clone(), token) {
                let runtime = tokio::runtime::Runtime::new().unwrap();
                if let Ok(response) = runtime.block_on(client.verify_token()) {
                    if let Some(email) = response.email {
                        println!("  Account: {}", email.cyan());
                    }
                    if response.has_access {
                        println!("  Access: {}", "✓ Enabled".green());
                    } else {
                        println!("  Access: {}", "✗ Disabled".red());
                    }
                }
            }
        }
        Err(_) => {
            println!("{}", "✗ Not logged in".red());
            println!();
            println!("Run `loadfast auth login` to authenticate");
            return 0;
        }
    }

    println!();

    // Check if worker is running
    print!("Worker Status: ");
    if acquire_worker_lock(&paths.runtime).is_some() {
        println!("{}", "✗ Not running".red());
        println!();
        println!("Start LoadFast with: loadfast daemon");
        return 0;
    } else {
        println!("{}", "✓ Running".green());
    }

    println!();

    // Check sync configuration from config files
    if let Ok((config_store, _, _)) = loadfast_config::load(&paths.config) {
        if let Some(sync_config) = config_store.default().sync_config() {
            print!("Sync Enabled: ");
            if sync_config.enabled {
                println!("{}", "✓ Yes".green());
                println!("Sync Interval: {} seconds", sync_config.sync_interval);
                println!("Sync on Startup: {}", if sync_config.sync_on_startup { "Yes" } else { "No" });
                println!("API Endpoint: {}", sync_config.api_url);
            } else {
                println!("{}", "✗ No".red());
                println!();
                println!("Enable sync in your config file or run: loadfast sync enable");
            }
        } else {
            println!("Sync Config: {}", "Not configured".yellow());
            println!();
            println!("Add sync configuration to your default.yml file");
        }
    } else {
        println!("Config: {}", "Could not load".red());
    }

    0
}

fn handle_sync_enable(paths: &crate::path::Paths) -> i32 {
    println!("{}", "Enabling sync...".yellow());

    // Check if worker is running
    if acquire_worker_lock(&paths.runtime).is_some() {
        eprintln!();
        eprintln!("{} LoadFast is not running", "✗".red());
        eprintln!("Please start LoadFast first with: loadfast daemon");
        return 1;
    }

    // Send enable sync command to worker via IPC
    if let Err(e) = send_sync_event(&paths.runtime, IPCEvent::SyncEnableRequest) {
        eprintln!();
        eprintln!("{} Failed to send enable command: {:?}", "✗".red(), e);
        return 1;
    }

    println!();
    println!("{} {}", "✓".green().bold(), "Sync enabled successfully".green().bold());
    println!();
    println!("LoadFast will now sync your snippets from loadfast.store");
    println!("Note: You may need to restart LoadFast for changes to fully take effect");
    0
}

fn handle_sync_disable(paths: &crate::path::Paths) -> i32 {
    println!("{}", "Disabling sync...".yellow());

    // Check if worker is running
    if acquire_worker_lock(&paths.runtime).is_some() {
        eprintln!();
        eprintln!("{} LoadFast is not running", "✗".red());
        eprintln!("Please start LoadFast first with: loadfast daemon");
        return 1;
    }

    // Send disable sync command to worker via IPC
    if let Err(e) = send_sync_event(&paths.runtime, IPCEvent::SyncDisableRequest) {
        eprintln!();
        eprintln!("{} Failed to send disable command: {:?}", "✗".red(), e);
        return 1;
    }

    println!();
    println!("{} {}", "✓".green().bold(), "Sync disabled successfully".green().bold());
    println!();
    println!("LoadFast will no longer sync with loadfast.store");
    println!("Note: You may need to restart LoadFast for changes to fully take effect");
    0
}

fn send_sync_event(runtime_path: &Path, event: IPCEvent) -> Result<()> {
    if acquire_worker_lock(runtime_path).is_some() {
        bail!("Worker process is not running, please start LoadFast first.")
    }

    let mut client = create_ipc_client_to_worker(runtime_path)?;
    client.send_async(event)
}
