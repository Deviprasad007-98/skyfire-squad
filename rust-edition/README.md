# Skyfire Squad — Rust Edition (`axum` + `tokio`)

A drop-in Rust rewrite of the authoritative **Skyfire Squad** multiplayer server and 60 Hz physics simulation, reusing the exact same mobile/desktop frontend from `../public`.

## How to Build & Run (once Rust is installed)

Install Rust (GNU toolchain works without MSVC Build Tools):
```powershell
winget install Rustlang.Rust.GNU
```

Then run:
```powershell
cd rust-edition
cargo run --release
```

It listens on `http://localhost:3001` (or set `PORT=3000`).

> **Note:** In `../public/client.js`, click **⚙ Server Settings** and enter `ws://localhost:3001/ws` to point the frontend at the Rust WebSocket endpoint!
