pub mod custom_models;
pub mod downloader;
pub mod model_discovery;
pub mod model_registry;
pub mod validate;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use custom_models::{CustomModel, CustomModels};
use crate::user_error::UserError;
use model_registry::{get_engines, get_model, get_models_for_engine, ModelDefinition, ModelInfo, PublishedWer};

/// The error for an engine and model the registry does not list.
fn unknown_model(engine: &str, model_id: &str) -> UserError {
    UserError::new("model.unknown").with("model", format!("{engine}:{model_id}"))
}

/// Whether the folder of a model that is published as separate files has all of them.
fn has_files(dir: &std::path::Path, def: &ModelDefinition) -> bool {
    def.files.iter().all(|f| dir.join(f.name).is_file())
}

/// Manages local STT model downloads, verification, and storage.
///
/// Storage layout: `{app_data_dir}/models/{engine}/{filename}`
/// For archive models, `filename` is a directory after extraction.
pub struct ModelManager {
    models_dir: PathBuf,
    active_downloads: HashMap<String, Arc<AtomicBool>>,
    /// Models the user added from their own files.
    custom: CustomModels,
}

impl ModelManager {
    pub fn new(models_dir: PathBuf) -> Self {
        if let Err(e) = std::fs::create_dir_all(&models_dir) {
            log::error!("Failed to create models directory: {}", e);
        }
        let custom = CustomModels::load(&models_dir);
        Self {
            models_dir,
            active_downloads: HashMap::new(),
            custom,
        }
    }

    /// Get the base models directory path.
    pub fn models_dir(&self) -> &std::path::Path {
        &self.models_dir
    }

    /// Get the path where a model file/directory would be stored.
    fn model_file_path(&self, engine: &str, filename: &str) -> PathBuf {
        self.models_dir.join(engine).join(filename)
    }

    /// Check if a model is downloaded and exists on disk.
    pub fn is_model_downloaded(&self, engine: &str, model_id: &str) -> bool {
        if self.custom.get(engine, model_id).is_some() {
            return true;
        }
        if let Some(def) = get_model(engine, model_id) {
            let path = self.model_file_path(engine, def.filename);
            if engine == "gigaam" {
                return crate::stt::gigaam::validate(&path).is_ok();
            }
            if !def.files.is_empty() {
                return has_files(&path, def);
            }
            if def.is_archive {
                // Archive models are extracted to a directory
                path.is_dir()
            } else {
                path.exists()
            }
        } else {
            false
        }
    }

    /// Get the path to a downloaded model file/directory, if it exists.
    pub fn get_model_path(&self, engine: &str, model_id: &str) -> Option<PathBuf> {
        if let Some(path) = self.custom.path_of(engine, model_id) {
            return Some(path);
        }
        let def = get_model(engine, model_id)?;
        let path = self.model_file_path(engine, def.filename);
        if engine == "gigaam" {
            return crate::stt::gigaam::validate(&path).ok().map(|_| path);
        }
        if !def.files.is_empty() {
            return has_files(&path, def).then_some(path);
        }
        if def.is_archive {
            if path.is_dir() {
                Some(path)
            } else {
                None
            }
        } else {
            if path.exists() {
                Some(path)
            } else {
                None
            }
        }
    }

    /// Start downloading a model. Spawns an async task that emits progress events.
    /// For archive models, automatically extracts after download.
    pub fn download_model(
        &mut self,
        engine: &str,
        model_id: &str,
        app_handle: AppHandle,
    ) -> Result<(), UserError> {
        let def = get_model(engine, model_id)
            .ok_or_else(|| unknown_model(engine, model_id))?;

        // Ensure engine subdirectory exists
        let engine_dir = self.models_dir.join(engine);
        std::fs::create_dir_all(&engine_dir)
            .map_err(|e| UserError::because("model.folderFailed", e))?;

        let download_key = format!("{}:{}", engine, model_id);
        if let Some(running) = self.active_downloads.get(&download_key) {
            // The task of a model in separate files holds its flag until it ends.
            if !def.files.is_empty() && Arc::strong_count(running) > 1 {
                return Err(UserError::new("model.downloadRunning"));
            }
            // Check if the download or extraction is actually still running
            let check_path = if def.is_archive {
                engine_dir.join(format!("{}.tar.bz2", def.filename))
            } else {
                self.model_file_path(engine, def.filename)
            };
            let tmp_path = check_path.with_extension("download");
            // Still downloading (temp file exists) or still extracting (archive exists)
            if tmp_path.exists() {
                return Err(UserError::new("model.downloadRunning"));
            }
            if def.is_archive && check_path.exists() {
                return Err(UserError::new("model.unpackRunning"));
            }
            // Stale entry — previous download finished, clean up
            self.active_downloads.remove(&download_key);
        }

        let is_archive = def.is_archive;
        let dest_path = if is_archive {
            // Download the archive to a .tar.bz2 file, extract afterward
            engine_dir.join(format!("{}.tar.bz2", def.filename))
        } else {
            self.model_file_path(engine, def.filename)
        };

        let cancel_flag = Arc::new(AtomicBool::new(false));
        self.active_downloads
            .insert(download_key, Arc::clone(&cancel_flag));

        let url = def.download_url.to_string();
        let sha256 = def.sha256.to_string();
        let engine_str = engine.to_string();
        let model_id_str = model_id.to_string();

        // Also capture the expected model directory path for cleanup of old files
        let model_dir_path = engine_dir.join(def.filename);

        let files = def.files;

        tokio::spawn(async move {
            let result = if files.is_empty() {
                downloader::download_file(
                    &url,
                    &dest_path,
                    &sha256,
                    &engine_str,
                    &model_id_str,
                    downloader::PartOf::default(),
                    cancel_flag,
                    app_handle.clone(),
                )
                .await
            } else {
                downloader::download_files(files, &model_dir_path, &engine_str, &model_id_str, cancel_flag, app_handle.clone()).await
            };

            if let Err(e) = result {
                log::error!(
                    "Model download failed ({}:{}): {}",
                    engine_str,
                    model_id_str,
                    e
                );
                let progress = downloader::DownloadProgress {
                    engine: engine_str,
                    model_id: model_id_str,
                    downloaded_bytes: 0,
                    total_bytes: 0,
                    percent: 0.0,
                    status: "error".to_string(),
                };
                // A download the person cancelled is not a failure to explain.
                if e.is("model.downloadCancelled") {
                    let _ = app_handle.emit("model_download_progress", &progress);
                } else {
                    let _ = app_handle.emit("model_download_progress", &downloader::DownloadFailure { progress, error: e });
                }
                return;
            }

            // Post-download extraction for archive models
            if is_archive {
                // Emit "extracting" status
                let _ = app_handle.emit(
                    "model_download_progress",
                    &downloader::DownloadProgress {
                        engine: engine_str.clone(),
                        model_id: model_id_str.clone(),
                        downloaded_bytes: 0,
                        total_bytes: 0,
                        percent: 100.0,
                        status: "extracting".to_string(),
                    },
                );

                // Remove any old raw file at the model directory path
                // (leftover from previous buggy downloads that saved the archive as a file)
                if model_dir_path.is_file() {
                    log::info!(
                        "Removing stale raw archive file at: {}",
                        model_dir_path.display()
                    );
                    let _ = tokio::fs::remove_file(&model_dir_path).await;
                }

                let archive_for_extract = dest_path.clone();
                let extract_dest = engine_dir;

                let gigaam = engine_str == "gigaam";
                let model_dest = model_dir_path.clone();
                let extract_result = tokio::task::spawn_blocking(move || {
                    if gigaam { downloader::extract_gigaam(&archive_for_extract, &model_dest) }
                    else { downloader::extract_tar_bz2(&archive_for_extract, &extract_dest) }
                })
                .await;

                match extract_result {
                    Ok(Ok(dir)) => {
                        // Delete the archive file
                        let _ = tokio::fs::remove_file(&dest_path).await;
                        log::info!("Model extracted to: {}", dir.display());
                        let _ = app_handle.emit(
                            "model_download_progress",
                            &downloader::DownloadProgress {
                                engine: engine_str,
                                model_id: model_id_str,
                                downloaded_bytes: 0,
                                total_bytes: 0,
                                percent: 100.0,
                                status: "complete".to_string(),
                            },
                        );
                    }
                    Ok(Err(e)) => {
                        log::error!(
                            "Extraction failed ({}:{}): {}",
                            engine_str,
                            model_id_str,
                            e
                        );
                        let _ = app_handle.emit(
                            "model_download_progress",
                            &downloader::DownloadFailure {
                                progress: downloader::DownloadProgress {
                                    engine: engine_str,
                                    model_id: model_id_str,
                                    downloaded_bytes: 0,
                                    total_bytes: 0,
                                    percent: 0.0,
                                    status: "error".to_string(),
                                },
                                error: e,
                            },
                        );
                    }
                    Err(e) => {
                        log::error!(
                            "Extraction task panicked ({}:{}): {}",
                            engine_str,
                            model_id_str,
                            e
                        );
                        let _ = app_handle.emit(
                            "model_download_progress",
                            &downloader::DownloadFailure {
                                progress: downloader::DownloadProgress {
                                    engine: engine_str,
                                    model_id: model_id_str,
                                    downloaded_bytes: 0,
                                    total_bytes: 0,
                                    percent: 0.0,
                                    status: "error".to_string(),
                                },
                                error: UserError::because("model.unpackStopped", e),
                            },
                        );
                    }
                }
            } else {
                // Non-archive: download is the final step, emit complete
                let _ = app_handle.emit(
                    "model_download_progress",
                    &downloader::DownloadProgress {
                        engine: engine_str,
                        model_id: model_id_str,
                        downloaded_bytes: 0,
                        total_bytes: 0,
                        percent: 100.0,
                        status: "complete".to_string(),
                    },
                );
            }
        });

        Ok(())
    }

    /// Cancel an active download.
    pub fn cancel_download(&mut self, engine: &str, model_id: &str) {
        let key = format!("{}:{}", engine, model_id);
        if let Some(flag) = self.active_downloads.remove(&key) {
            flag.store(true, std::sync::atomic::Ordering::SeqCst);
            log::info!("Cancelled download for {}:{}", engine, model_id);
        }
    }

    /// Delete a downloaded model from disk (handles both files and directories).
    pub fn delete_model(&mut self, engine: &str, model_id: &str) -> Result<(), UserError> {
        // A model the user added: delete the copy and forget it.
        if self.custom.get(engine, model_id).is_some() {
            return self.custom.remove(engine, model_id);
        }
        let def = get_model(engine, model_id)
            .ok_or_else(|| unknown_model(engine, model_id))?;

        let path = self.model_file_path(engine, def.filename);
        if path.is_dir() {
            std::fs::remove_dir_all(&path)
                .map_err(|e| UserError::because("model.deleteFolderFailed", e))?;
        } else if path.is_file() {
            std::fs::remove_file(&path)
                .map_err(|e| UserError::because("model.deleteFileFailed", e))?;
        }
        log::info!(
            "Deleted model: {}:{} from {}",
            engine,
            model_id,
            path.display()
        );
        Ok(())
    }

    /// List all engines with their models and download status. The models the user added
    /// follow the built-in ones of the engine they run under.
    pub fn list_engines_with_status(&self) -> Vec<EngineWithStatus> {
        get_engines()
            .into_iter()
            .map(|eng| {
                let mut models: Vec<ModelWithStatus> = get_models_for_engine(eng.engine)
                    .iter()
                    .map(|m| ModelWithStatus {
                        definition: ModelDefinitionView::from_registry(m),
                        is_downloaded: self.is_model_downloaded(m.engine, m.model_id),
                    })
                    .collect();
                models.extend(
                    self.custom
                        .all()
                        .iter()
                        .filter(|m| m.engine == eng.engine)
                        .map(|m| ModelWithStatus { definition: ModelDefinitionView::from_custom(m), is_downloaded: true }),
                );
                EngineWithStatus {
                    engine: eng.engine.to_string(),
                    name: eng.name.to_string(),
                    description: eng.description.to_string(),
                    models,
                }
            })
            .collect()
    }

    /// Whether a model can run in a live meeting: its registry details, or what was decided
    /// when the user added it. Unknown models are treated as live (nothing disables them).
    pub fn is_live_capable(&self, engine: &str, model_id: &str) -> bool {
        if let Some(custom) = self.custom.get(engine, model_id) {
            return custom.live;
        }
        get_model(engine, model_id).and_then(|m| m.info.as_ref()).map(|i| i.live).unwrap_or(true)
    }

    /// Records a model that passed its check and was copied in.
    pub fn add_custom(&mut self, model: CustomModel) -> Result<(), UserError> {
        self.custom.add(model)
    }
}

/// A model as the settings page gets it: the built-in registry entries and the models the user
/// added share this shape.
#[derive(Debug, Clone, Serialize)]
pub struct ModelDefinitionView {
    pub engine: String,
    pub model_id: String,
    pub display_name: String,
    pub size_bytes: u64,
    pub download_url: String,
    pub sha256: String,
    pub accuracy_rating: u8,
    pub speed_rating: u8,
    pub is_streaming: bool,
    pub filename: String,
    pub is_archive: bool,
    pub info: Option<ModelInfoView>,
    /// Added by the user from their own file (can be removed, has no published numbers).
    pub custom: bool,
    /// "Check speed on this PC" can run this model (SenseVoice runs through a separate program).
    pub can_check_speed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModelInfoView {
    pub license: String,
    pub license_url: String,
    pub ram_mb: u32,
    pub ram_source: String,
    pub live: bool,
    pub languages: Vec<String>,
    /// False for a model the user added: its languages are not known.
    pub languages_known: bool,
    pub benchmarks: Vec<PublishedWer>,
}

impl ModelInfoView {
    fn from_registry(info: &ModelInfo) -> Self {
        Self {
            license: info.license.to_string(),
            license_url: info.license_url.to_string(),
            ram_mb: info.ram_mb,
            ram_source: info.ram_source.to_string(),
            live: info.live,
            languages: info.languages.iter().map(|l| l.to_string()).collect(),
            languages_known: true,
            benchmarks: info.benchmarks.to_vec(),
        }
    }
}

impl ModelDefinitionView {
    fn from_registry(def: &ModelDefinition) -> Self {
        Self {
            engine: def.engine.to_string(),
            model_id: def.model_id.to_string(),
            display_name: def.display_name.to_string(),
            size_bytes: def.size_bytes,
            download_url: def.download_url.to_string(),
            sha256: def.sha256.to_string(),
            accuracy_rating: def.accuracy_rating,
            speed_rating: def.speed_rating,
            is_streaming: def.is_streaming,
            filename: def.filename.to_string(),
            is_archive: def.is_archive,
            info: def.info.as_ref().map(ModelInfoView::from_registry),
            custom: false,
            // SenseVoice is decoded by the sherpa-onnx-offline program, not by our engine.
            can_check_speed: def.engine != "gigaam" && !def.model_id.contains("sense-voice"),
        }
    }

    fn from_custom(model: &CustomModel) -> Self {
        let mb = (model.size_bytes / (1024 * 1024)) as f64;
        Self {
            engine: model.engine.clone(),
            model_id: model.id.clone(),
            display_name: model.name.clone(),
            size_bytes: model.size_bytes,
            download_url: String::new(),
            sha256: String::new(),
            accuracy_rating: 0,
            speed_rating: 0,
            is_streaming: model.live,
            filename: model.id.clone(),
            is_archive: false,
            info: Some(ModelInfoView {
                license: "Unknown".to_string(),
                license_url: String::new(),
                ram_mb: (mb * 1.3).ceil() as u32,
                ram_source: "Estimated from the model files (about 1.3 times their size), not measured".to_string(),
                live: model.live,
                languages: model.languages.clone(),
                languages_known: false,
                benchmarks: Vec::new(),
            }),
            custom: true,
            can_check_speed: true,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ModelWithStatus {
    pub definition: ModelDefinitionView,
    pub is_downloaded: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct EngineWithStatus {
    pub engine: String,
    pub name: String,
    pub description: String,
    pub models: Vec<ModelWithStatus>,
}

#[cfg(test)]
mod tests {
    use super::custom_models::test_support::*;
    use super::custom_models::{copy_into, detect_layout, display_name, entry_for, make_id};
    use super::*;

    fn add(manager: &mut ModelManager, source: &std::path::Path) -> CustomModel {
        let layout = detect_layout(source).unwrap();
        let id = make_id(layout, &display_name(source), "test");
        let copied = copy_into(manager.models_dir(), &id, layout, source).unwrap();
        let entry = entry_for(id, &display_name(source), layout, copied);
        manager.add_custom(entry.clone()).unwrap();
        entry
    }

    #[test]
    fn imported_models_are_listed_run_and_removed_like_downloaded_ones() {
        let root = temp_dir("manager");
        let models = root.join("models");
        let mut manager = ModelManager::new(models);

        let whisper_src = root.join("ggml-mine.bin");
        write(&whisper_src, &fake_ggml(51_865, 512));
        let whisper = add(&mut manager, &whisper_src);
        let ctc_src = root.join("my-ctc");
        single_dir(&ctc_src, &["audio_signal", "length"]);
        let ctc = add(&mut manager, &ctc_src);

        assert!(manager.is_model_downloaded("whisper_cpp", &whisper.id));
        assert!(!manager.is_model_downloaded("parakeet_tdt", &whisper.id), "an id belongs to one engine");
        assert!(manager.get_model_path("whisper_cpp", &whisper.id).unwrap().is_file());
        assert!(manager.get_model_path("parakeet_tdt", &ctc.id).unwrap().is_dir());
        assert!(manager.is_live_capable("whisper_cpp", &whisper.id));
        assert!(!manager.is_live_capable("parakeet_tdt", &ctc.id), "a NeMo CTC folder is Files only");
        assert!(manager.is_live_capable("ort_streaming", "nemotron-speech-streaming-en-0.6b-560ms"));

        // The list the page gets: built-in models first, then the added ones with their details.
        let engines = manager.list_engines_with_status();
        let parakeet = engines.iter().find(|e| e.engine == "parakeet_tdt").unwrap();
        let listed = parakeet.models.iter().find(|m| m.definition.model_id == ctc.id).unwrap();
        assert!(listed.is_downloaded && listed.definition.custom);
        let info = listed.definition.info.as_ref().unwrap();
        assert!(!info.live && !info.languages_known && info.languages.is_empty());
        assert_eq!(info.license, "Unknown");
        assert!(info.benchmarks.is_empty(), "nothing is published for a model we have never seen");
        assert!(parakeet.models.iter().position(|m| m.definition.custom).unwrap() >= 2, "after the built-in ones");
        let json = serde_json::to_value(listed).unwrap();
        assert_eq!(json["definition"]["custom"], true);
        assert_eq!(json["definition"]["info"]["languages_known"], false);
        assert_eq!(json["definition"]["model_id"], serde_json::Value::String(ctc.id.clone()));
        // Built-in models are not custom and know their languages.
        let builtin = engines.iter().find(|e| e.engine == "whisper_cpp").unwrap().models.iter().find(|m| m.definition.model_id == "tiny").unwrap();
        assert!(!builtin.definition.custom && builtin.definition.info.as_ref().unwrap().languages_known);

        // It is still there after a restart.
        let mut manager = ModelManager::new(root.join("models"));
        assert!(manager.is_model_downloaded("whisper_cpp", &whisper.id));
        manager.delete_model("whisper_cpp", &whisper.id).unwrap();
        manager.delete_model("parakeet_tdt", &ctc.id).unwrap();
        assert!(!manager.is_model_downloaded("whisper_cpp", &whisper.id));
        assert!(manager.get_model_path("parakeet_tdt", &ctc.id).is_none());
        assert!(whisper_src.is_file() && ctc_src.is_dir(), "the originals are untouched");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_model_in_separate_files_is_there_only_with_all_of_them() {
        let root = temp_dir("separate-files");
        let mut manager = ModelManager::new(root.join("models"));
        let (engine, id) = ("ort_streaming", "cohere-transcribe-2.0-nano");
        let dir = root.join("models").join(engine).join(id);
        std::fs::create_dir_all(&dir).unwrap();
        let files = get_model(engine, id).unwrap().files;
        for file in &files[1..] {
            write(&dir.join(file.name), b"x");
        }
        assert!(!manager.is_model_downloaded(engine, id) && manager.get_model_path(engine, id).is_none());
        write(&dir.join(files[0].name), b"x");
        assert!(manager.is_model_downloaded(engine, id));
        assert_eq!(manager.get_model_path(engine, id), Some(dir.clone()));
        manager.delete_model(engine, id).unwrap();
        assert!(!dir.exists() && !manager.is_model_downloaded(engine, id));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_models_folder_from_before_custom_models_lists_only_the_built_in_ones() {
        let root = temp_dir("legacy");
        let manager = ModelManager::new(root.join("models"));
        let engines = manager.list_engines_with_status();
        assert!(engines.iter().flat_map(|e| &e.models).all(|m| !m.definition.custom));
        assert_eq!(engines.iter().find(|e| e.engine == "whisper_cpp").unwrap().models.len(), 6);
        let _ = std::fs::remove_dir_all(&root);
    }
}
