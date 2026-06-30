use crate::AppState;
use crate::commands::CommandError;
use core_pdv::models::Product;
use tauri::State;

#[derive(Debug, serde::Deserialize)]
pub struct UpdateProductPayload {
    pub id: String,
    pub sku: String,
    pub name: String,
    pub price: i64,
    pub barcode: Option<String>,
    pub bling_id: Option<String>,
    pub is_active: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct BlingSyncProgress {
    pub status: String, // "started", "processing", "completed", "failed"
    pub progress: f64,   // 0.0 to 1.0
    pub message: String,
}

#[tauri::command]
pub async fn update_product(
    payload: UpdateProductPayload,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    log::info!("Updating product ID: {}, SKU: {}, Name: {}", payload.id, payload.sku, payload.name);
    let mut product = state
        .product_repo
        .find_by_id(&payload.id)
        .await?
        .ok_or_else(|| {
            log::error!("Product ID {} not found for update", payload.id);
            CommandError {
                message: "Product not found".to_string(),
            }
        })?;

    product.sku = payload.sku;
    product.name = payload.name;
    product.price = payload.price;
    product.barcode = payload.barcode;
    product.bling_id = payload.bling_id;
    product.is_active = payload.is_active;

    state.product_repo.update(&product).await?;
    Ok(())
}

#[tauri::command]
pub async fn toggle_product_status(
    id: String,
    is_active: bool,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    log::info!("Toggling product status - ID: {}, active: {}", id, is_active);
    if is_active {
        let mut product = state
            .product_repo
            .find_by_id(&id)
            .await?
            .ok_or_else(|| {
                log::error!("Product ID {} not found for activation", id);
                CommandError {
                    message: "Product not found".to_string(),
                }
            })?;
        product.is_active = true;
        state.product_repo.update(&product).await?;
    } else {
        state.product_repo.soft_delete(&id).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn fetch_catalog_table(
    state: State<'_, AppState>,
) -> Result<Vec<Product>, CommandError> {
    let products = state.product_repo.get_all().await?;
    Ok(products)
}

#[tauri::command]
pub async fn fetch_catalog_page(
    limit: i64,
    offset: i64,
    search: String,
    state: State<'_, AppState>,
) -> Result<Vec<Product>, CommandError> {
    let search_opt = if search.trim().is_empty() { None } else { Some(search) };
    let products = state.product_repo.get_paginated(limit, offset, search_opt).await?;
    Ok(products)
}

#[tauri::command]
pub async fn link_bling_id(
    product_id: String,
    bling_id: String,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    log::info!("Linking local product ID {} to Bling ID {}", product_id, bling_id);
    let mut product = state
        .product_repo
        .find_by_id(&product_id)
        .await?
        .ok_or_else(|| {
            log::error!("Local product ID {} not found for Bling linking", product_id);
            CommandError {
                message: "Product not found".to_string(),
            }
        })?;

    product.bling_id = Some(bling_id);
    state.product_repo.update(&product).await?;
    Ok(())
}

#[tauri::command]
pub async fn trigger_bling_catalog_pull(
    app_handle: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    // Check if integration is enabled
    let enabled = get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    let bling_service = state.inner().bling_service.clone();

    tauri::async_runtime::spawn(async move {
        use tauri::Emitter;

        let _ = app_handle.emit(
            "bling-sync-progress",
            BlingSyncProgress {
                status: "started".to_string(),
                progress: 0.0,
                message: "Starting catalog synchronization...".to_string(),
            },
        );

        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let _ = app_handle.emit(
            "bling-sync-progress",
            BlingSyncProgress {
                status: "processing".to_string(),
                progress: 0.5,
                message: "Fetching catalog from Bling ERP...".to_string(),
            },
        );
        match bling_service.import_products().await {
            Ok(count) => {
                let _ = app_handle.emit(
                    "bling-sync-progress",
                    BlingSyncProgress {
                        status: "completed".to_string(),
                        progress: 1.0,
                        message: format!("Successfully synced {} products from Bling.", count),
                    },
                );
            }
            Err(err) => {
                let _ = app_handle.emit(
                    "bling-sync-progress",
                    BlingSyncProgress {
                        status: "failed".to_string(),
                        progress: 1.0,
                        message: format!("Bling sync failed: {}", err),
                    },
                );
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn check_bling_integration(
    state: State<'_, AppState>,
) -> Result<bool, CommandError> {
    let row = sqlx::query("SELECT value FROM settings WHERE key = 'bling_access_token'")
        .fetch_optional(&state.db_pool)
        .await?;
    
    if let Some(r) = row {
        use sqlx::Row;
        let val: String = r.get(0);
        if !val.trim().is_empty() {
            return Ok(true);
        }
    }
    Ok(false)
}

#[tauri::command]
pub async fn get_integration_enabled(
    state: State<'_, AppState>,
) -> Result<bool, CommandError> {
    let row = sqlx::query("SELECT value FROM settings WHERE key = 'bling_integration_enabled'")
        .fetch_optional(&state.db_pool)
        .await?;
    
    if let Some(r) = row {
        use sqlx::Row;
        let val: String = r.get(0);
        Ok(val == "1")
    } else {
        Ok(true)
    }
}

#[tauri::command]
pub async fn set_integration_enabled(
    enabled: bool,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    let val = if enabled { "1" } else { "0" };
    sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_integration_enabled', ?)")
        .bind(val)
        .execute(&state.db_pool)
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn get_bling_api_key(
    state: State<'_, AppState>,
) -> Result<String, CommandError> {
    let row = sqlx::query("SELECT value FROM settings WHERE key = 'bling_api_key'")
        .fetch_optional(&state.db_pool)
        .await?;
    
    if let Some(r) = row {
        use sqlx::Row;
        let val: String = r.get(0);
        Ok(val)
    } else {
        Ok(String::new())
    }
}

#[tauri::command]
pub async fn set_bling_api_key(
    api_key: String,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_api_key', ?)")
        .bind(api_key)
        .execute(&state.db_pool)
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn get_setting(
    key: String,
    state: State<'_, AppState>,
) -> Result<String, CommandError> {
    let row = sqlx::query("SELECT value FROM settings WHERE key = ?")
        .bind(&key)
        .fetch_optional(&state.db_pool)
        .await?;
    
    if let Some(r) = row {
        use sqlx::Row;
        let val: String = r.get(0);
        Ok(val)
    } else {
        Ok(String::new())
    }
}

#[tauri::command]
pub async fn set_setting(
    key: String,
    value: String,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
        .bind(key)
        .bind(value)
        .execute(&state.db_pool)
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn exchange_bling_code(
    code: String,
    state: State<'_, AppState>,
) -> Result<(), CommandError> {
    log::info!("Exchanging Bling OAuth authorization code...");
    state.bling_service.exchange_code(&code).await.map_err(|e| {
        log::error!("Failed to exchange Bling authorization code: {}", e);
        CommandError {
            message: e,
        }
    })?;
    log::info!("Successfully exchanged Bling OAuth authorization code and saved credentials.");
    Ok(())
}

use core_pdv::services::bling_service::{BlingPaymentMethod, BlingCategory, BlingAccount, BlingDeposit};

#[tauri::command]
pub async fn fetch_bling_payment_methods(
    state: State<'_, AppState>,
) -> Result<Vec<BlingPaymentMethod>, CommandError> {
    let enabled = get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    state.bling_service.fetch_payment_methods().await.map_err(|e| CommandError {
        message: e,
    })
}

#[tauri::command]
pub async fn fetch_bling_categories(
    state: State<'_, AppState>,
) -> Result<Vec<BlingCategory>, CommandError> {
    let enabled = get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    state.bling_service.fetch_categories().await.map_err(|e| CommandError {
        message: e,
    })
}

#[tauri::command]
pub async fn fetch_bling_accounts(
    state: State<'_, AppState>,
) -> Result<Vec<BlingAccount>, CommandError> {
    let enabled = get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    state.bling_service.fetch_accounts().await.map_err(|e| CommandError {
        message: e,
    })
}

#[tauri::command]
pub async fn fetch_bling_deposits(
    state: State<'_, AppState>,
) -> Result<Vec<BlingDeposit>, CommandError> {
    let enabled = get_integration_enabled(state.clone()).await?;
    if !enabled {
        return Err(CommandError {
            message: "Integração Bling está desativada (OFF).".to_string(),
        });
    }

    state.bling_service.fetch_deposits().await.map_err(|e| CommandError {
        message: e,
    })
}
