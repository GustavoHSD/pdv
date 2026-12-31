pub mod commands;

use std::sync::Arc;
use core_pdv::{
    AnalyticsService, BlingService, CheckoutService, GtinLookupService, ProductRepository,
    SaleRepository, StalwartAuthService,
};
use tauri::Manager;
use tauri_plugin_deep_link::DeepLinkExt;

pub struct AppState {
    pub product_repo: Arc<dyn ProductRepository>,
    pub sale_repo: Arc<dyn SaleRepository>,
    pub checkout_service: Arc<CheckoutService>,
    pub bling_service: Arc<BlingService>,
    pub analytics_service: Arc<AnalyticsService>,
    pub gtin_lookup_service: Arc<GtinLookupService>,
    pub stalwart_auth_service: Arc<StalwartAuthService>,
    pub db_pool: sqlx::SqlitePool,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(debug_assertions)]
    let builder = builder.plugin(tauri_plugin_dev_invoke::Builder::new().build());

    builder
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            log::info!("Second instance launched with args: {:?}, cwd: {}", args, cwd);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_app::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir { file_name: None }),
                ])
                .build(),
        )
        .setup(|app| {
            #[cfg(desktop)]
            app.deep_link().register_all()?;

            // Locate app data directory
            let app_data_dir = app.path().app_data_dir()
                .expect("Failed to locate app data directory");
            
            // Create directory if not present
            std::fs::create_dir_all(&app_data_dir)
                .expect("Failed to create app data directory");

            let db_path = app_data_dir.join("pdv.db");
            let db_url = format!("sqlite://{}", db_path.to_string_lossy());

            // Run database setup block on async runtime
            tauri::async_runtime::block_on(async {
                let pool = core_pdv::database::setup_database(&db_url)
                    .await
                    .expect("Failed to setup database");

                let product_repo = Arc::new(
                    core_pdv::repositories::product_repo::SqliteProductRepository::new(pool.clone())
                );
                let sale_repo = Arc::new(
                    core_pdv::repositories::sale_repo::SqliteSaleRepository::new(pool.clone())
                );
                let checkout_service = Arc::new(
                    core_pdv::services::checkout_service::CheckoutService::new(sale_repo.clone())
                );
                let bling_service = Arc::new(
                    core_pdv::services::bling_service::BlingService::new(
                        product_repo.clone(),
                        sale_repo.clone(),
                        pool.clone(),
                        None
                    )
                );
                let dashboard_repo = Arc::new(
                    core_pdv::repositories::dashboard_repo::SqliteDashboardRepository::new(pool.clone())
                );
                let analytics_service = Arc::new(
                    core_pdv::services::analytics_service::AnalyticsService::new(dashboard_repo)
                );
                let gtin_cache_repo = Arc::new(
                    core_pdv::repositories::gtin_cache_repo::SqliteGtinCacheRepository::new(pool.clone())
                );
                let gtin_lookup_service = Arc::new(
                    core_pdv::services::gtin_lookup_service::GtinLookupService::with_pool(
                        gtin_cache_repo,
                        pool.clone(),
                    )
                );
                let stalwart_auth_service = Arc::new(
                    core_pdv::services::stalwart_auth_service::StalwartAuthService::new(pool.clone())
                );

                // Inject resources into Tauri state pipeline
                app.manage(AppState {
                    product_repo,
                    sale_repo,
                    checkout_service,
                    bling_service,
                    analytics_service,
                    gtin_lookup_service,
                    stalwart_auth_service,
                    db_pool: pool.clone(),
                });
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::product_commands::search_products,
            commands::product_commands::find_product_by_barcode,
            commands::product_commands::find_product_by_barcode_in_bling,
            commands::product_commands::lookup_gtin,
            commands::product_commands::search_bling_products_on_demand,
            commands::product_commands::quick_register_product,
            commands::sale_commands::process_sale,
            commands::sale_commands::trigger_bling_products_sync,
            commands::sale_commands::trigger_bling_sales_sync,
            commands::sale_commands::trigger_single_sale_sync,
            commands::sale_commands::get_todays_sales,
            commands::sale_commands::get_pending_sales,
            commands::sale_commands::delete_sale,
            commands::dashboard_commands::get_dashboard_summary,
            commands::dashboard_commands::get_hourly_analytics,
            commands::dashboard_commands::get_top_products,
            commands::catalog_commands::update_product,
            commands::catalog_commands::toggle_product_status,
            commands::catalog_commands::fetch_catalog_table,
            commands::catalog_commands::fetch_catalog_page,
            commands::catalog_commands::link_bling_id,
            commands::catalog_commands::trigger_bling_catalog_pull,
            commands::catalog_commands::check_bling_integration,
            commands::catalog_commands::get_integration_enabled,
            commands::catalog_commands::set_integration_enabled,
            commands::catalog_commands::get_bling_api_key,
            commands::catalog_commands::set_bling_api_key,
            commands::catalog_commands::get_setting,
            commands::catalog_commands::set_setting,
            commands::catalog_commands::exchange_bling_code,
            commands::catalog_commands::fetch_bling_payment_methods,
            commands::catalog_commands::fetch_bling_categories,
            commands::catalog_commands::fetch_bling_accounts,
            commands::catalog_commands::fetch_bling_deposits,
            commands::catalog_commands::sync_single_catalog_product,
            commands::catalog_commands::sync_barcode_to_bling,
            commands::catalog_commands::test_channel,
            commands::auth_commands::get_stalwart_auth_status,
            commands::auth_commands::save_stalwart_config,
            commands::auth_commands::start_stalwart_login,
            commands::auth_commands::complete_stalwart_login,
            commands::auth_commands::login_with_stalwart,
            commands::auth_commands::refresh_stalwart_token,
            commands::auth_commands::logout_stalwart,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
