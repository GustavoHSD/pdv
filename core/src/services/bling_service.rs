use crate::models::Product;
use crate::repositories::{ProductRepository, SaleRepository};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlingSyncSummary {
    pub imported_products: usize,
    pub synchronized_sales: usize,
    pub total_amount_synced: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingProductData {
    pub id: Option<i64>,
    pub nome: String,
    pub codigo: String,
    pub preco: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingProductResponse {
    pub data: Option<Vec<BlingProductData>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingContactIdPayload {
    pub id: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BlingFinancialPayload {
    pub vencimento: String,
    pub valor: f64,
    pub contato: BlingContactIdPayload,
    pub historico: String,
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
            api_url: api_url.unwrap_or_else(|| "https://www.bling.com.br/Api/v3".to_string()),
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

    pub async fn import_products(&self) -> Result<usize, String> {
        let access_token = self.get_valid_access_token().await?;

        let mut page = 1;
        let limit = 100;
        let mut total_imported = 0;

        loop {
            let url = format!("{}/produtos", self.api_url);
            let response = self
                .client
                .get(&url)
                .bearer_auth(&access_token)
                .query(&[("pagina", page), ("limite", limit)])
                .send()
                .await
                .map_err(|e| format!("HTTP request failed: {}", e))?;

            if !response.status().is_success() {
                // If we get an error or reach the end of pages (some APIs return 404 or 204 at end)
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
                None => break, // No more products
            };

            if products_data.is_empty() {
                break;
            }

            for p_data in &products_data {
                let price_cents = (p_data.preco * 100.0).round() as i64;
                let product = Product {
                    id: Uuid::new_v4().to_string(),
                    sku: p_data.codigo.clone(),
                    name: p_data.nome.clone(),
                    price: price_cents,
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
            }

            total_imported += products_data.len();
            if products_data.len() < limit {
                break;
            }
            page += 1;
        }

        Ok(total_imported)
    }

    pub async fn push_financial_movement(&self) -> Result<(usize, i64), String> {
        let access_token = self.get_valid_access_token().await?;

        let pending = self
            .sale_repo
            .get_pending_sales()
            .await
            .map_err(|e| format!("Failed to fetch pending sales: {}", e))?;

        if pending.is_empty() {
            return Ok((0, 0));
        }

        // Consolidate metrics
        let mut total_amount_cents = 0;
        let mut sale_ids = Vec::new();

        for (sale, _) in &pending {
            total_amount_cents += sale.total_amount;
            sale_ids.push(sale.id.clone());
        }

        let total_amount_decimal = (total_amount_cents as f64) / 100.0;
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();

        let contact_id = self.get_or_create_contact_id("Consolidado Vendas POS", &access_token).await?;

        let payload = BlingFinancialPayload {
            vencimento: today.clone(),
            valor: total_amount_decimal,
            contato: BlingContactIdPayload {
                id: contact_id,
            },
            historico: format!("Consolidado Vendas POS - {}", today),
        };

        // Post to Bling's financial ledger (e.g. /contas/receber)
        let url = format!("{}/contas/receber", self.api_url);
        let response = self
            .client
            .post(&url)
            .bearer_auth(&access_token)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("HTTP request failed: {}", e))?;

        if !response.status().is_success() {
            // If synchronization fails, mark all pending sales as Failed so they are visible
            for sale_id in &sale_ids {
                let _ = self.sale_repo.mark_as_failed(sale_id).await;
            }
            let status = response.status();
            let body_text = response.text().await.unwrap_or_default();
            return Err(format!(
                "Bling API returned error status: {}. Details: {}",
                status, body_text
            ));
        }

        // On success, flag local logs as synchronized
        self.sale_repo
            .mark_as_synchronized(&sale_ids)
            .await
            .map_err(|e| format!("Failed to update local sales sync status: {}", e))?;

        Ok((sale_ids.len(), total_amount_cents))
    }

    pub async fn push_single_sale(&self, sale_id: &str) -> Result<i64, String> {
        let access_token = self.get_valid_access_token().await?;

        // Query the sale amount and date directly
        let row_opt = sqlx::query("SELECT total_amount, created_at FROM sales WHERE id = ?")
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

        let total_amount_decimal = (total_amount_cents as f64) / 100.0;
        let date_str = created_at.format("%Y-%m-%d").to_string();

        let contact_id = self.get_or_create_contact_id("Cliente POS", &access_token).await?;

        let payload = BlingFinancialPayload {
            vencimento: date_str.clone(),
            valor: total_amount_decimal,
            contato: BlingContactIdPayload {
                id: contact_id,
            },
            historico: format!("Venda POS - ID {}", &sale_id[..std::cmp::min(8, sale_id.len())]),
        };

        // Post to Bling's financial ledger (e.g. /contas/receber)
        let url = format!("{}/contas/receber", self.api_url);
        let response = self
            .client
            .post(&url)
            .bearer_auth(&access_token)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("HTTP request failed: {}", e))?;

        if !response.status().is_success() {
            let _ = self.sale_repo.mark_as_failed(sale_id).await;
            let status = response.status();
            let body_text = response.text().await.unwrap_or_default();
            return Err(format!(
                "Bling API returned error status: {}. Details: {}",
                status, body_text
            ));
        }

        // On success, flag local sale as synchronized
        self.sale_repo
            .mark_as_synchronized(&[sale_id.to_string()])
            .await
            .map_err(|e| format!("Failed to update local sale sync status: {}", e))?;

        Ok(total_amount_cents)
    }

    pub async fn get_or_create_contact_id(&self, name: &str, access_token: &str) -> Result<i64, String> {
        // 1. Search for contact by name using GET /contatos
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
            tipo: "Física".to_string(), // Person Type (Física, Juridica, Estrangeira)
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
}
