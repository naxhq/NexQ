//! The official v4 PyTorch streamer runs in a private process per side. The
//! bundled CPU ONNX Runtime and the INT8 sessions stay completely independent.
use super::LiveStream;
use serde::Deserialize;
use std::{
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Reply {
    Ready(String),
    Delta(String),
    Error(String),
}

fn python() -> Result<PathBuf, String> {
    let root = std::env::home_dir()
        .ok_or("Missing home directory")?
        .join(".nexq/gigaam-v4-cuda");
    Ok(root.join(if cfg!(windows) {
        "Scripts/python.exe"
    } else {
        "bin/python"
    }))
}

pub(super) struct CudaStream {
    child: Child,
    replies: mpsc::Receiver<Result<Reply, String>>,
    samples_per_step: usize,
    pending: Vec<u8>,
    first: bool,
    text: String,
}

impl CudaStream {
    pub(super) fn open(path: &Path, context_ms: u32) -> Result<Self, String> {
        let mut command = Command::new(python()?);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = command
            .args(["-I", "-c", include_str!("cuda.py")])
            .arg(path)
            .arg(context_ms.to_string())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        let stdout = child.stdout.take().ok_or("Missing CUDA output")?;
        let (tx, replies) = mpsc::sync_channel(1);
        let stream = Self {
            child,
            replies,
            samples_per_step: context_ms as usize * 16,
            pending: Vec::new(),
            first: true,
            text: String::new(),
        };
        // A stalled driver must not hold up meeting shutdown indefinitely.
        thread::Builder::new()
            .name("gigaam-cuda-output".into())
            .spawn(move || {
                for line in BufReader::new(stdout).lines() {
                    let reply = line
                        .map_err(|e| e.to_string())
                        .and_then(|line| serde_json::from_str(&line).map_err(|e| e.to_string()));
                    if tx.send(reply).is_err() {
                        break;
                    }
                }
            })
            .map_err(|e| e.to_string())?;
        let Reply::Ready(device) = stream.reply(90)? else {
            return Err("Missing CUDA startup confirmation".into());
        };
        log::info!("GigaAM v4 FP16 CUDA ready on {device}, {context_ms} ms");
        Ok(stream)
    }

    fn reply(&self, seconds: u64) -> Result<Reply, String> {
        match self
            .replies
            .recv_timeout(Duration::from_secs(seconds))
            .map_err(|e| e.to_string())??
        {
            Reply::Error(reason) => Err(reason),
            reply => Ok(reply),
        }
    }

    // Length-prefixed little-endian PCM. Zero length flushes and resets both
    // recurrent states. The Python API publishes only the new suffix.
    fn send(&mut self, size: usize) -> Result<(), String> {
        let stdin = self.child.stdin.as_mut().ok_or("Missing CUDA input")?;
        stdin
            .write_all(&(size as u32).to_le_bytes())
            .and_then(|_| stdin.write_all(&self.pending[..size]))
            .map_err(|e| e.to_string())?;
        self.pending.drain(..size);
        let Reply::Delta(delta) = self.reply(15)? else {
            return Err("Unexpected CUDA response".into());
        };
        self.text.push_str(&delta);
        Ok(())
    }
}

impl LiveStream for CudaStream {
    fn accept(&mut self, pcm: &[i16], final_chunk: bool) -> Result<(), String> {
        self.pending
            .extend(pcm.iter().flat_map(|sample| sample.to_le_bytes()));
        // The first non-centred 20 ms FFT needs one extra 10 ms hop.
        loop {
            let size = 2 * (self.samples_per_step + if self.first { super::HOP } else { 0 });
            if self.pending.len() < size {
                break;
            }
            self.send(size)?;
            self.first = false;
        }
        if final_chunk {
            if !self.pending.is_empty() {
                self.send(self.pending.len())?;
            }
            self.send(0)?;
        }
        Ok(())
    }

    fn text(&self) -> String {
        self.text.trim_start().to_owned()
    }

    fn reset(&mut self) -> Result<(), String> {
        self.first = true;
        self.text.clear();
        Ok(())
    }
}

impl Drop for CudaStream {
    fn drop(&mut self) {
        self.child.stdin.take();
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
