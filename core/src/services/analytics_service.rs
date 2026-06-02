use crate::models::{DashboardSummaryDto, HourlySalesDto, TopProductDto};
use crate::repositories::DashboardRepository;
use std::sync::Arc;

pub struct AnalyticsService {
    dashboard_repo: Arc<dyn DashboardRepository>,
}

impl AnalyticsService {
    pub fn new(dashboard_repo: Arc<dyn DashboardRepository>) -> Self {
        Self { dashboard_repo }
    }

    pub async fn get_dashboard_summary(&self) -> Result<DashboardSummaryDto, String> {
        self.dashboard_repo
            .get_summary()
            .await
            .map_err(|e| format!("Failed to get dashboard summary: {}", e))
    }

    pub async fn get_hourly_analytics(&self) -> Result<Vec<HourlySalesDto>, String> {
        self.dashboard_repo
            .get_hourly_sales()
            .await
            .map_err(|e| format!("Failed to get hourly analytics: {}", e))
    }

    pub async fn get_top_products(&self) -> Result<Vec<TopProductDto>, String> {
        self.dashboard_repo
            .get_top_products()
            .await
            .map_err(|e| format!("Failed to get top products: {}", e))
    }
}
