use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::Row;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::Mutex;
use url::Url;

pub const DEFAULT_STALWART_ISSUER_URL: &str = "https://mail.fusoferramentas.com.br";
pub const DEFAULT_STALWART_CLIENT_ID: &str = "fuso-pdv";
pub const DEFAULT_STALWART_REDIRECT_URI: &str = "https://redirect.fusoferramentas.com.br/";
pub const DEFAULT_STALWART_DEEP_LINK_CALLBACK: &str = "pdv://stalwart-callback";
pub const DEFAULT_STALWART_SCOPES: &str = "openid offline_access";

const SETTING_ISSUER_URL: &str = "stalwart_issuer_url";
const SETTING_CLIENT_ID: &str = "stalwart_client_id";
const SETTING_REDIRECT_URI: &str = "stalwart_redirect_uri";
const SETTING_SCOPES: &str = "stalwart_scopes";
const SETTING_ACCESS_TOKEN: &str = "stalwart_access_token";
const SETTING_REFRESH_TOKEN: &str = "stalwart_refresh_token";
const SETTING_ID_TOKEN: &str = "stalwart_id_token";
const SETTING_TOKEN_EXPIRES_AT: &str = "stalwart_token_expires_at";
const SETTING_USER_EMAIL: &str = "stalwart_user_email";
const SETTING_USER_NAME: &str = "stalwart_user_name";
const SETTING_USER_SUB: &str = "stalwart_user_sub";

const PKCE_SESSION_TTL_SECS: i64 = 600; // 10 minutes
const TOKEN_REFRESH_BUFFER_SECS: i64 = 300; // 5 minutes

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StalwartConfig {
    pub issuer_url: String,
    pub client_id: String,
    pub redirect_uri: String,
    pub scopes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StalwartAuthStatus {
    pub is_authenticated: bool,
    pub issuer_url: String,
    pub client_id: String,
    pub redirect_uri: String,
    pub scopes: String,
    pub user_email: Option<String>,
    pub user_name: Option<String>,
    pub user_sub: Option<String>,
    pub expires_at: Option<i64>,
    pub has_refresh_token: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StalwartAuthorizationRequest {
    pub authorize_url: String,
    pub state: String,
    pub redirect_uri: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct OidcDiscoveryDocument {
    pub issuer: String,
    pub authorization_endpoint: String,
    pub token_endpoint: String,
    pub userinfo_endpoint: Option<String>,
    pub registration_endpoint: Option<String>,
    pub revocation_endpoint: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct TokenEndpointResponse {
    access_token: String,
    refresh_token: Option<String>,
    id_token: Option<String>,
    expires_in: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
struct DynamicClientRegistrationResponse {
    client_id: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
struct UserInfoClaims {
    sub: Option<String>,
    email: Option<String>,
    name: Option<String>,
    preferred_username: Option<String>,
}

#[derive(Debug, Clone)]
struct PendingPkceSession {
    code_verifier: String,
    state: String,
    nonce: String,
    client_id: String,
    redirect_uri: String,
    discovery: OidcDiscoveryDocument,
    created_at: i64,
}

/// Generates a RFC 7636 compliant PKCE code_verifier (32 random bytes -> 43 base64url chars).
pub fn generate_code_verifier() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// Computes the RFC 7636 S256 code_challenge = BASE64URL-ENCODE(SHA256(ASCII(code_verifier))).
pub fn compute_code_challenge(code_verifier: &str) -> String {
    let digest = Sha256::digest(code_verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

fn generate_random_token() -> String {
    let mut bytes = [0u8; 24];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn normalize_issuer_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("URL do servidor Stalwart (Issuer) não configurada.".to_string());
    }
    let parsed = Url::parse(trimmed)
        .map_err(|e| format!("URL do servidor Stalwart inválida: {}", e))?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("URL do servidor Stalwart deve usar http:// ou https://.".to_string());
    }
    Ok(trimmed.to_string())
}

fn decode_jwt_claims(jwt: &str) -> Option<UserInfoClaims> {
    let payload_b64 = jwt.split('.').nth(1)?;
    let decoded = URL_SAFE_NO_PAD.decode(payload_b64).ok()?;
    serde_json::from_slice::<UserInfoClaims>(&decoded).ok()
}

pub struct StalwartAuthService {
    pool: sqlx::SqlitePool,
    client: Client,
    pending_session: Mutex<Option<PendingPkceSession>>,
}

impl StalwartAuthService {
    pub fn new(pool: sqlx::SqlitePool) -> Self {
        Self {
            pool,
            client: Client::builder()
                .timeout(Duration::from_secs(15))
                .build()
                .unwrap_or_default(),
            pending_session: Mutex::new(None),
        }
    }

    async fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        let row = sqlx::query("SELECT value FROM settings WHERE key = ?")
            .bind(key)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<String, _>(0)))
    }

    async fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
            .bind(key)
            .bind(value)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn delete_setting(&self, key: &str) -> Result<(), String> {
        sqlx::query("DELETE FROM settings WHERE key = ?")
            .bind(key)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub async fn get_config(&self) -> Result<StalwartConfig, String> {
        let issuer_url = self
            .get_setting(SETTING_ISSUER_URL)
            .await?
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_STALWART_ISSUER_URL.to_string());
        let client_id = self
            .get_setting(SETTING_CLIENT_ID)
            .await?
            .unwrap_or_else(|| DEFAULT_STALWART_CLIENT_ID.to_string());
        let redirect_uri = self
            .get_setting(SETTING_REDIRECT_URI)
            .await?
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_STALWART_REDIRECT_URI.to_string());
        let scopes = self
            .get_setting(SETTING_SCOPES)
            .await?
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_STALWART_SCOPES.to_string());

        Ok(StalwartConfig {
            issuer_url,
            client_id,
            redirect_uri,
            scopes,
        })
    }

    pub async fn save_config(&self, config: StalwartConfig) -> Result<(), String> {
        let issuer = config.issuer_url.trim().trim_end_matches('/');
        if !issuer.is_empty() {
            normalize_issuer_url(issuer)?;
        }
        let redirect_uri = if config.redirect_uri.trim().is_empty() {
            DEFAULT_STALWART_REDIRECT_URI.to_string()
        } else {
            config.redirect_uri.trim().to_string()
        };
        let scopes = if config.scopes.trim().is_empty() {
            DEFAULT_STALWART_SCOPES.to_string()
        } else {
            config.scopes.trim().to_string()
        };

        self.set_setting(SETTING_ISSUER_URL, issuer).await?;
        self.set_setting(SETTING_CLIENT_ID, config.client_id.trim()).await?;
        self.set_setting(SETTING_REDIRECT_URI, &redirect_uri).await?;
        self.set_setting(SETTING_SCOPES, &scopes).await?;
        Ok(())
    }

    pub async fn get_status(&self) -> Result<StalwartAuthStatus, String> {
        let cfg = self.get_config().await?;
        let access_token = self
            .get_setting(SETTING_ACCESS_TOKEN)
            .await?
            .filter(|s| !s.trim().is_empty());
        let refresh_token = self
            .get_setting(SETTING_REFRESH_TOKEN)
            .await?
            .filter(|s| !s.trim().is_empty());
        let expires_at = self
            .get_setting(SETTING_TOKEN_EXPIRES_AT)
            .await?
            .and_then(|s| s.parse::<i64>().ok());
        let user_email = self
            .get_setting(SETTING_USER_EMAIL)
            .await?
            .filter(|s| !s.trim().is_empty());
        let user_name = self
            .get_setting(SETTING_USER_NAME)
            .await?
            .filter(|s| !s.trim().is_empty());
        let user_sub = self
            .get_setting(SETTING_USER_SUB)
            .await?
            .filter(|s| !s.trim().is_empty());

        let now = chrono::Utc::now().timestamp();
        let access_valid = access_token.is_some() && expires_at.map(|e| e > now).unwrap_or(true);
        let is_authenticated = access_valid || refresh_token.is_some();

        Ok(StalwartAuthStatus {
            is_authenticated,
            issuer_url: cfg.issuer_url,
            client_id: cfg.client_id,
            redirect_uri: cfg.redirect_uri,
            scopes: cfg.scopes,
            user_email,
            user_name,
            user_sub,
            expires_at,
            has_refresh_token: refresh_token.is_some(),
        })
    }

    /// Discovers OIDC endpoints from `{issuer}/.well-known/openid-configuration`,
    /// falling back to `{issuer}/.well-known/oauth-authorization-server`.
    pub async fn discover(&self, issuer_url: &str) -> Result<OidcDiscoveryDocument, String> {
        let base = normalize_issuer_url(issuer_url)?;
        let candidates = [
            format!("{}/.well-known/openid-configuration", base),
            format!("{}/.well-known/oauth-authorization-server", base),
        ];

        let mut last_err = String::new();
        for url in candidates {
            match self.client.get(&url).send().await {
                Ok(resp) if resp.status().is_success() => {
                    return resp
                        .json::<OidcDiscoveryDocument>()
                        .await
                        .map_err(|e| format!("Erro ao ler documento OIDC em {}: {}", url, e));
                }
                Ok(resp) => {
                    let status = resp.status();
                    let body = resp.text().await.unwrap_or_default();
                    last_err = format!("{} retornou HTTP {}: {}", url, status, body);
                }
                Err(e) => {
                    last_err = format!("Falha ao consultar {}: {}", url, e);
                }
            }
        }

        Err(format!(
            "Não foi possível descobrir os endpoints OIDC do Stalwart: {}",
            last_err
        ))
    }

    async fn ensure_client_id(
        &self,
        cfg: &StalwartConfig,
        discovery: &OidcDiscoveryDocument,
    ) -> Result<String, String> {
        if !cfg.client_id.trim().is_empty() {
            return Ok(cfg.client_id.trim().to_string());
        }

        let reg_url = discovery.registration_endpoint.as_deref().ok_or_else(|| {
            "Client ID do Stalwart não configurado e o servidor não expõe registro dinâmico (registration_endpoint).".to_string()
        })?;

        log::info!("Registering public PKCE client dynamically at {}", reg_url);
        let payload = serde_json::json!({
            "client_name": "Fuso PDV",
            "redirect_uris": [&cfg.redirect_uri],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
            "application_type": "native"
        });

        let resp = self
            .client
            .post(reg_url)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Falha no registro dinâmico do cliente no Stalwart: {}", e))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(format!(
                "Registro dinâmico no Stalwart falhou (HTTP {}): {}",
                status, body
            ));
        }

        let reg = resp
            .json::<DynamicClientRegistrationResponse>()
            .await
            .map_err(|e| format!("Resposta inválida do registro dinâmico: {}", e))?;

        if reg.client_id.trim().is_empty() {
            return Err("Stalwart retornou client_id vazio no registro dinâmico.".to_string());
        }

        self.set_setting(SETTING_CLIENT_ID, reg.client_id.trim())
            .await?;
        Ok(reg.client_id.trim().to_string())
    }

    /// Starts an OIDC + PKCE (S256) authorization request and stores the pending
    /// verifier/state in memory.
    pub async fn start_authorization(&self) -> Result<StalwartAuthorizationRequest, String> {
        let cfg = self.get_config().await?;
        let discovery = self.discover(&cfg.issuer_url).await?;
        let client_id = self.ensure_client_id(&cfg, &discovery).await?;

        let code_verifier = generate_code_verifier();
        let code_challenge = compute_code_challenge(&code_verifier);
        let raw_state = generate_random_token();
        // When using an HTTPS web redirect hub (e.g. GitHub Pages), encode our deep link +
        // random CSRF token in `state` so the hub forwards to `pdv://stalwart-callback?s=...&code=...`.
        let state = if cfg.redirect_uri.starts_with("https://") {
            format!("{}?s={}", DEFAULT_STALWART_DEEP_LINK_CALLBACK, raw_state)
        } else {
            raw_state
        };
        let nonce = generate_random_token();

        let mut authorize_url = Url::parse(&discovery.authorization_endpoint)
            .map_err(|e| format!("authorization_endpoint inválido: {}", e))?;

        authorize_url
            .query_pairs_mut()
            .append_pair("response_type", "code")
            .append_pair("client_id", &client_id)
            .append_pair("redirect_uri", &cfg.redirect_uri)
            .append_pair("scope", &cfg.scopes)
            .append_pair("state", &state)
            .append_pair("nonce", &nonce)
            .append_pair("code_challenge", &code_challenge)
            .append_pair("code_challenge_method", "S256");

        let session = PendingPkceSession {
            code_verifier,
            state: state.clone(),
            nonce,
            client_id,
            redirect_uri: cfg.redirect_uri.clone(),
            discovery,
            created_at: chrono::Utc::now().timestamp(),
        };

        *self.pending_session.lock().await = Some(session);

        Ok(StalwartAuthorizationRequest {
            authorize_url: authorize_url.to_string(),
            state,
            redirect_uri: cfg.redirect_uri,
        })
    }

    /// Completes the OIDC + PKCE flow by validating `state`, exchanging `code` with
    /// `code_verifier` (public client, no secret), fetching userinfo, and persisting tokens.
    pub async fn complete_authorization(
        &self,
        code: &str,
        state: &str,
    ) -> Result<StalwartAuthStatus, String> {
        if code.trim().is_empty() {
            return Err("Código de autorização vazio.".to_string());
        }

        let session = {
            let mut guard = self.pending_session.lock().await;
            let current = guard.take().ok_or_else(|| {
                "Nenhuma sessão de login Stalwart pendente. Inicie o login novamente.".to_string()
            })?;

            let now = chrono::Utc::now().timestamp();
            if now - current.created_at > PKCE_SESSION_TTL_SECS {
                return Err(
                    "Sessão de login Stalwart expirada. Inicie o login novamente.".to_string(),
                );
            }

            if current.state != state {
                // Put nothing back to force a clean restart on CSRF mismatch.
                return Err("Parâmetro 'state' inválido (proteção CSRF).".to_string());
            }

            current
        };

        let params = [
            ("grant_type", "authorization_code"),
            ("code", code.trim()),
            ("redirect_uri", session.redirect_uri.as_str()),
            ("client_id", session.client_id.as_str()),
            ("code_verifier", session.code_verifier.as_str()),
        ];

        let response = self
            .client
            .post(&session.discovery.token_endpoint)
            .form(&params)
            .send()
            .await
            .map_err(|e| format!("Falha ao trocar código no Stalwart: {}", e))?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!(
                "Stalwart recusou a troca de código (HTTP {}): {}",
                status, body
            ));
        }

        let token_res = response
            .json::<TokenEndpointResponse>()
            .await
            .map_err(|e| format!("Erro ao interpretar resposta de token do Stalwart: {}", e))?;

        let now = chrono::Utc::now().timestamp();
        let expires_in = token_res.expires_in.unwrap_or(3600);
        let expires_at = now + expires_in;

        self.set_setting(SETTING_ACCESS_TOKEN, &token_res.access_token)
            .await?;
        if let Some(refresh) = &token_res.refresh_token {
            self.set_setting(SETTING_REFRESH_TOKEN, refresh).await?;
        }
        if let Some(id_token) = &token_res.id_token {
            self.set_setting(SETTING_ID_TOKEN, id_token).await?;
        }
        self.set_setting(SETTING_TOKEN_EXPIRES_AT, &expires_at.to_string())
            .await?;

        // Resolve user claims from userinfo_endpoint, falling back to id_token JWT claims.
        let mut claims = UserInfoClaims::default();
        if let Some(userinfo_url) = &session.discovery.userinfo_endpoint {
            if let Ok(resp) = self
                .client
                .get(userinfo_url)
                .bearer_auth(&token_res.access_token)
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(parsed) = resp.json::<UserInfoClaims>().await {
                        claims = parsed;
                    }
                }
            }
        }

        if claims.email.is_none() || claims.sub.is_none() || claims.name.is_none() {
            if let Some(id_token) = &token_res.id_token {
                if let Some(jwt_claims) = decode_jwt_claims(id_token) {
                    if claims.sub.is_none() {
                        claims.sub = jwt_claims.sub;
                    }
                    if claims.email.is_none() {
                        claims.email = jwt_claims.email;
                    }
                    if claims.name.is_none() {
                        claims.name = jwt_claims.name.or(jwt_claims.preferred_username);
                    }
                }
            }
        }

        if let Some(sub) = claims.sub {
            self.set_setting(SETTING_USER_SUB, &sub).await?;
        }
        if let Some(email) = claims.email {
            self.set_setting(SETTING_USER_EMAIL, &email).await?;
        }
        if let Some(name) = claims.name.or(claims.preferred_username) {
            self.set_setting(SETTING_USER_NAME, &name).await?;
        }

        // Reference nonce so compiler knows it's tracked for OIDC flows
        log::debug!("Completed Stalwart OIDC login (nonce len={})", session.nonce.len());

        self.get_status().await
    }

    /// Returns a valid Stalwart access token, automatically refreshing via refresh_token
    /// if expired or within 5 minutes of expiry.
    pub async fn get_valid_access_token(&self) -> Result<String, String> {
        let access_token = self
            .get_setting(SETTING_ACCESS_TOKEN)
            .await?
            .filter(|s| !s.trim().is_empty());
        let expires_at = self
            .get_setting(SETTING_TOKEN_EXPIRES_AT)
            .await?
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(0);

        let now = chrono::Utc::now().timestamp();
        if let Some(token) = access_token {
            if now + TOKEN_REFRESH_BUFFER_SECS < expires_at {
                return Ok(token);
            }
        }

        self.refresh_access_token().await
    }

    /// Forces a refresh of the Stalwart access token using the stored `refresh_token`.
    pub async fn refresh_access_token(&self) -> Result<String, String> {
        let cfg = self.get_config().await?;
        if cfg.client_id.trim().is_empty() {
            return Err("Client ID do Stalwart não configurado.".to_string());
        }

        let refresh_token = self
            .get_setting(SETTING_REFRESH_TOKEN)
            .await?
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| {
                "Sessão Stalwart expirada e sem refresh token. Faça login novamente.".to_string()
            })?;

        let discovery = self.discover(&cfg.issuer_url).await?;
        let params = [
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_token.as_str()),
            ("client_id", cfg.client_id.as_str()),
        ];

        let response = self
            .client
            .post(&discovery.token_endpoint)
            .form(&params)
            .send()
            .await
            .map_err(|e| format!("Falha ao renovar token Stalwart: {}", e))?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!(
                "Stalwart recusou a renovação do token (HTTP {}): {}",
                status, body
            ));
        }

        let token_res = response
            .json::<TokenEndpointResponse>()
            .await
            .map_err(|e| format!("Erro ao interpretar renovação de token Stalwart: {}", e))?;

        let now = chrono::Utc::now().timestamp();
        let expires_in = token_res.expires_in.unwrap_or(3600);
        let expires_at = now + expires_in;

        self.set_setting(SETTING_ACCESS_TOKEN, &token_res.access_token)
            .await?;
        if let Some(new_refresh) = &token_res.refresh_token {
            self.set_setting(SETTING_REFRESH_TOKEN, new_refresh).await?;
        }
        if let Some(id_token) = &token_res.id_token {
            self.set_setting(SETTING_ID_TOKEN, id_token).await?;
        }
        self.set_setting(SETTING_TOKEN_EXPIRES_AT, &expires_at.to_string())
            .await?;

        Ok(token_res.access_token)
    }

    /// Clears stored Stalwart tokens and user claims while keeping issuer/client configuration.
    pub async fn logout(&self) -> Result<(), String> {
        *self.pending_session.lock().await = None;
        for key in [
            SETTING_ACCESS_TOKEN,
            SETTING_REFRESH_TOKEN,
            SETTING_ID_TOKEN,
            SETTING_TOKEN_EXPIRES_AT,
            SETTING_USER_EMAIL,
            SETTING_USER_NAME,
            SETTING_USER_SUB,
        ] {
            self.delete_setting(key).await?;
        }
        Ok(())
    }
}

/// Binds a one-shot localhost HTTP callback listener for RFC 8252 loopback redirects
/// (e.g., `http://127.0.0.1:18472/callback`). Returns `(code, state)`.
pub async fn bind_loopback_callback_listener(redirect_uri: &str) -> Result<(TcpListener, String), String> {
    let parsed = Url::parse(redirect_uri)
        .map_err(|e| format!("Redirect URI inválida: {}", e))?;
    if parsed.scheme() != "http" {
        return Err("Loopback callback requer esquema http://127.0.0.1:<porta>/...".to_string());
    }
    let host = parsed.host_str().unwrap_or("");
    if host != "127.0.0.1" && host != "localhost" {
        return Err("Loopback callback só é permitido em 127.0.0.1 ou localhost.".to_string());
    }
    let port = parsed
        .port()
        .ok_or_else(|| "Redirect URI loopback precisa especificar uma porta.".to_string())?;
    let expected_path = parsed.path().to_string();

    let bind_addr = format!("127.0.0.1:{}", port);
    let listener = TcpListener::bind(&bind_addr)
        .await
        .map_err(|e| format!("Não foi possível abrir porta local {}: {}", bind_addr, e))?;

    Ok((listener, expected_path))
}

/// Waits for a single OAuth callback GET request on `listener` up to `timeout`.
pub async fn await_loopback_callback(
    listener: TcpListener,
    expected_path: &str,
    timeout: Duration,
) -> Result<(String, String), String> {
    let deadline = tokio::time::Instant::now() + timeout;

    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            return Err("Tempo esgotado aguardando retorno do login Stalwart.".to_string());
        }

        let (mut stream, _) = tokio::time::timeout(remaining, listener.accept())
            .await
            .map_err(|_| "Tempo esgotado aguardando retorno do login Stalwart.".to_string())?
            .map_err(|e| format!("Erro ao aceitar conexão de callback: {}", e))?;

        let mut buf = [0u8; 4096];
        let n = stream
            .read(&mut buf)
            .await
            .map_err(|e| format!("Erro ao ler requisição de callback: {}", e))?;
        let req_str = String::from_utf8_lossy(&buf[..n]);
        let first_line = req_str.lines().next().unwrap_or("");
        let target = first_line.split_whitespace().nth(1).unwrap_or("/");

        let full_url = Url::parse(&format!("http://127.0.0.1{}", target))
            .map_err(|e| format!("Callback URL malformada: {}", e))?;

        // Ignore favicon or unrelated probes and keep waiting
        if full_url.path() != expected_path {
            let _ = stream
                .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            continue;
        }

        let mut code = None;
        let mut state = None;
        let mut error = None;
        let mut error_description = None;

        for (k, v) in full_url.query_pairs() {
            match k.as_ref() {
                "code" => code = Some(v.into_owned()),
                "state" => state = Some(v.into_owned()),
                "error" => error = Some(v.into_owned()),
                "error_description" => error_description = Some(v.into_owned()),
                _ => {}
            }
        }

        if let Some(err) = error {
            let detail = error_description.unwrap_or_default();
            let body = format!(
                "<!doctype html><html><body style=\"font-family:sans-serif;background:#111;color:#eee;padding:40px;text-align:center\"><h2>Falha na autenticação</h2><p>{} {}</p></body></html>",
                err, detail
            );
            let resp = format!(
                "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = stream.write_all(resp.as_bytes()).await;
            return Err(format!("Stalwart retornou erro OAuth: {} {}", err, detail).trim().to_string());
        }

        match (code, state) {
            (Some(c), Some(s)) if !c.is_empty() && !s.is_empty() => {
                let body = "<!doctype html><html><body style=\"font-family:sans-serif;background:#111;color:#eee;padding:40px;text-align:center\"><h2>Login concluído!</h2><p>Você já pode fechar esta aba e voltar para o Fuso PDV.</p></body></html>";
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(resp.as_bytes()).await;
                return Ok((c, s));
            }
            _ => {
                let body = "<!doctype html><html><body style=\"font-family:sans-serif;background:#111;color:#eee;padding:40px;text-align:center\"><h2>Parâmetros ausentes</h2><p>Callback sem code ou state.</p></body></html>";
                let resp = format!(
                    "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(resp.as_bytes()).await;
                return Err("Callback OAuth recebido sem 'code' ou 'state'.".to_string());
            }
        }
    }
}
