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

use loadfast_ui::UIRemote;

use loadfast_engine::dispatch::ContextMenuHandler;

pub struct ContextMenuHandlerAdapter<'a> {
    remote: &'a dyn UIRemote,
}

impl<'a> ContextMenuHandlerAdapter<'a> {
    pub fn new(remote: &'a dyn UIRemote) -> Self {
        Self { remote }
    }
}

impl ContextMenuHandler for ContextMenuHandlerAdapter<'_> {
    fn show_context_menu(
        &self,
        items: &[loadfast_engine::event::ui::MenuItem],
    ) -> anyhow::Result<()> {
        let ui_menu_items: Vec<loadfast_ui::menu::MenuItem> =
            items.iter().map(convert_to_ui_menu_item).collect();
        let ui_menu = loadfast_ui::menu::Menu {
            items: ui_menu_items,
        };

        self.remote.show_context_menu(&ui_menu);

        Ok(())
    }
}

fn convert_to_ui_menu_item(
    item: &loadfast_engine::event::ui::MenuItem,
) -> loadfast_ui::menu::MenuItem {
    match item {
        loadfast_engine::event::ui::MenuItem::Simple(simple) => {
            loadfast_ui::menu::MenuItem::Simple(loadfast_ui::menu::SimpleMenuItem {
                id: simple.id,
                label: simple.label.clone(),
            })
        }
        loadfast_engine::event::ui::MenuItem::Sub(sub) => {
            loadfast_ui::menu::MenuItem::Sub(loadfast_ui::menu::SubMenuItem {
                label: sub.label.clone(),
                items: sub.items.iter().map(convert_to_ui_menu_item).collect(),
            })
        }
        loadfast_engine::event::ui::MenuItem::Separator => loadfast_ui::menu::MenuItem::Separator,
    }
}
