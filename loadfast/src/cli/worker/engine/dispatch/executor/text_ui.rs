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

use crate::path::Paths;
use loadfast_engine::dispatch::TextUIHandler;

use crate::gui::TextUI;

pub struct TextUIHandlerAdapter<'a> {
    text_ui: &'a dyn TextUI,
    paths: &'a Paths,
}

impl<'a> TextUIHandlerAdapter<'a> {
    pub fn new(text_ui: &'a dyn TextUI, paths: &'a Paths) -> Self {
        Self { text_ui, paths }
    }
}

impl TextUIHandler for TextUIHandlerAdapter<'_> {
    fn show_text(&self, title: &str, text: &str) -> anyhow::Result<()> {
        self.text_ui.show_text(title, text)?;
        Ok(())
    }

    fn show_logs(&self) -> anyhow::Result<()> {
        self.text_ui
            .show_file("Espanso Logs", &self.paths.runtime.join("espanso.log"))?;
        Ok(())
    }

    fn open_settings(&self) -> anyhow::Result<()> {
        log::info!("[LoadFast] Opening Settings UI...");

        // Try to find and launch the LoadFast UI binary
        // First, try the bundled UI inside the app bundle (macOS)
        #[cfg(target_os = "macos")]
        {
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(exe_dir) = exe_path.parent() {
                    // Check for LoadFastUI in the same directory as the daemon
                    let ui_path = exe_dir.join("LoadFastUI");
                    if ui_path.exists() {
                        log::info!("[LoadFast] Launching UI from: {:?}", ui_path);
                        match std::process::Command::new(&ui_path).spawn() {
                            Ok(_) => return Ok(()),
                            Err(e) => log::warn!("[LoadFast] Failed to launch UI: {}", e),
                        }
                    }

                    // Fallback: try desktoploadfast-ui-new (Tauri build name)
                    let ui_path_alt = exe_dir.join("desktoploadfast-ui-new");
                    if ui_path_alt.exists() {
                        log::info!("[LoadFast] Launching UI from: {:?}", ui_path_alt);
                        match std::process::Command::new(&ui_path_alt).spawn() {
                            Ok(_) => return Ok(()),
                            Err(e) => log::warn!("[LoadFast] Failed to launch UI: {}", e),
                        }
                    }
                }
            }

            // Try opening LoadFast.app via 'open' command (if installed separately)
            log::info!("[LoadFast] Trying to open LoadFast UI app...");
            if std::process::Command::new("open")
                .args(["-a", "LoadFast"])
                .spawn()
                .is_ok()
            {
                return Ok(());
            }
        }

        #[cfg(target_os = "windows")]
        {
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(exe_dir) = exe_path.parent() {
                    let ui_path = exe_dir.join("LoadFastUI.exe");
                    if ui_path.exists() {
                        log::info!("[LoadFast] Launching UI from: {:?}", ui_path);
                        match std::process::Command::new(&ui_path).spawn() {
                            Ok(_) => return Ok(()),
                            Err(e) => log::warn!("[LoadFast] Failed to launch UI: {}", e),
                        }
                    }
                }
            }
        }

        #[cfg(target_os = "linux")]
        {
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(exe_dir) = exe_path.parent() {
                    let ui_path = exe_dir.join("LoadFastUI");
                    if ui_path.exists() {
                        log::info!("[LoadFast] Launching UI from: {:?}", ui_path);
                        match std::process::Command::new(&ui_path).spawn() {
                            Ok(_) => return Ok(()),
                            Err(e) => log::warn!("[LoadFast] Failed to launch UI: {}", e),
                        }
                    }
                }
            }
        }

        log::error!("[LoadFast] Could not find LoadFast UI to launch");
        anyhow::bail!("Could not find LoadFast UI binary")
    }
}
