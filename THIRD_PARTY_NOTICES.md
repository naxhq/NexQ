# Third-party notices

NexQ is MIT licensed ([LICENSE](LICENSE)). It includes or links the software below. Each keeps its own license. This list covers the components added in 3.2.0. The full list of Rust dependencies is in `src-tauri/Cargo.lock`, and each crate's license is in its own package.

## Included in the app

| Component | What NexQ uses it for | License | Source |
|-----------|-----------------------|---------|--------|
| Silero VAD v5.1.2 | Finds speech and pauses for the local speech engines. The model file is built into NexQ, so nothing is downloaded | MIT | [snakers4/silero-vad](https://github.com/snakers4/silero-vad) |
| 3D-Speaker CAM++ speaker model (`3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx`, ONNX export from the sherpa-onnx speaker-recognition release) | Tells voices apart for "Tell speakers apart on this PC". About 28 MB, downloaded the first time the setting is turned on and checked against a fixed checksum; it runs through the same ONNX Runtime as the speech models | Apache-2.0 | [modelscope/3D-Speaker](https://github.com/modelscope/3D-Speaker) and [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) |
| libopus | Encodes and decodes the Opus audio of meeting recordings. Built into NexQ through the `libopus_sys` crate | BSD 3-Clause | [opus-codec.org](https://opus-codec.org/) and [xiph/opus](https://github.com/xiph/opus) |

## Rust crates added in 3.2.0

| Crate | What NexQ uses it for | License | Source |
|-------|-----------------------|---------|--------|
| `ogg` | Reads and writes the Ogg container of recordings | BSD 3-Clause | [RustAudio/ogg](https://github.com/RustAudio/ogg) |
| `libopus_sys` | Builds and links libopus | MIT | [cijiugechu/libopus_sys](https://github.com/cijiugechu/libopus_sys) |
| `trash` | Moves expired recordings to the Recycle Bin | MIT | [ArturKovacs/trash](https://github.com/ArturKovacs/trash) |
| `toml_edit` | Adds NexQ to Codex's settings file without changing the rest of the file | MIT or Apache-2.0 | [toml-rs/toml](https://github.com/toml-rs/toml) |
| `hyper-util` | Reads the system proxy setting and decides which requests use it | MIT | [hyperium/hyper-util](https://github.com/hyperium/hyper-util) |
| `tokio-socks` | Connects through SOCKS5 proxies | MIT | [sticnarf/tokio-socks](https://github.com/sticnarf/tokio-socks) |

## Licenses

**MIT.** Permission is granted to use, copy, modify and distribute the software, free of charge, as long as the copyright notice and this permission notice are kept. The software is provided "as is", without warranty. The full text of each license is in the source linked above.

**BSD 3-Clause.** Redistribution and use, with or without changes, are permitted if the copyright notice, the list of conditions and the disclaimer are kept, and the names of the authors are not used to endorse derived products. The software is provided "as is", without warranty.

**Apache-2.0.** The full text is at <https://www.apache.org/licenses/LICENSE-2.0>.

The copyright notice of libopus (Xiph.Org, Skype Limited, Octasic, Jean-Marc Valin, Timothy B. Terriberry, CSIRO, Gregory Maxwell, Mark Borgerding, Erik de Castro Lopo, Mozilla, Amazon) is in `COPYING` of the [libopus source](https://github.com/xiph/opus/blob/main/COPYING).
