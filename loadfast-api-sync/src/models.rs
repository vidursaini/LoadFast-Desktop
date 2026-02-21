use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Represents a snippet in the LoadFast API format
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiSnippet {
    /// MongoDB _id field (optional for creation)
    #[serde(rename = "_id", skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,

    /// Trigger text (e.g., ".hello")
    pub trigger: String,

    /// Display label/name
    pub label: String,

    /// Snippet content (can include HTML and variables like {{name}})
    pub content: String,

    /// Category: "AI Prompts", "Templates", "Messages", "Code"
    pub category: String,

    /// Snippet type
    #[serde(rename = "type")]
    pub snippet_type: SnippetType,

    /// Is this snippet marked as favorite
    #[serde(rename = "isFavorite")]
    pub is_favorite: bool,

    /// Timestamp when created (optional, set by server)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<DateTime<Utc>>,

    /// Timestamp when last updated (optional, set by server)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<DateTime<Utc>>,
}

/// Snippet type enum
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SnippetType {
    Text,
    Code,
    Template,
    Message,
}

impl Default for SnippetType {
    fn default() -> Self {
        SnippetType::Text
    }
}

/// Response from token verification endpoint
#[derive(Debug, Deserialize)]
pub struct TokenVerifyResponse {
    #[serde(rename = "userId")]
    pub user_id: String,

    #[serde(rename = "hasAccess")]
    pub has_access: bool,

    pub email: Option<String>,

    #[serde(rename = "planType")]
    pub plan_type: Option<String>,

    #[serde(rename = "isSubscribed")]
    pub is_subscribed: Option<bool>,

    #[serde(rename = "subscriptionStatus")]
    pub subscription_status: Option<String>,

    #[serde(rename = "subscriptionPeriodEnd")]
    pub subscription_period_end: Option<DateTime<Utc>>,

    #[serde(rename = "isTrialing")]
    pub is_trialing: Option<bool>,

    #[serde(rename = "trialEndsAt")]
    pub trial_ends_at: Option<DateTime<Utc>>,

    #[serde(rename = "billingStartsAt")]
    pub billing_starts_at: Option<DateTime<Utc>>,

    #[serde(rename = "entitlementReason")]
    pub entitlement_reason: Option<String>,
}

/// Response from token refresh endpoint
#[derive(Debug, Deserialize)]
pub struct TokenRefreshResponse {
    pub token: String,
    pub expires_at: DateTime<Utc>,
}

/// Sync result containing statistics
#[derive(Debug, Clone)]
pub struct SyncResult {
    pub downloaded: usize,
    pub uploaded: usize,
    pub deleted: usize,
    pub conflicts: usize,
}

impl SyncResult {
    pub fn new() -> Self {
        Self {
            downloaded: 0,
            uploaded: 0,
            deleted: 0,
            conflicts: 0,
        }
    }
}

impl Default for SyncResult {
    fn default() -> Self {
        Self::new()
    }
}

/// Represents a pending change to sync
#[derive(Debug, Clone)]
pub enum PendingChange {
    Create(ApiSnippet),
    Update(ApiSnippet),
    Delete(String),
}
