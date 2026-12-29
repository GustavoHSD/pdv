pub mod product_repo;
pub mod sale_repo;
pub mod dashboard_repo;
pub mod gtin_cache_repo;

use async_trait::async_trait;
use crate::models::{Product, Sale, SaleItem, DashboardSummaryDto, HourlySalesDto, TopProductDto, GtinProduct};

#[async_trait]
pub trait ProductRepository: Send + Sync {
    async fn get_all(&self) -> Result<Vec<Product>, sqlx::Error>;
    async fn find_by_id(&self, id: &str) -> Result<Option<Product>, sqlx::Error>;
    async fn find_by_sku(&self, sku: &str) -> Result<Option<Product>, sqlx::Error>;
    async fn search(&self, query: &str) -> Result<Vec<Product>, sqlx::Error>;
    async fn find_by_barcode(&self, barcode: &str) -> Result<Option<Product>, sqlx::Error>;
    async fn insert(&self, product: &Product) -> Result<(), sqlx::Error>;
    async fn upsert(&self, product: &Product) -> Result<(), sqlx::Error>;
    async fn soft_delete(&self, id: &str) -> Result<(), sqlx::Error>;
    async fn update(&self, product: &Product) -> Result<(), sqlx::Error>;
    async fn upsert_from_bling(&self, product: &Product) -> Result<(), sqlx::Error>;
    async fn get_paginated(
        &self,
        limit: i64,
        offset: i64,
        search: Option<String>,
    ) -> Result<Vec<Product>, sqlx::Error>;
}

#[async_trait]
pub trait SaleRepository: Send + Sync {
    async fn create_sale(&self, sale: &Sale, items: &[SaleItem]) -> Result<(), sqlx::Error>;
    async fn get_pending_sales(&self) -> Result<Vec<(Sale, Vec<SaleItem>)>, sqlx::Error>;
    async fn mark_as_synchronized(&self, sale_ids: &[String]) -> Result<(), sqlx::Error>;
    async fn mark_as_failed(&self, sale_id: &str) -> Result<(), sqlx::Error>;
    async fn get_todays_sales(&self) -> Result<Vec<(Sale, Vec<SaleItem>)>, sqlx::Error>;
    async fn delete(&self, id: &str) -> Result<(), sqlx::Error>;
    async fn save_sync_relation(&self, sale_id: &str, sync_type: &str, bling_id: &str) -> Result<(), sqlx::Error>;
}

#[async_trait]
pub trait DashboardRepository: Send + Sync {
    async fn get_summary(
        &self,
        start_date: Option<String>,
        end_date: Option<String>,
    ) -> Result<DashboardSummaryDto, sqlx::Error>;
    async fn get_hourly_sales(
        &self,
        start_date: Option<String>,
        end_date: Option<String>,
    ) -> Result<Vec<HourlySalesDto>, sqlx::Error>;
    async fn get_top_products(
        &self,
        start_date: Option<String>,
        end_date: Option<String>,
    ) -> Result<Vec<TopProductDto>, sqlx::Error>;
}

#[async_trait]
pub trait GtinCacheRepository: Send + Sync {
    async fn find_by_gtin(&self, gtin: &str) -> Result<Option<GtinProduct>, sqlx::Error>;
    async fn upsert(&self, product: &GtinProduct) -> Result<(), sqlx::Error>;
    async fn bulk_upsert(&self, products: &[GtinProduct]) -> Result<usize, sqlx::Error>;
}
