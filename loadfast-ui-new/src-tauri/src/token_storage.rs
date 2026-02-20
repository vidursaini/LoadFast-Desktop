/*
 * LoadFast Secure Token Storage (Tauri Adapter)
 *
 * Handles secure storage of JWT tokens using platform-specific credential managers
 */

use std::io;
use thiserror::Error;

#[cfg(target_os = "macos")]
use security_framework::passwords::{delete_generic_password, get_generic_password, set_generic_password};

#[cfg(target_os = "windows")]
use windows::Win32::Security::Credentials::{
    CredDeleteW, CredReadW, CredWriteW, CREDENTIALW, CRED_FLAGS,
    CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
};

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
        println!("[LoadFast] Token stored securely in macOS Keychain");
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
            TargetName: windows::core::PWSTR(target_name.as_ptr() as *mut u16),
            Comment: windows::core::PWSTR::null(),
            LastWritten: Default::default(),
            CredentialBlobSize: credential_blob.len() as u32,
            CredentialBlob: credential_blob.as_ptr() as *mut u8,
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: std::ptr::null_mut(),
            TargetAlias: windows::core::PWSTR::null(),
            UserName: windows::core::PWSTR::null(),
        };

        unsafe {
            CredWriteW(&credential, 0)
                .map_err(|e| TokenStorageError::StoreFailed(e.to_string()))?;
        }

        println!("[LoadFast] Token stored securely in Windows Credential Manager");
        Ok(())
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        println!("[LoadFast] Token storage not implemented for this OS");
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
            CredReadW(
                windows::core::PCWSTR(target_name.as_ptr()),
                CRED_TYPE_GENERIC,
                Some(0),
                &mut credential,
            )
            .map_err(|e| {
                if e.code().0 as u32 == 0x80070490 {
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

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err(TokenStorageError::NotFound)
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

        println!("[LoadFast] Token deleted from macOS Keychain");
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
            CredDeleteW(
                windows::core::PCWSTR(target_name.as_ptr()),
                CRED_TYPE_GENERIC,
                None,
            )
            .map_err(|e| {
                if e.code().0 as u32 == 0x80070490 {
                    // ERROR_NOT_FOUND
                    TokenStorageError::NotFound
                } else {
                    TokenStorageError::DeleteFailed(e.to_string())
                }
            })?;
        }

        println!("[LoadFast] Token deleted from Windows Credential Manager");
        Ok(())
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Ok(())
    }
}
