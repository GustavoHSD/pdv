use crate::models::{Sale, SaleItem, SyncStatus};
use crate::repositories::SaleRepository;
use async_trait::async_trait;
use sqlx::{SqlitePool, Row};
use std::collections::HashMap;

pub struct SqliteSaleRepository {
    pool: SqlitePool,
}

impl SqliteSaleRepository {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl SaleRepository for SqliteSaleRepository {
    async fn create_sale(&self, sale: &Sale, items: &[SaleItem]) -> Result<(), sqlx::Error> {
        let mut tx = self.pool.begin().await?;

        sqlx::query(
            "INSERT INTO sales (id, total_amount, sync_status, payment_method, discount_cents) VALUES (?, ?, ?, ?, ?)"
        )
        .bind(&sale.id)
        .bind(sale.total_amount)
        .bind(sale.sync_status.to_string())
        .bind(&sale.payment_method)
        .bind(sale.discount_cents)
        .execute(&mut *tx)
        .await?;

        for item in items {
            sqlx::query(
                "INSERT INTO sale_items (id, sale_id, product_id, custom_name, quantity, unit_price, subtotal) \
                 VALUES (?, ?, ?, ?, ?, ?, ?)"
            )
            .bind(&item.id)
            .bind(&item.sale_id)
            .bind(&item.product_id)
            .bind(&item.custom_name)
            .bind(item.quantity)
            .bind(item.unit_price)
            .bind(item.subtotal)
            .execute(&mut *tx)
            .await?;
        }

        tx.commit().await?;
        Ok(())
    }

    async fn get_pending_sales(&self) -> Result<Vec<(Sale, Vec<SaleItem>)>, sqlx::Error> {
        // Query both sale and its items in a flat join, or do 2 queries.
        // A flat join is clean.
        let rows = sqlx::query(
            "SELECT s.id as sale_id, s.total_amount, s.sync_status, s.payment_method, s.discount_cents, s.created_at as sale_created_at, \
                    si.id as item_id, si.product_id, si.custom_name, si.quantity, si.unit_price, si.subtotal \
             FROM sales s \
             LEFT JOIN sale_items si ON s.id = si.sale_id \
             WHERE s.sync_status IN ('pending', 'failed') \
             ORDER BY s.created_at ASC"
        )
        .fetch_all(&self.pool)
        .await?;

        let mut sales_map: HashMap<String, (Sale, Vec<SaleItem>)> = HashMap::new();
        let mut sales_order: Vec<String> = Vec::new();

        for row in rows {
            let sale_id: String = row.get("sale_id");
            
            if !sales_map.contains_key(&sale_id) {
                let status_str: String = row.get("sync_status");
                let status = match status_str.as_str() {
                    "synchronized" => SyncStatus::Synchronized,
                    "failed" => SyncStatus::Failed,
                    _ => SyncStatus::Pending,
                };

                let sale = Sale {
                    id: sale_id.clone(),
                    total_amount: row.get("total_amount"),
                    sync_status: status,
                    payment_method: row.get("payment_method"),
                    discount_cents: row.get("discount_cents"),
                    created_at: row.get("sale_created_at"),
                };
                sales_map.insert(sale_id.clone(), (sale, Vec::new()));
                sales_order.push(sale_id.clone());
            }

            // Check if there is an item (since LEFT JOIN can produce null item_id if sale is empty, though unlikely in normal use)
            if let Ok(item_id) = row.try_get::<String, _>("item_id") {
                let item = SaleItem {
                    id: item_id,
                    sale_id: sale_id.clone(),
                    product_id: row.get::<Option<String>, _>("product_id"),
                    custom_name: row.get::<Option<String>, _>("custom_name"),
                    quantity: row.get("quantity"),
                    unit_price: row.get("unit_price"),
                    subtotal: row.get("subtotal"),
                };
                if let Some((_, items)) = sales_map.get_mut(&sale_id) {
                    items.push(item);
                }
            }
        }

        let result = sales_order
            .into_iter()
            .filter_map(|id| sales_map.remove(&id))
            .collect();

        Ok(result)
    }

    async fn get_todays_sales(&self) -> Result<Vec<(Sale, Vec<SaleItem>)>, sqlx::Error> {
        let rows = sqlx::query(
            "SELECT s.id as sale_id, s.total_amount, s.sync_status, s.payment_method, s.discount_cents, s.created_at as sale_created_at, \
                    si.id as item_id, si.product_id, si.custom_name, si.quantity, si.unit_price, si.subtotal \
             FROM sales s \
             LEFT JOIN sale_items si ON s.id = si.sale_id \
             WHERE DATE(s.created_at) = DATE('now') \
             ORDER BY s.created_at DESC"
        )
        .fetch_all(&self.pool)
        .await?;

        let mut sales_map: HashMap<String, (Sale, Vec<SaleItem>)> = HashMap::new();
        let mut sales_order: Vec<String> = Vec::new();

        for row in rows {
            let sale_id: String = row.get("sale_id");
            
            if !sales_map.contains_key(&sale_id) {
                let status_str: String = row.get("sync_status");
                let status = match status_str.as_str() {
                    "synchronized" => SyncStatus::Synchronized,
                    "failed" => SyncStatus::Failed,
                    _ => SyncStatus::Pending,
                };

                let sale = Sale {
                    id: sale_id.clone(),
                    total_amount: row.get("total_amount"),
                    sync_status: status,
                    payment_method: row.get("payment_method"),
                    discount_cents: row.get("discount_cents"),
                    created_at: row.get("sale_created_at"),
                };
                sales_map.insert(sale_id.clone(), (sale, Vec::new()));
                sales_order.push(sale_id.clone());
            }

            if let Ok(item_id) = row.try_get::<String, _>("item_id") {
                let item = SaleItem {
                    id: item_id,
                    sale_id: sale_id.clone(),
                    product_id: row.get::<Option<String>, _>("product_id"),
                    custom_name: row.get::<Option<String>, _>("custom_name"),
                    quantity: row.get("quantity"),
                    unit_price: row.get("unit_price"),
                    subtotal: row.get("subtotal"),
                };
                if let Some((_, items)) = sales_map.get_mut(&sale_id) {
                    items.push(item);
                }
            }
        }

        let result = sales_order
            .into_iter()
            .filter_map(|id| sales_map.remove(&id))
            .collect();

        Ok(result)
    }

    async fn mark_as_synchronized(&self, sale_ids: &[String]) -> Result<(), sqlx::Error> {
        if sale_ids.is_empty() {
            return Ok(());
        }

        // Generate placeholders (?, ?, ...)
        let placeholders = vec!["?"; sale_ids.len()].join(", ");
        let query_str = format!(
            "UPDATE sales SET sync_status = 'synchronized' WHERE id IN ({})",
            placeholders
        );

        let mut query = sqlx::query(&query_str);
        for id in sale_ids {
            query = query.bind(id);
        }

        query.execute(&self.pool).await?;
        Ok(())
    }

    async fn mark_as_failed(&self, sale_id: &str) -> Result<(), sqlx::Error> {
        sqlx::query("UPDATE sales SET sync_status = 'failed' WHERE id = ?")
            .bind(sale_id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn delete(&self, id: &str) -> Result<(), sqlx::Error> {
        sqlx::query("DELETE FROM sales WHERE id = ?")
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn save_sync_relation(&self, sale_id: &str, sync_type: &str, bling_id: &str) -> Result<(), sqlx::Error> {
        let id = uuid::Uuid::new_v4().to_string();
        sqlx::query(
            "INSERT OR REPLACE INTO sale_syncs (id, sale_id, sync_type, bling_id) VALUES (?, ?, ?, ?)"
        )
        .bind(id)
        .bind(sale_id)
        .bind(sync_type)
        .bind(bling_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
