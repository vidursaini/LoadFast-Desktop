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

use loadfast_inject::{InjectionOptions, Injector};
use std::convert::TryInto;

use loadfast_engine::dispatch::KeyInjector;

use super::InjectParamsProvider;

pub struct KeyInjectorAdapter<'a> {
    injector: &'a dyn Injector,
    params_provider: &'a dyn InjectParamsProvider,
}

impl<'a> KeyInjectorAdapter<'a> {
    pub fn new(injector: &'a dyn Injector, params_provider: &'a dyn InjectParamsProvider) -> Self {
        Self {
            injector,
            params_provider,
        }
    }
}

impl KeyInjector for KeyInjectorAdapter<'_> {
    fn inject_sequence(&self, keys: &[loadfast_engine::event::input::Key]) -> anyhow::Result<()> {
        let params = self.params_provider.get();

        let injection_options = InjectionOptions {
            delay: params
                .key_delay
                .unwrap_or_else(|| InjectionOptions::default().delay.try_into().unwrap())
                .try_into()
                .unwrap(),
            disable_fast_inject: params.disable_x11_fast_inject,
            evdev_modifier_delay: params
                .evdev_modifier_delay
                .unwrap_or_else(|| {
                    InjectionOptions::default()
                        .evdev_modifier_delay
                        .try_into()
                        .unwrap()
                })
                .try_into()
                .unwrap(),
            x11_use_xdotool_fallback: params.x11_use_xdotool_backend,
        };

        let converted_keys: Vec<_> = keys.iter().map(convert_to_inject_key).collect();
        self.injector.send_keys(&converted_keys, injection_options)
    }
}

fn convert_to_inject_key(key: &loadfast_engine::event::input::Key) -> loadfast_inject::keys::Key {
    match key {
        loadfast_engine::event::input::Key::Alt => loadfast_inject::keys::Key::Alt,
        loadfast_engine::event::input::Key::CapsLock => loadfast_inject::keys::Key::CapsLock,
        loadfast_engine::event::input::Key::Control => loadfast_inject::keys::Key::Control,
        loadfast_engine::event::input::Key::Meta => loadfast_inject::keys::Key::Meta,
        loadfast_engine::event::input::Key::NumLock => loadfast_inject::keys::Key::NumLock,
        loadfast_engine::event::input::Key::Shift => loadfast_inject::keys::Key::Shift,
        loadfast_engine::event::input::Key::Enter => loadfast_inject::keys::Key::Enter,
        loadfast_engine::event::input::Key::Tab => loadfast_inject::keys::Key::Tab,
        loadfast_engine::event::input::Key::Space => loadfast_inject::keys::Key::Space,
        loadfast_engine::event::input::Key::ArrowDown => loadfast_inject::keys::Key::ArrowDown,
        loadfast_engine::event::input::Key::ArrowLeft => loadfast_inject::keys::Key::ArrowLeft,
        loadfast_engine::event::input::Key::ArrowRight => loadfast_inject::keys::Key::ArrowRight,
        loadfast_engine::event::input::Key::ArrowUp => loadfast_inject::keys::Key::ArrowUp,
        loadfast_engine::event::input::Key::End => loadfast_inject::keys::Key::End,
        loadfast_engine::event::input::Key::Home => loadfast_inject::keys::Key::Home,
        loadfast_engine::event::input::Key::PageDown => loadfast_inject::keys::Key::PageDown,
        loadfast_engine::event::input::Key::PageUp => loadfast_inject::keys::Key::PageUp,
        loadfast_engine::event::input::Key::Escape => loadfast_inject::keys::Key::Escape,
        loadfast_engine::event::input::Key::Backspace => loadfast_inject::keys::Key::Backspace,
        loadfast_engine::event::input::Key::F1 => loadfast_inject::keys::Key::F1,
        loadfast_engine::event::input::Key::F2 => loadfast_inject::keys::Key::F2,
        loadfast_engine::event::input::Key::F3 => loadfast_inject::keys::Key::F3,
        loadfast_engine::event::input::Key::F4 => loadfast_inject::keys::Key::F4,
        loadfast_engine::event::input::Key::F5 => loadfast_inject::keys::Key::F5,
        loadfast_engine::event::input::Key::F6 => loadfast_inject::keys::Key::F6,
        loadfast_engine::event::input::Key::F7 => loadfast_inject::keys::Key::F7,
        loadfast_engine::event::input::Key::F8 => loadfast_inject::keys::Key::F8,
        loadfast_engine::event::input::Key::F9 => loadfast_inject::keys::Key::F9,
        loadfast_engine::event::input::Key::F10 => loadfast_inject::keys::Key::F10,
        loadfast_engine::event::input::Key::F11 => loadfast_inject::keys::Key::F11,
        loadfast_engine::event::input::Key::F12 => loadfast_inject::keys::Key::F12,
        loadfast_engine::event::input::Key::F13 => loadfast_inject::keys::Key::F13,
        loadfast_engine::event::input::Key::F14 => loadfast_inject::keys::Key::F14,
        loadfast_engine::event::input::Key::F15 => loadfast_inject::keys::Key::F15,
        loadfast_engine::event::input::Key::F16 => loadfast_inject::keys::Key::F16,
        loadfast_engine::event::input::Key::F17 => loadfast_inject::keys::Key::F17,
        loadfast_engine::event::input::Key::F18 => loadfast_inject::keys::Key::F18,
        loadfast_engine::event::input::Key::F19 => loadfast_inject::keys::Key::F19,
        loadfast_engine::event::input::Key::F20 => loadfast_inject::keys::Key::F20,
        loadfast_engine::event::input::Key::Numpad0 => loadfast_inject::keys::Key::Numpad0,
        loadfast_engine::event::input::Key::Numpad1 => loadfast_inject::keys::Key::Numpad1,
        loadfast_engine::event::input::Key::Numpad2 => loadfast_inject::keys::Key::Numpad2,
        loadfast_engine::event::input::Key::Numpad3 => loadfast_inject::keys::Key::Numpad3,
        loadfast_engine::event::input::Key::Numpad4 => loadfast_inject::keys::Key::Numpad4,
        loadfast_engine::event::input::Key::Numpad5 => loadfast_inject::keys::Key::Numpad5,
        loadfast_engine::event::input::Key::Numpad6 => loadfast_inject::keys::Key::Numpad6,
        loadfast_engine::event::input::Key::Numpad7 => loadfast_inject::keys::Key::Numpad7,
        loadfast_engine::event::input::Key::Numpad8 => loadfast_inject::keys::Key::Numpad8,
        loadfast_engine::event::input::Key::Numpad9 => loadfast_inject::keys::Key::Numpad9,
        loadfast_engine::event::input::Key::Other(raw) => loadfast_inject::keys::Key::Raw(*raw),
    }
}
