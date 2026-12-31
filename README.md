# Fuso PDV

Desktop Point of Sale (POS) application built with Tauri 2, Rust, SQLite (`sqlx`), and React/TypeScript.

Features offline-first checkout, product catalog with FTS5 search and barcode/GTIN lookup, sales analytics, and Bling ERP synchronization.

## Project Structure

- `core/` — Rust domain library (`core-pdv`), repositories, services, and SQLite migrations (`core/migrations/`)
- `tauri-app/` — Tauri desktop shell and React UI (`tauri-app/ui/`)

## Requirements

- [Rust](https://www.rust-lang.org/tools/install)
- [Node.js](https://nodejs.org/) (npm)
- [Tauri v2 system prerequisites](https://v2.tauri.app/start/prerequisites/)

## How to Run

Install frontend dependencies:

```bash
cd tauri-app/ui
npm install
```

Start the app in development mode:

```bash
cd tauri-app/ui
npm run tauri dev
```

Build a production bundle:

```bash
cd tauri-app/ui
npm run tauri build
```

## Database & Tests

- SQLite migrations live in `core/migrations/` and run automatically on startup.
- Run core tests:

```bash
cargo test -p core-pdv --lib
```
