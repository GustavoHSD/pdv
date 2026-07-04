use crate::AppState;
use crate::commands::CommandError;
use core_pdv::services::checkout_service::SaleItemInput;
use core_pdv::services::bling_service::{BlingSyncProgress, BlingSyncSummary, SyncMode};
use core_pdv::models::{Sale, SaleItem};
use tauri::State;
use tauri::ipc::Channel;

#[derive(Debug, Clone, serde::Serialize)]
pub struct SaleWithItems {
    pub sale: Sale,
    pub items: Vec<SaleItem>,
}

#[tauri::command]
pub async fn process_sale(
    items: Vec<SaleItemInput>,
    payment_method: Option<String>,
    discount_cents: Option<i64>,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    state.checkout_service.process_sale(&items, payment_method, discount_cents.unwrap_or(0)).await?;
    Ok(())
}

#[tauri::command]
pub async fn trigger_bling_products_sync(
    channel: Channel<BlingSyncProgress>,
    state: State<'_, AppState>,
) -> Result<BlingSyncSummary, CommandError> {
    let enabled = crate::commands::catalog_commands::get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    let _ = channel.send(BlingSyncProgress {
        status: "started".to_string(),
        progress: 0.0,
        message: "Iniciando importação de produtos do Bling...".to_string(),
    });

    let _ = channel.send(BlingSyncProgress {
        status: "processing".to_string(),
        progress: 0.5,
        message: "Importando produtos do Bling ERP...".to_string(),
    });

    let imported_products = match state.bling_service.import_products().await {
        Ok(count) => {
            let _ = channel.send(BlingSyncProgress {
                status: "completed".to_string(),
                progress: 1.0,
                message: format!("{} produtos importados do Bling com sucesso.", count),
            });
            count
        }
        Err(err) => {
            let _ = channel.send(BlingSyncProgress {
                status: "failed".to_string(),
                progress: 1.0,
                message: format!("Importação de produtos falhou: {}", err),
            });
            return Err(CommandError { message: err });
        }
    };

    Ok(BlingSyncSummary {
        imported_products,
        synchronized_sales: 0,
        total_amount_synced: 0,
    })
}

#[tauri::command]
pub async fn trigger_bling_sales_sync(
    sale_ids: Option<Vec<String>>,
    sync_mode: SyncMode,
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
    let (synchronized_sales, total_amount_synced) = match sale_ids {
        Some(ids) => state.bling_service.push_selected_financial_movement(&ids, sync_mode).await?,
        None => state.bling_service.push_financial_movement(sync_mode).await?,
    };

    Ok(BlingSyncSummary {
        imported_products: 0,
        synchronized_sales,
        total_amount_synced,
    })
}

#[tauri::command]
pub async fn trigger_single_sale_sync(
    sale_id: String,
    sync_mode: Option<SyncMode>,
    state: State<'_, AppState>,
) -> Result<BlingSyncSummary, CommandError> {
    // Check if integration is enabled
    let enabled = crate::commands::catalog_commands::get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    let mode = sync_mode.unwrap_or(SyncMode::Caixa);
    let amount_synced = state.bling_service.push_single_sale(&sale_id, mode).await?;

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

#[tauri::command]
pub async fn get_pending_sales(
    state: State<'_, AppState>,
) -> Result<Vec<SaleWithItems>, CommandError> {
    let sales = state.sale_repo.get_pending_sales().await?;
    let res = sales
        .into_iter()
        .map(|(sale, items)| SaleWithItems { sale, items })
        .collect();
    Ok(res)
}

#[tauri::command]
pub async fn delete_sale(
    sale_id: String,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    state.sale_repo.delete(&sale_id).await?;
    Ok(())
}
