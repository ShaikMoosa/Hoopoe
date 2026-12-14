//! `hoopoe-mcp` speaks the Model Context Protocol over stdio, so an MCP client
//! can read and change the same workspace the desktop app uses. It keeps no
//! state of its own: every call opens the store on disk, and a write saves it
//! under the folder lock the app shares.
//!
//! The library is linked into the app, so `hoopoe.exe --mcp` is the server and
//! there is no second file to install. The `hoopoe-mcp` binary is kept for
//! development and for the smoke test.

mod server;
mod util;
mod views;

pub use server::HoopoeServer;

/// Serves the workspace in the folder Hoopoe keeps for this person, on the
/// process's own stdin and stdout. Blocks until the client closes the pipe.
pub fn run_stdio() -> Result<(), Box<dyn std::error::Error>> {
    let dir = hoopoe::model::workspace_dir()
        .ok_or("No Hoopoe workspace folder: LOCALAPPDATA (or APPDATA) is not set.")?;
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?;
    runtime.block_on(async move {
        use rmcp::{transport::stdio, ServiceExt};
        let service = HoopoeServer::new(dir).serve(stdio()).await?;
        service.waiting().await?;
        Ok::<(), Box<dyn std::error::Error>>(())
    })
}
