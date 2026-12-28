// HTTP download with streaming progress and SHA256 verification.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use super::model_registry::ModelFile;
use crate::user_error::UserError;

#[derive(Debug, Clone, Serialize)]
pub struct DownloadProgress {
    pub engine: String,
    pub model_id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f32,
    pub status: String, // "downloading" | "verifying" | "complete" | "error" | "cancelled"
}

/// The "error" status of a download that failed, with the reason: the progress fields plus `code`, `params` and
/// `message` (the same shape a failed command has), so the window can say why in its own language.
#[derive(Debug, Clone, Serialize)]
pub struct DownloadFailure {
    #[serde(flatten)]
    pub progress: DownloadProgress,
    #[serde(flatten)]
    pub error: UserError,
}

/// Where one file stands in a download of several, so the progress covers all of them.
#[derive(Debug, Clone, Copy, Default)]
pub struct PartOf {
    /// Bytes of the files before this one.
    pub before: u64,
    /// Bytes of all the files; 0 when this file is the whole download.
    pub total: u64,
}

impl PartOf {
    /// Downloaded and total bytes of the whole download, when this file has `downloaded` of `size`.
    fn overall(&self, downloaded: u64, size: u64) -> (u64, u64) {
        if self.total == 0 { (downloaded, size) } else { (self.before + downloaded, self.total) }
    }
}

/// Download the files of a model into a new folder next to `model_dir`, and move the folder into place
/// once every file has arrived and matches its checksum: a partial model never looks ready.
pub async fn download_files(
    files: &[ModelFile],
    model_dir: &Path,
    engine: &str,
    model_id: &str,
    cancel_flag: Arc<AtomicBool>,
    app_handle: AppHandle,
) -> Result<(), UserError> {
    let staging = new_staging_dir(model_dir)?;
    let total = files.iter().map(|f| f.size_bytes).sum();
    let mut before = 0;
    let mut result = Ok(());
    for file in files {
        let part = PartOf { before, total };
        result = download_file(file.url, &staging.join(file.name), file.sha256, engine, model_id, part, Arc::clone(&cancel_flag), app_handle.clone()).await;
        if result.is_err() {
            break;
        }
        before += file.size_bytes;
    }
    let result = result.and_then(|()| publish_staging_dir(&staging, model_dir));
    if result.is_err() {
        let _ = std::fs::remove_dir_all(&staging);
    }
    result
}

/// A new, empty folder next to `model_dir`. Folders that earlier downloads left (the app was closed
/// halfway) are removed first.
fn new_staging_dir(model_dir: &Path) -> Result<PathBuf, UserError> {
    let failed = |e: &dyn std::fmt::Display| UserError::because("model.folderFailed", e);
    let (Some(parent), Some(name)) = (model_dir.parent(), model_dir.file_name()) else {
        return Err(failed(&"the model path has no parent folder"));
    };
    let prefix = format!(".{}-", name.to_string_lossy());
    for entry in std::fs::read_dir(parent).map_err(|e| failed(&e))?.flatten() {
        if entry.file_name().to_string_lossy().starts_with(&prefix) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
    let staging = parent.join(format!("{prefix}{}", uuid::Uuid::new_v4()));
    std::fs::create_dir(&staging).map_err(|e| failed(&e))?;
    Ok(staging)
}

fn publish_staging_dir(staging: &Path, model_dir: &Path) -> Result<(), UserError> {
    let failed = |e: std::io::Error| UserError::because("model.installFailed", e);
    // A folder left by an earlier, incomplete install would block the rename.
    if model_dir.exists() {
        std::fs::remove_dir_all(model_dir).map_err(failed)?;
    }
    std::fs::rename(staging, model_dir).map_err(failed)
}

/// Download a file with progress reporting and optional SHA256 verification.
#[allow(clippy::too_many_arguments)]
pub async fn download_file(
    url: &str,
    dest: &Path,
    sha256_expected: &str,
    engine: &str,
    model_id: &str,
    part: PartOf,
    cancel_flag: Arc<AtomicBool>,
    app_handle: AppHandle,
) -> Result<(), UserError> {
    use futures::StreamExt;
    use sha2::{Digest, Sha256};
    use tokio::io::AsyncWriteExt;

    log::info!("Starting download: {} -> {}", url, dest.display());

    let emit = |downloaded: u64, total: u64, status: &str| {
        let (downloaded, total) = part.overall(downloaded, total);
        let percent = if total > 0 {
            (downloaded as f32 / total as f32) * 100.0
        } else {
            0.0
        };
        let _ = app_handle.emit(
            "model_download_progress",
            &DownloadProgress {
                engine: engine.to_string(),
                model_id: model_id.to_string(),
                downloaded_bytes: downloaded,
                total_bytes: total,
                percent,
                status: status.to_string(),
            },
        );
    };

    // Start the HTTP request
    let client = crate::net::client();
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| UserError::because("model.downloadRequestFailed", e))?;

    if !response.status().is_success() {
        let status = response.status();
        emit(0, 0, "error");
        return Err(UserError::new("model.downloadHttp").with("status", status.as_u16()));
    }

    let total_size = response.content_length().unwrap_or(0);
    let mut stream = response.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();

    // Write to a temp file first, rename on success
    let tmp_path = dest.with_extension("download");
    let mut file = tokio::fs::File::create(&tmp_path)
        .await
        .map_err(|e| UserError::because("model.downloadTempFailed", e))?;

    emit(0, total_size, "downloading");

    while let Some(chunk_result) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            drop(file);
            let _ = tokio::fs::remove_file(&tmp_path).await;
            emit(downloaded, total_size, "cancelled");
            return Err(UserError::new("model.downloadCancelled"));
        }

        let chunk = chunk_result.map_err(|e| UserError::because("model.downloadInterrupted", e))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| UserError::because("model.downloadWriteFailed", e))?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;

        // Emit progress every ~100 KB to avoid flooding
        if downloaded % 102_400 < chunk.len() as u64 || downloaded == total_size {
            emit(downloaded, total_size, "downloading");
        }
    }

    file.flush()
        .await
        .map_err(|e| UserError::because("model.downloadWriteFailed", e))?;
    drop(file);

    // Verify SHA256 if a hash is provided
    if !sha256_expected.is_empty() {
        emit(downloaded, total_size, "verifying");
        let hash = hex(&hasher.finalize());
        if hash != sha256_expected {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            emit(downloaded, total_size, "error");
            log::error!("SHA256 mismatch: expected {}, got {}", sha256_expected, hash);
            return Err(UserError::new("model.downloadDamaged"));
        }
        log::info!("SHA256 verification passed");
    }

    // Rename temp file to final destination
    tokio::fs::rename(&tmp_path, dest)
        .await
        .map_err(|e| UserError::because("model.downloadFinishFailed", e))?;

    // NOTE: We intentionally do NOT emit "complete" here.
    // The caller (ModelManager::download_model) handles the final status
    // because archive models need extraction before they're truly complete.
    log::info!(
        "Download complete: {} ({} bytes)",
        dest.display(),
        downloaded
    );

    Ok(())
}

/// Extract a .tar.bz2 archive into a destination directory.
/// Returns the path to the top-level extracted directory.
pub fn extract_tar_bz2(archive_path: &std::path::Path, dest_dir: &std::path::Path) -> Result<std::path::PathBuf, UserError> {
    use bzip2::read::BzDecoder;
    use std::fs::File;

    log::info!(
        "Extracting archive: {} -> {}",
        archive_path.display(),
        dest_dir.display()
    );

    let file = File::open(archive_path)
        .map_err(|e| UserError::because("model.archiveOpenFailed", e))?;
    let decoder = BzDecoder::new(file);
    let mut archive = tar::Archive::new(decoder);

    archive
        .unpack(dest_dir)
        .map_err(|e| UserError::because("model.archiveUnpackFailed", e))?;

    // Find the extracted top-level directory by scanning dest_dir.
    // tar.bz2 archives from sherpa-onnx always have a single top-level directory
    // whose name matches the model filename in the registry.
    let mut extracted_dirs: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dest_dir) {
        for entry in entries.filter_map(|e| e.ok()) {
            let path = entry.path();
            if path.is_dir() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.starts_with('.') {
                    extracted_dirs.push(path);
                }
            }
        }
    }

    // If there's exactly one non-hidden directory, that's the extracted model dir
    if extracted_dirs.len() == 1 {
        log::info!("Extracted to: {}", extracted_dirs[0].display());
        return Ok(extracted_dirs[0].clone());
    }

    log::info!(
        "Extracted {} items to {}",
        extracted_dirs.len(),
        dest_dir.display()
    );
    Ok(dest_dir.to_path_buf())
}

/// Extract the pinned, flat GigaAM archive into a new model directory.
/// Only its five regular files are accepted; a partial extraction never becomes ready.
pub fn extract_gigaam(archive_path: &Path, model_dir: &Path) -> Result<std::path::PathBuf, UserError> {
    use std::collections::HashSet;
    use std::fs::{self, File};
    let install_failed = |e: &dyn std::fmt::Display| UserError::because("model.installFailed", e);
    let parent = model_dir.parent().ok_or_else(|| install_failed(&"the model path has no parent folder"))?;
    let staging = parent.join(format!(".gigaam-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&staging).map_err(|e| install_failed(&e))?;
    let result = (|| {
        let expected = ["frontend.onnx", "step.onnx", "decoder.onnx", "joint.onnx", "pieces.txt"];
        let mut seen = HashSet::new();
        let mut archive = tar::Archive::new(File::open(archive_path).map_err(|e| install_failed(&e))?);
        for entry in archive.entries().map_err(|e| install_failed(&e))? {
            let mut entry = entry.map_err(|e| install_failed(&e))?;
            let path = entry.path().map_err(|e| install_failed(&e))?.into_owned();
            let name = path.to_str().ok_or_else(|| UserError::new("model.packageUnexpected"))?;
            if !expected.contains(&name) || !entry.header().entry_type().is_file() || !seen.insert(name.to_string()) {
                log::error!("Unexpected GigaAM archive entry: {name}");
                return Err(UserError::new("model.packageUnexpected"));
            }
            let mut output = File::create(staging.join(name)).map_err(|e| install_failed(&e))?;
            std::io::copy(&mut entry, &mut output).map_err(|e| install_failed(&e))?;
        }
        if seen.len() != expected.len() { return Err(UserError::new("model.packageUnexpected")); }
        crate::stt::gigaam::validate(&staging).map_err(|e| UserError::because("model.filesUnreadable", e))?;
        // A folder left by an earlier, incomplete install would block the rename.
        if model_dir.exists() {
            fs::remove_dir_all(model_dir).map_err(|e| install_failed(&e))?;
        }
        fs::rename(&staging, model_dir).map_err(|e| install_failed(&e))?;
        Ok(model_dir.to_path_buf())
    })();
    if result.is_err() { let _ = fs::remove_dir_all(&staging); }
    result
}

/// Lowercase hex of a digest (sha2 0.11's output type has no `{:x}`).
fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    #[test]
    fn gigaam_archive_is_published_only_when_all_expected_files_are_present() {
        let root = std::env::temp_dir().join(format!("nexq-gigaam-extract-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let archive = root.join("model.tar");
        let write_archive = |names: &[&str]| {
            let mut tar = tar::Builder::new(std::fs::File::create(&archive).unwrap());
            for name in names {
                let mut header = tar::Header::new_gnu();
                header.set_size(1); header.set_mode(0o644); header.set_cksum();
                tar.append_data(&mut header, name, &b"x"[..]).unwrap();
            }
            tar.finish().unwrap();
        };
        let dest = root.join("model");
        write_archive(&["frontend.onnx"]);
        assert!(extract_gigaam(&archive, &dest).is_err());
        assert!(!dest.exists());
        write_archive(&["frontend.onnx", "step.onnx", "decoder.onnx", "joint.onnx", "pieces.txt"]);
        assert_eq!(extract_gigaam(&archive, &dest).unwrap(), dest);
        assert!(crate::stt::gigaam::validate(&dest).is_ok());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn separate_files_become_a_model_folder_only_when_published() {
        let root = std::env::temp_dir().join(format!("nexq-model-files-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let model = root.join("some-model");
        let abandoned = new_staging_dir(&model).unwrap();
        std::fs::write(abandoned.join("half"), b"x").unwrap();
        std::fs::create_dir(root.join("another-model")).unwrap();

        let staging = new_staging_dir(&model).unwrap();
        assert!(!abandoned.exists(), "what a closed app left is cleaned up");
        assert!(root.join("another-model").is_dir());
        assert!(!model.exists());
        std::fs::write(staging.join("encoder.onnx"), b"new").unwrap();
        std::fs::create_dir(&model).unwrap();
        std::fs::write(model.join("stale"), b"old").unwrap();
        publish_staging_dir(&staging, &model).unwrap();
        assert!(model.join("encoder.onnx").is_file() && !model.join("stale").exists() && !staging.exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn progress_covers_every_file_of_a_download() {
        assert_eq!(PartOf::default().overall(10, 100), (10, 100));
        assert_eq!(PartOf { before: 400, total: 500 }.overall(10, 100), (410, 500));
    }

    #[test]
    fn sha256_hex_matches_the_standard_test_vector() {
        assert_eq!(
            hex(&Sha256::digest(b"abc")),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    /// A sherpa-onnx style archive (one top-level folder) made with the
    /// reference C bzip2 1.0.8, the tool sherpa-onnx's archives are built with.
    const MODEL_TAR_BZ2: &[u8] = &[
        0x42, 0x5a, 0x68, 0x39, 0x31, 0x41, 0x59, 0x26, 0x53, 0x59, 0x30, 0xc8,
        0xb7, 0xf5, 0x00, 0x00, 0xab, 0x7d, 0x80, 0xca, 0x90, 0x40, 0x00, 0x40,
        0x03, 0xff, 0x80, 0x80, 0x20, 0x66, 0x4f, 0xde, 0xc0, 0x08, 0x08, 0x20,
        0x00, 0x92, 0x09, 0x52, 0x4f, 0xd4, 0xc5, 0x3f, 0x54, 0xf5, 0x06, 0x04,
        0x19, 0x30, 0x18, 0x82, 0x49, 0x20, 0x65, 0x32, 0x68, 0xf4, 0x43, 0x04,
        0xd3, 0x13, 0x11, 0xfb, 0xed, 0x35, 0x45, 0x89, 0x52, 0x02, 0x13, 0xa4,
        0x84, 0x5b, 0x1d, 0x8b, 0x5f, 0x48, 0x40, 0xea, 0xc9, 0xe2, 0x10, 0xc2,
        0xb1, 0x9c, 0x6b, 0x8b, 0xbb, 0x18, 0x9c, 0x9b, 0xea, 0x7a, 0x81, 0x59,
        0x83, 0x80, 0x92, 0x03, 0x80, 0x32, 0xf7, 0x20, 0x13, 0x93, 0x4d, 0x11,
        0xa5, 0x2f, 0xf1, 0x15, 0xd0, 0x78, 0xf0, 0x4f, 0xea, 0x88, 0x20, 0xd3,
        0xdb, 0xd7, 0xb0, 0xfe, 0x8c, 0x38, 0x2c, 0x3d, 0x5c, 0x5c, 0x6b, 0xb5,
        0x03, 0x49, 0xde, 0x3b, 0x73, 0x1a, 0x17, 0x52, 0x91, 0x22, 0x53, 0x11,
        0x5c, 0x4f, 0xa9, 0x90, 0xaa, 0x2f, 0x1d, 0xd0, 0x99, 0xa7, 0x90, 0x81,
        0x19, 0x4c, 0x94, 0x0a, 0xbe, 0x0c, 0x60, 0x72, 0x2e, 0xe4, 0x8a, 0x70,
        0xa1, 0x20, 0x61, 0x91, 0x6f, 0xea
    ];

    #[test]
    fn extracts_a_sherpa_style_tar_bz2_into_its_model_folder() {
        let dir = std::env::temp_dir().join(format!("nexq-bz2-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let archive = dir.join("model.tar.bz2");
        std::fs::write(&archive, MODEL_TAR_BZ2).unwrap();
        let out = dir.join("out");
        std::fs::create_dir_all(&out).unwrap();

        let model_dir = extract_tar_bz2(&archive, &out).unwrap();

        assert_eq!(model_dir, out.join("sherpa-onnx-test-model"));
        assert_eq!(
            std::fs::read_to_string(model_dir.join("tokens.txt")).unwrap(),
            "hello 0
world 1
"
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
