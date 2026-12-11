//! Settings → "Use NexQ in other AI apps": the switch that lets other AI apps
//! read the meetings, the workspace limit, and adding NexQ's `--mcp` server to
//! Claude Desktop, Claude Code, Cursor, Codex and OpenCode (or taking it out).
//! The editing rules live in `mcp_install`; the server and the setting file in
//! `meetings_mcp`.

use crate::mcp_install::{self, App, AppStatus, Change, SystemCli};
use crate::meetings_mcp::access::{self, Access};
use crate::user_error::UserError;
use serde::Serialize;
use tauri::command;

#[derive(Debug, Serialize)]
pub struct McpStatus {
    pub enabled: bool,
    pub workspace_ids: Vec<String>,
    /// The `nexq.exe` the apps would start.
    pub exe_path: String,
    /// The JSON to copy into an app that is not listed.
    pub config_json: String,
    pub apps: Vec<AppStatus>,
}

fn exe_from(appimage: Option<std::ffi::OsString>, current: std::io::Result<std::path::PathBuf>) -> Result<std::path::PathBuf, UserError> {
    if cfg!(target_os = "linux") {
        if let Some(path) = appimage.filter(|p| !p.is_empty()) {
            return Ok(std::path::PathBuf::from(path));
        }
    }
    current.map_err(|e| UserError::because("mcp.exeNotFound", e))
}

fn exe() -> Result<std::path::PathBuf, UserError> {
    exe_from(std::env::var_os("APPIMAGE"), std::env::current_exe())
}

fn status() -> Result<McpStatus, UserError> {
    let exe = exe()?;
    let saved = access::load(&crate::app_paths::data_dir());
    Ok(McpStatus {
        enabled: saved.enabled,
        workspace_ids: saved.workspace_ids,
        exe_path: exe.display().to_string(),
        config_json: mcp_install::copy_config(&exe),
        apps: mcp_install::status_all(&mcp_install::Env::current(), &SystemCli, &exe),
    })
}

fn stamp() -> String {
    chrono::Local::now().format("%Y%m%d-%H%M%S").to_string()
}

/// The switch, the workspace limit and what each app has now.
#[command]
pub async fn get_mcp_status() -> Result<McpStatus, UserError> {
    tokio::task::spawn_blocking(status).await.map_err(UserError::internal)?
}

/// Turn reading by other AI apps on or off, and limit it to some workspaces
/// (none listed: all of them). The server reads this on every call.
#[command]
pub fn set_mcp_access(enabled: bool, workspace_ids: Vec<String>) -> Result<(), UserError> {
    let mut ids: Vec<String> = workspace_ids.into_iter().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    ids.sort();
    ids.dedup();
    access::save(&crate::app_paths::data_dir(), &Access { enabled, workspace_ids: ids })
        .map_err(|e| UserError::because("mcp.saveAccessFailed", e))?;
    log::info!("Other AI apps may read meetings: {enabled}");
    Ok(())
}

fn app_of(id: &str) -> Result<App, UserError> {
    App::from_id(id).ok_or_else(|| UserError::new("mcp.unknownApp").with("app", id))
}

/// Add NexQ's server to one app's configuration.
#[command]
pub async fn install_mcp_app(app: String) -> Result<Change, UserError> {
    let app = app_of(&app)?;
    let exe = exe()?;
    let change = tokio::task::spawn_blocking(move || mcp_install::install(app, &mcp_install::Env::current(), &SystemCli, &exe, &stamp()))
        .await
        .map_err(UserError::internal)??;
    log::info!("NexQ's meetings server added to {} (changed: {}, via {})", app.name(), change.changed, change.method);
    Ok(change)
}

/// Take NexQ's server out of one app's configuration.
#[command]
pub async fn remove_mcp_app(app: String) -> Result<Change, UserError> {
    let app = app_of(&app)?;
    let exe = exe()?;
    let change = tokio::task::spawn_blocking(move || mcp_install::remove(app, &mcp_install::Env::current(), &SystemCli, &exe, &stamp()))
        .await
        .map_err(UserError::internal)??;
    log::info!("NexQ's meetings server removed from {} (changed: {}, via {})", app.name(), change.changed, change.method);
    Ok(change)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exe_from_prefers_appimage_on_linux_and_falls_back_to_current_exe() {
        let current = std::path::PathBuf::from("/tmp/.mount_NexQ/usr/bin/nexq");
        let chosen = exe_from(Some("/home/user/Applications/NexQ.AppImage".into()), Ok(current.clone())).unwrap();
        if cfg!(target_os = "linux") {
            assert_eq!(chosen, std::path::PathBuf::from("/home/user/Applications/NexQ.AppImage"));
        } else {
            assert_eq!(chosen, current);
        }
        assert_eq!(exe_from(Some("".into()), Ok(current.clone())).unwrap(), current);
        assert_eq!(exe_from(None, Ok(current.clone())).unwrap(), current);
    }
}
