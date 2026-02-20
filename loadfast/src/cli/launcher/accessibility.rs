/*
 * This file is part of espanso.
 *
 * Copyright (C) 2019-2021 Federico Terzi
 *
 * espanso is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * espanso is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with espanso.  If not, see <https://www.gnu.org/licenses/>.
 */

#[cfg(not(target_os = "macos"))]
pub fn is_accessibility_enabled() -> bool {
    true
}

#[cfg(not(target_os = "macos"))]
pub fn prompt_enable_accessibility() -> bool {
    true
}

#[cfg(target_os = "macos")]
pub fn is_accessibility_enabled() -> bool {
    loadfast_mac_utils::check_accessibility()
}

#[cfg(target_os = "macos")]
pub fn prompt_enable_accessibility() -> bool {
    loadfast_mac_utils::prompt_accessibility()
}

/// Check whether Input Monitoring permission has been granted.
/// Required on macOS 10.15+ for keyboard event detection.
#[cfg(target_os = "macos")]
pub fn is_input_monitoring_enabled() -> bool {
    loadfast_mac_utils::check_input_monitoring()
}

#[cfg(not(target_os = "macos"))]
pub fn is_input_monitoring_enabled() -> bool {
    true
}

/// Check whether ALL required permissions (Accessibility + Input Monitoring) are enabled.
/// On macOS 10.15+, both are required for text expansion to work.
#[cfg(target_os = "macos")]
pub fn are_all_permissions_enabled() -> bool {
    is_accessibility_enabled() && is_input_monitoring_enabled()
}

#[cfg(not(target_os = "macos"))]
pub fn are_all_permissions_enabled() -> bool {
    true
}

/// Prompt the user to grant Input Monitoring permission.
#[cfg(target_os = "macos")]
pub fn prompt_enable_input_monitoring() {
    loadfast_mac_utils::prompt_input_monitoring()
}

#[cfg(not(target_os = "macos"))]
pub fn prompt_enable_input_monitoring() {
    // No-op on non-macOS
}
