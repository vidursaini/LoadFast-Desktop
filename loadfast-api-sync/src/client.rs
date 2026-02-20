use crate::error::{Result, SyncError};
use crate::models::{ApiSnippet, TokenRefreshResponse, TokenVerifyResponse};
use reqwest::{Client, StatusCode};
use std::time::Duration;

/// HTTP client for communicating with loadfast.store API
#[derive(Clone)]
pub struct ApiClient {
    base_url: String,
    token: String,
    http_client: Client,
}

impl ApiClient {
    async fn map_api_error(status: StatusCode, response: reqwest::Response) -> SyncError {
        let error_text = response.text().await.unwrap_or_default();
        if status.as_u16() == 402 {
            let reason = serde_json::from_str::<serde_json::Value>(&error_text)
                .ok()
                .and_then(|v| v.get("reason").and_then(|r| r.as_str()).map(str::to_string))
                .unwrap_or_else(|| "ENTITLEMENT_REQUIRED".to_string());
            return SyncError::EntitlementRequired { reason };
        }

        SyncError::ApiError {
            status: status.as_u16(),
            message: error_text,
        }
    }

    /// Create a new API client
    pub fn new(base_url: String, token: String) -> Result<Self> {
        let http_client = Client::builder()
            .timeout(Duration::from_secs(30))
            .connect_timeout(Duration::from_secs(10))
            .build()
            .map_err(|e| SyncError::NetworkError(e.to_string()))?;

        Ok(Self {
            base_url,
            token,
            http_client,
        })
    }

    /// Verify the current JWT token
    pub async fn verify_token(&self) -> Result<TokenVerifyResponse> {
        log::info!("[LoadFast] Verifying token with server...");

        let response = self
            .http_client
            .get(format!("{}/api/token", self.base_url))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .header("x-api-token", &self.token)
            .header("Cache-Control", "no-cache, no-store")
            .send()
            .await
            .map_err(|e| {
                log::error!("[LoadFast] Token verification request failed: {}", e);
                SyncError::NetworkError(e.to_string())
            })?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response
                .text()
                .await
                .unwrap_or_else(|_| "Unknown error".to_string());
            log::error!("[LoadFast] Token verification failed: {} - {}", status, error_text);
            return Err(SyncError::AuthenticationFailed(error_text));
        }

        let verify_response: TokenVerifyResponse = response.json().await.map_err(|e| {
            log::error!("[LoadFast] Failed to parse token verification response: {}", e);
            SyncError::NetworkError(e.to_string())
        })?;

        if !verify_response.has_access {
            return Err(SyncError::AuthenticationFailed(
                "User does not have access".to_string(),
            ));
        }

        log::info!("[LoadFast] Token verified successfully");
        Ok(verify_response)
    }

    /// Refresh the JWT token (future feature)
    pub async fn refresh_token(&self) -> Result<TokenRefreshResponse> {
        log::info!("[LoadFast] Refreshing token...");

        let response = self
            .http_client
            .post(format!("{}/api/auth/refresh", self.base_url))
            .header("Authorization", format!("Bearer {}", self.token))
            .header("Content-Type", "application/json")
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(SyncError::ApiError {
                status: status.as_u16(),
                message: error_text,
            });
        }

        let refresh_response: TokenRefreshResponse = response.json().await?;
        log::info!("[LoadFast] Token refreshed successfully");
        Ok(refresh_response)
    }

    /// Fetch all snippets from the API
    pub async fn fetch_snippets(&self) -> Result<Vec<ApiSnippet>> {
        self.fetch_snippets_with_retries(3).await
    }

    /// Fetch snippets with retry logic (3 attempts with exponential backoff)
    async fn fetch_snippets_with_retries(&self, max_retries: usize) -> Result<Vec<ApiSnippet>> {
        let mut retries = 0;
        let base_delay = Duration::from_secs(1);

        loop {
            match self.fetch_snippets_once().await {
                Ok(snippets) => {
                    log::info!("[LoadFast] Fetched {} snippets from server", snippets.len());
                    return Ok(snippets);
                }
                Err(e) => {
                    retries += 1;
                    if retries >= max_retries {
                        log::error!("[LoadFast] Failed to fetch snippets after {} retries", max_retries);
                        return Err(e);
                    }

                    let delay = base_delay * 2_u32.pow(retries as u32 - 1);
                    log::warn!(
                        "[LoadFast] Fetch failed (attempt {}/{}): {}. Retrying in {:?}...",
                        retries,
                        max_retries,
                        e,
                        delay
                    );
                    tokio::time::sleep(delay).await;
                }
            }
        }
    }

    /// Single attempt to fetch snippets
    async fn fetch_snippets_once(&self) -> Result<Vec<ApiSnippet>> {
        let response = self
            .http_client
            .get(format!("{}/api/snippets", self.base_url))
            .header("Authorization", format!("Bearer {}", self.token))
            .header("Cache-Control", "no-cache, no-store")
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(SyncError::ApiError {
                status: status.as_u16(),
                message: error_text,
            });
        }

        let snippets: Vec<ApiSnippet> = response.json().await?;
        Ok(snippets)
    }

    /// Create a new snippet on the server
    pub async fn create_snippet(&self, snippet: &ApiSnippet) -> Result<ApiSnippet> {
        log::info!("[LoadFast] Creating snippet: {}", snippet.trigger);

        let response = self
            .http_client
            .post(format!("{}/api/snippets", self.base_url))
            .header("Authorization", format!("Bearer {}", self.token))
            .header("Content-Type", "application/json")
            .header("Cache-Control", "no-cache, no-store")
            .json(snippet)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let mapped = Self::map_api_error(status, response).await;
            log::error!("[LoadFast] Failed to create snippet: {} - {:?}", status, mapped);
            return Err(mapped);
        }

        let created_snippet: ApiSnippet = response.json().await?;
        log::info!("[LoadFast] Snippet created successfully: {}", snippet.trigger);
        Ok(created_snippet)
    }

    /// Update an existing snippet on the server
    pub async fn update_snippet(&self, snippet: &ApiSnippet) -> Result<ApiSnippet> {
        log::info!("[LoadFast] Updating snippet: {}", snippet.trigger);

        let response = self
            .http_client
            .put(format!("{}/api/snippets", self.base_url))
            .header("Authorization", format!("Bearer {}", self.token))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .header("Cache-Control", "no-cache, no-store")
            .json(snippet)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let mapped = Self::map_api_error(status, response).await;
            log::error!("[LoadFast] Failed to update snippet: {} - {:?}", status, mapped);
            return Err(mapped);
        }

        let updated_snippet: ApiSnippet = response.json().await?;
        log::info!("[LoadFast] Snippet updated successfully: {}", snippet.trigger);
        Ok(updated_snippet)
    }

    /// Delete a snippet from the server
    pub async fn delete_snippet(&self, id: &str) -> Result<()> {
        log::info!("[LoadFast] Deleting snippet: {}", id);

        let response = self
            .http_client
            .delete(format!("{}/api/snippets", self.base_url))
            .header("Authorization", format!("Bearer {}", self.token))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .header("Cache-Control", "no-cache, no-store")
            .json(&serde_json::json!({ "id": id }))
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let mapped = Self::map_api_error(status, response).await;
            log::error!("[LoadFast] Failed to delete snippet: {} - {:?}", status, mapped);
            return Err(mapped);
        }

        log::info!("[LoadFast] Snippet deleted successfully: {}", id);
        Ok(())
    }

    /// Update the token
    pub fn set_token(&mut self, token: String) {
        self.token = token;
    }

    /// Get the current token
    pub fn token(&self) -> &str {
        &self.token
    }

    /// Get the base URL
    pub fn base_url(&self) -> &str {
        &self.base_url
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_client_creation() {
        let client = ApiClient::new(
            "https://loadfast.store".to_string(),
            "test_token".to_string(),
        );
        assert!(client.is_ok());
    }
}
