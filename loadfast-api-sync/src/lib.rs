/*!
LoadFast API Sync - Cloud synchronization client for LoadFast

This crate provides functionality to sync snippets with the loadfast.store API,
including:
- HTTP client for API communication
- JWT token management
- Format conversion between API and Espanso Match structures
- CRUD operations (Create, Read, Update, Delete)
- Background sync management
- Conflict resolution

# Example

```no_run
use loadfast_api_sync::{ApiClient, api_to_match};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = ApiClient::new(
        "https://loadfast.store".to_string(),
        "your_jwt_token".to_string(),
    )?;

    // Verify token
    let user_info = client.verify_token().await?;
    println!("Authenticated as: {:?}", user_info.email);

    // Fetch snippets
    let snippets = client.fetch_snippets().await?;
    println!("Fetched {} snippets", snippets.len());

    // Convert to Espanso Match format
    for snippet in snippets {
        let match_obj = api_to_match(snippet)?;
        println!("Converted: {:?}", match_obj.label);
    }

    Ok(())
}
```
*/

pub mod client;
pub mod converter;
pub mod error;
pub mod models;

// Re-export main types
pub use client::ApiClient;
pub use converter::{api_to_match, match_to_api};
pub use error::{Result, SyncError};
pub use models::{ApiSnippet, PendingChange, SnippetType, SyncResult, TokenVerifyResponse};
