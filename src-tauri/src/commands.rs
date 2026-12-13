//! The window's side of the bridge: it holds the workspace and answers the two
//! commands the web view calls. The rules themselves live in the core, so
//! they can be tested without a window.

use hoopoe_core::commands::Workspace;
use std::sync::Mutex;

pub use hoopoe_core::commands::{Command, Snapshot};

pub struct AppState {
    workspace: Mutex<Workspace>,
}

impl AppState {
    /// The person's own workspace, read from the folder the app keeps it in.
    pub fn open() -> Self {
        AppState {
            workspace: Mutex::new(Workspace::open(None)),
        }
    }

    /// The sample workspace, for a picture run. It has no folder, so nothing
    /// the window does can reach the person's own issues.
    pub fn picture() -> Self {
        AppState {
            workspace: Mutex::new(Workspace::picture()),
        }
    }

    pub fn snapshot(&self) -> Snapshot {
        self.workspace
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .snapshot()
    }

    pub fn apply(&self, command: Command) {
        self.workspace
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .apply(command);
    }

    pub fn save(&self) {
        self.workspace
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .save();
    }
}
