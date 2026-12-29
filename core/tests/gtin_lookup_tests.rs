use async_trait::async_trait;
use core_pdv::database::setup_database;
use core_pdv::models::GtinProduct;
use core_pdv::repositories::gtin_cache_repo::SqliteGtinCacheRepository;
use core_pdv::repositories::GtinCacheRepository;
use core_pdv::services::gtin_lookup_service::{
    is_valid_gtin, normalize_gtin, GtinLookupError, GtinLookupService, GtinProvider,
    MercadoLivreProvider, OpenFactsProvider, UpcItemDbProvider,
};
use reqwest::Client;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

const VALID_EAN13: &str = "7891000100103";
const VALID_UPCA: &str = "036000291452";
const VALID_EAN8: &str = "96385074";
const VALID_GTIN14: &str = "17891000100100";

async fn setup_in_memory_db() -> sqlx::SqlitePool {
    setup_database("sqlite::memory:")
        .await
        .expect("Failed to initialize in-memory database")
}

fn spawn_mock_http_server(status_line: &str, body: &str) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("Failed to bind mock HTTP server");
    let addr = listener.local_addr().expect("Failed to get local addr");
    let response = format!(
        "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status_line,
        body.len(),
        body
    );

    std::thread::spawn(move || {
        if let Ok((mut stream, _)) = listener.accept() {
            let mut buf = [0u8; 2048];
            let _ = stream.read(&mut buf);
            let _ = stream.write_all(response.as_bytes());
            let _ = stream.flush();
        }
    });

    format!("http://{}", addr)
}

struct MockProvider {
    name: &'static str,
    calls: Arc<AtomicUsize>,
    response: MockResponse,
}

enum MockResponse {
    Found(GtinProduct),
    NotFound,
    Error(String),
}

#[async_trait]
impl GtinProvider for MockProvider {
    fn name(&self) -> &'static str {
        self.name
    }

    async fn lookup(&self, _gtin: &str) -> Result<Option<GtinProduct>, GtinLookupError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        match &self.response {
            MockResponse::Found(product) => Ok(Some(product.clone())),
            MockResponse::NotFound => Ok(None),
            MockResponse::Error(msg) => Err(GtinLookupError::Provider {
                provider: self.name.to_string(),
                message: msg.clone(),
            }),
        }
    }
}

#[test]
fn test_normalize_and_validate_gtin() {
    assert_eq!(normalize_gtin(VALID_EAN13), Some(VALID_EAN13.to_string()));
    assert_eq!(normalize_gtin(VALID_UPCA), Some(VALID_UPCA.to_string()));
    assert_eq!(normalize_gtin(VALID_EAN8), Some(VALID_EAN8.to_string()));
    assert_eq!(normalize_gtin(VALID_GTIN14), Some(VALID_GTIN14.to_string()));
    assert_eq!(
        normalize_gtin("  789-1000-10010-3  "),
        Some(VALID_EAN13.to_string())
    );

    // Invalid check digit
    assert!(!is_valid_gtin("7891000100104"));
    // Invalid lengths
    assert!(!is_valid_gtin(""));
    assert!(!is_valid_gtin("12345"));
    assert!(!is_valid_gtin("123456789012345"));
    // Non-numeric
    assert!(!is_valid_gtin("789100010010X"));
}

#[tokio::test]
async fn test_sqlite_gtin_cache_upsert_and_bulk_upsert() {
    let pool = setup_in_memory_db().await;
    let repo = SqliteGtinCacheRepository::new(pool);

    assert_eq!(repo.find_by_gtin(VALID_EAN13).await.unwrap(), None);

    let charger = GtinProduct {
        gtin: VALID_EAN13.to_string(),
        description: "Carregador USB-C 20W Turbo".to_string(),
        brand: Some("Baseus".to_string()),
        category: Some("Eletrônicos".to_string()),
        image_url: None,
        source: "upcitemdb".to_string(),
    };

    repo.upsert(&charger).await.unwrap();
    assert_eq!(
        repo.find_by_gtin(VALID_EAN13).await.unwrap(),
        Some(charger.clone())
    );

    // Upsert updates existing entry
    let updated = GtinProduct {
        description: "Carregador USB-C 20W PD Turbo".to_string(),
        ..charger
    };
    repo.upsert(&updated).await.unwrap();
    assert_eq!(
        repo.find_by_gtin(VALID_EAN13).await.unwrap(),
        Some(updated.clone())
    );

    // Bulk upsert
    let batch = vec![
        GtinProduct {
            gtin: VALID_UPCA.to_string(),
            description: "Cabo USB-C 1m Trançado".to_string(),
            brand: Some("Anker".to_string()),
            category: Some("Cabos".to_string()),
            image_url: None,
            source: "open_products_facts".to_string(),
        },
        GtinProduct {
            gtin: VALID_EAN8.to_string(),
            description: "Joelho PVC 90 Graus 25mm".to_string(),
            brand: Some("Tigre".to_string()),
            category: Some("Hidráulica".to_string()),
            image_url: None,
            source: "open_products_facts".to_string(),
        },
    ];

    let inserted = repo.bulk_upsert(&batch).await.unwrap();
    assert_eq!(inserted, 2);
    assert_eq!(
        repo.find_by_gtin(VALID_UPCA).await.unwrap(),
        Some(batch[0].clone())
    );
    assert_eq!(
        repo.find_by_gtin(VALID_EAN8).await.unwrap(),
        Some(batch[1].clone())
    );
}

#[tokio::test]
async fn test_service_rejects_invalid_gtin() {
    let pool = setup_in_memory_db().await;
    let cache = Arc::new(SqliteGtinCacheRepository::new(pool));
    let calls = Arc::new(AtomicUsize::new(0));
    let provider = Arc::new(MockProvider {
        name: "mock",
        calls: calls.clone(),
        response: MockResponse::NotFound,
    });

    let service = GtinLookupService::with_providers(cache, vec![provider]);
    let err = service.lookup("7891000100104").await.unwrap_err();

    assert!(matches!(err, GtinLookupError::InvalidGtin(_)));
    assert_eq!(calls.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn test_service_fallback_and_local_cache() {
    let pool = setup_in_memory_db().await;
    let cache = Arc::new(SqliteGtinCacheRepository::new(pool));

    let calls_1 = Arc::new(AtomicUsize::new(0));
    let calls_2 = Arc::new(AtomicUsize::new(0));
    let calls_3 = Arc::new(AtomicUsize::new(0));

    let expected = GtinProduct {
        gtin: VALID_EAN13.to_string(),
        description: "Registro Gaveta 3/4 Bronze".to_string(),
        brand: Some("Deca".to_string()),
        category: Some("Hidráulica".to_string()),
        image_url: None,
        source: "second_provider".to_string(),
    };

    let service = GtinLookupService::with_providers(
        cache.clone(),
        vec![
            // First provider errors (e.g. timeout or 429) — should fall through
            Arc::new(MockProvider {
                name: "first_provider",
                calls: calls_1.clone(),
                response: MockResponse::Error("HTTP 429".to_string()),
            }),
            // Second provider succeeds
            Arc::new(MockProvider {
                name: "second_provider",
                calls: calls_2.clone(),
                response: MockResponse::Found(expected.clone()),
            }),
            // Third provider should never be called
            Arc::new(MockProvider {
                name: "third_provider",
                calls: calls_3.clone(),
                response: MockResponse::NotFound,
            }),
        ],
    );

    // First lookup hits provider 1 (error) -> provider 2 (hit) -> caches locally
    let first = service.lookup(" 789-1000-10010-3 ").await.unwrap();
    assert_eq!(first, Some(expected.clone()));
    assert_eq!(calls_1.load(Ordering::SeqCst), 1);
    assert_eq!(calls_2.load(Ordering::SeqCst), 1);
    assert_eq!(calls_3.load(Ordering::SeqCst), 0);

    // Second lookup is served entirely from SQLite cache
    let second = service.lookup(VALID_EAN13).await.unwrap();
    assert_eq!(second, Some(expected));
    assert_eq!(calls_1.load(Ordering::SeqCst), 1);
    assert_eq!(calls_2.load(Ordering::SeqCst), 1);
    assert_eq!(calls_3.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn test_service_returns_none_when_all_providers_miss_or_fail() {
    let pool = setup_in_memory_db().await;
    let cache = Arc::new(SqliteGtinCacheRepository::new(pool));

    let service = GtinLookupService::with_providers(
        cache,
        vec![
            Arc::new(MockProvider {
                name: "p1",
                calls: Arc::new(AtomicUsize::new(0)),
                response: MockResponse::NotFound,
            }),
            Arc::new(MockProvider {
                name: "p2",
                calls: Arc::new(AtomicUsize::new(0)),
                response: MockResponse::Error("timeout".to_string()),
            }),
        ],
    );

    let result = service.lookup(VALID_EAN13).await.unwrap();
    assert_eq!(result, None);
}

#[tokio::test]
async fn test_upcitemdb_provider_http_parsing() {
    let body = r#"{
        "code": "OK",
        "total": 1,
        "items": [{
            "title": "Anker 20W USB-C Charger",
            "description": "Compact fast charger",
            "brand": "Anker",
            "category": "Electronics > Chargers",
            "images": ["", "https://example.com/charger.jpg"]
        }]
    }"#;
    let base_url = spawn_mock_http_server("200 OK", body);
    let client = Client::builder().timeout(Duration::from_secs(2)).build().unwrap();
    let provider = UpcItemDbProvider::with_base_url(client, base_url);

    let product = provider.lookup(VALID_UPCA).await.unwrap().unwrap();
    assert_eq!(product.gtin, VALID_UPCA);
    assert_eq!(product.description, "Anker 20W USB-C Charger");
    assert_eq!(product.brand.as_deref(), Some("Anker"));
    assert_eq!(product.category.as_deref(), Some("Electronics > Chargers"));
    assert_eq!(
        product.image_url.as_deref(),
        Some("https://example.com/charger.jpg")
    );
    assert_eq!(product.source, "upcitemdb");

    // 404 returns Ok(None)
    let not_found_url = spawn_mock_http_server("404 Not Found", r#"{"code":"NOT_FOUND"}"#);
    let provider_404 = UpcItemDbProvider::with_base_url(Client::new(), not_found_url);
    assert_eq!(provider_404.lookup(VALID_UPCA).await.unwrap(), None);

    // 429 returns Err(Provider)
    let rate_limited_url = spawn_mock_http_server("429 Too Many Requests", r#"{"code":"LIMIT"}"#);
    let provider_429 = UpcItemDbProvider::with_base_url(Client::new(), rate_limited_url);
    assert!(matches!(
        provider_429.lookup(VALID_UPCA).await,
        Err(GtinLookupError::Provider { .. })
    ));
}

#[tokio::test]
async fn test_open_facts_provider_http_parsing() {
    let body = r#"{
        "status": 1,
        "product": {
            "product_name": "Fita Veda Rosca 18mm x 25m",
            "brands": "Tigre",
            "categories": "Hidráulica",
            "image_front_small_url": "https://example.com/fita.jpg"
        }
    }"#;
    let base_url = spawn_mock_http_server("200 OK", body);
    let client = Client::builder().timeout(Duration::from_secs(2)).build().unwrap();
    let provider = OpenFactsProvider::with_base_url(client, base_url, "open_products_facts");

    let product = provider.lookup(VALID_EAN13).await.unwrap().unwrap();
    assert_eq!(product.gtin, VALID_EAN13);
    assert_eq!(product.description, "Fita Veda Rosca 18mm x 25m");
    assert_eq!(product.brand.as_deref(), Some("Tigre"));
    assert_eq!(product.category.as_deref(), Some("Hidráulica"));
    assert_eq!(
        product.image_url.as_deref(),
        Some("https://example.com/fita.jpg")
    );
    assert_eq!(product.source, "open_products_facts");

    // status: 0 returns Ok(None)
    let miss_url = spawn_mock_http_server("200 OK", r#"{"status": 0}"#);
    let provider_miss =
        OpenFactsProvider::with_base_url(Client::new(), miss_url, "open_products_facts");
    assert_eq!(provider_miss.lookup(VALID_EAN13).await.unwrap(), None);

    // Prefers product_name_pt over product_name when present
    let pt_body = r#"{
        "status": 1,
        "product": {
            "product_name_pt": "Chave de Fenda Isolada 1/4",
            "product_name": "Insulated Slotted Screwdriver 1/4",
            "brands": "Tramontina"
        }
    }"#;
    let pt_url = spawn_mock_http_server("200 OK", pt_body);
    let provider_pt =
        OpenFactsProvider::with_base_url(Client::new(), pt_url, "open_products_facts");
    let pt_product = provider_pt.lookup(VALID_EAN13).await.unwrap().unwrap();
    assert_eq!(pt_product.description, "Chave de Fenda Isolada 1/4");
}

#[tokio::test]
async fn test_mercadolivre_provider_skips_when_unconfigured_and_parses_catalog() {
    let pool = setup_in_memory_db().await;
    let client = Client::builder().timeout(Duration::from_secs(2)).build().unwrap();

    // Skips cleanly when no ML token is in settings
    let unconfigured = MercadoLivreProvider::with_api_url(
        client.clone(),
        pool.clone(),
        "http://127.0.0.1:1".to_string(),
    );
    assert_eq!(unconfigured.lookup(VALID_EAN13).await.unwrap(), None);

    // Insert non-expired token into settings
    let future_ts = chrono::Utc::now().timestamp() + 3600;
    sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('ml_access_token', 'test_token')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('ml_token_expires_at', ?)")
        .bind(future_ts.to_string())
        .execute(&pool)
        .await
        .unwrap();

    let body = r#"{
        "results": [{
            "id": "MLB123456",
            "name": "Abraçadeira Rosca Sem Fim Borboleta 3/4 Bestfer",
            "domain_id": "MLB-HOSE_CLAMPS",
            "attributes": [
                {"id": "BRAND", "value_name": "Bestfer"}
            ],
            "pictures": [
                {"url": "https://http2.mlstatic.com/bestfer.webp"}
            ]
        }]
    }"#;
    let base_url = spawn_mock_http_server("200 OK", body);
    let provider = MercadoLivreProvider::with_api_url(client, pool, base_url);

    let product = provider.lookup(VALID_EAN13).await.unwrap().unwrap();
    assert_eq!(product.gtin, VALID_EAN13);
    assert_eq!(
        product.description,
        "Abraçadeira Rosca Sem Fim Borboleta 3/4 Bestfer"
    );
    assert_eq!(product.brand.as_deref(), Some("Bestfer"));
    assert_eq!(product.category.as_deref(), Some("MLB-HOSE_CLAMPS"));
    assert_eq!(
        product.image_url.as_deref(),
        Some("https://http2.mlstatic.com/bestfer.webp")
    );
    assert_eq!(product.source, "mercadolivre");
}
