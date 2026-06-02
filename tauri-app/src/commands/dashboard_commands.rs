use crate::AppState;
use crate::commands::CommandError;
use core_pdv::models::{DashboardSummaryDto, HourlySalesDto, TopProductDto};
use tauri::State;

#[tauri::command]
pub async fn get_dashboard_summary(
    state: State<'_, AppState>,
) -> Result<DashboardSummaryDto, CommandError> {
    let summary = state.analytics_service.get_dashboard_summary().await?;
    Ok(summary)
}

#[tauri::command]
pub async fn get_hourly_analytics(
    state: State<'_, AppState>,
) -> Result<Vec<HourlySalesDto>, CommandError> {
    let hourly = state.analytics_service.get_hourly_analytics().await?;
    Ok(hourly)
}

#[tauri::command]
pub async fn get_top_products(
    state: State<'_, AppState>,
) -> Result<Vec<TopProductDto>, CommandError> {
    let top = state.analytics_service.get_top_products().await?;
    Ok(top)
}
