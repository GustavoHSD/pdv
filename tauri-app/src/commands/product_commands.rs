use crate::AppState;
use crate::commands::CommandError;
use core_pdv::models::{GtinProduct, Product};
use core_pdv::services::gtin_lookup_service::GtinLookupError;
use serde::Deserialize;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct ProductInput {
    pub name: String,
    pub sku: String,
    pub price: i64, // In cents
    pub barcode: Option<String>,
}

#[tauri::command]
pub async fn search_products(
    query: String,
    state: State<'_, AppState>,
) -> Result<Vec<Product>, CommandError> {
    let products = state.product_repo.search(&query).await?;
    Ok(products)
}

#[tauri::command]
pub async fn find_product_by_barcode(
    barcode: String,
    state: State<'_, AppState>,
) -> Result<Option<Product>, CommandError> {
    let product = state.product_repo.find_by_barcode(&barcode).await?;
    Ok(product)
}

#[tauri::command]
pub async fn find_product_by_barcode_in_bling(
    barcode: String,
    state: State<'_, AppState>,
) -> Result<Option<Product>, CommandError> {
    let enabled_row = sqlx::query("SELECT value FROM settings WHERE key = 'bling_integration_enabled'")
        .fetch_optional(&state.db_pool)
        .await?;

    if let Some(row) = enabled_row {
        use sqlx::Row;
        let val: String = row.get(0);
        if val != "1" {
            return Ok(None);
        }
    }

    state
        .bling_service
        .find_and_import_by_gtin(&barcode)
        .await
        .map_err(|e| CommandError { message: e })
}

#[tauri::command]
pub async fn lookup_gtin(
    gtin: String,
    state: State<'_, AppState>,
) -> Result<Option<GtinProduct>, CommandError> {
    state
        .gtin_lookup_service
        .lookup(&gtin)
        .await
        .map_err(|err| match err {
            GtinLookupError::InvalidGtin(_) => CommandError {
                message: "Código GTIN inválido (verifique os dígitos).".to_string(),
            },
            other => CommandError {
                message: other.to_string(),
            },
        })
}

#[tauri::command]
pub async fn search_bling_products_on_demand(
    query: String,
    state: State<'_, AppState>,
) -> Result<Vec<Product>, CommandError> {
    let enabled_row = sqlx::query("SELECT value FROM settings WHERE key = 'bling_integration_enabled'")
        .fetch_optional(&state.db_pool)
        .await?;

    if let Some(row) = enabled_row {
        use sqlx::Row;
        let val: String = row.get(0);
        if val != "1" {
            return Err(CommandError {
                message: "Integração Bling está desativada (OFF).".to_string(),
            });
        }
    }

    state
        .bling_service
        .search_and_import_products(&query)
        .await
        .map_err(|e| CommandError { message: e })
}

#[tauri::command]
pub async fn quick_register_product(
    payload: ProductInput,
    state: State<'_, AppState>,
) -> Result<Product, CommandError> {
    if payload.name.trim().is_empty() {
        return Err(CommandError {
            message: "Product name cannot be empty".to_string(),
        });
    }
    if payload.sku.trim().is_empty() {
        return Err(CommandError {
            message: "SKU cannot be empty".to_string(),
        });
    }
    if payload.price < 0 {
        return Err(CommandError {
            message: "Price cannot be negative".to_string(),
        });
    }

    // Check if SKU already exists
    if let Some(_) = state.product_repo.find_by_sku(&payload.sku).await? {
        return Err(CommandError {
            message: format!("Product with SKU '{}' already exists", payload.sku),
        });
    }

    let product = Product {
        id: Uuid::new_v4().to_string(),
        sku: payload.sku,
        name: payload.name,
        price: payload.price,
        barcode: payload.barcode,
        bling_id: None,
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    state.product_repo.insert(&product).await?;
    Ok(product)
}
