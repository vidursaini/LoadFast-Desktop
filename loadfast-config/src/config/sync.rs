/*
 * LoadFast Sync Configuration
 *
 * This module handles configuration for cloud synchronization with loadfast.store
 */

use serde::{Deserialize, Serialize};

/// Sync configuration for LoadFast cloud synchronization
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SyncConfig {
    /// Whether sync is enabled
    #[serde(default = "default_enabled")]
    pub enabled: bool,

    /// API base URL (e.g., "https://loadfast.store")
    #[serde(default = "default_api_url")]
    pub api_url: String,

    /// Environment: "production" or "development"
    #[serde(default = "default_environment")]
    pub environment: String,

    /// Sync interval in seconds (default: 300 = 5 minutes)
    #[serde(default = "default_sync_interval")]
    pub sync_interval: u64,

    /// Whether to sync on startup
    #[serde(default = "default_sync_on_startup")]
    pub sync_on_startup: bool,

    /// Whether to push changes immediately when a snippet is modified locally
    #[serde(default = "default_sync_on_change")]
    pub sync_on_change: bool,

    /// Conflict resolution strategy
    #[serde(default)]
    pub conflict_resolution: ConflictResolution,

    /// Whether to enable offline mode (use cache when offline)
    #[serde(default = "default_offline_mode")]
    pub offline_mode: bool,

    /// Path to cache database (optional, will use default if not specified)
    pub cache_path: Option<String>,
}

/// Conflict resolution strategy for sync
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ConflictResolution {
    /// Server version wins (default)
    ServerWins,
    /// Local version wins
    LocalWins,
    /// Manual resolution required (future feature)
    Manual,
}

impl Default for ConflictResolution {
    fn default() -> Self {
        ConflictResolution::ServerWins
    }
}

impl Default for SyncConfig {
    fn default() -> Self {
        Self {
            enabled: default_enabled(),
            api_url: default_api_url(),
            environment: default_environment(),
            sync_interval: default_sync_interval(),
            sync_on_startup: default_sync_on_startup(),
            sync_on_change: default_sync_on_change(),
            conflict_resolution: ConflictResolution::default(),
            offline_mode: default_offline_mode(),
            cache_path: None,
        }
    }
}

// Default values
fn default_enabled() -> bool {
    true
}

fn default_api_url() -> String {
    "https://loadfast.store".to_string()
}

fn default_environment() -> String {
    "production".to_string()
}

fn default_sync_interval() -> u64 {
    300 // 5 minutes
}

fn default_sync_on_startup() -> bool {
    true
}

fn default_sync_on_change() -> bool {
    true
}

fn default_offline_mode() -> bool {
    true
}

impl SyncConfig {
    /// Create a new sync configuration
    pub fn new(api_url: String) -> Self {
        Self {
            api_url,
            ..Default::default()
        }
    }

    /// Create development configuration (localhost)
    pub fn development() -> Self {
        Self {
            api_url: "http://localhost:3000".to_string(),
            environment: "development".to_string(),
            ..Default::default()
        }
    }

    /// Create production configuration
    pub fn production() -> Self {
        Self {
            api_url: "https://loadfast.store".to_string(),
            environment: "production".to_string(),
            ..Default::default()
        }
    }

    /// Check if sync is enabled
    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    /// Check if in production environment
    pub fn is_production(&self) -> bool {
        self.environment == "production"
    }

    /// Check if in development environment
    pub fn is_development(&self) -> bool {
        self.environment == "development"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_sync_config() {
        let config = SyncConfig::default();
        assert_eq!(config.enabled, true);
        assert_eq!(config.api_url, "https://loadfast.store");
        assert_eq!(config.sync_interval, 300);
        assert_eq!(config.conflict_resolution, ConflictResolution::ServerWins);
    }

    #[test]
    fn test_development_config() {
        let config = SyncConfig::development();
        assert_eq!(config.api_url, "http://localhost:3000");
        assert_eq!(config.environment, "development");
        assert!(config.is_development());
        assert!(!config.is_production());
    }

    #[test]
    fn test_production_config() {
        let config = SyncConfig::production();
        assert_eq!(config.api_url, "https://loadfast.store");
        assert_eq!(config.environment, "production");
        assert!(config.is_production());
        assert!(!config.is_development());
    }
}
