use crate::models::Product;
use crate::repositories::ProductRepository;
use async_trait::async_trait;
use sqlx::{SqlitePool, Row};

pub struct SqliteProductRepository {
    pool: SqlitePool,
}

impl SqliteProductRepository {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl ProductRepository for SqliteProductRepository {
    async fn get_all(&self) -> Result<Vec<Product>, sqlx::Error> {
        let products = sqlx::query_as::<_, Product>(
            "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
             FROM products ORDER BY name ASC"
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(products)
    }

    async fn find_by_id(&self, id: &str) -> Result<Option<Product>, sqlx::Error> {
        let product = sqlx::query_as::<_, Product>(
            "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
             FROM products WHERE id = ?"
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;
        Ok(product)
    }

    async fn find_by_sku(&self, sku: &str) -> Result<Option<Product>, sqlx::Error> {
        let product = sqlx::query_as::<_, Product>(
            "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
             FROM products WHERE sku = ?"
        )
        .bind(sku)
        .fetch_optional(&self.pool)
        .await?;
        Ok(product)
    }

    async fn find_by_barcode(&self, barcode: &str) -> Result<Option<Product>, sqlx::Error> {
        let product = sqlx::query_as::<_, Product>(
            "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
             FROM products WHERE barcode = ? AND is_active = 1"
        )
        .bind(barcode)
        .fetch_optional(&self.pool)
        .await?;
        Ok(product)
    }

    async fn search(&self, query: &str) -> Result<Vec<Product>, sqlx::Error> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            // For search, only return active products
            return sqlx::query_as::<_, Product>(
                "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
                 FROM products WHERE is_active = 1 ORDER BY name ASC"
            )
            .fetch_all(&self.pool)
            .await;
        }

        let words: Vec<&str> = trimmed.split_whitespace().filter(|w| !w.is_empty()).collect();
        let fts_query = if words.is_empty() {
            String::new()
        } else {
            words
                .iter()
                .map(|w| format!("\"{}\"*", w.replace('"', "\"\"")))
                .collect::<Vec<String>>()
                .join(" AND ")
        };

        if fts_query.is_empty() {
            return sqlx::query_as::<_, Product>(
                "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
                 FROM products WHERE is_active = 1 ORDER BY name ASC"
            )
            .fetch_all(&self.pool)
            .await;
        }

        // Try FTS search. Only join active products
        let results = sqlx::query_as::<_, Product>(
            "SELECT p.id, p.sku, p.name, p.price, p.barcode, p.bling_id, p.is_active, p.created_at, p.updated_at, p.last_bling_sync \
             FROM products_fts f \
             JOIN products p ON p.rowid = f.rowid \
             WHERE products_fts MATCH ? AND p.is_active = 1 \
             ORDER BY rank"
        )
        .bind(&fts_query)
        .fetch_all(&self.pool)
        .await;

        match results {
            Ok(res) if !res.is_empty() => Ok(res),
            other => {
                if let Err(ref e) = other {
                    log::warn!("FTS5 match failed, falling back to LIKE: {}", e);
                }
                // Fallback query (checking active products only)
                let like_query = format!("%{}%", trimmed);
                sqlx::query_as::<_, Product>(
                    "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
                     FROM products \
                     WHERE (name LIKE ? OR sku LIKE ? OR barcode LIKE ?) AND is_active = 1 \
                     ORDER BY name ASC LIMIT 100"
                )
                .bind(&like_query)
                .bind(&like_query)
                .bind(&like_query)
                .fetch_all(&self.pool)
                .await
            }
        }
    }

    async fn insert(&self, product: &Product) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO products (id, sku, name, price, barcode, bling_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
        )
        .bind(&product.id)
        .bind(&product.sku)
        .bind(&product.name)
        .bind(product.price)
        .bind(&product.barcode)
        .bind(&product.bling_id)
        .bind(product.is_active)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn upsert(&self, product: &Product) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO products (id, sku, name, price, barcode, bling_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) \
             ON CONFLICT(sku) DO UPDATE SET name=excluded.name, price=excluded.price, barcode=excluded.barcode, bling_id=excluded.bling_id, is_active=excluded.is_active, updated_at=CURRENT_TIMESTAMP \
             ON CONFLICT(bling_id) DO UPDATE SET sku=excluded.sku, name=excluded.name, price=excluded.price, barcode=excluded.barcode, is_active=excluded.is_active, updated_at=CURRENT_TIMESTAMP"
        )
        .bind(&product.id)
        .bind(&product.sku)
        .bind(&product.name)
        .bind(product.price)
        .bind(&product.barcode)
        .bind(&product.bling_id)
        .bind(product.is_active)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn soft_delete(&self, id: &str) -> Result<(), sqlx::Error> {
        sqlx::query(
            "UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        )
        .bind(id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn update(&self, product: &Product) -> Result<(), sqlx::Error> {
        sqlx::query(
            "UPDATE products SET sku = ?, name = ?, price = ?, barcode = ?, bling_id = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        )
        .bind(&product.sku)
        .bind(&product.name)
        .bind(product.price)
        .bind(&product.barcode)
        .bind(&product.bling_id)
        .bind(product.is_active)
        .bind(&product.id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn upsert_from_bling(&self, product: &Product) -> Result<(), sqlx::Error> {
        // Multi-key upsert match logic: Matches bling_id first, then sku fallback
        let mut existing_id: Option<String> = None;
        let mut existing_price: Option<i64> = None;

        if let Some(ref bling_id) = product.bling_id {
            let row = sqlx::query("SELECT id, price FROM products WHERE bling_id = ?")
                .bind(bling_id)
                .fetch_optional(&self.pool)
                .await?;
            if let Some(r) = row {
                let id: String = r.get(0);
                let price: i64 = r.get(1);
                existing_id = Some(id);
                existing_price = Some(price);
            }
        }

        if existing_id.is_none() {
            let row = sqlx::query("SELECT id, price FROM products WHERE sku = ?")
                .bind(&product.sku)
                .fetch_optional(&self.pool)
                .await?;
            if let Some(r) = row {
                let id: String = r.get(0);
                let price: i64 = r.get(1);
                existing_id = Some(id);
                existing_price = Some(price);
            }
        }

        if let Some(id) = existing_id {
            // Update existing entry. Only update price if it's 0 (unconfigured)
            let price_to_update = if let Some(ep) = existing_price {
                if ep == 0 {
                    product.price
                } else {
                    ep
                }
            } else {
                product.price
            };

            sqlx::query(
                "UPDATE products SET sku = ?, name = ?, price = ?, barcode = COALESCE(?, barcode), bling_id = ?, is_active = ?, last_bling_sync = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
            )
            .bind(&product.sku)
            .bind(&product.name)
            .bind(price_to_update)
            .bind(&product.barcode)
            .bind(&product.bling_id)
            .bind(product.is_active)
            .bind(id)
            .execute(&self.pool)
            .await?;
        } else {
            // Insert new entry
            sqlx::query(
                "INSERT INTO products (id, sku, name, price, barcode, bling_id, is_active, last_bling_sync, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            )
            .bind(&product.id)
            .bind(&product.sku)
            .bind(&product.name)
            .bind(product.price)
            .bind(&product.barcode)
            .bind(&product.bling_id)
            .bind(product.is_active)
            .execute(&self.pool)
            .await?;
        }

        Ok(())
    }

    async fn get_paginated(
        &self,
        limit: i64,
        offset: i64,
        search: Option<String>,
    ) -> Result<Vec<Product>, sqlx::Error> {
        let products = if let Some(ref search_term) = search {
            let like_term = format!("%{}%", search_term.trim());
            sqlx::query_as::<_, Product>(
                "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
                 FROM products \
                 WHERE (name LIKE ? OR sku LIKE ? OR barcode LIKE ?) \
                 ORDER BY name ASC \
                 LIMIT ? OFFSET ?"
            )
            .bind(like_term.clone())
            .bind(like_term.clone())
            .bind(like_term)
            .bind(limit)
            .bind(offset)
            .fetch_all(&self.pool)
            .await?
        } else {
            sqlx::query_as::<_, Product>(
                "SELECT id, sku, name, price, barcode, bling_id, is_active, created_at, updated_at, last_bling_sync \
                 FROM products \
                 ORDER BY name ASC \
                 LIMIT ? OFFSET ?"
            )
            .bind(limit)
            .bind(offset)
            .fetch_all(&self.pool)
            .await?
        };
        Ok(products)
    }
}
