use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqliteJournalMode, SqliteSynchronous};
use std::str::FromStr;

pub async fn setup_database(database_url: &str) -> Result<SqlitePool, sqlx::Error> {
    let connection_options = SqliteConnectOptions::from_str(database_url)?
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(std::time::Duration::from_secs(5))
        .foreign_keys(true);

    let pool = SqlitePool::connect_with(connection_options).await?;

    // Execute migrations programmatically
    run_migrations(&pool).await?;

    Ok(pool)
}

async fn run_migrations(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin().await?;

    // Create products table
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS products (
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
        );"
    )
    .execute(&mut *tx)
    .await?;

    // Safe Alter Table queries for existing database tables
    let _ = sqlx::query("ALTER TABLE products ADD COLUMN is_active INTEGER DEFAULT 1 NOT NULL;").execute(&mut *tx).await;
    let _ = sqlx::query("ALTER TABLE products ADD COLUMN updated_at DATETIME;").execute(&mut *tx).await;
    let _ = sqlx::query("UPDATE products SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL;").execute(&mut *tx).await;
    let _ = sqlx::query("ALTER TABLE products ADD COLUMN last_bling_sync DATETIME;").execute(&mut *tx).await;
    let _ = sqlx::query("ALTER TABLE products ADD COLUMN barcode TEXT;").execute(&mut *tx).await;
    let _ = sqlx::query("ALTER TABLE sales ADD COLUMN payment_method TEXT;").execute(&mut *tx).await;
    let _ = sqlx::query("ALTER TABLE sales ADD COLUMN discount_cents INTEGER DEFAULT 0;").execute(&mut *tx).await;

    // Create sales table
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS sales (
            id TEXT PRIMARY KEY NOT NULL,
            total_amount INTEGER NOT NULL,
            sync_status TEXT CHECK(sync_status IN ('pending', 'synchronized', 'failed')) DEFAULT 'pending' NOT NULL,
            payment_method TEXT,
            discount_cents INTEGER DEFAULT 0 NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
        );"
    )
    .execute(&mut *tx)
    .await?;

    // Create sale_items table
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS sale_items (
            id TEXT PRIMARY KEY NOT NULL,
            sale_id TEXT NOT NULL,
            product_id TEXT,
            custom_name TEXT,
            quantity INTEGER NOT NULL,
            unit_price INTEGER NOT NULL,
            subtotal INTEGER NOT NULL,
            FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
            FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
        );"
    )
    .execute(&mut *tx)
    .await?;

    // Create settings table
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        );"
    )
    .execute(&mut *tx)
    .await?;

    // Create gtin_cache table for fast local GTIN lookups
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS gtin_cache (
            gtin TEXT PRIMARY KEY NOT NULL,
            description TEXT NOT NULL,
            brand TEXT,
            category TEXT,
            image_url TEXT,
            source TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
        );"
    )
    .execute(&mut *tx)
    .await?;

    // Create sale_syncs table
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS sale_syncs (
            id TEXT PRIMARY KEY NOT NULL,
            sale_id TEXT NOT NULL,
            sync_type TEXT CHECK(sync_type IN ('caixa', 'contas_receber')) NOT NULL,
            bling_id TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
            FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
        );"
    )
    .execute(&mut *tx)
    .await?;

    sqlx::query("INSERT OR IGNORE INTO settings (key, value) VALUES ('bling_integration_enabled', '1');")
        .execute(&mut *tx)
        .await?;

    // Create indexes
    sqlx::query("CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);")
        .execute(&mut *tx)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_sales_sync_status ON sales(sync_status);")
        .execute(&mut *tx)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_sales_dash ON sales(created_at, total_amount, sync_status);")
        .execute(&mut *tx)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_sale_items_dash ON sale_items(product_id, quantity, subtotal);")
        .execute(&mut *tx)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_sale_syncs_sale_id ON sale_syncs(sale_id);")
        .execute(&mut *tx)
        .await?;

    // Drop and recreate FTS5 virtual table to include barcode
    sqlx::query("DROP TABLE IF EXISTS products_fts;")
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "CREATE VIRTUAL TABLE products_fts USING fts5(
            id UNINDEXED,
            sku,
            name,
            barcode,
            content='products',
            content_rowid='rowid'
        );"
    )
    .execute(&mut *tx)
    .await?;

    // Triggers for syncing products to products_fts (only active items)
    sqlx::query("DROP TRIGGER IF EXISTS trg_products_ai;")
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "CREATE TRIGGER trg_products_ai AFTER INSERT ON products WHEN new.is_active = 1 BEGIN
            INSERT INTO products_fts(rowid, id, sku, name, barcode) VALUES (new.rowid, new.id, new.sku, new.name, new.barcode);
        END;"
    )
    .execute(&mut *tx)
    .await?;

    sqlx::query("DROP TRIGGER IF EXISTS trg_products_ad;")
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "CREATE TRIGGER trg_products_ad AFTER DELETE ON products WHEN old.is_active = 1 BEGIN
            INSERT INTO products_fts(products_fts, rowid, id, sku, name, barcode) VALUES('delete', old.rowid, old.id, old.sku, old.name, old.barcode);
        END;"
    )
    .execute(&mut *tx)
    .await?;

    sqlx::query("DROP TRIGGER IF EXISTS trg_products_au;")
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "CREATE TRIGGER trg_products_au AFTER UPDATE ON products BEGIN
            INSERT INTO products_fts(products_fts, rowid, id, sku, name, barcode)
            SELECT 'delete', old.rowid, old.id, old.sku, old.name, old.barcode WHERE old.is_active = 1;
            
            INSERT INTO products_fts(rowid, id, sku, name, barcode)
            SELECT new.rowid, new.id, new.sku, new.name, new.barcode WHERE new.is_active = 1;
        END;"
    )
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(())
}
