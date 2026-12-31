use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqliteSynchronous};
use std::str::FromStr;

pub async fn setup_database(database_url: &str) -> Result<SqlitePool, sqlx::Error> {
    let connection_options = SqliteConnectOptions::from_str(database_url)?
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(std::time::Duration::from_secs(5))
        .foreign_keys(true);

    let pool = SqlitePool::connect_with(connection_options).await?;

    // Run embedded sqlx migrations from core/migrations/
    sqlx::migrate!("./migrations").run(&pool).await?;

    Ok(pool)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn baseline_migration_creates_schema_and_tracks_version() {
        let pool = setup_database("sqlite::memory:")
            .await
            .expect("setup_database should succeed on fresh db");

        // Verify _sqlx_migrations recorded the baseline
        let applied: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations WHERE success = 1")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(applied, 1);

        // Verify all expected tables exist
        let tables: Vec<String> = sqlx::query_scalar(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .fetch_all(&pool)
        .await
        .unwrap();

        for expected in [
            "_sqlx_migrations",
            "gtin_cache",
            "products",
            "products_fts",
            "sale_items",
            "sale_syncs",
            "sales",
            "settings",
        ] {
            assert!(
                tables.contains(&expected.to_string()),
                "Missing expected table: {expected}"
            );
        }

        // Verify default setting seeded
        let bling_enabled: String = sqlx::query_scalar(
            "SELECT value FROM settings WHERE key = 'bling_integration_enabled'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(bling_enabled, "1");

        // Verify FTS5 insert/update/delete triggers work
        sqlx::query(
            "INSERT INTO products (id, sku, name, price, barcode, is_active) VALUES ('p1', 'SKU-1', 'Cafe Especial', 1500, '7891234567890', 1)",
        )
        .execute(&pool)
        .await
        .unwrap();

        let matched: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM products_fts WHERE products_fts MATCH '\"7891234567890\"*'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(matched, 1);

        // Soft-delete should remove from FTS via trg_products_au
        sqlx::query("UPDATE products SET is_active = 0 WHERE id = 'p1'")
            .execute(&pool)
            .await
            .unwrap();

        let matched_after: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM products_fts WHERE products_fts MATCH '\"Cafe\"*'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(matched_after, 0);
    }

    #[tokio::test]
    async fn baseline_migration_is_idempotent_on_existing_database() {
        let tmp_dir = std::env::temp_dir().join(format!("pdv_mig_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let db_path = tmp_dir.join("existing.db");
        let db_url = format!("sqlite://{}", db_path.to_string_lossy());

        // Simulate an existing pre-sqlx database with existing data and no _sqlx_migrations table
        {
            let opts = SqliteConnectOptions::from_str(&db_url)
                .unwrap()
                .create_if_missing(true);
            let pool = SqlitePool::connect_with(opts).await.unwrap();
            sqlx::query(
                "CREATE TABLE products (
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
                );",
            )
            .execute(&pool)
            .await
            .unwrap();
            sqlx::query(
                "INSERT INTO products (id, sku, name, price, barcode, is_active) VALUES ('existing-1', 'EX-1', 'Produto Existente', 990, '7890000000001', 1)",
            )
            .execute(&pool)
            .await
            .unwrap();
            sqlx::query(
                "INSERT INTO products (id, sku, name, price, barcode, is_active) VALUES ('inactive-1', 'IN-1', 'Produto Inativo', 500, NULL, 0)",
            )
            .execute(&pool)
            .await
            .unwrap();
            pool.close().await;
        }

        // Now open via setup_database (runs sqlx baseline migration)
        let pool = setup_database(&db_url)
            .await
            .expect("setup_database should cleanly baseline existing db");

        // Existing rows preserved
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(count, 2);

        // Active existing product indexed into FTS5, inactive excluded
        // (External-content FTS5 tables must be queried via MATCH to inspect the index)
        let active_matches: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM products_fts WHERE products_fts MATCH '\"Existente\"*'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(active_matches, 1);

        let inactive_matches: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM products_fts WHERE products_fts MATCH '\"Inativo\"*'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(inactive_matches, 0);

        // Running setup_database a second time is a no-op
        pool.close().await;
        let pool2 = setup_database(&db_url)
            .await
            .expect("second setup_database call should succeed");
        pool2.close().await;

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }
}
