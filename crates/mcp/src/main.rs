//! The standalone server, for development and the smoke test. The app runs
//! the same code with `hoopoe.exe --mcp`.

fn main() -> Result<(), Box<dyn std::error::Error>> {
    hoopoe_mcp::run_stdio()
}
