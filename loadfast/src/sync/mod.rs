/*
 * LoadFast Background Sync Manager
 *
 * Manages periodic synchronization of snippets with loadfast.store API
 */

mod token_storage;
pub use token_storage::{store_token, retrieve_token, delete_token, has_token, TokenStorageError};



use loadfast_api_sync::{api_to_match, ApiClient, ApiSnippet, SyncError, SyncResult};
use loadfast_config::config::sync::SyncConfig;
use loadfast_config::matches::{store::MatchStore, Match};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::task::JoinHandle;
use crossbeam::channel::Sender;
use tokio::sync::mpsc;

/// Commands that can be sent to the SyncManager
#[derive(Debug, Clone)]
pub enum SyncCommand {
    /// Trigger an immediate sync
    SyncNow,
    /// Enable automatic syncing
    Enable,
    /// Disable automatic syncing
    Disable,
    /// Shutdown the sync manager
    Shutdown,
}

/// Manages background synchronization with loadfast.store API
pub struct SyncManager {
    api_client: Arc<Mutex<ApiClient>>,
    sync_config: SyncConfig,
}

impl SyncManager {
    /// Create a new sync manager
    pub fn new(api_client: ApiClient, sync_config: SyncConfig) -> Self {
        Self {
            api_client: Arc::new(Mutex::new(api_client)),
            sync_config,
        }
    }

    /// Perform a single sync operation
    pub async fn sync_once<T: MatchStore>(
        &self,
        match_store: &mut T,
    ) -> Result<SyncResult, SyncError> {
        log::info!("[LoadFast] Starting sync operation...");

        // Fetch snippets from API
        let api_snippets = {
            let client = self.api_client.lock().unwrap().clone();
            client.fetch_snippets().await?
        };

        log::info!(
            "[LoadFast] Fetched {} snippets from API",
            api_snippets.len()
        );

        // Convert API snippets to Match format
        let mut matches = Vec::new();
        let mut conversion_errors = 0;

        for snippet in api_snippets {
            match api_to_match(snippet) {
                Ok(m) => matches.push(m),
                Err(e) => {
                    log::warn!("[LoadFast] Failed to convert snippet: {}", e);
                    conversion_errors += 1;
                }
            }
        }

        if conversion_errors > 0 {
            log::warn!(
                "[LoadFast] {} snippets failed conversion",
                conversion_errors
            );
        }

        // Update match store with remote matches
        match_store.set_remote_matches(matches.clone());

        let result = SyncResult {
            downloaded: matches.len(),
            uploaded: 0,
            deleted: 0,
            conflicts: 0,
        };

        log::info!(
            "[LoadFast] Sync complete: {} snippets downloaded",
            result.downloaded
        );

        Ok(result)
    }

    /// Start background sync loop
    pub fn spawn_background_sync<T: MatchStore + Send + 'static>(
        self,
        match_store: Arc<Mutex<T>>,
    ) -> JoinHandle<()> {
        let sync_interval = Duration::from_secs(self.sync_config.sync_interval);

        tokio::spawn(async move {
            log::info!(
                "[LoadFast] Starting background sync (interval: {:?})",
                sync_interval
            );

            // Initial sync on startup if configured
            if self.sync_config.sync_on_startup {
                log::info!("[LoadFast] Performing initial sync...");
                match self.fetch_and_convert_snippets().await {
                    Ok(matches) => {
                        let mut store = match_store.lock().unwrap();
                        store.set_remote_matches(matches);
                        log::info!("[LoadFast] Initial sync successful");
                    }
                    Err(e) => {
                        log::error!("[LoadFast] Initial sync failed: {}", e);
                    }
                }
            }

            // Background sync loop
            let mut interval = tokio::time::interval(sync_interval);
            loop {
                interval.tick().await;

                log::debug!("[LoadFast] Background sync triggered");
                match self.fetch_and_convert_snippets().await {
                    Ok(matches) => {
                        let count = matches.len();
                        let mut store = match_store.lock().unwrap();
                        store.set_remote_matches(matches);
                        log::info!(
                            "[LoadFast] Background sync successful: {} downloaded",
                            count
                        );
                    }
                    Err(e) => {
                        log::error!("[LoadFast] Background sync failed: {}", e);
                        // Continue despite errors - will retry on next interval
                    }
                }
            }
        })
    }

    /// Verify token and check if sync is possible
    pub async fn verify_auth(&self) -> Result<bool, SyncError> {
        let client = self.api_client.lock().unwrap();
        match client.verify_token().await {
            Ok(response) => {
                log::info!(
                    "[LoadFast] Authentication verified for user: {:?}",
                    response.email
                );
                Ok(response.has_access)
            }
            Err(e) => {
                log::error!("[LoadFast] Authentication verification failed: {}", e);
                Err(e)
            }
        }
    }

    /// Push a local snippet change to the API
    pub async fn push_snippet_create(&self, snippet: ApiSnippet) -> Result<ApiSnippet, SyncError> {
        let client = self.api_client.lock().unwrap();
        client.create_snippet(&snippet).await
    }

    /// Push a snippet update to the API
    pub async fn push_snippet_update(&self, snippet: ApiSnippet) -> Result<ApiSnippet, SyncError> {
        let client = self.api_client.lock().unwrap();
        client.update_snippet(&snippet).await
    }

    /// Push a snippet deletion to the API
    pub async fn push_snippet_delete(&self, id: &str) -> Result<(), SyncError> {
        let client = self.api_client.lock().unwrap();
        client.delete_snippet(id).await
    }

    /// Get sync configuration
    pub fn config(&self) -> &SyncConfig {
        &self.sync_config
    }

    /// Start background sync with channel-based communication
    /// Returns a tuple of (join handle, command sender)
    /// Sends Vec<Match> updates via the provided sender
    /// Accepts sync commands via the returned command sender
    pub fn spawn_background_sync_with_channel(
        self,
        update_sender: Sender<Vec<Match>>,
    ) -> (JoinHandle<()>, mpsc::Sender<SyncCommand>) {
        let sync_interval = Duration::from_secs(self.sync_config.sync_interval);
        let (cmd_tx, mut cmd_rx) = mpsc::channel::<SyncCommand>(32);

        let handle = tokio::spawn(async move {
            log::info!(
                "[LoadFast] Starting background sync with channel (interval: {:?})",
                sync_interval
            );

            let mut sync_enabled = self.sync_config.enabled;

            // Initial sync on startup if configured
            if self.sync_config.sync_on_startup && sync_enabled {
                log::info!("[LoadFast] Performing initial sync...");
                match self.fetch_and_convert_snippets().await {
                    Ok(matches) => {
                        if let Err(e) = update_sender.send(matches.clone()) {
                            log::error!("[LoadFast] Failed to send initial sync update: {}", e);
                        } else {
                            log::info!("[LoadFast] Initial sync: {} snippets fetched", matches.len());
                        }
                    }
                    Err(e) => {
                        log::error!("[LoadFast] Initial sync failed: {}", e);
                    }
                }
            }

            // Background sync loop with command handling
            let mut interval = tokio::time::interval(sync_interval);
            loop {
                tokio::select! {
                    // Periodic sync timer
                    _ = interval.tick() => {
                        if sync_enabled {
                            log::debug!("[LoadFast] Background sync triggered");
                            match self.fetch_and_convert_snippets().await {
                                Ok(matches) => {
                                    if let Err(e) = update_sender.send(matches.clone()) {
                                        log::error!("[LoadFast] Failed to send sync update: {}", e);
                                        // If the receiver is gone, exit the sync loop
                                        break;
                                    } else {
                                        log::info!(
                                            "[LoadFast] Background sync successful: {} downloaded",
                                            matches.len()
                                        );
                                    }
                                }
                                Err(e) => {
                                    log::error!("[LoadFast] Background sync failed: {}", e);
                                    // Continue despite errors - will retry on next interval
                                }
                            }
                        }
                    }

                    // Handle incoming commands
                    Some(cmd) = cmd_rx.recv() => {
                        match cmd {
                            SyncCommand::SyncNow => {
                                log::info!("[LoadFast] Manual sync requested");
                                match self.fetch_and_convert_snippets().await {
                                    Ok(matches) => {
                                        if let Err(e) = update_sender.send(matches.clone()) {
                                            log::error!("[LoadFast] Failed to send manual sync update: {}", e);
                                        } else {
                                            log::info!(
                                                "[LoadFast] Manual sync successful: {} downloaded",
                                                matches.len()
                                            );
                                        }
                                    }
                                    Err(e) => {
                                        log::error!("[LoadFast] Manual sync failed: {}", e);
                                    }
                                }
                            }
                            SyncCommand::Enable => {
                                log::info!("[LoadFast] Sync enabled");
                                sync_enabled = true;
                                // Trigger immediate sync on enable
                                match self.fetch_and_convert_snippets().await {
                                    Ok(matches) => {
                                        if let Err(e) = update_sender.send(matches.clone()) {
                                            log::error!("[LoadFast] Failed to send sync update after enable: {}", e);
                                        } else {
                                            log::info!("[LoadFast] Sync on enable: {} downloaded", matches.len());
                                        }
                                    }
                                    Err(e) => {
                                        log::error!("[LoadFast] Sync on enable failed: {}", e);
                                    }
                                }
                            }
                            SyncCommand::Disable => {
                                log::info!("[LoadFast] Sync disabled");
                                sync_enabled = false;
                            }
                            SyncCommand::Shutdown => {
                                log::info!("[LoadFast] Sync manager shutting down");
                                break;
                            }
                        }
                    }
                }
            }

            log::info!("[LoadFast] Background sync task exiting");
        });

        (handle, cmd_tx)
    }

    /// Helper method to fetch and convert snippets from API
    async fn fetch_and_convert_snippets(&self) -> Result<Vec<Match>, SyncError> {
        let api_snippets = {
            let client = self.api_client.lock().unwrap().clone();
            client.fetch_snippets().await?
        };

        log::debug!("[LoadFast] Fetched {} snippets from API", api_snippets.len());

        let mut matches = Vec::new();
        let mut conversion_errors = 0;

        for snippet in api_snippets {
            match api_to_match(snippet) {
                Ok(m) => matches.push(m),
                Err(e) => {
                    log::warn!("[LoadFast] Failed to convert snippet: {}", e);
                    conversion_errors += 1;
                }
            }
        }

        if conversion_errors > 0 {
            log::warn!(
                "[LoadFast] {} snippets failed conversion",
                conversion_errors
            );
        }

        Ok(matches)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_sync_manager_creation() {
        let config = SyncConfig::development();
        let client = ApiClient::new(
            config.api_url.clone(),
            "test_token".to_string(),
        )
        .unwrap();

        let manager = SyncManager::new(client, config);
        assert_eq!(manager.config().sync_interval, 300);
    }
}
