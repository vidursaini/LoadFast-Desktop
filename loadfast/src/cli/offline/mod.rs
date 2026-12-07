/*
 * LoadFast offline-only CLI stubs
 *
 * LoadFast used to sync snippets with an online service. That service has
 * been shut down, so LoadFast now runs fully offline. These modules keep the
 * old `auth`, `sync` and `snippet` subcommands working, but they only print a
 * notice and never touch the network.
 */

use super::{CliModule, CliModuleArgs};

pub const OFFLINE_NOTICE: &str = "LoadFast now runs fully offline. Online accounts and cloud sync have been turned off.\n\
Your snippets are stored on this computer in the LoadFast config folder (run `loadfast path config` to see where).\n\
Edit them in the LoadFast settings window or directly in match/base.yml.";

fn offline_main(_args: CliModuleArgs) -> i32 {
    println!("{OFFLINE_NOTICE}");
    0
}

pub fn auth() -> CliModule {
    CliModule {
        requires_paths: false,
        subcommand: "auth".to_string(),
        entry: offline_main,
        ..Default::default()
    }
}

pub fn sync() -> CliModule {
    CliModule {
        requires_paths: false,
        subcommand: "sync".to_string(),
        entry: offline_main,
        ..Default::default()
    }
}

pub fn snippet() -> CliModule {
    CliModule {
        requires_paths: false,
        subcommand: "snippet".to_string(),
        entry: offline_main,
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_notice_mentions_offline_and_no_urls() {
        assert!(OFFLINE_NOTICE.contains("fully offline"));
        assert!(!OFFLINE_NOTICE.contains("http"));
        assert!(!OFFLINE_NOTICE.contains("loadfast.store"));
    }

    #[test]
    fn offline_modules_return_success() {
        for module in [auth(), sync(), snippet()] {
            assert_eq!((module.entry)(CliModuleArgs::default()), 0);
        }
    }
}
