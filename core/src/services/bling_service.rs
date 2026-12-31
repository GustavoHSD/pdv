use crate::models::Product;
use crate::repositories::{ProductRepository, SaleRepository};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlingSyncSummary {
    pub imported_products: usize,
    pub synchronized_sales: usize,
    pub total_amount_synced: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BlingSyncProgress {
    pub status: String,
    pub progress: f64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingProductData {
    pub id: Option<i64>,
    pub nome: String,
    pub codigo: String,
    pub preco: f64,
    pub gtin: Option<String>,
    pub formato: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingProductResponse {
    pub data: Option<Vec<BlingProductData>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingProductDetailResponse {
    pub data: BlingProductDetailData,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingProductDetailData {
    pub id: Option<i64>,
    pub nome: String,
    pub codigo: String,
    pub preco: f64,
    pub gtin: Option<String>,
    pub formato: Option<String>,
    pub variacoes: Option<Vec<BlingVariationData>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingVariationData {
    pub id: Option<i64>,
    pub nome: String,
    pub codigo: String,
    pub preco: f64,
    pub gtin: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlingPaymentMethod {
    pub id: i64,
    pub descricao: String,
    pub situacao: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingPaymentMethodResponse {
    pub data: Option<Vec<BlingPaymentMethod>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlingCategory {
    pub id: i64,
    pub descricao: String,
    pub tipo: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingCategoryResponse {
    pub data: Option<Vec<BlingCategory>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlingAccount {
    pub id: i64,
    pub descricao: String,
    pub tipo: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingAccountResponse {
    pub data: Option<Vec<BlingAccount>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlingDeposit {
    pub id: i64,
    pub descricao: String,
    pub situacao: Option<i32>,
    pub padrao: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingDepositResponse {
    pub data: Option<Vec<BlingDeposit>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingStockMovementPayload {
    pub produto: BlingIdPayload,
    pub deposito: BlingIdPayload,
    pub operacao: String, // "E" for Entrada, "S" for Saída
    pub quantidade: f64,
    pub observacoes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingIdPayload {
    pub id: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingCaixaPayload {
    pub data: String,
    pub valor: f64,
    #[serde(rename = "debCred")]
    pub deb_cred: String,
    pub competencia: String,
    pub observacoes: String,
    #[serde(rename = "idContaContabil")]
    pub id_conta_contabil: i64,
    #[serde(rename = "contaFinanceira", skip_serializing_if = "Option::is_none")]
    pub conta_financeira: Option<BlingIdPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub categoria: Option<BlingIdPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contato: Option<BlingIdPayload>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SyncMode {
    Caixa,
    ContasReceber,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingContasReceberPayload {
    pub valor: f64,
    #[serde(rename = "dataEmissao")]
    pub data_emissao: String,
    #[serde(rename = "dataVencimento")]
    pub data_vencimento: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub categoria: Option<BlingIdPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub portador: Option<BlingIdPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contato: Option<BlingIdPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub historico: Option<String>,
    #[serde(rename = "numeroDocumento", skip_serializing_if = "Option::is_none")]
    pub numero_documento: Option<String>,
    #[serde(rename = "formaPagamento", skip_serializing_if = "Option::is_none")]
    pub forma_pagamento: Option<BlingIdPayload>,
}

pub struct BlingService {
    product_repo: Arc<dyn ProductRepository>,
    sale_repo: Arc<dyn SaleRepository>,
    pool: sqlx::SqlitePool,
    client: Client,
    api_url: String,
}

impl BlingService {
    pub fn new(
        product_repo: Arc<dyn ProductRepository>,
        sale_repo: Arc<dyn SaleRepository>,
        pool: sqlx::SqlitePool,
        api_url: Option<String>,
    ) -> Self {
        Self {
            product_repo,
            sale_repo,
            pool,
            client: Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .unwrap_or_default(),
            api_url: api_url.unwrap_or_else(|| "https://api.bling.com.br/Api/v3".to_string()),
        }
    }

    pub async fn get_valid_access_token(&self) -> Result<String, String> {
        use sqlx::Row;

        // 1. Get Client ID & Client Secret
        let row_id = sqlx::query("SELECT value FROM settings WHERE key = 'bling_client_id'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let client_id = match row_id {
            Some(r) => r.get::<String, _>(0),
            None => return Err("Não autorizado: Client ID não configurado nas Configurações.".to_string()),
        };

        let row_secret = sqlx::query("SELECT value FROM settings WHERE key = 'bling_client_secret'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let client_secret = match row_secret {
            Some(r) => r.get::<String, _>(0),
            None => return Err("Não autorizado: Client Secret não configurado nas Configurações.".to_string()),
        };

        if client_id.trim().is_empty() {
            return Err("Não autorizado: Client ID vazio nas Configurações.".to_string());
        }
        if client_secret.trim().is_empty() {
            return Err("Não autorizado: Client Secret vazio nas Configurações.".to_string());
        }

        // 2. Fetch Access Token, Refresh Token, and Expires At
        let row_token = sqlx::query("SELECT value FROM settings WHERE key = 'bling_access_token'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let access_token = match row_token {
            Some(r) => r.get::<String, _>(0),
            None => return Err("Não autorizado: É necessário configurar o Código de Autorização nas Configurações.".to_string()),
        };

        let row_refresh = sqlx::query("SELECT value FROM settings WHERE key = 'bling_refresh_token'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let refresh_token = match row_refresh {
            Some(r) => r.get::<String, _>(0),
            None => return Err("Não autorizado: É necessário configurar o Código de Autorização nas Configurações.".to_string()),
        };

        let row_expires = sqlx::query("SELECT value FROM settings WHERE key = 'bling_token_expires_at'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let expires_at_str = row_expires.map(|r| r.get::<String, _>(0)).unwrap_or_default();
        let expires_at: i64 = expires_at_str.parse().unwrap_or(0);

        if access_token.trim().is_empty() || refresh_token.trim().is_empty() {
            return Err("Não autorizado: É necessário configurar o Código de Autorização nas Configurações.".to_string());
        }

        // 3. Check expiration
        let now = chrono::Utc::now().timestamp();
        // If expired or expiring within 5 minutes (300 seconds), refresh it
        if now + 300 >= expires_at {
            log::info!("Bling access token expired or close to expiry. Refreshing...");

            let token_url = format!("{}/oauth/token", self.api_url);
            let params = [
                ("grant_type", "refresh_token"),
                ("refresh_token", &refresh_token),
            ];

            let response = self.client.post(&token_url)
                .basic_auth(&client_id, Some(&client_secret))
                .form(&params)
                .send()
                .await
                .map_err(|e| format!("Falha na requisição de refresh token: {}", e))?;

            if !response.status().is_success() {
                let status = response.status();
                let error_body = response.text().await.unwrap_or_default();
                return Err(format!(
                    "Falha ao atualizar token Bling (HTTP {}): {}",
                    status, error_body
                ));
            }

            #[derive(serde::Deserialize)]
            struct TokenResponse {
                access_token: String,
                refresh_token: Option<String>,
                expires_in: Option<i64>,
            }

            let token_res = response.json::<TokenResponse>().await
                .map_err(|e| format!("Erro ao analisar resposta de token do Bling: {}", e))?;

            let new_access_token = token_res.access_token;
            let new_refresh_token = token_res.refresh_token.unwrap_or(refresh_token);
            let expires_in = token_res.expires_in.unwrap_or(21600); // 6 hours default
            let new_expires_at = chrono::Utc::now().timestamp() + expires_in;

            // Save new tokens
            sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_access_token', ?)")
                .bind(&new_access_token)
                .execute(&self.pool)
                .await
                .map_err(|e| e.to_string())?;

            sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_refresh_token', ?)")
                .bind(&new_refresh_token)
                .execute(&self.pool)
                .await
                .map_err(|e| e.to_string())?;

            sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_token_expires_at', ?)")
                .bind(new_expires_at.to_string())
                .execute(&self.pool)
                .await
                .map_err(|e| e.to_string())?;

            Ok(new_access_token)
        } else {
            Ok(access_token)
        }
    }

    pub async fn exchange_code(&self, code: &str) -> Result<(), String> {
        use sqlx::Row;

        // 1. Fetch credentials
        let row_id = sqlx::query("SELECT value FROM settings WHERE key = 'bling_client_id'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let client_id = match row_id {
            Some(r) => r.get::<String, _>(0),
            None => return Err("Client ID não configurado nas Configurações.".to_string()),
        };

        let row_secret = sqlx::query("SELECT value FROM settings WHERE key = 'bling_client_secret'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let client_secret = match row_secret {
            Some(r) => r.get::<String, _>(0),
            None => return Err("Client Secret não configurado nas Configurações.".to_string()),
        };

        let row_redirect = sqlx::query("SELECT value FROM settings WHERE key = 'bling_redirect_uri'")
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        let redirect_uri = row_redirect
            .map(|r| r.get::<String, _>(0))
            .unwrap_or_else(|| "http://localhost".to_string());

        if client_id.trim().is_empty() || client_secret.trim().is_empty() {
            return Err("Client ID ou Client Secret vazio nas Configurações.".to_string());
        }

        // 2. Exchange code for tokens
        let token_url = format!("{}/oauth/token", self.api_url);
        let params = [
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", &redirect_uri),
        ];

        let response = self.client.post(&token_url)
            .basic_auth(&client_id, Some(&client_secret))
            .form(&params)
            .send()
            .await
            .map_err(|e| format!("Falha na requisição de troca de código: {}", e))?;

        if !response.status().is_success() {
            let status = response.status();
            let error_body = response.text().await.unwrap_or_default();
            return Err(format!(
                "Falha ao obter token do Bling (HTTP {}): {}",
                status, error_body
            ));
        }

        #[derive(serde::Deserialize)]
        struct TokenResponse {
            access_token: String,
            refresh_token: Option<String>,
            expires_in: Option<i64>,
        }

        let token_res = response.json::<TokenResponse>().await
            .map_err(|e| format!("Erro ao analisar resposta de token do Bling: {}", e))?;

        let access_token = token_res.access_token;
        let refresh_token = token_res.refresh_token.unwrap_or_default();
        let expires_in = token_res.expires_in.unwrap_or(21600); // 6 hours default
        let expires_at = chrono::Utc::now().timestamp() + expires_in;

        // 3. Save tokens
        sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_access_token', ?)")
            .bind(&access_token)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_refresh_token', ?)")
            .bind(&refresh_token)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_token_expires_at', ?)")
            .bind(expires_at.to_string())
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        Ok(())
    }

    async fn send_with_retry(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<reqwest::Response, String> {
        let mut attempt = 0;
        let max_retries = 3;
        loop {
            let req = request.try_clone().ok_or("Request cannot be cloned")?;
            let response = req.send().await.map_err(|e| format!("HTTP request failed: {}", e))?;

            if response.status() == 429 && attempt < max_retries {
                attempt += 1;
                let retry_after = response
                    .headers()
                    .get("Retry-After")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.parse::<u64>().ok())
                    .unwrap_or(2u64.pow(attempt));
                tokio::time::sleep(Duration::from_secs(retry_after)).await;
                continue;
            }

            return Ok(response);
        }
    }

    async fn fetch_product_detail(
        &self,
        access_token: &str,
        product_id: i64,
    ) -> Result<BlingProductDetailData, String> {
        let url = format!("{}/produtos/{}", self.api_url, product_id);
        let response = self
            .send_with_retry(
                self.client
                    .get(&url)
                    .bearer_auth(access_token),
            )
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!(
                "Bling API error for product {}: {}. {}",
                product_id, status, body
            ));
        }

        let detail = response
            .json::<BlingProductDetailResponse>()
            .await
            .map_err(|e| format!("Failed to parse product detail for {}: {}", product_id, e))?;

        Ok(detail.data)
    }

    pub async fn import_products(&self) -> Result<usize, String> {
        use sqlx::Row;

        // Rebuild FTS index to recover from any virtual table corruption
        let _ = sqlx::query("INSERT INTO products_fts(products_fts) VALUES('rebuild')")
            .execute(&self.pool)
            .await;

        let access_token = self.get_valid_access_token().await?;

        // Incremental sync cursor: only fetch products modified since the last successful sync
        let last_sync: Option<String> =
            sqlx::query("SELECT value FROM settings WHERE key = 'bling_last_catalog_sync'")
                .fetch_optional(&self.pool)
                .await
                .ok()
                .flatten()
                .map(|r| r.get::<String, _>(0))
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());

        let sync_started_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

        let mut page = 1usize;
        let limit = 100usize;
        let mut total_imported = 0usize;

        loop {
            if page > 1 {
                // Stay safely within Bling v3's 3 req/s rate limit
                tokio::time::sleep(Duration::from_millis(350)).await;
            }

            let url = format!("{}/produtos", self.api_url);
            let mut query_params: Vec<(&str, String)> = vec![
                ("pagina", page.to_string()),
                ("limite", limit.to_string()),
            ];
            if let Some(ref since) = last_sync {
                query_params.push(("dataAlteracaoInicial", since.clone()));
            }

            let response = self
                .send_with_retry(
                    self.client
                        .get(&url)
                        .bearer_auth(&access_token)
                        .query(&query_params),
                )
                .await?;

            if !response.status().is_success() {
                if response.status() == 404 || response.status() == 204 {
                    break;
                }
                let status = response.status();
                let body_text = response.text().await.unwrap_or_default();
                return Err(format!(
                    "Bling API returned error status: {}. Details: {}",
                    status, body_text
                ));
            }

            let body = response
                .json::<BlingProductResponse>()
                .await
                .map_err(|e| format!("Failed to parse product response: {}", e))?;

            let products_data = match body.data {
                Some(data) => data,
                None => break,
            };

            if products_data.is_empty() {
                break;
            }

            for p_data in &products_data {
                let is_variation_parent = p_data
                    .formato
                    .as_deref()
                    .map(|f| f.eq_ignore_ascii_case("V"))
                    .unwrap_or(false);

                // Only call GET /produtos/{id} for parent products that have variations,
                // eliminating the N+1 bottleneck for simple products.
                if is_variation_parent {
                    if let Some(pid) = p_data.id {
                        tokio::time::sleep(Duration::from_millis(350)).await;
                        match self.fetch_product_detail(&access_token, pid).await {
                            Ok(detail) => {
                                let product = Product {
                                    id: Uuid::new_v4().to_string(),
                                    sku: detail.codigo.clone(),
                                    name: detail.nome.clone(),
                                    price: (detail.preco * 100.0).round() as i64,
                                    barcode: detail.gtin.clone(),
                                    bling_id: detail.id.map(|id| id.to_string()),
                                    is_active: true,
                                    created_at: None,
                                    updated_at: None,
                                    last_bling_sync: None,
                                };
                                self.product_repo
                                    .upsert_from_bling(&product)
                                    .await
                                    .map_err(|e| {
                                        format!("Database upsert failed for SKU {}: {}", product.sku, e)
                                    })?;
                                total_imported += 1;

                                if let Some(variacoes) = detail.variacoes {
                                    for v in variacoes {
                                        let var_product = Product {
                                            id: Uuid::new_v4().to_string(),
                                            sku: v.codigo.clone(),
                                            name: v.nome.clone(),
                                            price: (v.preco * 100.0).round() as i64,
                                            barcode: v.gtin.clone(),
                                            bling_id: v.id.map(|id| id.to_string()),
                                            is_active: true,
                                            created_at: None,
                                            updated_at: None,
                                            last_bling_sync: None,
                                        };
                                        self.product_repo
                                            .upsert_from_bling(&var_product)
                                            .await
                                            .map_err(|e| {
                                                format!(
                                                    "Database upsert failed for variation SKU {}: {}",
                                                    var_product.sku, e
                                                )
                                            })?;
                                        total_imported += 1;
                                    }
                                }
                                continue;
                            }
                            Err(err) => {
                                log::warn!(
                                    "[Bling] Falha ao buscar variações do produto {} (SKU {}): {}. Salvando dados da listagem.",
                                    pid,
                                    p_data.codigo,
                                    err
                                );
                            }
                        }
                    }
                }

                let price_cents = (p_data.preco * 100.0).round() as i64;
                let product = Product {
                    id: Uuid::new_v4().to_string(),
                    sku: p_data.codigo.clone(),
                    name: p_data.nome.clone(),
                    price: price_cents,
                    barcode: p_data.gtin.clone(),
                    bling_id: p_data.id.map(|id| id.to_string()),
                    is_active: true,
                    created_at: None,
                    updated_at: None,
                    last_bling_sync: None,
                };

                self.product_repo
                    .upsert_from_bling(&product)
                    .await
                    .map_err(|e| format!("Database upsert failed for SKU {}: {}", product.sku, e))?;
                total_imported += 1;
            }

            if products_data.len() < limit {
                break;
            }
            page += 1;
        }

        // Persist incremental sync cursor
        let _ = sqlx::query(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('bling_last_catalog_sync', ?)",
        )
        .bind(&sync_started_at)
        .execute(&self.pool)
        .await;

        Ok(total_imported)
    }

    pub async fn push_financial_movement(&self, sync_mode: SyncMode) -> Result<(usize, i64), String> {
        let access_token = self.get_valid_access_token().await?;

        let pending = self
            .sale_repo
            .get_pending_sales()
            .await
            .map_err(|e| format!("Failed to fetch pending sales: {}", e))?;

        if pending.is_empty() {
            return Ok((0, 0));
        }

        let mut total_synced_sales = 0;
        let mut total_synced_amount = 0;

        let mut is_first = true;
        for (sale, _) in pending {
            if !is_first {
                log::info!("[Bling] Espaçando requisições com delay de 2 segundos para evitar limites do Bling...");
                tokio::time::sleep(tokio::time::Duration::from_millis(2000)).await;
            }
            is_first = false;

            match self.push_single_sale_internal(&sale.id, &access_token, sync_mode).await {
                Ok(amount_cents) => {
                    total_synced_sales += 1;
                    total_synced_amount += amount_cents;
                }
                Err(err) => {
                    log::error!("Failed to sync sale {}: {}", sale.id, err);
                    return Err(format!("Falha ao sincronizar venda {}: {}", sale.id, err));
                }
            }
        }

        Ok((total_synced_sales, total_synced_amount))
    }

    pub async fn push_selected_financial_movement(
        &self,
        sale_ids: &[String],
        sync_mode: SyncMode,
    ) -> Result<(usize, i64), String> {
        let access_token = self.get_valid_access_token().await?;

        let pending = self
            .sale_repo
            .get_pending_sales()
            .await
            .map_err(|e| format!("Failed to fetch pending sales: {}", e))?;

        let pending: Vec<_> = pending
            .into_iter()
            .filter(|(sale, _)| sale_ids.contains(&sale.id))
            .collect();

        if pending.is_empty() {
            return Ok((0, 0));
        }

        let mut total_synced_sales = 0;
        let mut total_synced_amount = 0;

        let mut is_first = true;
        for (sale, _) in pending {
            if !is_first {
                log::info!("[Bling] Espaçando requisições com delay de 2 segundos para evitar limites do Bling...");
                tokio::time::sleep(tokio::time::Duration::from_millis(2000)).await;
            }
            is_first = false;

            match self.push_single_sale_internal(&sale.id, &access_token, sync_mode).await {
                Ok(amount_cents) => {
                    total_synced_sales += 1;
                    total_synced_amount += amount_cents;
                }
                Err(err) => {
                    log::error!("Failed to sync sale {}: {}", sale.id, err);
                    return Err(format!("Falha ao sincronizar venda {}: {}", sale.id, err));
                }
            }
        }

        Ok((total_synced_sales, total_synced_amount))
    }

    pub async fn push_single_sale(&self, sale_id: &str, sync_mode: SyncMode) -> Result<i64, String> {
        let access_token = self.get_valid_access_token().await?;
        self.push_single_sale_internal(sale_id, &access_token, sync_mode).await
    }

    pub(crate) async fn push_single_sale_internal(
        &self,
        sale_id: &str,
        access_token: &str,
        sync_mode: SyncMode,
    ) -> Result<i64, String> {
        // Query the sale amount, date, payment method and discount directly
        let row_opt = sqlx::query("SELECT total_amount, created_at, payment_method, discount_cents FROM sales WHERE id = ?")
            .bind(sale_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| format!("Failed to fetch sale: {}", e))?;

        let row = match row_opt {
            Some(r) => r,
            None => return Err(format!("Venda com ID {} não encontrada", sale_id)),
        };

        use sqlx::Row;
        let total_amount_cents: i64 = row.get("total_amount");
        let created_at: chrono::NaiveDateTime = row.get("created_at");
        let payment_method: Option<String> = row.get("payment_method");
        let discount_cents: i64 = row.get("discount_cents");

        let total_amount_decimal = (total_amount_cents as f64) / 100.0;
        let date_str = created_at.format("%Y-%m-%d").to_string();

        let contact_id = self.get_or_create_contact_id("PDV Fuso", access_token).await?;

        let categoria_id = self.get_setting_int("bling_categoria_id").await;

        let base_pm = if let Some(ref pm) = payment_method {
            let parts: Vec<&str> = pm.split('_').collect();
            parts[0].to_lowercase()
        } else {
            "outros".to_string()
        };

        let portador_id = if let Some(ref pm) = payment_method {
            let specific_key = format!("bling_portador_{}", pm.to_lowercase());
            if let Some(id) = self.get_setting_int(&specific_key).await {
                Some(id)
            } else {
                let base_key = format!("bling_portador_{}", base_pm);
                if let Some(id) = self.get_setting_int(&base_key).await {
                    Some(id)
                } else {
                    self.get_setting_int("bling_portador_id").await
                }
            }
        } else {
            self.get_setting_int("bling_portador_id").await
        };

        let p_id = match portador_id {
            Some(id) => id,
            None => return Err("Não foi possível sincronizar: Portador (Caixa/Banco) padrão não está configurado nas Configurações.".to_string()),
        };

        let fee_percent = self.get_payment_method_fee(payment_method.as_deref()).await;

        let net_amount_decimal = total_amount_decimal - (total_amount_decimal * (fee_percent / 100.0));

        let items = sqlx::query(
            "SELECT COALESCE(p.name, si.custom_name) as name, si.quantity, p.bling_id
             FROM sale_items si 
             LEFT JOIN products p ON si.product_id = p.id 
             WHERE si.sale_id = ?"
        )
        .bind(sale_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| format!("Failed to fetch sale items: {}", e))?;

        let mut product_names = Vec::new();
        for item in &items {
            use sqlx::Row;
            let name: String = item.get("name");
            let qty: i64 = item.get("quantity");
            if qty > 1 {
                product_names.push(format!("{} (x{})", name, qty));
            } else {
                product_names.push(name);
            }
        }
        let nome_produto = product_names.join(", ");

        let selling_price_cents = total_amount_cents + discount_cents;
        let price_integer = selling_price_cents / 100;
        let price_cents = selling_price_cents % 100;
        let preco_str = format!("R$ {},{:02}", price_integer, price_cents);

        let forma_pagamento = match payment_method.as_deref() {
            Some(pm) if pm.starts_with("dinheiro") => "Dinheiro",
            Some(pm) if pm.starts_with("pix") => "Pix",
            Some(pm) if pm.starts_with("credito") => "Crédito",
            Some(pm) if pm.starts_with("debito") => "Débito",
            Some(other) => other,
            None => "Outros",
        };

        use chrono::TimeZone;
        let utc_datetime = chrono::Utc.from_utc_datetime(&created_at);
        let local_datetime = utc_datetime.with_timezone(&chrono::Local);
        let date_time_str = local_datetime.format("%d/%m/%Y %H:%M:%S").to_string();

        let discount_str = if discount_cents > 0 {
            let disc_integer = discount_cents / 100;
            let disc_cents = discount_cents % 100;
            format!(" Desconto: R$ {},{:02}", disc_integer, disc_cents)
        } else {
            "".to_string()
        };

        let observacoes = format!("Venda Loja Fuso PDV- {nome_produto} {preco_str} {forma_pagamento} {date_time_str}{discount_str}",);

        let response = match sync_mode {
            SyncMode::Caixa => {
                let payload = BlingCaixaPayload {
                    data: date_str.clone(),
                    valor: net_amount_decimal,
                    deb_cred: "C".to_string(),
                    competencia: date_str.clone(),
                    observacoes,
                    id_conta_contabil: p_id,
                    conta_financeira: Some(BlingIdPayload { id: p_id }),
                    categoria: categoria_id.map(|id| BlingIdPayload { id }),
                    contato: Some(BlingIdPayload { id: contact_id }),
                };
                let url = format!("{}/caixas", self.api_url);
                self.client
                    .post(&url)
                    .bearer_auth(access_token)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|e| format!("HTTP request failed: {}", e))?
            }
            SyncMode::ContasReceber => {
                let forma_pagamento_id = if let Some(ref pm) = payment_method {
                    let specific_key = format!("bling_payment_method_{}", pm.to_lowercase());
                    if let Some(id) = self.get_setting_int(&specific_key).await {
                        Some(id)
                    } else {
                        let base_key = format!("bling_payment_method_{}", base_pm);
                        self.get_setting_int(&base_key).await
                    }
                } else {
                    None
                };

                let payload = BlingContasReceberPayload {
                    valor: net_amount_decimal,
                    data_emissao: date_str.clone(),
                    data_vencimento: date_str.clone(),
                    categoria: categoria_id.map(|id| BlingIdPayload { id }),
                    portador: Some(BlingIdPayload { id: p_id }),
                    contato: Some(BlingIdPayload { id: contact_id }),
                    historico: Some(observacoes),
                    numero_documento: Some(sale_id.to_string()),
                    forma_pagamento: forma_pagamento_id.map(|id| BlingIdPayload { id }),
                };
                let url = format!("{}/contas-receber", self.api_url);
                self.client
                    .post(&url)
                    .bearer_auth(access_token)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|e| format!("HTTP request failed: {}", e))?
            }
        };

        if !response.status().is_success() {
            let _ = self.sale_repo.mark_as_failed(sale_id).await;
            let status = response.status();
            let body_text = response.text().await.unwrap_or_default();
            log::error!("[Bling] HTTP POST request failed. Status: {status}. Body: {body_text}");
            return Err(format!("Bling API returned error status: {status}. Details: {body_text}"));
        }

        #[derive(serde::Deserialize)]
        struct BlingCreateResponseData {
            id: i64,
        }

        #[derive(serde::Deserialize)]
        struct BlingCreateResponse {
            data: BlingCreateResponseData,
        }

        let create_res = response.json::<BlingCreateResponse>().await
            .map_err(|e| format!("Falha ao analisar resposta de sucesso do Bling: {}", e))?;

        let bling_id_str = create_res.data.id.to_string();
        let sync_type_str = match sync_mode {
            SyncMode::Caixa => "caixa",
            SyncMode::ContasReceber => "contas_receber",
        };

        self.sale_repo
            .save_sync_relation(sale_id, sync_type_str, &bling_id_str)
            .await
            .map_err(|e| format!("Failed to save sale sync relation: {}", e))?;

        self.sale_repo
            .mark_as_synchronized(&[sale_id.to_string()])
            .await
            .map_err(|e| format!("Failed to update local sale sync status: {}", e))?;

        // --- Stock Synchronization ---
        if let Some(deposito_id) = self.get_setting_int("bling_deposito_id").await {
            log::info!("[Bling] Iniciando baixa de estoque no depósito {}", deposito_id);
            for item in &items {
                use sqlx::Row;
                if let Some(bling_id_str) = item.get::<Option<String>, _>("bling_id") {
                    if let Ok(bling_product_id) = bling_id_str.parse::<i64>() {
                        let qty = item.get::<i64, _>("quantity") as f64;
                        let obs = format!("Baixa automática via PDV - Venda {}", sale_id);
                        
                        if let Err(e) = self.push_stock_movement(
                            access_token,
                            bling_product_id,
                            deposito_id,
                            qty,
                            Some(obs)
                        ).await {
                            log::error!("[Bling] Falha ao baixar estoque do produto {}: {}", bling_product_id, e);
                        }
                    }
                }
            }
        }

        Ok(total_amount_cents)
    }

    pub async fn get_or_create_contact_id(&self, name: &str, access_token: &str) -> Result<i64, String> {
        let url = format!("{}/contatos", self.api_url);
        let response = self.client.get(&url)
            .bearer_auth(access_token)
            .query(&[("pesquisa", name)])
            .send()
            .await
            .map_err(|e| format!("Falha ao pesquisar contato no Bling: {}", e))?;

        #[derive(serde::Deserialize)]
        struct ContactData {
            id: i64,
            nome: String,
        }

        #[derive(serde::Deserialize)]
        struct ContactListResponse {
            data: Option<Vec<ContactData>>,
        }

        if response.status().is_success() {
            let res = response.json::<ContactListResponse>().await
                .map_err(|e| format!("Falha ao analisar resposta de listagem de contatos: {}", e))?;

            if let Some(list) = res.data {
                // Look for an exact match (case insensitive)
                for c in list {
                    if c.nome.to_lowercase() == name.to_lowercase() {
                        return Ok(c.id);
                    }
                }
            }
        }

        // 2. If not found, create it using POST /contatos
        #[derive(serde::Serialize)]
        struct CreateContactPayload {
            nome: String,
            tipo: String,
            #[serde(rename = "indicadorIEDestinatario")]
            indicador_ie_destinatario: i32,
            situacao: String,
        }

        let create_payload = CreateContactPayload {
            nome: name.to_string(),
            tipo: "F".to_string(), // "F" = Física, "J" = Jurídica, "E" = Estrangeira
            indicador_ie_destinatario: 9, // Não contribuinte
            situacao: "A".to_string(), // Situation: A (Ativo)
        };

        let response = self.client.post(&url)
            .bearer_auth(access_token)
            .json(&create_payload)
            .send()
            .await
            .map_err(|e| format!("Falha ao criar contato no Bling: {}", e))?;

        #[derive(serde::Deserialize)]
        struct CreatedContactData {
            id: i64,
        }

        #[derive(serde::Deserialize)]
        struct CreateContactResponse {
            data: Option<CreatedContactData>,
        }

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!(
                "Falha ao criar contato no Bling (HTTP {}): {}",
                status, body
            ));
        }

        let res = response.json::<CreateContactResponse>().await
            .map_err(|e| format!("Falha ao analisar resposta de criação de contato: {}", e))?;

        let contact_id = res.data
            .map(|d| d.id)
            .ok_or_else(|| "Bling API não retornou o ID do contato criado".to_string())?;

        Ok(contact_id)
    }

    async fn get_setting_int(&self, key: &str) -> Option<i64> {
        let row_opt = sqlx::query("SELECT value FROM settings WHERE key = ?")
            .bind(key)
            .fetch_optional(&self.pool)
            .await
            .ok()??;
        use sqlx::Row;
        let val: String = row_opt.get(0);
        val.trim().parse::<i64>().ok()
    }

    async fn get_setting_float(&self, key: &str) -> Option<f64> {
        let row_opt = sqlx::query("SELECT value FROM settings WHERE key = ?")
            .bind(key)
            .fetch_optional(&self.pool)
            .await
            .ok()??;
        use sqlx::Row;
        let val: String = row_opt.get(0);
        val.trim().parse::<f64>().ok()
    }

    pub(crate) async fn get_payment_method_fee(&self, payment_method: Option<&str>) -> f64 {
        if let Some(pm) = payment_method {
            let pm_lower = pm.to_lowercase();
            if pm_lower.starts_with("debito") || pm_lower.starts_with("credito") {
                let key = format!("fee_{}", pm_lower); // e.g. "fee_debito_visa" or "fee_credito_3x_mastercard"
                self.get_setting_float(&key).await.unwrap_or(0.0)
            } else {
                0.0
            }
        } else {
            0.0
        }
    }

    pub async fn fetch_payment_methods(&self) -> Result<Vec<BlingPaymentMethod>, String> {
        log::info!("Iniciando busca de formas de pagamento no Bling...");
        let access_token = match self.get_valid_access_token().await {
            Ok(token) => token,
            Err(e) => {
                log::error!("[Bling] Falha ao obter token de acesso válido para formas de pagamento: {}", e);
                return Err(e);
            }
        };

        let url = format!("{}/formas-pagamentos", self.api_url);
        log::info!("[Bling] Enviando requisição GET para {} com query [(\"situacao\", \"1\")]", url);

        let response = match self.client.get(&url)
            .bearer_auth(&access_token)
            .query(&[("situacao", "1")])
            .send()
            .await 
        {
            Ok(resp) => resp,
            Err(e) => {
                let err_msg = format!("Falha ao requisitar formas de pagamento: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let status = response.status();
        log::info!("[Bling] Resposta de formas de pagamento recebida. Status HTTP: {}", status);

        let body_text = match response.text().await {
            Ok(text) => text,
            Err(e) => {
                let err_msg = format!("Falha ao ler corpo da resposta de formas de pagamento: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        if !status.is_success() {
            let err_msg = format!("Erro da API Bling (HTTP {}): {}", status, body_text);
            log::error!("[Bling] {}", err_msg);
            return Err(err_msg);
        }

        log::debug!("[Bling] Corpo retornado (formas de pagamento): {}", body_text);

        let res: BlingPaymentMethodResponse = match serde_json::from_str(&body_text) {
            Ok(parsed) => parsed,
            Err(e) => {
                let err_msg = format!("Erro ao analisar JSON de formas de pagamento: {}. Corpo: {}", e, body_text);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let methods = res.data.unwrap_or_default();
        log::info!("[Bling] Busca de formas de pagamento concluída com sucesso. Retornadas {} opções.", methods.len());
        Ok(methods)
    }

    pub async fn fetch_categories(&self) -> Result<Vec<BlingCategory>, String> {
        log::info!("Iniciando busca de categorias no Bling...");
        let access_token = match self.get_valid_access_token().await {
            Ok(token) => token,
            Err(e) => {
                log::error!("[Bling] Falha ao obter token de acesso válido para categorias: {}", e);
                return Err(e);
            }
        };

        let url = format!("{}/categorias/receitas-despesas", self.api_url);
        log::info!("[Bling] Enviando requisição GET para {} com query [(\"situacao\", \"1\"), (\"tipo\", \"2\")]", url);

        let response = match self.client.get(&url)
            .bearer_auth(&access_token)
            .query(&[("situacao", "1"), ("tipo", "2")])
            .send()
            .await 
        {
            Ok(resp) => resp,
            Err(e) => {
                let err_msg = format!("Falha ao requisitar categorias: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let status = response.status();
        log::info!("[Bling] Resposta de categorias recebida. Status HTTP: {}", status);

        let body_text = match response.text().await {
            Ok(text) => text,
            Err(e) => {
                let err_msg = format!("Falha ao ler corpo da resposta de categorias: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        if !status.is_success() {
            let err_msg = format!("Erro da API Bling (HTTP {}): {}", status, body_text);
            log::error!("[Bling] {}", err_msg);
            return Err(err_msg);
        }

        log::debug!("[Bling] Corpo retornado (categorias): {}", body_text);

        let res: BlingCategoryResponse = match serde_json::from_str(&body_text) {
            Ok(parsed) => parsed,
            Err(e) => {
                let err_msg = format!("Erro ao analisar JSON de categorias: {}. Corpo: {}", e, body_text);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let categories = res.data.unwrap_or_default();
        log::info!("[Bling] Busca de categorias concluída com sucesso. Retornadas {} opções.", categories.len());
        Ok(categories)
    }

    pub async fn fetch_accounts(&self) -> Result<Vec<BlingAccount>, String> {
        log::info!("Iniciando busca de contas financeiras (contas contábeis) no Bling...");
        let access_token = match self.get_valid_access_token().await {
            Ok(token) => token,
            Err(e) => {
                log::error!("[Bling] Falha ao obter token de acesso válido para contas financeiras: {}", e);
                return Err(e);
            }
        };

        let url = format!("{}/contas-contabeis", self.api_url);
        log::info!("[Bling] Enviando requisição GET para {} com query [(\"situacoes[]\", \"1\")]", url);

        let response = match self.client.get(&url)
            .bearer_auth(&access_token)
            .query(&[("situacoes[]", "1")])
            .send()
            .await 
        {
            Ok(resp) => resp,
            Err(e) => {
                let err_msg = format!("Falha ao requisitar contas financeiras: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let status = response.status();
        log::info!("[Bling] Resposta de contas financeiras recebida. Status HTTP: {}", status);

        let body_text = match response.text().await {
            Ok(text) => text,
            Err(e) => {
                let err_msg = format!("Falha ao ler corpo da resposta de contas financeiras: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        if !status.is_success() {
            let err_msg = format!("Erro da API Bling (HTTP {}): {}", status, body_text);
            log::error!("[Bling] {}", err_msg);
            return Err(err_msg);
        }

        log::debug!("[Bling] Corpo retornado (contas financeiras): {}", body_text);

        let res: BlingAccountResponse = match serde_json::from_str(&body_text) {
            Ok(parsed) => parsed,
            Err(e) => {
                let err_msg = format!("Erro ao analisar JSON de contas financeiras: {}. Corpo: {}", e, body_text);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let accounts = res.data.unwrap_or_default();
        log::info!("[Bling] Busca de contas financeiras concluída com sucesso. Retornadas {} opções.", accounts.len());
        Ok(accounts)
    }

    pub async fn fetch_deposits(&self) -> Result<Vec<BlingDeposit>, String> {
        log::info!("Iniciando busca de depósitos no Bling...");
        let access_token = match self.get_valid_access_token().await {
            Ok(token) => token,
            Err(e) => {
                log::error!("[Bling] Falha ao obter token de acesso válido para depósitos: {}", e);
                return Err(e);
            }
        };

        let url = format!("{}/depositos", self.api_url);
        log::info!("[Bling] Enviando requisição GET para {}", url);

        let response = match self.client.get(&url)
            .bearer_auth(&access_token)
            .send()
            .await 
        {
            Ok(resp) => resp,
            Err(e) => {
                let err_msg = format!("Falha ao requisitar depósitos: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let status = response.status();
        log::info!("[Bling] Resposta de depósitos recebida. Status HTTP: {}", status);

        let body_text = match response.text().await {
            Ok(text) => text,
            Err(e) => {
                let err_msg = format!("Falha ao ler corpo da resposta de depósitos: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        if !status.is_success() {
            let err_msg = format!("Erro da API Bling (HTTP {}): {}", status, body_text);
            log::error!("[Bling] {}", err_msg);
            return Err(err_msg);
        }

        log::debug!("[Bling] Corpo retornado (depósitos): {}", body_text);

        let res: BlingDepositResponse = match serde_json::from_str(&body_text) {
            Ok(parsed) => parsed,
            Err(e) => {
                let err_msg = format!("Erro ao analisar JSON de depósitos: {}. Corpo: {}", e, body_text);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let deposits = res.data.unwrap_or_default();
        log::info!("[Bling] Busca de depósitos concluída com sucesso. Retornados {} depósitos.", deposits.len());
        Ok(deposits)
    }

    pub async fn push_stock_movement(
        &self,
        access_token: &str,
        bling_product_id: i64,
        bling_deposit_id: i64,
        quantity: f64,
        observacoes: Option<String>,
    ) -> Result<(), String> {
        log::info!(
            "[Bling] Enviando lançamento de estoque para produto {}, depósito {}, quantidade {}",
            bling_product_id, bling_deposit_id, quantity
        );

        let url = format!("{}/estoques", self.api_url);

        let payload = BlingStockMovementPayload {
            produto: BlingIdPayload { id: bling_product_id },
            deposito: BlingIdPayload { id: bling_deposit_id },
            operacao: "S".to_string(), // Always Saída for PDV sales
            quantidade: quantity,
            observacoes,
        };

        let response = match self
            .client
            .post(&url)
            .bearer_auth(access_token)
            .json(&payload)
            .send()
            .await
        {
            Ok(resp) => resp,
            Err(e) => {
                let err_msg = format!("Falha ao enviar lançamento de estoque: {}", e);
                log::error!("[Bling] {}", err_msg);
                return Err(err_msg);
            }
        };

        let status = response.status();
        if !status.is_success() {
            let body_text = response.text().await.unwrap_or_default();
            let err_msg = format!("Erro da API Bling ao lançar estoque (HTTP {}): {}", status, body_text);
            log::error!("[Bling] {}", err_msg);
            return Err(err_msg);
        }

        log::info!("[Bling] Lançamento de estoque concluído com sucesso.");
        Ok(())
    }

    pub async fn update_product_barcode(
        &self,
        bling_id: &str,
        gtin: Option<&str>,
    ) -> Result<(), String> {
        let access_token = self.get_valid_access_token().await?;
        let url = format!("{}/produtos/{}", self.api_url, bling_id);

        let payload = serde_json::json!({ "gtin": gtin });

        log::info!("[Bling] Atualizando GTIN do produto {} via PATCH {}", bling_id, url);

        let response = self
            .client
            .patch(&url)
            .bearer_auth(&access_token)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Falha ao enviar PATCH para Bling: {}", e))?;

        let status = response.status();
        if !status.is_success() {
            let body_text = response.text().await.unwrap_or_default();
            let err_msg = format!("Erro da API Bling ao atualizar GTIN (HTTP {}): {}", status, body_text);
            log::error!("[Bling] {}", err_msg);
            return Err(err_msg);
        }

        log::info!("[Bling] GTIN do produto {} atualizado com sucesso no Bling.", bling_id);
        Ok(())
    }

    pub async fn sync_single_product(&self, bling_id: &str) -> Result<(), String> {
        let access_token = self.get_valid_access_token().await?;
        let pid: i64 = bling_id.parse().map_err(|_| format!("Invalid Bling ID: {}", bling_id))?;

        let detail = self.fetch_product_detail(&access_token, pid).await?;

        let price_cents = (detail.preco * 100.0).round() as i64;
        let product = Product {
            id: Uuid::new_v4().to_string(),
            sku: detail.codigo.clone(),
            name: detail.nome.clone(),
            price: price_cents,
            barcode: detail.gtin.clone(),
            bling_id: detail.id.map(|id| id.to_string()),
            is_active: true,
            created_at: None,
            updated_at: None,
            last_bling_sync: None,
        };

        self.product_repo
            .upsert_from_bling(&product)
            .await
            .map_err(|e| format!("Database upsert failed for SKU {}: {}", product.sku, e))?;

        if let Some(variacoes) = detail.variacoes {
            for v in variacoes {
                let var_price_cents = (v.preco * 100.0).round() as i64;
                let var_product = Product {
                    id: Uuid::new_v4().to_string(),
                    sku: v.codigo.clone(),
                    name: v.nome.clone(),
                    price: var_price_cents,
                    barcode: v.gtin.clone(),
                    bling_id: v.id.map(|id| id.to_string()),
                    is_active: true,
                    created_at: None,
                    updated_at: None,
                    last_bling_sync: None,
                };
                self.product_repo
                    .upsert_from_bling(&var_product)
                    .await
                    .map_err(|e| format!("Database upsert failed for variation SKU {}: {}", var_product.sku, e))?;
            }
        }

        log::info!("[Bling] Produto {} sincronizado do Bling com sucesso.", bling_id);
        Ok(())
    }

    /// Looks up a single product in Bling by GTIN/EAN (`GET /produtos?gtins[]={gtin}`),
    /// upserts it into local SQLite (with its barcode preserved), and returns the local Product.
    pub async fn find_and_import_by_gtin(&self, gtin: &str) -> Result<Option<Product>, String> {
        let trimmed = gtin.trim();
        if trimmed.is_empty() {
            return Ok(None);
        }

        let access_token = self.get_valid_access_token().await?;
        let url = format!("{}/produtos", self.api_url);

        let response = self
            .send_with_retry(
                self.client
                    .get(&url)
                    .bearer_auth(&access_token)
                    .query(&[("gtins[]", trimmed), ("limite", "1")]),
            )
            .await?;

        if response.status() == reqwest::StatusCode::NOT_FOUND
            || response.status() == reqwest::StatusCode::NO_CONTENT
        {
            return Ok(None);
        }

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!(
                "Erro da API Bling ao buscar GTIN {} (HTTP {}): {}",
                trimmed, status, body
            ));
        }

        let parsed = response
            .json::<BlingProductResponse>()
            .await
            .map_err(|e| format!("Falha ao analisar resposta de GTIN do Bling: {}", e))?;

        let Some(p_data) = parsed.data.and_then(|mut items| items.drain(..).next()) else {
            return Ok(None);
        };

        let product = Product {
            id: Uuid::new_v4().to_string(),
            sku: p_data.codigo.clone(),
            name: p_data.nome.clone(),
            price: (p_data.preco * 100.0).round() as i64,
            barcode: p_data.gtin.clone().or_else(|| Some(trimmed.to_string())),
            bling_id: p_data.id.map(|id| id.to_string()),
            is_active: true,
            created_at: None,
            updated_at: None,
            last_bling_sync: None,
        };

        self.product_repo
            .upsert_from_bling(&product)
            .await
            .map_err(|e| format!("Erro ao salvar produto {} do Bling: {}", product.sku, e))?;

        let saved = self
            .product_repo
            .find_by_sku(&product.sku)
            .await
            .map_err(|e| format!("Erro ao recarregar produto {}: {}", product.sku, e))?;

        log::info!(
            "[Bling] GTIN {} encontrado no Bling (SKU {}) e salvo localmente.",
            trimmed,
            product.sku
        );
        Ok(saved)
    }

    /// Searches Bling on-demand by GTIN (`gtins[]`), SKU (`codigos[]`), or product name (`nome`) and
    /// progressively caches matched products into the local SQLite database.
    pub async fn search_and_import_products(&self, query: &str) -> Result<Vec<Product>, String> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }

        let access_token = self.get_valid_access_token().await?;
        let url = format!("{}/produtos", self.api_url);

        let mut items: Vec<BlingProductData> = Vec::new();
        let is_gtin_like =
            matches!(trimmed.len(), 8 | 12 | 13 | 14) && trimmed.bytes().all(|b| b.is_ascii_digit());

        // 1. Try GTIN lookup first when query looks like a barcode
        if is_gtin_like {
            let gtin_resp = self
                .send_with_retry(
                    self.client
                        .get(&url)
                        .bearer_auth(&access_token)
                        .query(&[("gtins[]", trimmed), ("limite", "20")]),
                )
                .await?;

            if gtin_resp.status().is_success() {
                if let Ok(parsed) = gtin_resp.json::<BlingProductResponse>().await {
                    if let Some(data) = parsed.data {
                        items = data;
                    }
                }
            }
        }

        // 2. Try exact SKU lookup when query has no spaces
        if items.is_empty() && !trimmed.contains(char::is_whitespace) {
            let sku_resp = self
                .send_with_retry(
                    self.client
                        .get(&url)
                        .bearer_auth(&access_token)
                        .query(&[("codigos[]", trimmed), ("limite", "20")]),
                )
                .await?;

            if sku_resp.status().is_success() {
                if let Ok(parsed) = sku_resp.json::<BlingProductResponse>().await {
                    if let Some(data) = parsed.data {
                        items = data;
                    }
                }
            }
        }

        // 3. Fall back to name search
        if items.is_empty() {
            let name_resp = self
                .send_with_retry(
                    self.client
                        .get(&url)
                        .bearer_auth(&access_token)
                        .query(&[("nome", trimmed), ("limite", "20")]),
                )
                .await?;

            if name_resp.status() == reqwest::StatusCode::NOT_FOUND
                || name_resp.status() == reqwest::StatusCode::NO_CONTENT
            {
                return Ok(Vec::new());
            }

            if !name_resp.status().is_success() {
                let status = name_resp.status();
                let body = name_resp.text().await.unwrap_or_default();
                return Err(format!(
                    "Erro da API Bling ao buscar produtos (HTTP {}): {}",
                    status, body
                ));
            }

            let parsed = name_resp
                .json::<BlingProductResponse>()
                .await
                .map_err(|e| format!("Falha ao analisar resposta de produtos do Bling: {}", e))?;

            items = parsed.data.unwrap_or_default();
        }

        let mut imported = Vec::new();
        for p_data in items {
            let is_variation_parent = p_data
                .formato
                .as_deref()
                .map(|f| f.eq_ignore_ascii_case("V"))
                .unwrap_or(false);

            if is_variation_parent {
                if let Some(pid) = p_data.id {
                    tokio::time::sleep(Duration::from_millis(150)).await;
                    if let Ok(detail) = self.fetch_product_detail(&access_token, pid).await {
                        let parent = Product {
                            id: Uuid::new_v4().to_string(),
                            sku: detail.codigo.clone(),
                            name: detail.nome.clone(),
                            price: (detail.preco * 100.0).round() as i64,
                            barcode: detail.gtin.clone(),
                            bling_id: detail.id.map(|id| id.to_string()),
                            is_active: true,
                            created_at: None,
                            updated_at: None,
                            last_bling_sync: None,
                        };
                        self.product_repo
                            .upsert_from_bling(&parent)
                            .await
                            .map_err(|e| format!("Erro ao salvar produto {}: {}", parent.sku, e))?;
                        if let Ok(Some(saved)) = self.product_repo.find_by_sku(&parent.sku).await {
                            imported.push(saved);
                        }

                        if let Some(variacoes) = detail.variacoes {
                            for v in variacoes {
                                let var_product = Product {
                                    id: Uuid::new_v4().to_string(),
                                    sku: v.codigo.clone(),
                                    name: v.nome.clone(),
                                    price: (v.preco * 100.0).round() as i64,
                                    barcode: v.gtin.clone(),
                                    bling_id: v.id.map(|id| id.to_string()),
                                    is_active: true,
                                    created_at: None,
                                    updated_at: None,
                                    last_bling_sync: None,
                                };
                                self.product_repo
                                    .upsert_from_bling(&var_product)
                                    .await
                                    .map_err(|e| {
                                        format!("Erro ao salvar variação {}: {}", var_product.sku, e)
                                    })?;
                                if let Ok(Some(saved)) =
                                    self.product_repo.find_by_sku(&var_product.sku).await
                                {
                                    imported.push(saved);
                                }
                            }
                        }
                        continue;
                    }
                }
            }

            let product = Product {
                id: Uuid::new_v4().to_string(),
                sku: p_data.codigo.clone(),
                name: p_data.nome.clone(),
                price: (p_data.preco * 100.0).round() as i64,
                barcode: p_data.gtin.clone(),
                bling_id: p_data.id.map(|id| id.to_string()),
                is_active: true,
                created_at: None,
                updated_at: None,
                last_bling_sync: None,
            };

            self.product_repo
                .upsert_from_bling(&product)
                .await
                .map_err(|e| format!("Erro ao salvar produto {}: {}", product.sku, e))?;

            if let Ok(Some(saved)) = self.product_repo.find_by_sku(&product.sku).await {
                imported.push(saved);
            }
        }

        log::info!(
            "[Bling] Busca sob demanda '{}' importou {} produto(s) para o banco local.",
            trimmed,
            imported.len()
        );
        Ok(imported)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::setup_database;
    use crate::repositories::product_repo::SqliteProductRepository;
    use crate::repositories::sale_repo::SqliteSaleRepository;

    #[tokio::test]
    async fn test_get_payment_method_fee() {
        let pool = setup_database("sqlite::memory:")
            .await
            .expect("Failed to initialize database");

        // Insert card fee settings directly into settings table
        sqlx::query("INSERT INTO settings (key, value) VALUES ('fee_debito_visa', '2.5')")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query("INSERT INTO settings (key, value) VALUES ('fee_credito_3x_mastercard', '4.2')")
            .execute(&pool)
            .await
            .unwrap();

        let product_repo = Arc::new(SqliteProductRepository::new(pool.clone()));
        let sale_repo = Arc::new(SqliteSaleRepository::new(pool.clone()));

        let service = BlingService::new(
            product_repo,
            sale_repo,
            pool,
            Some("https://api.bling.com.br/v3".to_string()),
        );

        // Test debit card fee
        let fee = service.get_payment_method_fee(Some("debito_visa")).await;
        assert_eq!(fee, 2.5);

        // Test credit card fee
        let fee = service.get_payment_method_fee(Some("credito_3x_mastercard")).await;
        assert_eq!(fee, 4.2);

        // Test non-matching or missing payment methods
        let fee = service.get_payment_method_fee(Some("dinheiro")).await;
        assert_eq!(fee, 0.0);

        let fee = service.get_payment_method_fee(None).await;
        assert_eq!(fee, 0.0);

        // Test case insensitivity and fallback behavior (starts with check)
        let fee = service.get_payment_method_fee(Some("DEBITO_VISA")).await;
        assert_eq!(fee, 2.5);
    }

    #[tokio::test]
    async fn test_checkout_discount_and_repository() {
        use crate::services::checkout_service::{CheckoutService, SaleItemInput};

        let pool = setup_database("sqlite::memory:")
            .await
            .expect("Failed to initialize database");

        let sale_repo = Arc::new(SqliteSaleRepository::new(pool.clone()));
        let checkout_svc = CheckoutService::new(sale_repo.clone());

        // Process a sale with 2 items and a discount of R$ 5,00 (500 cents)
        let item1 = SaleItemInput {
            product_id: None,
            custom_name: Some("Item 1".to_string()),
            quantity: 2,
            unit_price: 1000, // 10.00
        }; // subtotal = 2000
        
        let item2 = SaleItemInput {
            product_id: None,
            custom_name: Some("Item 2".to_string()),
            quantity: 1,
            unit_price: 1500, // 15.00
        }; // subtotal = 1500
        // Total subtotal = 3500 (R$ 35,00)

        let discount_cents = 500; // R$ 5,00 discount

        let sale = checkout_svc.process_sale(
            &[item1, item2],
            Some("debito_visa".to_string()),
            discount_cents
        ).await.unwrap();

        // The sale total should be: subtotal - discount = 3500 - 500 = 3000
        assert_eq!(sale.total_amount, 3000);
        assert_eq!(sale.discount_cents, 500);
        assert_eq!(sale.payment_method.as_deref(), Some("debito_visa"));

        // Fetch pending sales and verify it is retrieved correctly
        let pending = sale_repo.get_pending_sales().await.unwrap();
        assert_eq!(pending.len(), 1);
        let (db_sale, db_items) = &pending[0];
        assert_eq!(db_sale.id, sale.id);
        assert_eq!(db_sale.total_amount, 3000);
        assert_eq!(db_sale.discount_cents, 500);
        assert_eq!(db_items.len(), 2);
    }

    #[tokio::test]
    async fn test_default_bling_api_url() {
        let pool = setup_database("sqlite::memory:")
            .await
            .expect("Failed to initialize database");
        let product_repo = Arc::new(SqliteProductRepository::new(pool.clone()));
        let sale_repo = Arc::new(SqliteSaleRepository::new(pool.clone()));

        let service = BlingService::new(product_repo, sale_repo, pool, None);
        assert_eq!(service.api_url, "https://api.bling.com.br/Api/v3");
    }
}


