use core_pdv::database::setup_database;
use core_pdv::services::stalwart_auth_service::{
    await_loopback_callback, bind_loopback_callback_listener, compute_code_challenge,
    generate_code_verifier, StalwartAuthService, StalwartConfig,
};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;

#[derive(Default)]
struct MockOidcState {
    registered_clients: Vec<serde_json::Value>,
    last_token_form: Option<HashMap<String, String>>,
    last_token_auth_header: Option<String>,
    refresh_count: usize,
}

async fn spawn_mock_oidc_server(state: Arc<Mutex<MockOidcState>>) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let base_url = format!("http://{}", addr);
    let base_url_clone = base_url.clone();

    tokio::spawn(async move {
        loop {
            let Ok((mut stream, _)) = listener.accept().await else {
                break;
            };
            let state = state.clone();
            let base = base_url_clone.clone();

            tokio::spawn(async move {
                let mut buf = vec![0u8; 8192];
                let n = stream.read(&mut buf).await.unwrap_or(0);
                if n == 0 {
                    return;
                }
                let raw = String::from_utf8_lossy(&buf[..n]).to_string();
                let mut parts = raw.splitn(2, "\r\n\r\n");
                let head = parts.next().unwrap_or("");
                let body = parts.next().unwrap_or("");

                let mut lines = head.lines();
                let req_line = lines.next().unwrap_or("");
                let mut req_parts = req_line.split_whitespace();
                let method = req_parts.next().unwrap_or("");
                let path = req_parts.next().unwrap_or("");

                let mut auth_header = None;
                for line in lines {
                    if let Some((k, v)) = line.split_once(':') {
                        if k.eq_ignore_ascii_case("authorization") {
                            auth_header = Some(v.trim().to_string());
                        }
                    }
                }

                let (status, resp_body) = match (method, path) {
                    ("GET", "/.well-known/openid-configuration") => {
                        let doc = serde_json::json!({
                            "issuer": base,
                            "authorization_endpoint": format!("{}/login", base),
                            "token_endpoint": format!("{}/auth/token", base),
                            "userinfo_endpoint": format!("{}/auth/userinfo", base),
                            "registration_endpoint": format!("{}/register", base),
                        });
                        ("200 OK", doc.to_string())
                    }
                    ("POST", "/register") => {
                        let parsed: serde_json::Value =
                            serde_json::from_str(body).unwrap_or(serde_json::Value::Null);
                        state.lock().unwrap().registered_clients.push(parsed);
                        (
                            "201 Created",
                            serde_json::json!({ "client_id": "dyn-stalwart-client-123" }).to_string(),
                        )
                    }
                    ("POST", "/auth/token") => {
                        let form: HashMap<String, String> =
                            url::form_urlencoded::parse(body.as_bytes())
                                .into_owned()
                                .collect();
                        let grant_type = form.get("grant_type").cloned().unwrap_or_default();
                        let mut guard = state.lock().unwrap();
                        guard.last_token_form = Some(form.clone());
                        guard.last_token_auth_header = auth_header;

                        if grant_type == "authorization_code" {
                            (
                                "200 OK",
                                serde_json::json!({
                                    "access_token": "stalwart-access-1",
                                    "refresh_token": "stalwart-refresh-1",
                                    "expires_in": 3600,
                                    "token_type": "Bearer"
                                })
                                .to_string(),
                            )
                        } else if grant_type == "refresh_token" {
                            guard.refresh_count += 1;
                            (
                                "200 OK",
                                serde_json::json!({
                                    "access_token": format!("stalwart-access-refreshed-{}", guard.refresh_count),
                                    "refresh_token": format!("stalwart-refresh-{}", guard.refresh_count + 1),
                                    "expires_in": 3600,
                                    "token_type": "Bearer"
                                })
                                .to_string(),
                            )
                        } else {
                            ("400 Bad Request", r#"{"error":"unsupported_grant_type"}"#.to_string())
                        }
                    }
                    ("GET", "/auth/userinfo") => (
                        "200 OK",
                        serde_json::json!({
                            "sub": "user-42",
                            "email": "caixa@minhaloja.com.br",
                            "name": "Operador Caixa"
                        })
                        .to_string(),
                    ),
                    _ => ("404 Not Found", r#"{"error":"not_found"}"#.to_string()),
                };

                let response = format!(
                    "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    status,
                    resp_body.len(),
                    resp_body
                );
                let _ = stream.write_all(response.as_bytes()).await;
            });
        }
    });

    base_url
}

#[test]
fn test_pkce_rfc7636_s256_vector() {
    // Official RFC 7636 Appendix B test vector
    let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    let expected_challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    assert_eq!(compute_code_challenge(verifier), expected_challenge);

    let generated = generate_code_verifier();
    assert_eq!(generated.len(), 43);
}

#[tokio::test]
async fn test_stalwart_oidc_pkce_dcr_and_refresh_flow() {
    let pool = setup_database("sqlite::memory:").await.unwrap();
    let mock_state = Arc::new(Mutex::new(MockOidcState::default()));
    let issuer_url = spawn_mock_oidc_server(mock_state.clone()).await;

    let auth = StalwartAuthService::new(pool.clone());
    auth.save_config(StalwartConfig {
        issuer_url: issuer_url.clone(),
        client_id: String::new(), // empty -> triggers RFC 7591 Dynamic Client Registration
        redirect_uri: "http://127.0.0.1:18472/callback".to_string(),
        scopes: "openid profile email offline_access".to_string(),
    })
    .await
    .unwrap();

    // 1. Start authorization (discovers OIDC, dynamically registers client, creates PKCE S256)
    let req = auth.start_authorization().await.unwrap();
    let parsed_url = Url::parse(&req.authorize_url).unwrap();
    let query: HashMap<String, String> = parsed_url.query_pairs().into_owned().collect();

    assert_eq!(query.get("response_type").map(String::as_str), Some("code"));
    assert_eq!(
        query.get("client_id").map(String::as_str),
        Some("dyn-stalwart-client-123")
    );
    assert_eq!(
        query.get("code_challenge_method").map(String::as_str),
        Some("S256")
    );
    let challenge = query.get("code_challenge").expect("missing code_challenge");
    assert!(!challenge.is_empty());
    assert_eq!(query.get("state").map(String::as_str), Some(req.state.as_str()));
    assert!(query.contains_key("nonce"));

    // Verify dynamic registration used token_endpoint_auth_method = "none"
    {
        let guard = mock_state.lock().unwrap();
        assert_eq!(guard.registered_clients.len(), 1);
        assert_eq!(
            guard.registered_clients[0]["token_endpoint_auth_method"],
            "none"
        );
    }

    // 2. Complete authorization with matching state
    let status = auth
        .complete_authorization("auth-code-xyz", &req.state)
        .await
        .unwrap();

    assert!(status.is_authenticated);
    assert_eq!(status.user_email.as_deref(), Some("caixa@minhaloja.com.br"));
    assert_eq!(status.user_name.as_deref(), Some("Operador Caixa"));
    assert_eq!(status.user_sub.as_deref(), Some("user-42"));
    assert!(status.has_refresh_token);

    // Verify token endpoint received PKCE code_verifier matching code_challenge and NO client_secret
    {
        let guard = mock_state.lock().unwrap();
        let form = guard.last_token_form.as_ref().unwrap();
        assert_eq!(form.get("grant_type").map(String::as_str), Some("authorization_code"));
        assert_eq!(form.get("code").map(String::as_str), Some("auth-code-xyz"));
        assert_eq!(form.get("client_id").map(String::as_str), Some("dyn-stalwart-client-123"));
        assert!(!form.contains_key("client_secret"));
        assert!(guard.last_token_auth_header.is_none());

        let verifier = form.get("code_verifier").expect("missing code_verifier");
        assert_eq!(&compute_code_challenge(verifier), challenge);
    }

    // 3. Valid token is returned directly without refresh
    let tok = auth.get_valid_access_token().await.unwrap();
    assert_eq!(tok, "stalwart-access-1");
    assert_eq!(mock_state.lock().unwrap().refresh_count, 0);

    // 4. Force expiry and verify automatic refresh
    sqlx::query("INSERT OR REPLACE INTO settings (key, value) VALUES ('stalwart_token_expires_at', '1')")
        .execute(&pool)
        .await
        .unwrap();

    let refreshed = auth.get_valid_access_token().await.unwrap();
    assert_eq!(refreshed, "stalwart-access-refreshed-1");
    assert_eq!(mock_state.lock().unwrap().refresh_count, 1);

    // 5. Logout clears tokens/user info but keeps issuer & client_id
    auth.logout().await.unwrap();
    let after_logout = auth.get_status().await.unwrap();
    assert!(!after_logout.is_authenticated);
    assert!(after_logout.user_email.is_none());
    assert!(!after_logout.has_refresh_token);
    assert_eq!(after_logout.issuer_url, issuer_url);
    assert_eq!(after_logout.client_id, "dyn-stalwart-client-123");
}

#[tokio::test]
async fn test_stalwart_rejects_state_mismatch() {
    let pool = setup_database("sqlite::memory:").await.unwrap();
    let mock_state = Arc::new(Mutex::new(MockOidcState::default()));
    let issuer_url = spawn_mock_oidc_server(mock_state).await;

    let auth = StalwartAuthService::new(pool);
    auth.save_config(StalwartConfig {
        issuer_url,
        client_id: "fixed-client".to_string(),
        redirect_uri: "pdv://stalwart-callback".to_string(),
        scopes: "openid email".to_string(),
    })
    .await
    .unwrap();

    let _req = auth.start_authorization().await.unwrap();
    let err = auth
        .complete_authorization("some-code", "wrong-state")
        .await
        .unwrap_err();
    assert!(err.contains("CSRF") || err.contains("state"));
}

#[tokio::test]
async fn test_loopback_callback_listener() {
    let temp = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = temp.local_addr().unwrap().port();
    drop(temp);

    let redirect_uri = format!("http://127.0.0.1:{}/callback", port);
    let (listener, expected_path) = bind_loopback_callback_listener(&redirect_uri)
        .await
        .unwrap();

    let server_task = tokio::spawn(async move {
        await_loopback_callback(listener, &expected_path, Duration::from_secs(5)).await
    });

    let client = reqwest::Client::new();
    // Send a /favicon.ico probe first to make sure the listener ignores it
    let fav_resp = client
        .get(format!("http://127.0.0.1:{}/favicon.ico", port))
        .send()
        .await
        .unwrap();
    assert_eq!(fav_resp.status(), 404);

    // Now send the actual OAuth callback
    let cb_resp = client
        .get(format!(
            "http://127.0.0.1:{}/callback?code=abc123&state=xyz789",
            port
        ))
        .send()
        .await
        .unwrap();
    assert_eq!(cb_resp.status(), 200);

    let (code, state) = server_task.await.unwrap().unwrap();
    assert_eq!(code, "abc123");
    assert_eq!(state, "xyz789");
}

#[tokio::test]
async fn test_https_redirect_encodes_deep_link_in_state() {
    let pool = setup_database("sqlite::memory:").await.unwrap();
    let mock_state = Arc::new(Mutex::new(MockOidcState::default()));
    let issuer_url = spawn_mock_oidc_server(mock_state).await;

    let auth = StalwartAuthService::new(pool);
    auth.save_config(StalwartConfig {
        issuer_url,
        client_id: "fuso-pdv".to_string(),
        redirect_uri: "https://redirect.fusoferramentas.com.br/".to_string(),
        scopes: "openid profile email offline_access".to_string(),
    })
    .await
    .unwrap();

    let req = auth.start_authorization().await.unwrap();
    assert!(
        req.state.starts_with("pdv://stalwart-callback?s="),
        "expected deep-link state, got {}",
        req.state
    );

    // Simulate redirect hub forwarding to `pdv://stalwart-callback?s=<token>&code=<code>`
    let short_state = req
        .state
        .strip_prefix("pdv://stalwart-callback?s=")
        .unwrap();
    let reconstructed_state = format!("pdv://stalwart-callback?s={}", short_state);

    let status = auth
        .complete_authorization("gh-pages-code-123", &reconstructed_state)
        .await
        .unwrap();
    assert!(status.is_authenticated);
    assert_eq!(status.user_email.as_deref(), Some("caixa@minhaloja.com.br"));
}
