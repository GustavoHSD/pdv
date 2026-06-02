use crate::AppState;
use crate::commands::CommandError;
use core_pdv::services::checkout_service::SaleItemInput;
use core_pdv::services::bling_service::BlingSyncSummary;
use core_pdv::models::{Sale, SaleItem};
use tauri::State;

#[derive(Debug, Clone, serde::Serialize)]
pub struct SaleWithItems {
    pub sale: Sale,
    pub items: Vec<SaleItem>,
}

#[tauri::command]
pub async fn process_sale(
    items: Vec<SaleItemInput>,
    payment_method: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    state.checkout_service.process_sale(&items, payment_method).await?;
    Ok(())
}

#[tauri::command]
pub async fn trigger_bling_products_sync(
    state: State<'_, AppState>,
) -> Result<BlingSyncSummary, CommandError> {
    // Check if integration is enabled
    let enabled = crate::commands::catalog_commands::get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    // Call real service for products import
    let imported_products = state.bling_service.import_products().await?;

    Ok(BlingSyncSummary {
        imported_products,
        synchronized_sales: 0,
        total_amount_synced: 0,
    })
}

#[tauri::command]
pub async fn trigger_bling_sales_sync(
    state: State<'_, AppState>,
) -> Result<BlingSyncSummary, CommandError> {
    // Check if integration is enabled
    let enabled = crate::commands::catalog_commands::get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    // Call real service for financial push
    let (synchronized_sales, total_amount_synced) = state.bling_service.push_financial_movement().await?;

    Ok(BlingSyncSummary {
        imported_products: 0,
        synchronized_sales,
        total_amount_synced,
    })
}

#[tauri::command]
pub async fn trigger_single_sale_sync(
    sale_id: String,
    state: State<'_, AppState>,
) -> Result<BlingSyncSummary, CommandError> {
    // Check if integration is enabled
    let enabled = crate::commands::catalog_commands::get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    let amount_synced = state.bling_service.push_single_sale(&sale_id).await?;

    Ok(BlingSyncSummary {
        imported_products: 0,
        synchronized_sales: 1,
        total_amount_synced: amount_synced,
    })
}

#[tauri::command]
pub async fn get_todays_sales(
    state: State<'_, AppState>,
) -> Result<Vec<SaleWithItems>, CommandError> {
    let sales = state.sale_repo.get_todays_sales().await?;
    let res = sales
        .into_iter()
        .map(|(sale, items)| SaleWithItems { sale, items })
        .collect();
    Ok(res)
}
