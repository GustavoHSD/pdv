use async_trait::async_trait;
use sqlx::SqlitePool;

use crate::models::GtinProduct;
use crate::repositories::GtinCacheRepository;

pub struct SqliteGtinCacheRepository {
    pool: SqlitePool,
}

impl SqliteGtinCacheRepository {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl GtinCacheRepository for SqliteGtinCacheRepository {
    async fn find_by_gtin(&self, gtin: &str) -> Result<Option<GtinProduct>, sqlx::Error> {
        sqlx::query_as::<_, GtinProduct>(
            "SELECT gtin, description, brand, category, image_url, source
             FROM gtin_cache
             WHERE gtin = ?",
        )
        .bind(gtin)
        .fetch_optional(&self.pool)
        .await
    }

    async fn upsert(&self, product: &GtinProduct) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO gtin_cache (gtin, description, brand, category, image_url, source)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(gtin) DO UPDATE SET
                 description = excluded.description,
                 brand = excluded.brand,
                 category = excluded.category,
                 image_url = excluded.image_url,
                 source = excluded.source",
        )
        .bind(&product.gtin)
        .bind(&product.description)
        .bind(&product.brand)
        .bind(&product.category)
        .bind(&product.image_url)
        .bind(&product.source)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn bulk_upsert(&self, products: &[GtinProduct]) -> Result<usize, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        let mut count = 0usize;

        for product in products {
            sqlx::query(
                "INSERT INTO gtin_cache (gtin, description, brand, category, image_url, source)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON CONFLICT(gtin) DO UPDATE SET
                     description = excluded.description,
                     brand = excluded.brand,
                     category = excluded.category,
                     image_url = excluded.image_url,
                     source = excluded.source",
            )
            .bind(&product.gtin)
            .bind(&product.description)
            .bind(&product.brand)
            .bind(&product.category)
            .bind(&product.image_url)
            .bind(&product.source)
            .execute(&mut *tx)
            .await?;
            count += 1;
        }

        tx.commit().await?;
        Ok(count)
    }
}
