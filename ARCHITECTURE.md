# System Architecture - Fuso POS (Point of Sale)

This document provides a comprehensive architectural breakdown of the **Fuso POS** desktop application. Fuso POS is a desktop-based Point of Sale and inventory management solution built with Tauri, Rust, React, and SQLite, featuring a native integration with the Bling ERP v3 API.

---

## 1. High-Level System Context (Level 1 C4)

The diagram below shows the high-level boundaries of the Fuso POS desktop application, its human operators, and its external dependencies (the store customer and the Bling ERP).

```mermaid
graph TB
    subgraph System Boundary
        FusoPOS["Fuso POS App (Tauri Desktop App)"]
    end
    
    Operator["Cashier / POS Operator"] -->|Operates POS, registers items, manages catalog| FusoPOS
    Customer["Store Customer"] -->|Receives PIX QR Code / pays| FusoPOS
    FusoPOS -->|Syncs products & financial ledger| BlingERP["Bling ERP (External System)"]
    
    style FusoPOS fill:#f96,stroke:#333,stroke-width:2px;
    style Operator fill:#9cf,stroke:#333,stroke-dasharray: 5 5;
    style BlingERP fill:#9bf,stroke:#333;
```

- **Cashier / POS Operator**: Uses the app interface to register products, scan items, execute checkouts, view local sales history, and configure ERP integrations.
- **Store Customer**: Interacts with the physical POS by receiving a generated PIX copy-paste payload or scanning a QR code from the operator's monitor.
- **Bling ERP**: The external centralized system of record. Fuso POS imports inventory (products, SKUs, pricing) and exports daily sales transactions (accounts receivable logs).

---

## 2. Container Architecture (Level 2 C4)

Fuso POS is structured as a hybrid desktop container. The front-end renders in a system webview, communicating with a native Rust core over an IPC (Inter-Process Communication) bridge.

```mermaid
graph TB
    subgraph "Fuso POS (Tauri Desktop Container)"
        Frontend["React UI Frontend<br>(TS, Vite, Tailwind CSS v4, React Query)<br>Runs inside Webview"]
        TauriShell["Tauri Rust Container<br>(App State, IPC Gateway, Deep Link Handler)"]
        SQLite["SQLite Database (pdv.db)<br>Local File Storage"]
    end
    
    Operator["Cashier"] -->|Clicks / Scans| Frontend
    Frontend -->|IPC Invokes / Event Listeners| TauriShell
    TauriShell -->|SQLx Queries / Transactions| SQLite
    TauriShell -->|REST / HTTPS Calls (OAuth 2.0 & APIs)| Bling["Bling ERP API v3"]
```

### Containers
1. **React UI Frontend**: A single-page web app built with React, Vite, and Tailwind CSS v4. It manages client state with TanStack React Query, routes using TanStack React Router, and renders dashboards with Recharts.
2. **Tauri Rust Container**: The native desktop broker. It sets up the thread executor runtime (Tokio), handles custom system schemas (`pdv://` deep linking protocol), maintains the SQLite connection pool, and manages dependency-injected services.
3. **SQLite Database (`pdv.db`)**: Local storage embedded in the operating system's standard application data directory. It runs fast, concurrent WAL-mode transactions to log checkouts and cache catalogs.

---

## 3. Component Design (Level 3 C4)

The application separates concerns using a clean Layered/Repository pattern inside the Rust core, exposed via a set of native Tauri command handlers.

```mermaid
graph TB
    subgraph "Tauri Commands (IPC Layer)"
        CatalogCmds["catalog_commands"]
        ProductCmds["product_commands"]
        SaleCmds["sale_commands"]
        DashCmds["dashboard_commands"]
    end
    
    subgraph "Core Engine (core-pdv Library)"
        CheckoutSvc["CheckoutService"]
        BlingSvc["BlingService"]
        AnalyticsSvc["AnalyticsService"]
        
        ProdRepo["SqliteProductRepository"]
        SaleRepo["SqliteSaleRepository"]
        DashRepo["SqliteDashboardRepository"]
    end
    
    CatalogCmds --> BlingSvc
    CatalogCmds --> ProdRepo
    ProductCmds --> ProdRepo
    SaleCmds --> CheckoutSvc
    SaleCmds --> BlingSvc
    SaleCmds --> SaleRepo
    DashCmds --> AnalyticsSvc
    
    CheckoutSvc --> SaleRepo
    AnalyticsSvc --> DashRepo
    BlingSvc --> ProdRepo
    BlingSvc --> SaleRepo
```

### Components
- **Tauri Commands**: Located in [tauri-app/src/commands/](file:///home/ghd8/Projects/pdv/tauri-app/src/commands/). They deserialize JSON client payloads and bind native calls to the core services.
- **CheckoutService**: Located in [core/src/services/checkout_service.rs](file:///home/ghd8/Projects/pdv/core/src/services/checkout_service.rs). Validates cart contents (quantities, pricing) and generates unique checkout UUIDs.
- **BlingService**: Located in [core/src/services/bling_service.rs](file:///home/ghd8/Projects/pdv/core/src/services/bling_service.rs). Houses OAuth 2.0 token expiration check/refresh logic, product imports, and ledger account pushes (`/contas/receber`).
- **AnalyticsService**: Located in [core/src/services/analytics_service.rs](file:///home/ghd8/Projects/pdv/core/src/services/analytics_service.rs). Calculates point-in-time metrics (Revenue, Transactions, AOV, and top sellers) by delegating queries to the database.
- **Repositories**: Traits defined in [core/src/repositories/mod.rs](file:///home/ghd8/Projects/pdv/core/src/repositories/mod.rs) and implemented in [product_repo.rs](file:///home/ghd8/Projects/pdv/core/src/repositories/product_repo.rs), [sale_repo.rs](file:///home/ghd8/Projects/pdv/core/src/repositories/sale_repo.rs), and [dashboard_repo.rs](file:///home/ghd8/Projects/pdv/core/src/repositories/dashboard_repo.rs). They manage pure SQL queries using `SQLx`.

---

## 4. Local Database Schema & Search Indexing

The schema resides in SQLite and is automatically created and migrated on startup inside [core/src/database.rs](file:///home/ghd8/Projects/pdv/core/src/database.rs).

```mermaid
erDiagram
    products {
        TEXT id PK
        TEXT sku UK
        TEXT name
        INTEGER price
        TEXT bling_id UK
        INTEGER is_active
        DATETIME created_at
        DATETIME updated_at
        DATETIME last_bling_sync
    }
    
    sales {
        TEXT id PK
        INTEGER total_amount
        TEXT sync_status
        TEXT payment_method
        DATETIME created_at
    }
    
    sale_items {
        TEXT id PK
        TEXT sale_id FK
        TEXT product_id FK
        TEXT custom_name
        INTEGER quantity
        INTEGER unit_price
        INTEGER subtotal
    }
    
    settings {
        TEXT key PK
        TEXT value
    }
    
    sales ||--o{ sale_items : "contains"
    products ||--o{ sale_items : "sold-as"
```

### Full-Text Search (FTS5) Engine
To facilitate high-performance, real-time catalog lookups (e.g., as the operator types or scans a barcode), Fuso POS utilizes a virtual SQLite FTS5 table `products_fts` paired with automatic database triggers:
- **`trg_products_ai`**: Fires `AFTER INSERT` on `products`. Feeds active product indexes directly into `products_fts`.
- **`trg_products_ad`**: Fires `AFTER DELETE` on `products`. Safely drops references from the search index.
- **`trg_products_au`**: Fires `AFTER UPDATE` on `products`. Synchronizes field updates (such as name or SKU changes) or handles toggles (deleting indexes if a product is deactivated, adding them back if reactivated).

Search queries in [product_repo.rs](file:///home/ghd8/Projects/pdv/core/src/repositories/product_repo.rs) split query terms (e.g., `"Coca Can"`) into wildcarded FTS matching instructions (`"Coca"* AND "Can"*`). If the FTS5 virtual lookup encounters an error or returns empty, the query automatically falls back to standard database `LIKE` clauses to ensure search continuity.

---

## 5. Key Control Loops & Dynamic Flows

### A. The POS Checkout Transaction
This sequence diagram charts the flow of adding items to a cart, selecting a payment method, and committing the transaction to the database.

```mermaid
sequenceDiagram
    autonumber
    actor Cashier
    participant UI as React UI (Frontend)
    participant IPC as Tauri IPC Commands
    participant CS as CheckoutService
    participant SR as SaleRepository (SQLite)

    Cashier->>UI: Scan SKU / Register Custom Item
    UI->>UI: Update Cart State & Calculate Total
    Cashier->>UI: Click "Finalizar Venda" & Select Payment
    alt PIX Chosen
        UI->>UI: Generate dynamic BRCode (CRC16 payload) & QR Code
    end
    UI->>IPC: Invoke "process_sale" (SaleItemInput[], payment_method)
    IPC->>CS: process_sale(items, payment_method)
    CS->>CS: Generate Sale UUID, validate pricing & quantities
    CS->>SR: create_sale(Sale, SaleItem[])
    Note over SR: Start SQLite Transaction
    SR->>SR: Insert Sales row (sync_status='pending')
    SR->>SR: Insert SaleItems rows
    Note over SR: Commit SQLite Transaction
    SR-->>CS: Return Ok(())
    CS-->>IPC: Return Ok(())
    IPC-->>UI: Return Success Response
    UI->>UI: Clear Cart, Toast Success, Refresh Dashboard Queries
```

### B. Bling ERP Product Import & Match Loop
When importing products from Bling, the system performs a multi-key comparison mapping to prevent duplicates and link items correctly.

```mermaid
sequenceDiagram
    autonumber
    actor Cashier
    participant UI as React UI (Frontend)
    participant IPC as Tauri IPC Commands
    participant BS as BlingService
    participant BR as ProductRepository (SQLite)
    participant API as Bling API v3

    Cashier->>UI: Click "Sincronizar Catálogo"
    UI->>IPC: Invoke "trigger_bling_catalog_pull"
    Note over IPC: Spawns async tokio worker thread
    IPC-->>UI: Return Ok(Immediate acknowledgment)
    loop Progress Callback
        IPC->>UI: Emit "bling-sync-progress" (status: 'processing', progress: 0.5)
    end
    IPC->>BS: import_products()
    BS->>BS: get_valid_access_token() (refreshes via OAuth if close to expiry)
    loop Paginated Request (100 items/page)
        BS->>API: GET /produtos (bearer_token, page)
        API-->>BS: Return Bling Product Data Payload
        loop For Each Product
            BS->>BR: upsert_from_bling(Product)
            Note over BR: Lookup: Check existing bling_id
            alt bling_id match found
                BR->>BR: Update existing local product details
            else Lookup: Check existing SKU
                BR->>BR: Update existing local product details & link bling_id
            else No matches
                BR->>BR: Insert new local product (generate UUID)
            end
        end
    end
    IPC->>UI: Emit "bling-sync-progress" (status: 'completed', progress: 1.0)
    UI->>UI: Invalidate TanStack Query caches, reload catalog table
```

### C. Bling ERP Financial Sync Loop (Daily Consolidation)
Sales are recorded locally with `sync_status = 'pending'`. When synced, pending sales are consolidated into a single accounts receivable entry posted to Bling.

```mermaid
sequenceDiagram
    autonumber
    actor Cashier
    participant UI as React UI (Frontend)
    participant IPC as Tauri IPC Commands
    participant BS as BlingService
    participant SR as SaleRepository (SQLite)
    participant API as Bling API v3

    Cashier->>UI: Click "Sincronizar Vendas"
    UI->>IPC: Invoke "trigger_bling_sales_sync"
    IPC->>BS: push_financial_movement()
    BS->>SR: get_pending_sales()
    SR-->>BS: Return list of (Sale, SaleItem[]) where sync_status in ('pending', 'failed')
    BS->>BS: Consolidate amounts to decimal BRL
    BS->>BS: Fetch local settings for Portador (Account) and Categoria (Category) IDs
    BS->>BS: get_or_create_contact_id("Consolidado Vendas POS")
    alt Contact not on Bling
        BS->>API: POST /contatos (create Contact "Consolidado Vendas POS")
        API-->>BS: Return contact_id
    end
    BS->>API: POST /contas/receber (BlingFinancialPayload)
    alt API Success
        API-->>BS: Return success HTTP 201
        BS->>SR: mark_as_synchronized(sale_ids)
        SR-->>BS: Return Ok
        BS-->>IPC: Return (count, total_synced)
        IPC-->>UI: Return BlingSyncSummary
        UI->>UI: Invalidate Dashboard & Today's Sales cache, show Success Toast
    else API Error
        API-->>BS: Return HTTP Error
        BS->>SR: mark_as_failed(sale_ids)
        SR-->>BS: Return Ok
        BS-->>IPC: Return Error
        IPC-->>UI: Return CommandError
        UI->>UI: Display Sync Error Modal / highlight failing sales
    end
```

---

## 6. IPC Interface Registry

This registry tracks the wiring between frontend components, Tauri IPC endpoints, and underlying native Rust operations:

| Frontend UI Context | TypeScript Invoker | Tauri Command / IPC Hook | Core Service / Repo Delegate | Affected DB Tables / External APIs |
| :--- | :--- | :--- | :--- | :--- |
| **POS Barcode Search** | `searchProducts(q)` | `search_products` | `product_repo::search` | `products` (FTS5 index) |
| **POS Quick Register** | `quickRegisterProduct(n,s,p)` | `quick_register_product` | `product_repo::insert` | `products` |
| **POS Checkout Button** | `processSale(items, pm)` | `process_sale` | `checkout_service::process_sale` | `sales`, `sale_items` |
| **Catalog Table Mount** | `fetchCatalogPage(l, o, s)` | `fetch_catalog_page` | `product_repo::get_paginated` | `products` |
| **Catalog Edit Save** | `updateProduct(payload)` | `update_product` | `product_repo::update` | `products` |
| **Catalog Item Toggle** | `toggleProductStatus(id, act)` | `toggle_product_status` | `product_repo::soft_delete` / `update` | `products` |
| **Dashboard Card Stats** | `getDashboardSummary()` | `get_dashboard_summary` | `dashboard_repo::get_summary` | `sales`, `sale_items` |
| **Dashboard Chart Mount** | `getHourlyAnalytics()` | `get_hourly_analytics` | `dashboard_repo::get_hourly_sales` | `sales` |
| **Dashboard Lists** | `getTopProducts()` | `get_top_products` | `dashboard_repo::get_top_products` | `sales`, `sale_items` |
| **Bling Config Code Redir** | `exchangeBlingCode(code)` | `exchange_bling_code` | `bling_service::exchange_code` | `settings` / `/oauth/token` |
| **Bling Mapping Dropdowns** | `fetchBlingPaymentMethods()` | `fetch_bling_payment_methods` | `bling_service::fetch_payment_methods` | `/formas-pagamentos` |

---

## 7. Project Directories and Code Map

- **`core/`**: Rust crate enclosing business modules and repository transactions.
  - [src/database.rs](file:///home/ghd8/Projects/pdv/core/src/database.rs) - Connection options, schema creation, triggers.
  - [src/models.rs](file:///home/ghd8/Projects/pdv/core/src/models.rs) - Database entity structs and analytics DTOs.
  - [src/repositories/](file:///home/ghd8/Projects/pdv/core/src/repositories/) - Interfaces and SQLx implementation files (`product_repo`, `sale_repo`, `dashboard_repo`).
  - [src/services/](file:///home/ghd8/Projects/pdv/core/src/services/) - High-level transactional scripts (`checkout_service`, `bling_service`, `analytics_service`).
- **`tauri-app/`**: Rust desktop packaging and application entry.
  - [src/main.rs](file:///home/ghd8/Projects/pdv/tauri-app/src/main.rs) - Execution trigger.
  - [src/lib.rs](file:///home/ghd8/Projects/pdv/tauri-app/src/lib.rs) - State initialization, DI registry, command mapping.
  - [src/commands/](file:///home/ghd8/Projects/pdv/tauri-app/src/commands/) - Tauri native IPC command routes.
  - [ui/](file:///home/ghd8/Projects/pdv/tauri-app/ui/) - Frontend React application workspace.
    - [src/App.tsx](file:///home/ghd8/Projects/pdv/tauri-app/ui/src/App.tsx) - Master UI view layer containing the routes and component layouts.
    - [src/lib/tauri.ts](file:///home/ghd8/Projects/pdv/tauri-app/ui/src/lib/tauri.ts) - Strongly typed RPC bindings.
