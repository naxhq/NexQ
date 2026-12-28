# Third-party notices

NexQ is MIT licensed ([LICENSE](LICENSE)). It includes or links the software below. Each keeps its own license. This list covers the components added in 3.2.0 and 3.3.0, and the Linux build. The full list of Rust dependencies is in `src-tauri/Cargo.lock`, and each crate's license is in its own package.

## Included in the app

| Component | What NexQ uses it for | License | Source |
|-----------|-----------------------|---------|--------|
| Silero VAD v5.1.2 | Finds speech and pauses for the local speech engines. The model file is built into NexQ, so nothing is downloaded | MIT | [snakers4/silero-vad](https://github.com/snakers4/silero-vad) |
| 3D-Speaker CAM++ speaker model (`3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx`, ONNX export from the sherpa-onnx speaker-recognition release) | Tells voices apart for "Tell speakers apart on this PC". About 28 MB, downloaded the first time the setting is turned on and checked against a fixed checksum; it runs through the same ONNX Runtime as the speech models | Apache-2.0 | [modelscope/3D-Speaker](https://github.com/modelscope/3D-Speaker) and [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) |
| libopus | Encodes and decodes the Opus audio of meeting recordings. Built into NexQ through the `libopus_sys` crate | BSD 3-Clause | [opus-codec.org](https://opus-codec.org/) and [xiph/opus](https://github.com/xiph/opus) |
| LibriSpeech speed-check clip | About 24 seconds of read English speech (two test-clean utterances joined with 0.3 s of silence, no other processing) that NexQ decodes to time a speech model on your PC. Built into NexQ. The recordings are LibriVox readings in the public domain; the corpus is by V. Panayotov, G. Chen, D. Povey and S. Khudanpur ("Librispeech: an ASR corpus based on public domain audio books", ICASSP 2015) | CC BY 4.0 | [openslr.org/12](https://www.openslr.org/12/) and [creativecommons.org/licenses/by/4.0](https://creativecommons.org/licenses/by/4.0/) |

## Downloaded speech models

These are not part of the app. NexQ downloads each one only when you ask for it in Settings, checks it against a fixed checksum, and runs it through the ONNX Runtime it already includes.

| Model | What NexQ uses it for | License | Source |
|-------|-----------------------|---------|--------|
| GigaAM v4 Streaming INT8 | Live Russian and English transcription on your PC (about 250 MB). The model and code are by Salute Devices (SberDevices); the ONNX INT8 export that NexQ downloads is a third-party repackaging of the same weights, pinned to one commit | MIT | [ai-sage/GigaAM-v4](https://huggingface.co/ai-sage/GigaAM-v4), [salute-developers/GigaAM](https://github.com/salute-developers/GigaAM) and the [ONNX INT8 export](https://huggingface.co/Tdhdcd/gigaam-v4-rnnt-stream-int8-onnx) |
| Orukeet v0.1.0 (INT8) | Transcription of 25 European languages on your PC (about 464 MB). A fine-tune of NVIDIA Parakeet TDT 0.6B v3 by Oruk, which asks that its license and the attribution to NVIDIA are kept (both are in the archive) | CC BY-SA 4.0 | [oruk/orukeet](https://huggingface.co/oruk/orukeet) and [creativecommons.org/licenses/by-sa/4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Cohere Transcribe 2 Nano (4-bit ONNX) | Transcription of 14 languages on your PC (about 546 MB). The model is by Cohere and Cohere Labs; the ONNX export that NexQ downloads is the ONNX Community's 4-bit conversion of the same weights, pinned to one commit | Apache-2.0 | [CohereLabs/cohere-transcribe-2.0-nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) and the [ONNX export](https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX) |

## Rust crates added in 3.2.0

| Crate | What NexQ uses it for | License | Source |
|-------|-----------------------|---------|--------|
| `ogg` | Reads and writes the Ogg container of recordings | BSD 3-Clause | [RustAudio/ogg](https://github.com/RustAudio/ogg) |
| `libopus_sys` | Builds and links libopus | MIT | [cijiugechu/libopus_sys](https://github.com/cijiugechu/libopus_sys) |
| `trash` | Moves expired recordings to the Recycle Bin | MIT | [ArturKovacs/trash](https://github.com/ArturKovacs/trash) |
| `toml_edit` | Adds NexQ to Codex's settings file without changing the rest of the file | MIT or Apache-2.0 | [toml-rs/toml](https://github.com/toml-rs/toml) |
| `hyper-util` | Reads the system proxy setting and decides which requests use it | MIT | [hyperium/hyper-util](https://github.com/hyperium/hyper-util) |
| `tokio-socks` | Connects through SOCKS5 proxies | MIT | [sticnarf/tokio-socks](https://github.com/sticnarf/tokio-socks) |
| `base64` | Encodes proxy sign-in details and other small pieces of data | MIT or Apache-2.0 | [marshallpierce/rust-base64](https://github.com/marshallpierce/rust-base64) |
| `icalendar` | Reads the calendar file behind a calendar link (Google, Outlook) | MIT or Apache-2.0 | [hoodie/icalendar-rs](https://github.com/hoodie/icalendar-rs) |
| `rrule` | Works out the dates of repeating events | MIT or Apache-2.0 | [fmeringdal/rust-rrule](https://github.com/fmeringdal/rust-rrule) |
| `chrono-tz` | Time zone rules, so an event shows at the right local time | MIT or Apache-2.0 | [chronotope/chrono-tz](https://github.com/chronotope/chrono-tz) |

## Rust crates added in 3.3.0

| Crate | What NexQ uses it for | License | Source |
|-------|-----------------------|---------|--------|
| `symphonia` (with its `symphonia-*` codec and format crates, version 0.5.5, unmodified) | Reads the audio of a file you add as a meeting (WAV, MP3, AAC, ALAC, FLAC, Vorbis, Ogg, MP4, MKV) | MPL-2.0 | [pdeljanov/Symphonia](https://github.com/pdeljanov/Symphonia) |
| `wasapi` | Captures the audio of one chosen app (Them) through Windows per-application loopback | MIT | [HEnquist/wasapi-rs](https://github.com/HEnquist/wasapi-rs) |
| `extended` | Reads 80-bit sample rates in AIFF-style headers (used by `symphonia`) | MIT | [depp/extended-rs](https://github.com/depp/extended-rs) |
| `arrayvec` | Small fixed-size vectors (used by `symphonia`) | MIT or Apache-2.0 | [bluss/arrayvec](https://github.com/bluss/arrayvec) |
| `lazy_static` | Lazily built tables (used by `symphonia`) | MIT or Apache-2.0 | [rust-lang-nursery/lazy-static.rs](https://github.com/rust-lang-nursery/lazy-static.rs) |

The `symphonia` crates are under the Mozilla Public License 2.0, a file-level license. NexQ uses them as published, without changes; their source code is at the repository above (tag v0.5.5) and the license text is at <https://www.mozilla.org/MPL/2.0/>.

## Linux (beta) build

The Linux build adds the Rust crates below, and its AppImage carries system libraries. NexQ uses them as published, without changes.

| Crate | What NexQ uses it for | License | Source |
|-------|-----------------------|---------|--------|
| `pipewire`, `libspa`, `pipewire-sys`, `libspa-sys` (version 0.10.1) | Records what plays to your output device (the other side of the call) through PipeWire, by way of the `cpal` audio library | MIT | [pipewire-rs](https://gitlab.freedesktop.org/pipewire/pipewire-rs) |
| `dbus-secret-service` (version 4.2.0) | Keeps your API keys in the Secret Service of your desktop (GNOME Keyring, KWallet, KeePassXC) | MIT or Apache-2.0 | [open-source-cooperative/dbus-secret-service](https://github.com/open-source-cooperative/dbus-secret-service) |
| `dbus`, `libdbus-sys` (version 0.9.12 and 0.2.7) | Talks to the Secret Service over D-Bus (used by `dbus-secret-service`) | MIT or Apache-2.0 | [diwic/dbus-rs](https://github.com/diwic/dbus-rs) |
| `hkdf`, `hmac`, `num`, `num-bigint`, `num-iter`, `num-rational` | Encrypt the key exchange with the Secret Service (used by `dbus-secret-service`) | MIT or Apache-2.0 | [RustCrypto/KDFs](https://github.com/RustCrypto/KDFs), [RustCrypto/MACs](https://github.com/RustCrypto/MACs) and [rust-num/num](https://github.com/rust-num/num) |
| `system-deps`, `cfg-expr`, `target-lexicon`, `annotate-snippets`, `anstyle`, `unicode-width`, `cookie-factory` | Build-time helpers that find the PipeWire libraries and read their headers (used by `pipewire-sys` and `libspa-sys`) | MIT or Apache-2.0 | [gdesmott/system-deps](https://github.com/gdesmott/system-deps) and the crates' own pages on crates.io |

The AppImage is built with `linuxdeploy`, which copies the shared libraries NexQ is linked against into the file, so it runs on systems that don't have them. Which ones it copies depends on the system it was built on; they can include the following. They keep their own licenses and NexQ does not change them: WebKitGTK (LGPL-2.1 and BSD), GTK 3, GLib and librsvg (LGPL-2.1 or later), libayatana-appindicator (LGPL-3.0), libdbus (AFL-2.1 or GPL-2.0 or later) and libpipewire (MIT). The ONNX Runtime library NexQ ships with every build (MIT) is in the AppImage, the `.deb` and the `.rpm` alike. The `.deb` and `.rpm` packages carry no other system library: they ask your system for PipeWire and D-Bus (`libpipewire-0.3-0` and `libdbus-1-3`, or `pipewire-libs` and `dbus-libs`). The source code of the LGPL libraries is available from your distribution and from each project: [webkitgtk.org](https://webkitgtk.org/), [gtk.org](https://www.gtk.org/) and [gitlab.gnome.org](https://gitlab.gnome.org/GNOME).

## License texts

The texts below are copied word for word from each project's own license file, with its copyright line. The version in each heading is the one NexQ builds with. The app links to this file under **Settings > About > Open source licenses**.

toml_edit, base64, arrayvec, lazy_static, dbus-secret-service and dbus are offered under MIT or Apache-2.0. NexQ uses them under the MIT license, given here. The Apache-2.0 text is at <https://www.apache.org/licenses/LICENSE-2.0>.

### Silero VAD 5.1.2 (MIT)

Source: <https://github.com/snakers4/silero-vad>, file `LICENSE` at tag v5.1.2.

```text
MIT License

Copyright (c) 2020-present Silero Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### libopus (BSD 3-Clause)

Source: <https://github.com/xiph/opus>, file `COPYING`, as bundled in the `libopus_sys` crate.

```text
Copyright 2001-2023 Xiph.Org, Skype Limited, Octasic,
                    Jean-Marc Valin, Timothy B. Terriberry,
                    CSIRO, Gregory Maxwell, Mark Borgerding,
                    Erik de Castro Lopo, Mozilla, Amazon

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

- Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

- Neither the name of Internet Society, IETF or IETF Trust, nor the
names of specific contributors, may be used to endorse or promote
products derived from this software without specific prior written
permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER
OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

Opus is subject to the royalty-free patent licenses which are
specified at:

Xiph.Org Foundation:
https://datatracker.ietf.org/ipr/1524/

Microsoft Corporation:
https://datatracker.ietf.org/ipr/1914/

Broadcom Corporation:
https://datatracker.ietf.org/ipr/1526/

```

### ogg 0.9.2 (BSD 3-Clause)

Source: <https://github.com/RustAudio/ogg>, file `LICENSE`.

```text
NOTE:
The full list of contributors can be obtained by looking
at the VCS log (originally, this crate was git versioned,
there you can do "git shortlog -sn" for this task).

License text
------------
Copyright (c) 2016-2017 est31 <MTest31@outlook.com> and contributors
Copyright (c) 2002-2015 Xiph.org Foundation

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

- Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

- Neither the name of the Xiph.org Foundation nor the names of its
contributors may be used to endorse or promote products derived from
this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL THE FOUNDATION
OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

```

### libopus_sys 0.4.0 (MIT)

Source: <https://github.com/cijiugechu/libopus_sys>, file `LICENSE`.

```text
MIT License

Copyright (c) 2024 nemurubaka

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### trash 5.4.0 (MIT)

Source: <https://github.com/ArturKovacs/trash>, file `LICENSE.txt`.

```text
Copyright 2019 Artúr Barnabás Kovács

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

```

### toml_edit 0.25.17 (MIT)

Source: <https://github.com/toml-rs/toml>, file `LICENSE-MIT`.

```text
Copyright (c) Individual contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

### hyper-util 0.1.21 (MIT)

Source: <https://github.com/hyperium/hyper-util>, file `LICENSE`.

```text
Copyright (c) 2023-2025 Sean McArthur

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

```

### tokio-socks 0.5.3 (MIT)

Source: <https://github.com/sticnarf/tokio-socks>, file `LICENSE`.

```text
MIT License

Copyright (c) 2018 Yilin Chen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

### base64 0.22.1 (MIT)

Source: <https://github.com/marshallpierce/rust-base64>, file `LICENSE-MIT`.

```text
The MIT License (MIT)

Copyright (c) 2015 Alice Maz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### wasapi 0.28.0 (MIT)

Source: <https://github.com/HEnquist/wasapi-rs>, file `LICENSE.txt`.

```text
Copyright (c) 2020 Henrik Enquist

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### extended 0.1.0 (MIT)

Source: <https://github.com/depp/extended-rs>, file `LICENSE.txt`.

```text
Copyright 2022 Dietrich Epp

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### arrayvec 0.7.9 (MIT)

Source: <https://github.com/bluss/arrayvec>, file `LICENSE-MIT`.

```text
Copyright (c) Ulrik Sverdrup "bluss" 2015-2023

Permission is hereby granted, free of charge, to any
person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the
Software without restriction, including without
limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software
is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice
shall be included in all copies or substantial portions
of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

### lazy_static 1.5.1 (MIT)

Source: <https://github.com/rust-lang-nursery/lazy-static.rs>, file `LICENSE-MIT`.

```text
Permission is hereby granted, free of charge, to any
person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the
Software without restriction, including without
limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software
is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice
shall be included in all copies or substantial portions
of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

### pipewire-rs 0.10.1 (MIT)

Source: <https://gitlab.freedesktop.org/pipewire/pipewire-rs>, file `LICENSE`. The same text covers `pipewire`, `libspa`, `pipewire-sys` and `libspa-sys`.

```text
Copyright The pipewire-rs Contributors.

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice (including the next
paragraph) shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

### dbus-secret-service 4.2.0 (MIT)

Source: <https://github.com/open-source-cooperative/dbus-secret-service>, file `LICENSE-MIT`.

```text
Copyright (c) 2016 secret-service Developers

Permission is hereby granted, free of charge, to any
person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the
Software without restriction, including without
limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software
is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice
shall be included in all copies or substantial portions
of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

### dbus 0.9.12 (MIT)

Source: <https://github.com/diwic/dbus-rs>, file `LICENSE-MIT`. The same text covers `libdbus-sys`.

```text
Copyright (c) 2014-2018 David Henningsson <diwic@ubuntu.com> and other contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### LibriSpeech speed-check clip (CC BY 4.0)

The clip is a derivative of two utterances of the LibriSpeech ASR corpus (test-clean), by V. Panayotov, G. Chen, D. Povey and S. Khudanpur, "Librispeech: an ASR corpus based on public domain audio books", ICASSP 2015, <https://www.openslr.org/12/>. The corpus is licensed under Creative Commons Attribution 4.0 International (CC BY 4.0), <https://creativecommons.org/licenses/by/4.0/>. Changes: two utterances were joined with 0.3 s of silence; no other processing. The audio itself comes from LibriVox readings, which are in the public domain.
