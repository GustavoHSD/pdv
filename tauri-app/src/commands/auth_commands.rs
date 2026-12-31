use crate::commands::CommandError;
use crate::AppState;
use core_pdv::services::stalwart_auth_service::{
    await_loopback_callback, bind_loopback_callback_listener, StalwartAuthStatus,
    StalwartAuthorizationRequest, StalwartConfig,
};
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub async fn get_stalwart_auth_status(
    state: State<'_, AppState>,
) -> Result<StalwartAuthStatus, CommandError> {
    state
        .stalwart_auth_service
        .get_status()
        .await
        .map_err(CommandError::from)
}

#[tauri::command]
pub async fn save_stalwart_config(
    config: StalwartConfig,
    state: State<'_, AppState>,
) -> Result<StalwartAuthStatus, CommandError> {
    state
        .stalwart_auth_service
        .save_config(config)
        .await
        .map_err(CommandError::from)?;
    state
        .stalwart_auth_service
        .get_status()
        .await
        .map_err(CommandError::from)
}

/// Starts an OIDC + PKCE authorization request and returns the authorize URL
/// (for deep-link `pdv://stalwart-callback` or manual callback handling).
#[tauri::command]
pub async fn start_stalwart_login(
    state: State<'_, AppState>,
) -> Result<StalwartAuthorizationRequest, CommandError> {
    state
        .stalwart_auth_service
        .start_authorization()
        .await
        .map_err(CommandError::from)
}

/// Completes a pending OIDC + PKCE login using the returned `code` and `state`.
#[tauri::command]
pub async fn complete_stalwart_login(
    code: String,
    oauth_state: String,
    state: State<'_, AppState>,
) -> Result<StalwartAuthStatus, CommandError> {
    state
        .stalwart_auth_service
        .complete_authorization(&code, &oauth_state)
        .await
        .map_err(CommandError::from)
}

/// End-to-end interactive desktop login using RFC 8252 loopback HTTP callback:
/// binds localhost callback, opens system browser to Stalwart, waits for callback,
/// exchanges PKCE code for tokens, and focuses the PDV window.
#[tauri::command]
pub async fn login_with_stalwart(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<StalwartAuthStatus, CommandError> {
    let auth_req = state
        .stalwart_auth_service
        .start_authorization()
        .await
        .map_err(CommandError::from)?;

    let (listener, expected_path) = bind_loopback_callback_listener(&auth_req.redirect_uri)
        .await
        .map_err(CommandError::from)?;

    app.opener()
        .open_url(&auth_req.authorize_url, None::<&str>)
        .map_err(|e| CommandError::from(format!("Falha ao abrir navegador: {}", e)))?;

    let (code, returned_state) =
        await_loopback_callback(listener, &expected_path, Duration::from_secs(180))
            .await
            .map_err(CommandError::from)?;

    let status = state
        .stalwart_auth_service
        .complete_authorization(&code, &returned_state)
        .await
        .map_err(CommandError::from)?;

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_focus();
    }

    Ok(status)
}

#[tauri::command]
pub async fn refresh_stalwart_token(
    state: State<'_, AppState>,
) -> Result<StalwartAuthStatus, CommandError> {
    state
        .stalwart_auth_service
        .refresh_access_token()
        .await
        .map_err(CommandError::from)?;
    state
        .stalwart_auth_service
        .get_status()
        .await
        .map_err(CommandError::from)
}

#[tauri::command]
pub async fn logout_stalwart(
    state: State<'_, AppState>,
) -> Result<StalwartAuthStatus, CommandError> {
    state
        .stalwart_auth_service
        .logout()
        .await
        .map_err(CommandError::from)?;
    state
        .stalwart_auth_service
        .get_status()
        .await
        .map_err(CommandError::from)
}
