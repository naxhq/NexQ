// Models the user adds themselves: a whisper.cpp ggml `.bin` file, or a folder with an ONNX model
// in a layout NexQ already runs (streaming zipformer transducer, NeMo CTC or TDT, Nemotron
// cache-aware streaming).
//
// Recognising a layout never loads the model: a ggml file says what it is in its first bytes, and
// an ONNX model's graph inputs are read straight from the protobuf (skipping the weights). The
// model is then run on the bundled clip (validate.rs) before it is copied into the models folder.
//
// Live or Files only is decided here and only here: whisper.cpp and the streaming layouts are
// Live; the NeMo CTC and TDT exports decode a whole utterance at a time and are Files only.

use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use super::model_discovery::{discover_model_files, discover_offline_model_files};

/// The folder (inside the models folder) that holds the copies of imported models.
pub const CUSTOM_DIR: &str = "custom";
/// The list of imported models, next to the engine folders.
pub const CUSTOM_FILE: &str = "custom_models.json";

/// What an imported model is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ModelLayout {
    /// whisper.cpp ggml file with a multilingual vocabulary.
    WhisperMultilingual,
    /// whisper.cpp ggml file of an English-only (`.en`) model.
    WhisperEnglish,
    /// Streaming transducer (encoder with cache tensors, decoder, joiner): icefall / sherpa-onnx zipformer.
    Zipformer,
    /// NVIDIA Nemotron cache-aware streaming transducer.
    Nemotron,
    /// NeMo transducer (TDT) that decodes whole utterances.
    NemoTdt,
    /// Single-file NeMo CTC that decodes whole utterances.
    NemoCtc,
}

impl ModelLayout {
    /// The engine group the model is listed and run under.
    pub fn engine(self) -> &'static str {
        match self {
            ModelLayout::WhisperMultilingual | ModelLayout::WhisperEnglish => "whisper_cpp",
            ModelLayout::Zipformer | ModelLayout::Nemotron => "ort_streaming",
            ModelLayout::NemoTdt | ModelLayout::NemoCtc => "parakeet_tdt",
        }
    }

    /// Streams text while the person talks (Live), or reads a finished utterance (Files only).
    pub fn live(self) -> bool {
        !matches!(self, ModelLayout::NemoTdt | ModelLayout::NemoCtc)
    }

    /// What the person is told it is.
    pub fn label(self) -> &'static str {
        match self {
            ModelLayout::WhisperMultilingual => "whisper.cpp model",
            ModelLayout::WhisperEnglish => "whisper.cpp model (English only)",
            ModelLayout::Zipformer => "streaming zipformer",
            ModelLayout::Nemotron => "Nemotron streaming",
            ModelLayout::NemoTdt => "NeMo transducer",
            ModelLayout::NemoCtc => "NeMo CTC",
        }
    }

    /// Ids of imported models carry this so the code that picks the provider can tell them from
    /// the built-in ones (and, for whisper, whether the vocabulary is multilingual).
    fn id_prefix(self) -> &'static str {
        match self {
            ModelLayout::WhisperMultilingual => "custom-whisper-ml-",
            ModelLayout::WhisperEnglish => "custom-whisper-en-",
            ModelLayout::Zipformer => "custom-zipformer-",
            ModelLayout::Nemotron => "custom-nemotron-",
            ModelLayout::NemoTdt => "custom-nemo-tdt-",
            ModelLayout::NemoCtc => "custom-nemo-ctc-",
        }
    }
}

/// True for the id of any imported model.
pub fn is_custom_id(model_id: &str) -> bool {
    model_id.starts_with("custom-")
}

/// True for the id of an imported whisper.cpp model with a multilingual vocabulary.
pub fn is_custom_multilingual_whisper(model: &str) -> bool {
    model.trim_end_matches(".bin").starts_with("custom-whisper-ml-")
}

// ── whisper.cpp ggml files ───────────────────────────────────────────────────

/// What the first 48 bytes of a whisper.cpp ggml file say.
pub fn parse_ggml_header(head: &[u8]) -> Result<ModelLayout, String> {
    if head.len() < 4 {
        return Err("The file is too small to be a whisper.cpp model.".to_string());
    }
    if &head[..4] == b"GGUF" {
        return Err("This is a GGUF file. NexQ runs whisper.cpp ggml `.bin` models (for example ggml-small.bin).".to_string());
    }
    // whisper.cpp writes the magic 0x67676d6c ("ggml") as a little-endian 32-bit number.
    if head[..4] != 0x6767_6d6cu32.to_le_bytes() {
        return Err("This is not a whisper.cpp ggml model: the file does not start with the ggml marker. \
                    Choose a file like ggml-base.bin, or a folder with an ONNX model."
            .to_string());
    }
    if head.len() < 48 {
        return Err("The whisper.cpp model file is cut short (its header is incomplete).".to_string());
    }
    let field = |i: usize| i32::from_le_bytes([head[4 + i * 4], head[5 + i * 4], head[6 + i * 4], head[7 + i * 4]]);
    let (n_vocab, n_audio_ctx, n_audio_state, n_mels) = (field(0), field(1), field(2), field(9));
    if n_audio_ctx != 1500 || !matches!(n_mels, 80 | 128) || !(51_000..=52_000).contains(&n_vocab) {
        return Err(format!(
            "This ggml file is not a Whisper model (vocabulary {n_vocab}, audio context {n_audio_ctx}, {n_mels} mel bands)."
        ));
    }
    if !matches!(n_audio_state, 384 | 512 | 768 | 1024 | 1280) {
        return Err(format!("This Whisper model has an unusual size ({n_audio_state} audio features) that whisper.cpp does not support."));
    }
    // The English-only models have 51864 tokens, the multilingual ones 51865 (51866 from large-v3).
    Ok(if n_vocab >= 51_865 { ModelLayout::WhisperMultilingual } else { ModelLayout::WhisperEnglish })
}

fn detect_ggml_file(path: &Path) -> Result<ModelLayout, String> {
    let mut head = [0u8; 48];
    let mut file = File::open(path).map_err(|e| format!("Cannot open the file: {e}"))?;
    let read = file.read(&mut head).map_err(|e| format!("Cannot read the file: {e}"))?;
    parse_ggml_header(&head[..read])
}

// ── ONNX graph inputs, read without loading the model ────────────────────────

fn read_varint<R: Read>(reader: &mut R) -> std::io::Result<Option<u64>> {
    let mut value = 0u64;
    let mut shift = 0;
    loop {
        let mut byte = [0u8; 1];
        if reader.read(&mut byte)? == 0 {
            return if shift == 0 { Ok(None) } else { Err(std::io::ErrorKind::UnexpectedEof.into()) };
        }
        value |= ((byte[0] & 0x7f) as u64) << shift;
        if byte[0] & 0x80 == 0 {
            return Ok(Some(value));
        }
        shift += 7;
        if shift > 63 {
            return Err(std::io::ErrorKind::InvalidData.into());
        }
    }
}

/// Most protobuf fields read from one message. Real graphs hold tens of thousands (nodes and
/// weights); this only stops a crafted file from keeping the loop busy for long.
const MAX_FIELDS: u32 = 4_000_000;
/// Most graph inputs kept, and the largest `ValueInfoProto` read into memory.
const MAX_INPUTS: usize = 100_000;
const MAX_VALUE_INFO_BYTES: u64 = 1 << 20;

fn bad_data() -> std::io::Error {
    std::io::ErrorKind::InvalidData.into()
}

/// Position after `len` more bytes, if that stays inside `limit` (end of the message or file).
fn advance<R: Seek>(reader: &mut R, len: u64, limit: u64) -> std::io::Result<u64> {
    let pos = reader.stream_position()?;
    pos.checked_add(len).filter(|&end| end <= limit).ok_or_else(bad_data)
}

/// Skips the value of a protobuf field with the given wire type, never past `limit` and never
/// backwards.
fn skip_field<R: Read + Seek>(reader: &mut R, wire: u64, limit: u64) -> std::io::Result<()> {
    match wire {
        0 => {
            read_varint(reader)?.ok_or(std::io::ErrorKind::UnexpectedEof)?;
            if reader.stream_position()? > limit {
                return Err(bad_data());
            }
        }
        1 | 5 => {
            let target = advance(reader, if wire == 1 { 8 } else { 4 }, limit)?;
            reader.seek(SeekFrom::Start(target))?;
        }
        2 => {
            let len = read_varint(reader)?.ok_or(std::io::ErrorKind::UnexpectedEof)?;
            let target = advance(reader, len, limit)?;
            reader.seek(SeekFrom::Start(target))?;
        }
        _ => return Err(bad_data()),
    }
    Ok(())
}

/// The name in a `ValueInfoProto` (field 1).
fn value_info_name(bytes: &[u8]) -> Option<String> {
    let limit = bytes.len() as u64;
    let mut cursor = std::io::Cursor::new(bytes);
    for _ in 0..MAX_FIELDS {
        let tag = read_varint(&mut cursor).ok()??;
        let (field, wire) = (tag >> 3, tag & 7);
        if field == 1 && wire == 2 {
            let len = read_varint(&mut cursor).ok()??;
            let start = cursor.position();
            let end = start.checked_add(len).filter(|&end| end <= limit)?;
            return String::from_utf8(bytes[start as usize..end as usize].to_vec()).ok();
        }
        skip_field(&mut cursor, wire, limit).ok()?;
    }
    None
}

/// Names of the graph inputs of an ONNX file, in order. Reads only the protobuf framing: the
/// weights are skipped with seeks, so a 650 MB encoder costs a few reads.
pub fn onnx_input_names(path: &Path) -> Result<Vec<String>, String> {
    let not_onnx = || format!("{} is not a valid ONNX model.", path.file_name().unwrap_or_default().to_string_lossy());
    let file = File::open(path).map_err(|e| format!("Cannot open {}: {e}", path.display()))?;
    let file_len = file.metadata().map_err(|e| format!("Cannot read {}: {e}", path.display()))?.len();
    onnx_input_names_from(BufReader::new(file), file_len).map_err(|_| not_onnx())
}

/// The parser behind [`onnx_input_names`]. Every length in the file is checked against what is
/// left of the file (or of the enclosing message) before it is used to skip or allocate, and every
/// loop reads at least one byte per turn and is capped, so a crafted file ends in an error.
fn onnx_input_names_from<R: Read + Seek>(mut reader: R, file_len: u64) -> std::io::Result<Vec<String>> {
    let mut inputs: Option<Vec<String>> = None;
    for _ in 0..MAX_FIELDS {
        let Some(tag) = read_varint(&mut reader)? else { break };
        let (field, wire) = (tag >> 3, tag & 7);
        if field == 0 {
            return Err(bad_data());
        }
        if field == 7 && wire == 2 {
            // ModelProto.graph
            let len = read_varint(&mut reader)?.ok_or(std::io::ErrorKind::UnexpectedEof)?;
            let end = advance(&mut reader, len, file_len)?;
            let mut names = Vec::new();
            let mut ended = false;
            for _ in 0..MAX_FIELDS {
                let pos = reader.stream_position()?;
                if pos > end {
                    return Err(bad_data());
                }
                if pos == end {
                    ended = true;
                    break;
                }
                let tag = read_varint(&mut reader)?.ok_or(std::io::ErrorKind::UnexpectedEof)?;
                let (field, wire) = (tag >> 3, tag & 7);
                if field == 0 {
                    return Err(bad_data());
                }
                if field == 11 && wire == 2 {
                    // GraphProto.input
                    let size = read_varint(&mut reader)?.ok_or(std::io::ErrorKind::UnexpectedEof)?;
                    if size > MAX_VALUE_INFO_BYTES || names.len() >= MAX_INPUTS {
                        return Err(bad_data());
                    }
                    advance(&mut reader, size, end)?;
                    let mut bytes = vec![0u8; size as usize];
                    reader.read_exact(&mut bytes)?;
                    names.extend(value_info_name(&bytes));
                } else {
                    skip_field(&mut reader, wire, end)?;
                }
            }
            if !ended {
                return Err(bad_data());
            }
            inputs = Some(names);
            // The graph is the last thing that matters.
            break;
        }
        // The first fields of a model (ir_version, producer, ...) are small and well-formed.
        skip_field(&mut reader, wire, file_len)?;
    }
    inputs.filter(|names| !names.is_empty()).ok_or_else(bad_data)
}

// ── ONNX folders ─────────────────────────────────────────────────────────────

/// Layout of a transducer folder, from its encoder's inputs.
pub fn classify_transducer(encoder_inputs: &[String]) -> Result<ModelLayout, String> {
    let has = |name: &str| encoder_inputs.iter().any(|i| i == name);
    if has("cache_last_channel") {
        return Ok(ModelLayout::Nemotron);
    }
    if encoder_inputs.first().map(String::as_str) == Some("audio_signal") {
        return Ok(ModelLayout::NemoTdt);
    }
    if encoder_inputs.len() > 2 {
        return Ok(ModelLayout::Zipformer);
    }
    Err(format!(
        "This transducer is not a streaming model: its encoder takes only {} (a streaming zipformer also takes its cache tensors). \
         Offline transducers of this kind are not supported yet.",
        encoder_inputs.join(", ")
    ))
}

/// Layout of a single-file model folder (`model.onnx` / `model.int8.onnx` + tokens.txt).
pub fn classify_single(model_inputs: &[String]) -> Result<ModelLayout, String> {
    if model_inputs.first().map(String::as_str) == Some("audio_signal") {
        return Ok(ModelLayout::NemoCtc);
    }
    Err(format!(
        "NexQ runs single-file models only in the NeMo CTC layout (inputs audio_signal and length); this one takes {}. \
         SenseVoice and other single-file models need the sherpa-onnx offline program and cannot be added here.",
        model_inputs.join(", ")
    ))
}

fn detect_onnx_folder(dir: &Path) -> Result<ModelLayout, String> {
    if let Ok(files) = discover_model_files(dir) {
        let inputs = onnx_input_names(&files.encoder)?;
        return classify_transducer(&inputs);
    }
    if let Ok(files) = discover_offline_model_files(dir) {
        let inputs = onnx_input_names(&files.model)?;
        return classify_single(&inputs);
    }
    Err("NexQ did not find a model it can run in this folder. It needs either encoder, decoder and joiner \
         `.onnx` files plus tokens.txt (a streaming zipformer, NeMo transducer or Nemotron model), \
         or one `model.onnx` plus tokens.txt (a NeMo CTC model)."
        .to_string())
}

/// What the file or folder at `path` is, without loading it.
pub fn detect_layout(path: &Path) -> Result<ModelLayout, String> {
    if path.is_dir() {
        detect_onnx_folder(path)
    } else if path.is_file() {
        let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase());
        match ext.as_deref() {
            Some("bin") => detect_ggml_file(path),
            Some("onnx") => Err("Choose the folder that holds the model (with its tokens.txt), not a single .onnx file.".to_string()),
            Some("gguf") => Err("GGUF models are not supported. Choose a whisper.cpp ggml `.bin` file or an ONNX model folder.".to_string()),
            _ => detect_ggml_file(path),
        }
    } else {
        Err(format!("{} does not exist.", path.display()))
    }
}

// ── the saved list ───────────────────────────────────────────────────────────

/// One model the user added.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CustomModel {
    pub id: String,
    /// The name shown in the list (the file or folder name).
    pub name: String,
    pub engine: String,
    pub layout: ModelLayout,
    pub live: bool,
    /// Languages are unknown for an imported model: empty.
    #[serde(default)]
    pub languages: Vec<String>,
    /// File or folder, relative to the models folder.
    pub path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct CustomFile {
    #[serde(default)]
    models: Vec<CustomModel>,
}

/// The imported models, saved as `custom_models.json` in the models folder.
#[derive(Debug)]
pub struct CustomModels {
    models_dir: PathBuf,
    models: Vec<CustomModel>,
}

/// The existing file or folder `relative` names inside `<models_dir>/custom`, or `None` when it
/// is absolute, climbs with `..`, does not exist, or (after links are resolved) is outside the
/// custom folder or is that folder itself.
pub fn contained_path(models_dir: &Path, relative: &str) -> Option<PathBuf> {
    use std::path::Component;
    let rel = Path::new(relative);
    if relative.is_empty() || rel.is_absolute() || !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return None;
    }
    let root = models_dir.join(CUSTOM_DIR).canonicalize().ok()?;
    let full = models_dir.join(rel).canonicalize().ok()?;
    (full != root && full.starts_with(&root)).then_some(full)
}

impl CustomModels {
    /// Reads the saved list. A missing or unreadable file is an empty list (a fresh install, or
    /// an install from before this existed); entries whose files are gone are kept out.
    pub fn load(models_dir: &Path) -> Self {
        let saved: CustomFile = std::fs::read_to_string(models_dir.join(CUSTOM_FILE))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        // An entry whose path leaves the custom models folder (a hand-edited file) is dropped
        // here, so nothing outside the folder is ever opened or deleted through it.
        let models = saved.models.into_iter().filter(|m| contained_path(models_dir, &m.path).is_some()).collect();
        Self { models_dir: models_dir.to_path_buf(), models }
    }

    pub fn all(&self) -> &[CustomModel] {
        &self.models
    }

    pub fn get(&self, engine: &str, id: &str) -> Option<&CustomModel> {
        self.models.iter().find(|m| m.id == id && m.engine == engine)
    }

    /// File or folder of the model.
    pub fn path_of(&self, engine: &str, id: &str) -> Option<PathBuf> {
        self.get(engine, id).map(|m| self.models_dir.join(&m.path))
    }

    fn save(&self) -> Result<(), String> {
        let text = serde_json::to_string_pretty(&CustomFile { models: self.models.clone() })
            .map_err(|e| format!("Cannot save the model list: {e}"))?;
        let target = self.models_dir.join(CUSTOM_FILE);
        let staging = self.models_dir.join(format!("{CUSTOM_FILE}.tmp"));
        std::fs::write(&staging, text).map_err(|e| format!("Cannot save the model list: {e}"))?;
        std::fs::rename(&staging, &target).map_err(|e| format!("Cannot save the model list: {e}"))
    }

    pub fn add(&mut self, model: CustomModel) -> Result<(), String> {
        self.models.push(model);
        self.save()
    }

    /// Forgets the model and deletes its copy.
    pub fn remove(&mut self, engine: &str, id: &str) -> Result<(), String> {
        let Some(index) = self.models.iter().position(|m| m.id == id && m.engine == engine) else {
            return Err(format!("Unknown model: {engine}:{id}"));
        };
        // Deleting is the dangerous half: only what is inside the custom folder is ever removed.
        let path = contained_path(&self.models_dir, &self.models[index].path)
            .ok_or_else(|| "This model's saved location is outside the custom models folder, so NexQ will not delete it.".to_string())?;
        if path.is_dir() {
            std::fs::remove_dir_all(&path).map_err(|e| format!("Failed to delete the model folder: {e}"))?;
        } else if path.is_file() {
            std::fs::remove_file(&path).map_err(|e| format!("Failed to delete the model file: {e}"))?;
        }
        self.models.remove(index);
        self.save()
    }
}

/// `custom-<kind>-<name>-<6 hex>`: readable, unique, and safe as a file name. `tag` is any value that differs per
/// import (the time); it only keeps two imports of the same file apart and is not a cryptographic salt.
pub fn make_id(layout: ModelLayout, name: &str, tag: &str) -> String {
    use sha2::{Digest, Sha256};
    let slug: String = name
        .trim_end_matches(".bin")
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let slug: String = slug.chars().take(40).collect();
    let digest = Sha256::digest(format!("{name}|{tag}").as_bytes());
    let short: String = digest.iter().take(3).map(|b| format!("{b:02x}")).collect();
    let slug = if slug.is_empty() { "model".to_string() } else { slug };
    format!("{}{}-{}", layout.id_prefix(), slug, short)
}

/// What an import copies and where it puts it.
pub struct Copied {
    /// Relative to the models folder.
    pub path: String,
    pub size_bytes: u64,
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<u64> {
    std::fs::create_dir_all(to)?;
    let mut total = 0;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        let lower = name.to_string_lossy().to_lowercase();
        // Sample audio and hidden files are not part of the model.
        if lower == "test_wavs" || lower.starts_with('.') {
            continue;
        }
        let target = to.join(&name);
        if entry.file_type()?.is_dir() {
            total += copy_dir(&entry.path(), &target)?;
        } else {
            total += std::fs::copy(entry.path(), &target)?;
        }
    }
    Ok(total)
}

/// Copies the model into `<models>/custom/` under its id. Staged under a temporary name and
/// renamed at the end, so a failed copy never leaves a half model that looks complete.
pub fn copy_into(models_dir: &Path, id: &str, layout: ModelLayout, source: &Path) -> Result<Copied, String> {
    let custom = models_dir.join(CUSTOM_DIR);
    std::fs::create_dir_all(&custom).map_err(|e| format!("Cannot create the models folder: {e}"))?;
    let relative = if source.is_dir() { format!("{CUSTOM_DIR}/{id}") } else { format!("{CUSTOM_DIR}/{id}.bin") };
    let target = models_dir.join(&relative);
    let staging = custom.join(format!(".importing-{id}"));
    let _ = std::fs::remove_dir_all(&staging);
    let _ = std::fs::remove_file(&staging);
    let size = if source.is_dir() {
        copy_dir(source, &staging)
    } else {
        std::fs::copy(source, &staging)
    }
    .map_err(|e| {
        let _ = std::fs::remove_dir_all(&staging);
        let _ = std::fs::remove_file(&staging);
        format!("Could not copy the model into NexQ's models folder: {e}")
    })?;
    std::fs::rename(&staging, &target).map_err(|e| {
        let _ = std::fs::remove_dir_all(&staging);
        let _ = std::fs::remove_file(&staging);
        format!("Could not finish copying the model: {e}")
    })?;
    // The copy must be recognised as the same kind of model as the original.
    if detect_layout(&target).ok() != Some(layout) {
        let _ = std::fs::remove_dir_all(&target);
        let _ = std::fs::remove_file(&target);
        return Err("The copy of the model did not come out intact. Nothing was added.".to_string());
    }
    Ok(Copied { path: relative, size_bytes: size })
}

/// The entry for a model that passed its check and was copied.
pub fn entry_for(id: String, name: &str, layout: ModelLayout, copied: Copied) -> CustomModel {
    CustomModel {
        id,
        name: name.to_string(),
        engine: layout.engine().to_string(),
        layout,
        live: layout.live(),
        languages: Vec::new(),
        path: copied.path,
        size_bytes: copied.size_bytes,
    }
}

/// The name shown for a file or folder: its name without `.bin`.
pub fn display_name(path: &Path) -> String {
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "Model".to_string());
    name.strip_suffix(".bin").unwrap_or(&name).to_string()
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::path::{Path, PathBuf};

    /// A fresh empty folder for one test.
    pub fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nexq-custom-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    pub fn varint(mut value: u64, out: &mut Vec<u8>) {
        loop {
            let byte = (value & 0x7f) as u8;
            value >>= 7;
            if value == 0 {
                out.push(byte);
                return;
            }
            out.push(byte | 0x80);
        }
    }

    fn field(number: u64, payload: &[u8], out: &mut Vec<u8>) {
        varint(number << 3 | 2, out);
        varint(payload.len() as u64, out);
        out.extend_from_slice(payload);
    }

    /// The bytes of a tiny valid ONNX model (an Identity node) whose graph has these inputs, with
    /// a bulky initializer between the nodes and the inputs the way a real export has weights.
    pub fn fake_onnx(inputs: &[&str]) -> Vec<u8> {
        let mut graph = Vec::new();
        field(1, &[0x0a, 0x01, b'x', 0x12, 0x01, b'y', 0x22, 0x08, b'I', b'd', b'e', b'n', b't', b'i', b't', b'y'], &mut graph);
        field(2, b"fake", &mut graph);
        field(5, &vec![7u8; 5_000], &mut graph);
        for name in inputs {
            let mut info = Vec::new();
            field(1, name.as_bytes(), &mut info);
            field(11, &info, &mut graph);
        }
        let mut info = Vec::new();
        field(1, b"out", &mut info);
        field(12, &info, &mut graph);
        let mut model = Vec::new();
        varint(1 << 3, &mut model);
        varint(8, &mut model);
        field(7, &graph, &mut model);
        field(8, &[0x0a, 0x00, 0x10, 0x11], &mut model);
        model
    }

    /// A `.bin` that starts like a whisper.cpp ggml file.
    pub fn fake_ggml(n_vocab: i32, n_audio_state: i32) -> Vec<u8> {
        let mut bytes = 0x6767_6d6cu32.to_le_bytes().to_vec();
        for value in [n_vocab, 1500, n_audio_state, 8, 6, 448, n_audio_state, 8, 6, 80, 1] {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        bytes.extend_from_slice(&[0u8; 256]);
        bytes
    }

    pub fn write(path: &Path, bytes: &[u8]) {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(path, bytes).unwrap();
    }

    /// A transducer folder whose encoder takes `encoder_inputs`.
    pub fn transducer_dir(dir: &Path, encoder_inputs: &[&str]) {
        write(&dir.join("encoder.onnx"), &fake_onnx(encoder_inputs));
        write(&dir.join("decoder.onnx"), &fake_onnx(&["y"]));
        write(&dir.join("joiner.onnx"), &fake_onnx(&["encoder_out", "decoder_out"]));
        write(&dir.join("tokens.txt"), b"<blk> 0\na 1\n");
    }

    /// A single-file folder whose model takes `inputs`.
    pub fn single_dir(dir: &Path, inputs: &[&str]) {
        write(&dir.join("model.onnx"), &fake_onnx(inputs));
        write(&dir.join("tokens.txt"), b"<blk> 0\na 1\n");
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::*;
    use super::*;

    fn strings(names: &[&str]) -> Vec<String> {
        names.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn a_good_ggml_header_is_a_whisper_model_and_the_vocabulary_tells_english_from_multilingual() {
        assert_eq!(parse_ggml_header(&fake_ggml(51_865, 512)).unwrap(), ModelLayout::WhisperMultilingual);
        assert_eq!(parse_ggml_header(&fake_ggml(51_866, 1280)).unwrap(), ModelLayout::WhisperMultilingual);
        assert_eq!(parse_ggml_header(&fake_ggml(51_864, 384)).unwrap(), ModelLayout::WhisperEnglish);
        for layout in [ModelLayout::WhisperMultilingual, ModelLayout::WhisperEnglish] {
            assert!(layout.live(), "whisper.cpp is Live");
            assert_eq!(layout.engine(), "whisper_cpp");
        }
    }

    #[test]
    fn a_bad_file_is_refused_with_a_reason_the_person_can_act_on() {
        let text = parse_ggml_header(b"this is just some text, not a model at all, no ggml marker here").unwrap_err();
        assert!(text.contains("not a whisper.cpp ggml model"), "{text}");
        assert!(parse_ggml_header(b"GGUF\x03\x00\x00\x00 and more").unwrap_err().contains("GGUF"));
        assert!(parse_ggml_header(b"").unwrap_err().contains("too small"));
        let truncated = &fake_ggml(51_865, 512)[..20];
        assert!(parse_ggml_header(truncated).unwrap_err().contains("cut short"));
        // ggml magic but a different model family.
        let mut other = fake_ggml(32_000, 512);
        assert!(parse_ggml_header(&other).unwrap_err().contains("not a Whisper model"));
        other = fake_ggml(51_865, 999);
        assert!(parse_ggml_header(&other).unwrap_err().contains("unusual size"));
    }

    #[test]
    fn the_inputs_of_an_onnx_graph_are_read_without_loading_it() {
        let dir = temp_dir("inputs");
        let path = dir.join("m.onnx");
        write(&path, &fake_onnx(&["x", "x_lens", "cached_len_0"]));
        assert_eq!(onnx_input_names(&path).unwrap(), strings(&["x", "x_lens", "cached_len_0"]));
        write(&path, b"not an onnx file at all");
        assert!(onnx_input_names(&path).unwrap_err().contains("not a valid ONNX"));
        write(&path, b"");
        assert!(onnx_input_names(&path).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A raw varint, as the protobuf writer lays it out.
    fn raw_varint(value: u64) -> Vec<u8> {
        let mut out = Vec::new();
        varint(value, &mut out);
        out
    }

    /// Runs the parser on `bytes` in memory and returns how long it took too.
    fn parse(bytes: &[u8]) -> (std::io::Result<Vec<String>>, std::time::Duration) {
        let started = std::time::Instant::now();
        let result = onnx_input_names_from(std::io::Cursor::new(bytes.to_vec()), bytes.len() as u64);
        (result, started.elapsed())
    }

    fn refused(bytes: &[u8]) {
        let (result, took) = parse(bytes);
        assert!(result.is_err(), "{bytes:?} should be refused, got {result:?}");
        assert!(took < std::time::Duration::from_secs(2), "took {took:?}");
    }

    /// A model whose graph is `graph`.
    fn model_with_graph(graph: &[u8]) -> Vec<u8> {
        let mut bytes = vec![0x3a];
        bytes.extend(raw_varint(graph.len() as u64));
        bytes.extend_from_slice(graph);
        bytes
    }

    #[test]
    fn a_well_formed_graph_still_parses_from_memory() {
        let (result, _) = parse(&fake_onnx(&["a", "b"]));
        assert_eq!(result.unwrap(), strings(&["a", "b"]));
    }

    #[test]
    fn a_huge_length_is_refused_before_anything_is_allocated_or_skipped() {
        // ModelProto.graph (field 7) claiming u64::MAX, i64::MAX + 1 (negative as i64), 1 TiB.
        for len in [u64::MAX, i64::MAX as u64, i64::MAX as u64 + 1, 1 << 40] {
            let mut bytes = vec![0x3a];
            bytes.extend(raw_varint(len));
            bytes.extend([1, 2, 3]);
            refused(&bytes);
        }
        // A skipped length-delimited field (field 2, producer) with a wrapping length: used to seek backwards.
        for len in [i64::MAX as u64 + 1, u64::MAX] {
            let mut bytes = vec![0x12];
            bytes.extend(raw_varint(len));
            refused(&bytes);
        }
        // The same wrapping length inside the graph.
        let mut graph = vec![0x1a];
        graph.extend(raw_varint(u64::MAX - 2));
        refused(&model_with_graph(&graph));
        // A graph input (field 11) asking for gigabytes.
        let mut graph = vec![0x5a];
        graph.extend(raw_varint(3 << 30));
        refused(&model_with_graph(&graph));
    }

    #[test]
    fn a_varint_that_never_ends_is_refused() {
        refused(&[0xff; 64]);
        refused(&[0x3a, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]);
    }

    #[test]
    fn truncated_messages_are_refused() {
        let full = fake_onnx(&["x", "x_lens"]);
        for cut in [1, 2, 3, 10, 100, 5_000, full.len() - 10, full.len() / 2] {
            let (result, took) = parse(&full[..cut]);
            assert!(result.is_err(), "cut at {cut}");
            assert!(took < std::time::Duration::from_secs(2));
        }
        // A graph that says it is longer than the file.
        let mut bytes = vec![0x3a];
        bytes.extend(raw_varint(100));
        bytes.extend([0x5a, 0x03, 0x0a, 0x01, b'x']);
        refused(&bytes);
        // An input whose name is longer than the input: no name, so no inputs, so refused.
        let mut info = vec![0x0a];
        info.extend(raw_varint(1 << 30));
        let mut graph = vec![0x5a];
        graph.extend(raw_varint(info.len() as u64));
        graph.extend(info);
        refused(&model_with_graph(&graph));
    }

    #[test]
    fn a_field_or_input_reaching_past_its_graph_is_refused() {
        // Graph of 4 bytes whose input claims 10 bytes, with plenty of file left.
        let mut bytes = vec![0x3a, 0x04, 0x5a, 0x0a, 0x0a, 0x01];
        bytes.extend(vec![b'x'; 64]);
        refused(&bytes);
        // A fixed64 field with only 3 bytes of graph left.
        let mut bytes = vec![0x3a, 0x04, 0x09, 1, 2, 3];
        bytes.extend(vec![0u8; 64]);
        refused(&bytes);
    }

    #[test]
    fn deeply_nested_or_endless_fields_end_quickly_in_an_error() {
        // Nested length-delimited messages are skipped, never entered, so depth costs nothing.
        let mut nested = vec![0x0a, 0x00];
        for _ in 0..10_000 {
            let mut outer = vec![0x0a];
            outer.extend(raw_varint(nested.len() as u64));
            outer.extend(nested);
            nested = outer;
        }
        let mut graph = vec![0x1a];
        graph.extend(raw_varint(nested.len() as u64));
        graph.extend(nested);
        refused(&model_with_graph(&graph));
        // Zero-length fields in a row: each one still has to read its tag.
        let mut zeros = Vec::new();
        for _ in 0..200_000 {
            zeros.extend([0x1a, 0x00]);
        }
        refused(&model_with_graph(&zeros));
        // A flood of one-byte fields at the top level, past the field cap.
        let mut flood = Vec::with_capacity(2 * (MAX_FIELDS as usize + 10));
        for _ in 0..MAX_FIELDS as usize + 10 {
            flood.extend([0x08, 0x00]);
        }
        refused(&flood);
    }

    #[test]
    fn tags_with_field_number_zero_or_group_wire_types_are_refused() {
        refused(&[0x00, 0x00]);
        refused(&[0x0b, 0x00]);
        refused(&[0x0c, 0x00]);
        refused(&[0x0e, 0x00]);
        refused(&[0x0f, 0x00]);
        let mut bytes = vec![0x3a, 0x03, 0x00, 0x00, 0x00];
        bytes.extend(vec![0u8; 8]);
        refused(&bytes);
    }

    #[test]
    fn every_prefix_and_byte_flip_of_a_real_model_ends_without_hanging() {
        let full = fake_onnx(&["x", "x_lens", "cached_len_0"]);
        let started = std::time::Instant::now();
        for cut in 0..full.len().min(400) {
            let _ = parse(&full[..cut]);
        }
        for at in 0..60 {
            for flip in [0x01u8, 0x80, 0xff] {
                let mut copy = full.clone();
                copy[at] ^= flip;
                let _ = parse(&copy);
            }
        }
        assert!(started.elapsed() < std::time::Duration::from_secs(10));
    }

    #[test]
    fn a_ggml_header_with_extreme_numbers_is_refused_not_trusted() {
        let mut head = fake_ggml(51_865, 512);
        head[4..8].copy_from_slice(&i32::MIN.to_le_bytes());
        assert!(parse_ggml_header(&head).is_err());
        let mut head = fake_ggml(51_865, 512);
        head[12..16].copy_from_slice(&i32::MAX.to_le_bytes());
        assert!(parse_ggml_header(&head).is_err());
        assert!(parse_ggml_header(&[0u8; 3]).is_err());
        assert!(parse_ggml_header(&0x6767_6d6cu32.to_le_bytes()).is_err());
    }

    #[test]
    fn transducer_and_single_file_layouts_are_told_apart_by_the_encoder_inputs() {
        let nemotron = strings(&["audio_signal", "length", "cache_last_channel", "cache_last_time", "cache_last_channel_len"]);
        assert_eq!(classify_transducer(&nemotron).unwrap(), ModelLayout::Nemotron);
        assert_eq!(classify_transducer(&strings(&["audio_signal", "length"])).unwrap(), ModelLayout::NemoTdt);
        let zipformer = strings(&["x", "x_lens", "cached_len_0", "cached_avg_0", "cached_key_0"]);
        assert_eq!(classify_transducer(&zipformer).unwrap(), ModelLayout::Zipformer);
        let offline = classify_transducer(&strings(&["x", "x_lens"])).unwrap_err();
        assert!(offline.contains("not a streaming model"), "{offline}");

        assert_eq!(classify_single(&strings(&["audio_signal", "length"])).unwrap(), ModelLayout::NemoCtc);
        let sense_voice = classify_single(&strings(&["x", "x_length", "language", "text_norm"])).unwrap_err();
        assert!(sense_voice.contains("SenseVoice"), "{sense_voice}");
    }

    #[test]
    fn live_or_files_only_follows_the_layout() {
        for layout in [ModelLayout::Zipformer, ModelLayout::Nemotron, ModelLayout::WhisperMultilingual, ModelLayout::WhisperEnglish] {
            assert!(layout.live(), "{layout:?}");
        }
        for layout in [ModelLayout::NemoTdt, ModelLayout::NemoCtc] {
            assert!(!layout.live(), "{layout:?}");
        }
        assert_eq!(ModelLayout::Zipformer.engine(), "ort_streaming");
        assert_eq!(ModelLayout::Nemotron.engine(), "ort_streaming");
        assert_eq!(ModelLayout::NemoCtc.engine(), "parakeet_tdt");
        assert_eq!(ModelLayout::NemoTdt.engine(), "parakeet_tdt");
    }

    #[test]
    fn folders_and_files_are_detected_end_to_end() {
        let root = temp_dir("detect");

        let nemotron = root.join("nemotron");
        transducer_dir(&nemotron, &["audio_signal", "length", "cache_last_channel", "cache_last_time", "cache_last_channel_len"]);
        assert_eq!(detect_layout(&nemotron).unwrap(), ModelLayout::Nemotron);

        let zipformer = root.join("zip");
        transducer_dir(&zipformer, &["x", "x_lens", "cached_len_0", "cached_avg_0"]);
        assert_eq!(detect_layout(&zipformer).unwrap(), ModelLayout::Zipformer);

        // Archives often nest the model one folder down.
        let nested = root.join("nested");
        transducer_dir(&nested.join("inner"), &["audio_signal", "length"]);
        assert_eq!(detect_layout(&nested).unwrap(), ModelLayout::NemoTdt);

        let ctc = root.join("ctc");
        single_dir(&ctc, &["audio_signal", "length"]);
        assert_eq!(detect_layout(&ctc).unwrap(), ModelLayout::NemoCtc);

        let sense = root.join("sense");
        single_dir(&sense, &["x", "x_length", "language", "text_norm"]);
        assert!(detect_layout(&sense).unwrap_err().contains("NeMo CTC layout"));

        let empty = root.join("empty");
        std::fs::create_dir_all(&empty).unwrap();
        let message = detect_layout(&empty).unwrap_err();
        assert!(message.contains("encoder, decoder and joiner") && message.contains("model.onnx"), "{message}");

        let bin = root.join("ggml-test.bin");
        write(&bin, &fake_ggml(51_865, 768));
        assert_eq!(detect_layout(&bin).unwrap(), ModelLayout::WhisperMultilingual);
        let junk = root.join("junk.bin");
        write(&junk, b"hello world, this is not a model");
        assert!(detect_layout(&junk).unwrap_err().contains("not a whisper.cpp ggml model"));
        let lone = root.join("encoder.onnx");
        write(&lone, &fake_onnx(&["x"]));
        assert!(detect_layout(&lone).unwrap_err().contains("folder"));
        let gguf = root.join("m.gguf");
        write(&gguf, b"GGUF");
        assert!(detect_layout(&gguf).unwrap_err().contains("GGUF"));
        assert!(detect_layout(&root.join("missing.bin")).unwrap_err().contains("does not exist"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn ids_are_readable_unique_and_carry_what_the_provider_needs() {
        let a = make_id(ModelLayout::WhisperMultilingual, "My Fine-Tune v2.bin", "a");
        let b = make_id(ModelLayout::WhisperMultilingual, "My Fine-Tune v2.bin", "b");
        assert_ne!(a, b);
        assert!(a.starts_with("custom-whisper-ml-my-fine-tune-v2-"), "{a}");
        assert!(is_custom_id(&a) && is_custom_multilingual_whisper(&a));
        assert!(is_custom_multilingual_whisper(&format!("{a}.bin")));
        let english = make_id(ModelLayout::WhisperEnglish, "base.en", "a");
        assert!(is_custom_id(&english) && !is_custom_multilingual_whisper(&english));
        assert!(!is_custom_id("tiny") && !is_custom_id("parakeet-tdt-0.6b-v3-int8"));
        assert!(make_id(ModelLayout::NemoCtc, "???", "x").starts_with("custom-nemo-ctc-model-"));
        assert!(make_id(ModelLayout::Zipformer, &"x".repeat(200), "x").len() < 80);
    }

    #[test]
    fn importing_copies_the_model_and_removing_deletes_the_copy_and_the_entry() {
        let root = temp_dir("import");
        let models = root.join("models");
        std::fs::create_dir_all(&models).unwrap();

        // A whisper file.
        let source = root.join("ggml-mine.bin");
        write(&source, &fake_ggml(51_865, 512));
        let layout = detect_layout(&source).unwrap();
        let id = make_id(layout, &display_name(&source), "t");
        let copied = copy_into(&models, &id, layout, &source).unwrap();
        assert_eq!(copied.path, format!("custom/{id}.bin"));
        assert!(models.join(&copied.path).is_file());
        let mut list = CustomModels::load(&models);
        assert!(list.all().is_empty());
        list.add(entry_for(id.clone(), &display_name(&source), layout, copied)).unwrap();

        // A folder, with sample audio that is not copied.
        let folder = root.join("my-nemotron");
        transducer_dir(&folder, &["audio_signal", "length", "cache_last_channel"]);
        write(&folder.join("test_wavs").join("0.wav"), b"RIFF");
        let layout2 = detect_layout(&folder).unwrap();
        let id2 = make_id(layout2, &display_name(&folder), "t");
        let copied2 = copy_into(&models, &id2, layout2, &folder).unwrap();
        assert!(models.join(&copied2.path).join("encoder.onnx").is_file());
        assert!(!models.join(&copied2.path).join("test_wavs").exists());
        list.add(entry_for(id2.clone(), &display_name(&folder), layout2, copied2)).unwrap();

        // Both survive a restart, with what the spec asks to persist.
        let reloaded = CustomModels::load(&models);
        assert_eq!(reloaded.all().len(), 2);
        let whisper = reloaded.get("whisper_cpp", &id).unwrap();
        assert!(whisper.live && whisper.languages.is_empty() && whisper.name == "ggml-mine");
        let nemotron = reloaded.get("ort_streaming", &id2).unwrap();
        assert!(nemotron.live && nemotron.layout == ModelLayout::Nemotron);
        assert!(reloaded.get("parakeet_tdt", &id2).is_none(), "an id belongs to one engine");
        assert!(reloaded.path_of("whisper_cpp", &id).unwrap().is_file());
        assert!(!models.join(CUSTOM_DIR).read_dir().unwrap().any(|e| e.unwrap().file_name().to_string_lossy().starts_with(".importing")));

        // Remove deletes the copy and the entry, and leaves the original alone.
        let mut list = reloaded;
        list.remove("whisper_cpp", &id).unwrap();
        assert!(!models.join(format!("custom/{id}.bin")).exists());
        assert!(source.is_file());
        list.remove("ort_streaming", &id2).unwrap();
        assert!(!models.join(format!("custom/{id2}")).exists());
        assert!(list.remove("ort_streaming", &id2).is_err());
        assert!(CustomModels::load(&models).all().is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn an_old_install_has_no_list_and_a_list_entry_without_its_files_is_dropped() {
        let root = temp_dir("old");
        assert!(CustomModels::load(&root).all().is_empty());
        write(&root.join(CUSTOM_FILE), b"{ not json");
        assert!(CustomModels::load(&root).all().is_empty());
        write(&root.join(CUSTOM_FILE), br#"{"models":[{"id":"custom-whisper-ml-gone-abc123","name":"gone","engine":"whisper_cpp","layout":"whisper_multilingual","live":true,"path":"custom/gone.bin","size_bytes":1}]}"#);
        assert!(CustomModels::load(&root).all().is_empty(), "the file was deleted by hand");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_saved_path_that_leaves_the_custom_folder_is_never_loaded_or_deleted() {
        let root = temp_dir("escape");
        let outside = temp_dir("escape-outside");
        write(&outside.join("precious.txt"), b"keep me");
        write(&root.join("custom/fine.bin"), b"x");
        write(&root.join("other/engine.bin"), b"x");
        let entry = |id: &str, path: &str| {
            format!(r#"{{"id":"{id}","name":"n","engine":"whisper_cpp","layout":"whisper_multilingual","live":true,"path":{},"size_bytes":1}}"#, serde_json::to_string(path).unwrap())
        };
        let absolute = outside.to_string_lossy().to_string();
        let entries = [
            entry("custom-a", &absolute),
            entry("custom-b", "custom/../../escape-outside"),
            entry("custom-c", "../escape-outside"),
            entry("custom-d", "other/engine.bin"),
            entry("custom-e", "custom"),
            entry("custom-f", "custom/fine.bin"),
        ];
        write(&root.join(CUSTOM_FILE), format!(r#"{{"models":[{}]}}"#, entries.join(",")).as_bytes());
        let mut models = CustomModels::load(&root);
        let ids: Vec<_> = models.all().iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["custom-f"], "only the entry inside the custom folder loads");
        assert!(outside.join("precious.txt").is_file());
        // Even an entry that got into the list some other way is not deleted.
        models.models.push(serde_json::from_str(&entry("custom-g", &absolute)).unwrap());
        assert!(models.remove("whisper_cpp", "custom-g").is_err());
        assert!(outside.join("precious.txt").is_file());
        models.remove("whisper_cpp", "custom-f").unwrap();
        assert!(!root.join("custom/fine.bin").exists());
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside);
    }
}
