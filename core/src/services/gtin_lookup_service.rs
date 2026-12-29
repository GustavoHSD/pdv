use async_trait::async_trait;
use reqwest::{Client, StatusCode};
use serde::Deserialize;
use sqlx::{Row, SqlitePool};
use std::sync::Arc;
use std::time::Duration;
use thiserror::Error;

use crate::models::GtinProduct;
use crate::repositories::GtinCacheRepository;

const DEFAULT_TIMEOUT_SECS: u64 = 3;
const DEFAULT_USER_AGENT: &str = "pdv-fuso/1.4 (gtin-lookup)";

#[derive(Debug, Error)]
pub enum GtinLookupError {
    #[error("Invalid GTIN: {0}")]
    InvalidGtin(String),

    #[error("Cache error: {0}")]
    Cache(#[from] sqlx::Error),

    #[error("Provider '{provider}' error: {message}")]
    Provider { provider: String, message: String },
}

/// Normalizes a raw barcode string (strips whitespace and hyphens) and validates
/// that it is a valid GS1 GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13), or GTIN-14
/// with a valid Mod-10 check digit.
pub fn normalize_gtin(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect();

    if !matches!(cleaned.len(), 8 | 12 | 13 | 14) {
        return None;
    }

    if !cleaned.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }

    if !has_valid_gs1_check_digit(&cleaned) {
        return None;
    }

    Some(cleaned)
}

pub fn is_valid_gtin(raw: &str) -> bool {
    normalize_gtin(raw).is_some()
}

fn has_valid_gs1_check_digit(digits: &str) -> bool {
    let bytes = digits.as_bytes();
    let Some((&last, payload)) = bytes.split_last() else {
        return false;
    };

    let sum: u32 = payload
        .iter()
        .rev()
        .enumerate()
        .map(|(idx, &b)| {
            let digit = (b - b'0') as u32;
            let weight = if idx % 2 == 0 { 3 } else { 1 };
            digit * weight
        })
        .sum();

    let expected = (10 - (sum % 10)) % 10;
    let actual = (last - b'0') as u32;
    expected == actual
}

fn non_empty(value: Option<String>) -> Option<String> {
    value
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn build_http_client(timeout: Duration) -> Client {
    Client::builder()
        .timeout(timeout)
        .user_agent(DEFAULT_USER_AGENT)
        .build()
        .unwrap_or_default()
}

#[async_trait]
pub trait GtinProvider: Send + Sync {
    fn name(&self) -> &'static str;
    async fn lookup(&self, gtin: &str) -> Result<Option<GtinProduct>, GtinLookupError>;
}

/// Keyless UPCitemdb trial provider — strong coverage for electronics, cables, chargers, and global hardware.
pub struct UpcItemDbProvider {
    client: Client,
    base_url: String,
}

impl UpcItemDbProvider {
    pub fn new(timeout: Duration) -> Self {
        Self::with_client(build_http_client(timeout))
    }

    pub fn with_client(client: Client) -> Self {
        Self::with_base_url(
            client,
            "https://api.upcitemdb.com/prod/trial/lookup".to_string(),
        )
    }

    pub fn with_base_url(client: Client, base_url: String) -> Self {
        Self { client, base_url }
    }
}

#[derive(Debug, Deserialize)]
struct UpcItemDbResponse {
    items: Option<Vec<UpcItemDbItem>>,
}

#[derive(Debug, Deserialize)]
struct UpcItemDbItem {
    title: Option<String>,
    description: Option<String>,
    brand: Option<String>,
    category: Option<String>,
    images: Option<Vec<String>>,
}

#[async_trait]
impl GtinProvider for UpcItemDbProvider {
    fn name(&self) -> &'static str {
        "upcitemdb"
    }

    async fn lookup(&self, gtin: &str) -> Result<Option<GtinProduct>, GtinLookupError> {
        let response = self
            .client
            .get(&self.base_url)
            .query(&[("upc", gtin)])
            .send()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: e.to_string(),
            })?;

        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }

        if !response.status().is_success() {
            return Err(GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("HTTP {}", response.status()),
            });
        }

        let payload = response
            .json::<UpcItemDbResponse>()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Invalid JSON: {}", e),
            })?;

        let Some(item) = payload.items.and_then(|mut items| items.drain(..).next()) else {
            return Ok(None);
        };

        let description = match non_empty(item.title).or_else(|| non_empty(item.description)) {
            Some(desc) => desc,
            None => return Ok(None),
        };

        let image_url = item
            .images
            .and_then(|imgs| imgs.into_iter().find_map(|url| non_empty(Some(url))));

        Ok(Some(GtinProduct {
            gtin: gtin.to_string(),
            description,
            brand: non_empty(item.brand),
            category: non_empty(item.category),
            image_url,
            source: self.name().to_string(),
        }))
    }
}

/// Keyless Open Facts v2 provider (Open Products Facts / Open Food Facts).
pub struct OpenFactsProvider {
    client: Client,
    base_url: String,
    source_name: &'static str,
}

impl OpenFactsProvider {
    pub fn open_products_facts(timeout: Duration) -> Self {
        Self::open_products_facts_with_client(build_http_client(timeout))
    }

    pub fn open_products_facts_with_client(client: Client) -> Self {
        Self::with_base_url(
            client,
            "https://world.openproductsfacts.org".to_string(),
            "open_products_facts",
        )
    }

    pub fn open_food_facts_br(timeout: Duration) -> Self {
        Self::open_food_facts_br_with_client(build_http_client(timeout))
    }

    pub fn open_food_facts_br_with_client(client: Client) -> Self {
        Self::with_base_url(
            client,
            "https://br.openfoodfacts.org".to_string(),
            "open_food_facts",
        )
    }

    pub fn with_base_url(client: Client, base_url: String, source_name: &'static str) -> Self {
        Self {
            client,
            base_url: base_url.trim_end_matches('/').to_string(),
            source_name,
        }
    }
}

#[derive(Debug, Deserialize)]
struct OpenFactsResponse {
    status: Option<i32>,
    product: Option<OpenFactsProduct>,
}

#[derive(Debug, Deserialize)]
struct OpenFactsProduct {
    product_name_pt: Option<String>,
    product_name: Option<String>,
    brands: Option<String>,
    categories: Option<String>,
    image_front_small_url: Option<String>,
}

#[async_trait]
impl GtinProvider for OpenFactsProvider {
    fn name(&self) -> &'static str {
        self.source_name
    }

    async fn lookup(&self, gtin: &str) -> Result<Option<GtinProduct>, GtinLookupError> {
        let url = format!("{}/api/v2/product/{}", self.base_url, gtin);
        let response = self
            .client
            .get(&url)
            .query(&[(
                "fields",
                "product_name_pt,product_name,brands,categories,image_front_small_url",
            )])
            .send()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: e.to_string(),
            })?;

        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }

        if !response.status().is_success() {
            return Err(GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("HTTP {}", response.status()),
            });
        }

        let payload = response
            .json::<OpenFactsResponse>()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Invalid JSON: {}", e),
            })?;

        if payload.status == Some(0) {
            return Ok(None);
        }

        let Some(product) = payload.product else {
            return Ok(None);
        };

        let Some(description) =
            non_empty(product.product_name_pt).or_else(|| non_empty(product.product_name))
        else {
            return Ok(None);
        };

        Ok(Some(GtinProduct {
            gtin: gtin.to_string(),
            description,
            brand: non_empty(product.brands),
            category: non_empty(product.categories),
            image_url: non_empty(product.image_front_small_url),
            source: self.name().to_string(),
        }))
    }
}

/// Mercado Livre (MLB) Catalog & Listings GTIN provider.
/// Uses OAuth credentials stored in SQLite `settings` (`ml_client_id`, `ml_client_secret`,
/// `ml_access_token`, `ml_refresh_token`, `ml_token_expires_at`) and skips cleanly if unconfigured.
pub struct MercadoLivreProvider {
    client: Client,
    pool: SqlitePool,
    api_url: String,
}

impl MercadoLivreProvider {
    pub fn new(client: Client, pool: SqlitePool) -> Self {
        Self::with_api_url(client, pool, "https://api.mercadolibre.com".to_string())
    }

    pub fn with_api_url(client: Client, pool: SqlitePool, api_url: String) -> Self {
        Self {
            client,
            pool,
            api_url: api_url.trim_end_matches('/').to_string(),
        }
    }

    async fn get_setting(&self, key: &str) -> Result<Option<String>, GtinLookupError> {
        let row = sqlx::query("SELECT value FROM settings WHERE key = ?")
            .bind(key)
            .fetch_optional(&self.pool)
            .await?;
        Ok(row
            .map(|r| r.get::<String, _>(0))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()))
    }

    async fn set_setting(&self, key: &str, value: &str) -> Result<(), GtinLookupError> {
        sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
            .bind(key)
            .bind(value)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn refresh_access_token(
        &self,
        client_id: &str,
        client_secret: &str,
        refresh_token: &str,
    ) -> Result<String, GtinLookupError> {
        #[derive(Deserialize)]
        struct MlTokenResponse {
            access_token: String,
            refresh_token: Option<String>,
            expires_in: Option<i64>,
        }

        let url = format!("{}/oauth/token", self.api_url);
        let params = [
            ("grant_type", "refresh_token"),
            ("client_id", client_id),
            ("client_secret", client_secret),
            ("refresh_token", refresh_token),
        ];

        let response = self
            .client
            .post(&url)
            .form(&params)
            .send()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Token refresh failed: {}", e),
            })?;

        if !response.status().is_success() {
            return Err(GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Token refresh HTTP {}", response.status()),
            });
        }

        let payload = response
            .json::<MlTokenResponse>()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Invalid token JSON: {}", e),
            })?;

        let expires_in = payload.expires_in.unwrap_or(21600);
        let new_expires_at = chrono::Utc::now().timestamp() + expires_in;
        let new_refresh = payload
            .refresh_token
            .unwrap_or_else(|| refresh_token.to_string());

        self.set_setting("ml_access_token", &payload.access_token)
            .await?;
        self.set_setting("ml_refresh_token", &new_refresh).await?;
        self.set_setting("ml_token_expires_at", &new_expires_at.to_string())
            .await?;

        Ok(payload.access_token)
    }

    async fn get_valid_access_token(&self) -> Result<Option<String>, GtinLookupError> {
        let access_token = self.get_setting("ml_access_token").await?;
        let refresh_token = self.get_setting("ml_refresh_token").await?;
        let client_id = self.get_setting("ml_client_id").await?;
        let client_secret = self.get_setting("ml_client_secret").await?;
        let expires_at: i64 = self
            .get_setting("ml_token_expires_at")
            .await?
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);

        if access_token.is_none() && refresh_token.is_none() {
            return Ok(None);
        }

        let now = chrono::Utc::now().timestamp();
        if now + 300 >= expires_at {
            if let (Some(cid), Some(csec), Some(rtok)) = (client_id, client_secret, refresh_token) {
                match self.refresh_access_token(&cid, &csec, &rtok).await {
                    Ok(fresh) => return Ok(Some(fresh)),
                    Err(err) => {
                        log::warn!("Mercado Livre token refresh failed: {}", err);
                        return Ok(access_token);
                    }
                }
            }
        }

        Ok(access_token)
    }

    async fn search_catalog(
        &self,
        access_token: &str,
        gtin: &str,
    ) -> Result<Option<GtinProduct>, GtinLookupError> {
        let url = format!("{}/products/search", self.api_url);
        let response = self
            .client
            .get(&url)
            .bearer_auth(access_token)
            .query(&[
                ("site_id", "MLB"),
                ("status", "active"),
                ("product_identifier", gtin),
                ("limit", "1"),
            ])
            .send()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: e.to_string(),
            })?;

        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }

        if !response.status().is_success() {
            return Err(GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Catalog HTTP {}", response.status()),
            });
        }

        let payload = response
            .json::<MlCatalogResponse>()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Invalid catalog JSON: {}", e),
            })?;

        let Some(item) = payload.results.and_then(|mut r| r.drain(..).next()) else {
            return Ok(None);
        };

        let Some(description) = non_empty(item.name) else {
            return Ok(None);
        };

        let brand = item.attributes.as_deref().and_then(|attrs| {
            attrs
                .iter()
                .find(|a| a.id.as_deref() == Some("BRAND"))
                .and_then(|a| non_empty(a.value_name.clone()))
        });

        let image_url = item
            .pictures
            .and_then(|pics| pics.into_iter().find_map(|p| non_empty(p.url)));

        Ok(Some(GtinProduct {
            gtin: gtin.to_string(),
            description,
            brand,
            category: non_empty(item.domain_id),
            image_url,
            source: self.name().to_string(),
        }))
    }

    async fn search_listings(
        &self,
        access_token: &str,
        gtin: &str,
    ) -> Result<Option<GtinProduct>, GtinLookupError> {
        let url = format!("{}/sites/MLB/search", self.api_url);
        let response = self
            .client
            .get(&url)
            .bearer_auth(access_token)
            .query(&[("q", gtin), ("limit", "1")])
            .send()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: e.to_string(),
            })?;

        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }

        if !response.status().is_success() {
            return Err(GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Listings HTTP {}", response.status()),
            });
        }

        let payload = response
            .json::<MlListingsResponse>()
            .await
            .map_err(|e| GtinLookupError::Provider {
                provider: self.name().to_string(),
                message: format!("Invalid listings JSON: {}", e),
            })?;

        let Some(item) = payload.results.and_then(|mut r| r.drain(..).next()) else {
            return Ok(None);
        };

        let Some(description) = non_empty(item.title) else {
            return Ok(None);
        };

        let brand = item.attributes.as_deref().and_then(|attrs| {
            attrs
                .iter()
                .find(|a| a.id.as_deref() == Some("BRAND"))
                .and_then(|a| non_empty(a.value_name.clone()))
        });

        Ok(Some(GtinProduct {
            gtin: gtin.to_string(),
            description,
            brand,
            category: non_empty(item.domain_id).or_else(|| non_empty(item.category_id)),
            image_url: non_empty(item.thumbnail),
            source: self.name().to_string(),
        }))
    }
}

#[derive(Debug, Deserialize)]
struct MlAttribute {
    id: Option<String>,
    value_name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MlPicture {
    url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MlCatalogResponse {
    results: Option<Vec<MlCatalogItem>>,
}

#[derive(Debug, Deserialize)]
struct MlCatalogItem {
    name: Option<String>,
    domain_id: Option<String>,
    attributes: Option<Vec<MlAttribute>>,
    pictures: Option<Vec<MlPicture>>,
}

#[derive(Debug, Deserialize)]
struct MlListingsResponse {
    results: Option<Vec<MlListingItem>>,
}

#[derive(Debug, Deserialize)]
struct MlListingItem {
    title: Option<String>,
    domain_id: Option<String>,
    category_id: Option<String>,
    thumbnail: Option<String>,
    attributes: Option<Vec<MlAttribute>>,
}

#[async_trait]
impl GtinProvider for MercadoLivreProvider {
    fn name(&self) -> &'static str {
        "mercadolivre"
    }

    async fn lookup(&self, gtin: &str) -> Result<Option<GtinProduct>, GtinLookupError> {
        let Some(access_token) = self.get_valid_access_token().await? else {
            return Ok(None);
        };

        if let Some(product) = self.search_catalog(&access_token, gtin).await? {
            return Ok(Some(product));
        }

        self.search_listings(&access_token, gtin).await
    }
}

/// Standalone GTIN lookup service backed by local SQLite cache and a keyless fallback chain.
pub struct GtinLookupService {
    cache_repo: Arc<dyn GtinCacheRepository>,
    providers: Vec<Arc<dyn GtinProvider>>,
}

impl GtinLookupService {
    /// Creates the default keyless lookup chain:
    /// 1. Local SQLite `gtin_cache`
    /// 2. UPCitemdb (electronics, cables, chargers, hardware)
    /// 3. Open Products Facts (open-source general non-food products)
    /// 4. Open Food Facts BR (open-source fallback with large 789/790 coverage)
    pub fn new(cache_repo: Arc<dyn GtinCacheRepository>) -> Self {
        let client = build_http_client(Duration::from_secs(DEFAULT_TIMEOUT_SECS));
        let providers: Vec<Arc<dyn GtinProvider>> = vec![
            Arc::new(UpcItemDbProvider::with_client(client.clone())),
            Arc::new(OpenFactsProvider::open_products_facts_with_client(
                client.clone(),
            )),
            Arc::new(OpenFactsProvider::open_food_facts_br_with_client(client)),
        ];

        Self::with_providers(cache_repo, providers)
    }

    /// Creates the full lookup chain backed by SQLite `settings`, adding Mercado Livre (MLB)
    /// ahead of the keyless providers when OAuth credentials are configured.
    pub fn with_pool(cache_repo: Arc<dyn GtinCacheRepository>, pool: SqlitePool) -> Self {
        let client = build_http_client(Duration::from_secs(DEFAULT_TIMEOUT_SECS));
        let providers: Vec<Arc<dyn GtinProvider>> = vec![
            Arc::new(MercadoLivreProvider::new(client.clone(), pool)),
            Arc::new(UpcItemDbProvider::with_client(client.clone())),
            Arc::new(OpenFactsProvider::open_products_facts_with_client(
                client.clone(),
            )),
            Arc::new(OpenFactsProvider::open_food_facts_br_with_client(client)),
        ];

        Self::with_providers(cache_repo, providers)
    }

    pub fn with_providers(
        cache_repo: Arc<dyn GtinCacheRepository>,
        providers: Vec<Arc<dyn GtinProvider>>,
    ) -> Self {
        Self {
            cache_repo,
            providers,
        }
    }

    pub async fn lookup(&self, raw_gtin: &str) -> Result<Option<GtinProduct>, GtinLookupError> {
        let gtin = normalize_gtin(raw_gtin)
            .ok_or_else(|| GtinLookupError::InvalidGtin(raw_gtin.to_string()))?;

        if let Some(cached) = self.cache_repo.find_by_gtin(&gtin).await? {
            return Ok(Some(cached));
        }

        for provider in &self.providers {
            match provider.lookup(&gtin).await {
                Ok(Some(product)) => {
                    if let Err(err) = self.cache_repo.upsert(&product).await {
                        log::warn!("Failed to cache GTIN {} from {}: {}", gtin, provider.name(), err);
                    }
                    return Ok(Some(product));
                }
                Ok(None) => continue,
                Err(err) => {
                    log::warn!("GTIN provider '{}' failed for {}: {}", provider.name(), gtin, err);
                    continue;
                }
            }
        }

        Ok(None)
    }
}
