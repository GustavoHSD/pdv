-- Baseline schema for Fuso POS (SQLite)
-- Captures the initial database state so all future schema changes can be
-- managed as incremental sqlx migrations in core/migrations/.

-- ============================================================================
-- Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY NOT NULL,
    sku TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    barcode TEXT,
    bling_id TEXT UNIQUE,
    is_active INTEGER DEFAULT 1 NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_bling_sync DATETIME
);

CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY NOT NULL,
    total_amount INTEGER NOT NULL,
    sync_status TEXT CHECK(sync_status IN ('pending', 'synchronized', 'failed')) DEFAULT 'pending' NOT NULL,
    payment_method TEXT,
    discount_cents INTEGER DEFAULT 0 NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_items (
    id TEXT PRIMARY KEY NOT NULL,
    sale_id TEXT NOT NULL,
    product_id TEXT,
    custom_name TEXT,
    quantity INTEGER NOT NULL,
    unit_price INTEGER NOT NULL,
    subtotal INTEGER NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sale_syncs (
    id TEXT PRIMARY KEY NOT NULL,
    sale_id TEXT NOT NULL,
    sync_type TEXT CHECK(sync_type IN ('caixa', 'contas_receber')) NOT NULL,
    bling_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gtin_cache (
    gtin TEXT PRIMARY KEY NOT NULL,
    description TEXT NOT NULL,
    brand TEXT,
    category TEXT,
    image_url TEXT,
    source TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- ============================================================================
-- Default Settings
-- ============================================================================

INSERT OR IGNORE INTO settings (key, value)
VALUES ('bling_integration_enabled', '1');

-- ============================================================================
-- Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX IF NOT EXISTS idx_sales_sync_status ON sales(sync_status);
CREATE INDEX IF NOT EXISTS idx_sales_dash ON sales(created_at, total_amount, sync_status);
CREATE INDEX IF NOT EXISTS idx_sale_items_dash ON sale_items(product_id, quantity, subtotal);
CREATE INDEX IF NOT EXISTS idx_sale_syncs_sale_id ON sale_syncs(sale_id);

-- ============================================================================
-- Full-Text Search (FTS5) & Sync Triggers
-- ============================================================================

DROP TABLE IF EXISTS products_fts;

CREATE VIRTUAL TABLE products_fts USING fts5(
    id UNINDEXED,
    sku,
    name,
    barcode,
    content='products',
    content_rowid='rowid'
);

-- Populate FTS index for any pre-existing active products (idempotent on fresh DBs)
INSERT INTO products_fts(rowid, id, sku, name, barcode)
SELECT rowid, id, sku, name, barcode
FROM products
WHERE is_active = 1;

DROP TRIGGER IF EXISTS trg_products_ai;
CREATE TRIGGER trg_products_ai AFTER INSERT ON products WHEN new.is_active = 1 BEGIN
    INSERT INTO products_fts(rowid, id, sku, name, barcode)
    VALUES (new.rowid, new.id, new.sku, new.name, new.barcode);
END;

DROP TRIGGER IF EXISTS trg_products_ad;
CREATE TRIGGER trg_products_ad AFTER DELETE ON products WHEN old.is_active = 1 BEGIN
    INSERT INTO products_fts(products_fts, rowid, id, sku, name, barcode)
    VALUES ('delete', old.rowid, old.id, old.sku, old.name, old.barcode);
END;

DROP TRIGGER IF EXISTS trg_products_au;
CREATE TRIGGER trg_products_au AFTER UPDATE ON products BEGIN
    INSERT INTO products_fts(products_fts, rowid, id, sku, name, barcode)
    SELECT 'delete', old.rowid, old.id, old.sku, old.name, old.barcode
    WHERE old.is_active = 1;

    INSERT INTO products_fts(rowid, id, sku, name, barcode)
    SELECT new.rowid, new.id, new.sku, new.name, new.barcode
    WHERE new.is_active = 1;
END;
