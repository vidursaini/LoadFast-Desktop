/*
 * LoadFast Secure Token Storage
 *
 * Handles secure storage of JWT tokens using platform-specific credential managers
 */

use std::io;
use thiserror::Error;

#[cfg(target_os = "macos")]
use security_framework::passwords::{delete_generic_password, get_generic_password, set_generic_password};

#[cfg(target_os = "windows")]
use windows::Win32::Security::Credentials::{
    CredDeleteW, CredReadW, CredWriteW, CREDENTIALW, CRED_FLAGS, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
};
#[cfg(target_os = "windows")]
use windows::core::{PCWSTR, PWSTR};

#[cfg(target_os = "linux")]
use secret_service::{EncryptionType, SecretService};

const SERVICE_NAME: &str = "LoadFast";
const TOKEN_ACCOUNT: &str = "api_token";

#[derive(Error, Debug)]
pub enum TokenStorageError {
    #[error("Token not found")]
    NotFound,

    #[error("Failed to store token: {0}")]
    StoreFailed(String),

    #[error("Failed to retrieve token: {0}")]
    RetrieveFailed(String),

    #[error("Failed to delete token: {0}")]
    DeleteFailed(String),

    #[error("IO error: {0}")]
    IoError(#[from] io::Error),
}

pub type Result<T> = std::result::Result<T, TokenStorageError>;

/// Store JWT token securely in system credential manager
pub fn store_token(token: &str) -> Result<()> {
    #[cfg(target_os = "macos")]
    {
        set_generic_password(SERVICE_NAME, TOKEN_ACCOUNT, token.as_bytes())
            .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;
        log::info!("[LoadFast] Token stored securely in macOS Keychain");
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;

        let target_name: Vec<u16> = OsStr::new(&format!("{}:{}", SERVICE_NAME, TOKEN_ACCOUNT))
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let credential_blob: Vec<u8> = token.as_bytes().to_vec();

        let credential = CREDENTIALW {
            Flags: CRED_FLAGS(0),
            Type: CRED_TYPE_GENERIC,
            TargetName: PWSTR(target_name.as_ptr() as *mut u16),
            Comment: PWSTR::null(),
            LastWritten: Default::default(),
            CredentialBlobSize: credential_blob.len() as u32,
            CredentialBlob: credential_blob.as_ptr() as *mut u8,
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: std::ptr::null_mut(),
            TargetAlias: PWSTR::null(),
            UserName: PWSTR::null(),
        };

        unsafe {
            CredWriteW(&credential, 0)
                .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;
        }

        log::info!("[LoadFast] Token stored securely in Windows Credential Manager");
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let ss = SecretService::new(EncryptionType::Dh)
            .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;

        let collection = ss
            .get_default_collection()
            .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;

        if collection.is_locked()
            .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?
        {
            collection
                .unlock()
                .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;
        }

        let mut attributes = std::collections::HashMap::new();
        attributes.insert("service", SERVICE_NAME);
        attributes.insert("account", TOKEN_ACCOUNT);

        collection
            .create_item(
                &format!("{} API Token", SERVICE_NAME),
                attributes,
                token.as_bytes(),
                true, // replace existing
                "text/plain",
            )
            .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;

        log::info!("[LoadFast] Token stored securely in Linux Secret Service");
        Ok(())
    }
}

/// Retrieve JWT token from system credential manager
pub fn retrieve_token() -> Result<String> {
    #[cfg(target_os = "macos")]
    {
        let password = get_generic_password(SERVICE_NAME, TOKEN_ACCOUNT)
            .map_err(|e| {
                if e.to_string().contains("not found") {
                    TokenStorageError::NotFound
                } else {
                    TokenStorageError::RetrieveFailed(e.to_string())
                }
            })?;

        String::from_utf8(password.to_vec())
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))
    }

    #[cfg(target_os = "windows")]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use std::slice;

        let target_name: Vec<u16> = OsStr::new(&format!("{}:{}", SERVICE_NAME, TOKEN_ACCOUNT))
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let mut credential: *mut CREDENTIALW = std::ptr::null_mut();

        unsafe {
            CredReadW(PCWSTR(target_name.as_ptr()), CRED_TYPE_GENERIC, Some(0), &mut credential)
                .map_err(|e| {
                    if e.code().0 == 0x80070490u32 as i32 {
                        // ERROR_NOT_FOUND
                        TokenStorageError::NotFound
                    } else {
                        TokenStorageError::RetrieveFailed(e.to_string())
                    }
                })?;

            if credential.is_null() {
                return Err(TokenStorageError::NotFound);
            }

            let cred_ref = &*credential;
            let blob_slice = slice::from_raw_parts(
                cred_ref.CredentialBlob,
                cred_ref.CredentialBlobSize as usize,
            );

            String::from_utf8(blob_slice.to_vec())
                .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))
        }
    }

    #[cfg(target_os = "linux")]
    {
        let ss = SecretService::new(EncryptionType::Dh)
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))?;

        let collection = ss
            .get_default_collection()
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))?;

        if collection.is_locked()
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))?
        {
            collection
                .unlock()
                .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))?;
        }

        let mut attributes = std::collections::HashMap::new();
        attributes.insert("service", SERVICE_NAME);
        attributes.insert("account", TOKEN_ACCOUNT);

        let items = collection
            .search_items(attributes)
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))?;

        if items.is_empty() {
            return Err(TokenStorageError::NotFound);
        }

        let secret = items[0]
            .get_secret()
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))?;

        String::from_utf8(secret)
            .map_err(|e| TokenStorageError::RetrieveFailed(e.to_string()))
    }
}

/// Delete JWT token from system credential manager
pub fn delete_token() -> Result<()> {
    #[cfg(target_os = "macos")]
    {
        delete_generic_password(SERVICE_NAME, TOKEN_ACCOUNT)
            .map_err(|e| {
                if e.to_string().contains("not found") {
                    TokenStorageError::NotFound
                } else {
                    TokenStorageError::DeleteFailed(e.to_string())
                }
            })?;

        log::info!("[LoadFast] Token deleted from macOS Keychain");
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;

        let target_name: Vec<u16> = OsStr::new(&format!("{}:{}", SERVICE_NAME, TOKEN_ACCOUNT))
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        unsafe {
            CredDeleteW(PCWSTR(target_name.as_ptr()), CRED_TYPE_GENERIC, None)
                .map_err(|e| {
                    if e.code().0 == 0x80070490u32 as i32 {
                        // ERROR_NOT_FOUND
                        TokenStorageError::NotFound
                    } else {
                        TokenStorageError::DeleteFailed(e.to_string())
                    }
                })?;
        }

        log::info!("[LoadFast] Token deleted from Windows Credential Manager");
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let ss = SecretService::new(EncryptionType::Dh)
            .map_err(|e| TokenStorageError::DeleteFailed(e.to_string()))?;

        let collection = ss
            .get_default_collection()
            .map_err(|e| TokenStorageError::DeleteFailed(e.to_string()))?;

        if collection.is_locked()
            .map_err(|e| TokenStorageError::DeleteFailed(e.to_string()))?
        {
            collection
                .unlock()
                .map_err(|e| TokenStorageError::DeleteFailed(e.to_string()))?;
        }

        let mut attributes = std::collections::HashMap::new();
        attributes.insert("service", SERVICE_NAME);
        attributes.insert("account", TOKEN_ACCOUNT);

        let items = collection
            .search_items(attributes)
            .map_err(|e| TokenStorageError::DeleteFailed(e.to_string()))?;

        if items.is_empty() {
            return Err(TokenStorageError::NotFound);
        }

        for item in items {
            item.delete()
                .map_err(|e| TokenStorageError::DeleteFailed(e.to_string()))?;
        }

        log::info!("[LoadFast] Token deleted from Linux Secret Service");
        Ok(())
    }
}

/// Check if a token is stored
pub fn has_token() -> bool {
    retrieve_token().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_token_storage_lifecycle() {
        let test_token = "test_jwt_token_12345";

        // Store
        assert!(store_token(test_token).is_ok());

        // Retrieve
        let retrieved = retrieve_token().unwrap();
        assert_eq!(retrieved, test_token);

        // Check
        assert!(has_token());

        // Delete
        assert!(delete_token().is_ok());

        // Verify deleted
        assert!(!has_token());
    }
}
