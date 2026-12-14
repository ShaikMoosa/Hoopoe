//! `hoopoe-mcp` speaks the Model Context Protocol over stdio, so an MCP client
//! can read and change the same workspace the desktop app uses. It keeps no
//! state of its own: every call opens the store on disk, and a write saves it
//! under the folder lock the app shares.

mod server;
mod util;
mod views;

use rmcp::{transport::stdio, ServiceExt};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dir = hoopoe::model::workspace_dir()
        .ok_or("No Hoopoe workspace folder: LOCALAPPDATA (or APPDATA) is not set.")?;
    let service = server::HoopoeServer::new(dir).serve(stdio()).await?;
    service.waiting().await?;
    Ok(())
}
