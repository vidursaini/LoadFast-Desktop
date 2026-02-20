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

use loadfast_engine::{
    event::input::Key,
    process::{MatchResult, MatcherEvent},
};
use loadfast_match::regex::RegexMatcherState;
use loadfast_match::rolling::matcher::RollingMatcherState;

use enum_as_inner::EnumAsInner;

pub mod convert;
pub mod regex;
pub mod rolling;

#[derive(Clone, EnumAsInner)]
pub enum MatcherState<'a> {
    Rolling(RollingMatcherState<'a, i32>),
    Regex(RegexMatcherState),
}

pub fn convert_to_match_event(event: &MatcherEvent) -> loadfast_match::event::Event {
    match event {
        MatcherEvent::Key { key, chars } => loadfast_match::event::Event::Key {
            key: convert_to_match_key(key.clone()),
            chars: chars.to_owned(),
        },
        MatcherEvent::VirtualSeparator => loadfast_match::event::Event::VirtualSeparator,
    }
}

pub fn convert_to_engine_result(result: loadfast_match::MatchResult<i32>) -> MatchResult {
    MatchResult {
        id: result.id,
        trigger: result.trigger,
        left_separator: result.left_separator,
        right_separator: result.right_separator,
        args: result.vars,
    }
}

pub fn convert_to_match_key(key: Key) -> loadfast_match::event::Key {
    match key {
        Key::Alt => loadfast_match::event::Key::Alt,
        Key::CapsLock => loadfast_match::event::Key::CapsLock,
        Key::Control => loadfast_match::event::Key::Control,
        Key::Meta => loadfast_match::event::Key::Meta,
        Key::NumLock => loadfast_match::event::Key::NumLock,
        Key::Shift => loadfast_match::event::Key::Shift,
        Key::Enter => loadfast_match::event::Key::Enter,
        Key::Tab => loadfast_match::event::Key::Tab,
        Key::Space => loadfast_match::event::Key::Space,
        Key::ArrowDown => loadfast_match::event::Key::ArrowDown,
        Key::ArrowLeft => loadfast_match::event::Key::ArrowLeft,
        Key::ArrowRight => loadfast_match::event::Key::ArrowRight,
        Key::ArrowUp => loadfast_match::event::Key::ArrowUp,
        Key::End => loadfast_match::event::Key::End,
        Key::Home => loadfast_match::event::Key::Home,
        Key::PageDown => loadfast_match::event::Key::PageDown,
        Key::PageUp => loadfast_match::event::Key::PageUp,
        Key::Escape => loadfast_match::event::Key::Escape,
        Key::Backspace => loadfast_match::event::Key::Backspace,
        Key::F1 => loadfast_match::event::Key::F1,
        Key::F2 => loadfast_match::event::Key::F2,
        Key::F3 => loadfast_match::event::Key::F3,
        Key::F4 => loadfast_match::event::Key::F4,
        Key::F5 => loadfast_match::event::Key::F5,
        Key::F6 => loadfast_match::event::Key::F6,
        Key::F7 => loadfast_match::event::Key::F7,
        Key::F8 => loadfast_match::event::Key::F8,
        Key::F9 => loadfast_match::event::Key::F9,
        Key::F10 => loadfast_match::event::Key::F10,
        Key::F11 => loadfast_match::event::Key::F11,
        Key::F12 => loadfast_match::event::Key::F12,
        Key::F13 => loadfast_match::event::Key::F13,
        Key::F14 => loadfast_match::event::Key::F14,
        Key::F15 => loadfast_match::event::Key::F15,
        Key::F16 => loadfast_match::event::Key::F16,
        Key::F17 => loadfast_match::event::Key::F17,
        Key::F18 => loadfast_match::event::Key::F18,
        Key::F19 => loadfast_match::event::Key::F19,
        Key::F20 => loadfast_match::event::Key::F20,
        Key::Other(_) => loadfast_match::event::Key::Other,
        _ => loadfast_match::event::Key::Other,
    }
}
