use crate::models::{DashboardSummaryDto, HourlySalesDto, TopProductDto};
use crate::repositories::DashboardRepository;
use async_trait::async_trait;
use sqlx::{SqlitePool, Row};

pub struct SqliteDashboardRepository {
    pool: SqlitePool,
}

impl SqliteDashboardRepository {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl DashboardRepository for SqliteDashboardRepository {
    async fn get_summary(
        &self,
        start_date: Option<String>,
        end_date: Option<String>,
    ) -> Result<DashboardSummaryDto, sqlx::Error> {
        let start = start_date.unwrap_or_else(|| "now".to_string());
        let end = end_date.unwrap_or_else(|| "now".to_string());

        let query = "
            WITH summary AS (
                SELECT 
                    COALESCE(SUM(total_amount), 0) as today_revenue,
                    COUNT(id) as today_transactions,
                    COALESCE(SUM(CASE WHEN sync_status = 'pending' THEN 1 ELSE 0 END), 0) as pending_syncs,
                    COALESCE(SUM(CASE WHEN sync_status = 'failed' THEN 1 ELSE 0 END), 0) as failed_syncs
                FROM sales
                WHERE DATE(created_at) BETWEEN DATE(?) AND DATE(?)
            ),
            ratio AS (
                SELECT 
                    COALESCE(SUM(CASE WHEN si.product_id IS NULL THEN si.quantity ELSE 0 END), 0) as unregistered_qty,
                    COALESCE(SUM(si.quantity), 0) as total_qty
                FROM sale_items si
                INNER JOIN sales s ON si.sale_id = s.id
                WHERE DATE(s.created_at) BETWEEN DATE(?) AND DATE(?)
            )
            SELECT 
                s.today_revenue,
                s.today_transactions,
                s.pending_syncs,
                s.failed_syncs,
                r.unregistered_qty,
                r.total_qty
            FROM summary s, ratio r;
        ";

        let row = sqlx::query(query)
            .bind(&start)
            .bind(&end)
            .bind(&start)
            .bind(&end)
            .fetch_one(&self.pool)
            .await?;

        let today_revenue: i64 = row.get("today_revenue");
        let today_transactions: i64 = row.get("today_transactions");
        let pending_syncs: i64 = row.get("pending_syncs");
        let failed_syncs: i64 = row.get("failed_syncs");
        let unregistered_qty: i64 = row.get("unregistered_qty");
        let total_qty: i64 = row.get("total_qty");

        let today_aov = if today_transactions > 0 {
            today_revenue / today_transactions
        } else {
            0
        };

        let unregistered_ratio = if total_qty > 0 {
            unregistered_qty as f64 / total_qty as f64
        } else {
            0.0
        };

        Ok(DashboardSummaryDto {
            today_revenue,
            today_transactions,
            today_aov,
            pending_syncs,
            failed_syncs,
            unregistered_ratio,
        })
    }

    async fn get_hourly_sales(
        &self,
        start_date: Option<String>,
        end_date: Option<String>,
    ) -> Result<Vec<HourlySalesDto>, sqlx::Error> {
        let start = start_date.unwrap_or_else(|| "now".to_string());
        let end = end_date.unwrap_or_else(|| "now".to_string());

        let query = "
            SELECT 
                strftime('%H', created_at) as hour, 
                COUNT(id) as transactions, 
                COALESCE(SUM(total_amount), 0) as revenue 
            FROM sales 
            WHERE DATE(created_at) BETWEEN DATE(?) AND DATE(?)
            GROUP BY hour 
            ORDER BY hour ASC;
        ";

        sqlx::query_as::<_, HourlySalesDto>(query)
            .bind(&start)
            .bind(&end)
            .fetch_all(&self.pool)
            .await
    }

    async fn get_top_products(
        &self,
        start_date: Option<String>,
        end_date: Option<String>,
    ) -> Result<Vec<TopProductDto>, sqlx::Error> {
        let start = start_date.unwrap_or_else(|| "now".to_string());
        let end = end_date.unwrap_or_else(|| "now".to_string());

        let query = "
            SELECT 
                COALESCE(p.name, si.custom_name) as name, 
                SUM(si.quantity) as quantity, 
                CAST(si.product_id IS NULL AS BOOLEAN) as is_unregistered 
            FROM sale_items si 
            LEFT JOIN products p ON si.product_id = p.id 
            INNER JOIN sales s ON si.sale_id = s.id 
            WHERE DATE(s.created_at) BETWEEN DATE(?) AND DATE(?)
            GROUP BY name, is_unregistered 
            ORDER BY SUM(si.quantity) DESC 
            LIMIT 5;
        ";

        sqlx::query_as::<_, TopProductDto>(query)
            .bind(&start)
            .bind(&end)
            .fetch_all(&self.pool)
            .await
    }
}
