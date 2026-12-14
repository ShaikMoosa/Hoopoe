//! The window's side of the bridge: it holds the workspace and answers the two
//! commands the web view calls. The rules themselves live in the core, so
//! they can be tested without a window.

use hoopoe_core::commands::Workspace;
use hoopoe_core::model;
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

    /// Applies one command and saves it under a single lock, so two commands
    /// cannot interleave. The folder lock is shared with the MCP server, and
    /// the store is read again first, so an edit either of them wrote since
    /// the last save is not overwritten. A change that cannot be written is
    /// reported rather than reported as kept.
    pub fn mutate(&self, command: Command) -> Result<Snapshot, String> {
        let mut workspace = self.workspace.lock().unwrap_or_else(|e| e.into_inner());
        let _folder_lock = workspace
            .dir()
            .map(model::lock_workspace)
            .transpose()
            .map_err(|e| format!("The workspace could not be locked: {e}"))?;
        workspace.reload_store();
        workspace.apply(command);
        workspace
            .save()
            .map_err(|e| format!("The workspace could not be saved: {e}"))?;
        Ok(workspace.snapshot())
    }
}
