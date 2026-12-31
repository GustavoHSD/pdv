use core_pdv::database::setup_database;
use core_pdv::models::{Product, SyncStatus};
use core_pdv::repositories::product_repo::SqliteProductRepository;
use core_pdv::repositories::sale_repo::SqliteSaleRepository;
use core_pdv::repositories::dashboard_repo::SqliteDashboardRepository;
use core_pdv::repositories::{ProductRepository, SaleRepository, DashboardRepository};
use core_pdv::services::checkout_service::{CheckoutService, SaleItemInput};
use std::sync::Arc;

async fn setup_in_memory_db() -> sqlx::SqlitePool {
    // SQLite in-memory DB configuration
    setup_database("sqlite::memory:")
        .await
        .expect("Failed to initialize database")
}

#[tokio::test]
async fn test_product_insert_and_fts_search() {
    let pool = setup_in_memory_db().await;
    let repo = SqliteProductRepository::new(pool.clone());

    let p1 = Product {
        id: "prod-1".to_string(),
        sku: "SKU1001".to_string(),
        name: "Coca-Cola Can 350ml".to_string(),
        price: 490,
        barcode: None,
        bling_id: None,
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    let p2 = Product {
        id: "prod-2".to_string(),
        sku: "SKU1002".to_string(),
        name: "Chocolate Biscuit Club Social".to_string(),
        price: 320,
        barcode: None,
        bling_id: Some("b_123".to_string()),
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.insert(&p1).await.expect("Insert p1 failed");
    repo.insert(&p2).await.expect("Insert p2 failed");

    let all = repo.get_all().await.expect("get_all failed");
    println!("ALL PRODUCTS IN DB: {:?}", all);

    let fts_rows = sqlx::query("SELECT rowid, id, sku, name FROM products_fts")
        .fetch_all(&pool)
        .await
        .expect("Select from FTS failed");
    for r in fts_rows {
        let r_id: i64 = sqlx::Row::get(&r, 0);
        let id: String = sqlx::Row::get(&r, 1);
        let sku: String = sqlx::Row::get(&r, 2);
        let name: String = sqlx::Row::get(&r, 3);
        println!("FTS ROW: rowid={}, id={}, sku={}, name={}", r_id, id, sku, name);
    }

    // Search by name query: "Coca"
    let results = repo.search("Coca").await.expect("Search failed");
    println!("SEARCH RESULTS FOR 'Coca': {:?}", results);
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].sku, "SKU1001");

    // Search by SKU: "1002"
    let results2 = repo.search("1002").await.expect("Search failed");
    assert_eq!(results2.len(), 1);
    assert_eq!(results2[0].name, "Chocolate Biscuit Club Social");

    // Search with multiple terms: "Biscuit Chocolate"
    let results3 = repo.search("Biscuit Chocolate").await.expect("Search failed");
    assert_eq!(results3.len(), 1);
    assert_eq!(results3[0].sku, "SKU1002");
}

#[tokio::test]
async fn test_checkout_service_transactions() {
    let pool = setup_in_memory_db().await;
    let product_repo = SqliteProductRepository::new(pool.clone());
    let sale_repo = Arc::new(SqliteSaleRepository::new(pool));
    let checkout = CheckoutService::new(sale_repo.clone());

    // Register a mock product first
    let prod = Product {
        id: "p-99".to_string(),
        sku: "SKU99".to_string(),
        name: "Cheetos Flamin Hot".to_string(),
        price: 750,
        barcode: None,
        bling_id: None,
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };
    product_repo.insert(&prod).await.expect("Insert product failed");

    // Prepare sale items (one registered, one non-registered / custom)
    let item_registered = SaleItemInput {
        product_id: Some("p-99".to_string()),
        custom_name: None,
        quantity: 2,
        unit_price: 750,
    };

    let item_custom = SaleItemInput {
        product_id: None,
        custom_name: Some("Custom Gift Bag".to_string()),
        quantity: 1,
        unit_price: 250,
    };

    let sale = checkout
        .process_sale(&[item_registered, item_custom], None, 0)
        .await
        .expect("Checkout failed");

    // Total should be: 2 * 750 + 1 * 250 = 1750 cents (17.50)
    assert_eq!(sale.total_amount, 1750);
    assert_eq!(sale.sync_status, SyncStatus::Pending);

    // Verify database entries
    let pending_sales = sale_repo.get_pending_sales().await.expect("Fetch failed");
    assert_eq!(pending_sales.len(), 1);
    
    let (db_sale, db_items) = &pending_sales[0];
    assert_eq!(db_sale.id, sale.id);
    assert_eq!(db_sale.total_amount, 1750);
    assert_eq!(db_items.len(), 2);

    // Item 1 (registered)
    let item1 = db_items.iter().find(|i| i.product_id == Some("p-99".to_string())).unwrap();
    assert_eq!(item1.quantity, 2);
    assert_eq!(item1.unit_price, 750);
    assert_eq!(item1.subtotal, 1500);

    // Item 2 (custom)
    let item2 = db_items.iter().find(|i| i.product_id.is_none()).unwrap();
    assert_eq!(item2.custom_name.as_deref(), Some("Custom Gift Bag"));
    assert_eq!(item2.quantity, 1);
    assert_eq!(item2.unit_price, 250);
    assert_eq!(item2.subtotal, 250);
}

#[tokio::test]
async fn test_dashboard_analytics_reporting() {
    let pool = setup_in_memory_db().await;
    let product_repo = SqliteProductRepository::new(pool.clone());
    let sale_repo = Arc::new(SqliteSaleRepository::new(pool.clone()));
    let dash_repo = SqliteDashboardRepository::new(pool);
    let checkout = CheckoutService::new(sale_repo);

    // Register a product
    let prod = Product {
        id: "p-dash".to_string(),
        sku: "SKU-DASH".to_string(),
        name: "Dashboard Tool Item".to_string(),
        price: 1000,
        barcode: None,
        bling_id: None,
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };
    product_repo.insert(&prod).await.expect("Insert product failed");

    // Checkout 1 (Registered)
    let item1 = SaleItemInput {
        product_id: Some("p-dash".to_string()),
        custom_name: None,
        quantity: 3, // quantity = 3
        unit_price: 1000,
    };
    checkout.process_sale(&[item1], None, 0).await.expect("Checkout 1 failed");

    // Checkout 2 (Custom/Bypass)
    let item2 = SaleItemInput {
        product_id: None,
        custom_name: Some("Custom Tool".to_string()),
        quantity: 1, // quantity = 1 (unregistered)
        unit_price: 500,
    };
    checkout.process_sale(&[item2], None, 0).await.expect("Checkout 2 failed");

    // Retrieve analytics summary
    let summary = dash_repo.get_summary(None, None).await.expect("Get summary failed");
    assert_eq!(summary.today_revenue, 3500); // 3 * 1000 + 1 * 500
    assert_eq!(summary.today_transactions, 2);
    assert_eq!(summary.today_aov, 1750); // 3500 / 2
    // Unregistered qty is 1, total qty is 4. Ratio = 1 / 4 = 0.25
    assert_eq!(summary.unregistered_ratio, 0.25);

    // Retrieve hourly sales
    let hourly = dash_repo.get_hourly_sales(None, None).await.expect("Get hourly sales failed");
    assert!(!hourly.is_empty());
    
    // Retrieve top products
    let top = dash_repo.get_top_products(None, None).await.expect("Get top products failed");
    assert_eq!(top.len(), 2);
    
    // Top product should be "Dashboard Tool Item" with quantity 3
    assert_eq!(top[0].name, "Dashboard Tool Item");
    assert_eq!(top[0].quantity, 3);
    assert!(!top[0].is_unregistered);

    // Second product should be "Custom Tool" with quantity 1
    assert_eq!(top[1].name, "Custom Tool");
    assert_eq!(top[1].quantity, 1);
    assert!(top[1].is_unregistered);
}

#[tokio::test]
async fn test_active_status_and_bling_upsert() {
    let pool = setup_in_memory_db().await;
    let repo = SqliteProductRepository::new(pool.clone());

    let p = Product {
        id: "p-active".to_string(),
        sku: "SKU-ACTIVE".to_string(),
        name: "Active Product".to_string(),
        price: 1000,
        barcode: None,
        bling_id: None,
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.insert(&p).await.expect("Insert active product failed");

    // Check it is searchable
    let results = repo.search("Active").await.expect("Search active failed");
    assert_eq!(results.len(), 1);

    // Soft delete it
    repo.soft_delete("p-active").await.expect("Soft delete failed");

    // Check it is not searchable now
    let results_after = repo.search("Active").await.expect("Search after soft delete failed");
    assert_eq!(results_after.len(), 0);

    // Verify it is still returned by get_all and find_by_id
    let all = repo.get_all().await.expect("get_all failed");
    assert_eq!(all.len(), 1);
    assert!(!all[0].is_active);

    let found = repo.find_by_id("p-active").await.expect("find_by_id failed").unwrap();
    assert!(!found.is_active);

    // Test upsert_from_bling matching behavior
    // 1. Matching by sku first when bling_id is None
    let bling_prod = Product {
        id: "bling-p1".to_string(),
        sku: "SKU-ACTIVE".to_string(),
        name: "Active Product Updated".to_string(),
        price: 1200,
        barcode: None,
        bling_id: Some("bling_id_123".to_string()),
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.upsert_from_bling(&bling_prod).await.expect("Upsert from bling by sku failed");

    // It should have updated the existing product "p-active" (since it matches on SKU "SKU-ACTIVE")
    let p_updated = repo.find_by_id("p-active").await.expect("find_by_id failed").unwrap();
    assert_eq!(p_updated.name, "Active Product Updated");
    assert_eq!(p_updated.price, 1000); // Price preserved because it was configured (> 0)
    assert_eq!(p_updated.bling_id, Some("bling_id_123".to_string()));
    assert!(p_updated.is_active);

    // 2. Matching by bling_id first
    let bling_prod2 = Product {
        id: "bling-p2".to_string(),
        sku: "SKU-NEW".to_string(),
        name: "Active Product Updated Again".to_string(),
        price: 1500,
        barcode: None,
        bling_id: Some("bling_id_123".to_string()),
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.upsert_from_bling(&bling_prod2).await.expect("Upsert from bling by bling_id failed");

    // It should have matched on bling_id "bling_id_123" and updated the SKU to "SKU-NEW" and name to "Active Product Updated Again"
    let p_updated2 = repo.find_by_id("p-active").await.expect("find_by_id failed").unwrap();
    assert_eq!(p_updated2.sku, "SKU-NEW");
    assert_eq!(p_updated2.name, "Active Product Updated Again");
    assert_eq!(p_updated2.price, 1000); // Price preserved because it was configured (> 0)
}

#[tokio::test]
async fn test_upsert_from_bling_price_preservation() {
    let pool = setup_in_memory_db().await;
    let repo = SqliteProductRepository::new(pool.clone());

    // 1. Product not registered locally -> should insert with Bling price
    let new_bling_prod = Product {
        id: "bling-new".to_string(),
        sku: "SKU-NEW-123".to_string(),
        name: "New Bling Product".to_string(),
        price: 2500, // R$ 25.00
        barcode: None,
        bling_id: Some("bling_id_new".to_string()),
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.upsert_from_bling(&new_bling_prod).await.expect("Upsert new product failed");
    let inserted = repo.find_by_sku("SKU-NEW-123").await.expect("Find failed").unwrap();
    assert_eq!(inserted.price, 2500);
    assert_eq!(inserted.name, "New Bling Product");

    // 2. Product registered locally but price is 0 (not configured) -> should update to Bling price
    let local_unconfigured = Product {
        id: "local-unconf".to_string(),
        sku: "SKU-UNCONF".to_string(),
        name: "Unconfigured Product".to_string(),
        price: 0, // 0 cents
        barcode: None,
        bling_id: None,
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };
    repo.insert(&local_unconfigured).await.expect("Insert unconfigured failed");

    let bling_update = Product {
        id: "bling-update".to_string(),
        sku: "SKU-UNCONF".to_string(),
        name: "Unconfigured Product Updated".to_string(),
        price: 3500, // Bling price
        barcode: None,
        bling_id: Some("bling_id_unconf".to_string()),
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.upsert_from_bling(&bling_update).await.expect("Upsert unconfigured failed");
    let updated = repo.find_by_id("local-unconf").await.expect("Find failed").unwrap();
    assert_eq!(updated.price, 3500); // Updated because local price was 0
    assert_eq!(updated.name, "Unconfigured Product Updated");

    // 3. Product registered locally and price is > 0 (configured) -> should NOT update price
    let bling_update_again = Product {
        id: "bling-update-again".to_string(),
        sku: "SKU-UNCONF".to_string(),
        name: "Unconfigured Product Updated Again".to_string(),
        price: 4500, // New Bling price
        barcode: None,
        bling_id: Some("bling_id_unconf".to_string()),
        is_active: true,
        created_at: None,
        updated_at: None,
        last_bling_sync: None,
    };

    repo.upsert_from_bling(&bling_update_again).await.expect("Upsert configured failed");
    let updated_again = repo.find_by_id("local-unconf").await.expect("Find failed").unwrap();
    assert_eq!(updated_again.price, 3500); // Kept 3500, NOT updated to 4500
    assert_eq!(updated_again.name, "Unconfigured Product Updated Again"); // Other fields still updated
}

