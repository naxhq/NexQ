#!/usr/bin/env bash
# Source before building NexQ on Linux:  source scripts/linux-env.sh
#
# src-tauri/.cargo/config.toml carries Windows defaults for LIBCLANG_PATH and
# CMAKE_GENERATOR. Cargo's [env] never overrides variables that are already
# set, so exporting Linux values here wins.

# libclang (bindgen for whisper-rs and PipeWire): llvm-config first, then the
# usual distro locations (Debian/Ubuntu, Fedora, Arch).
_has_libclang() { compgen -G "$1/libclang*.so*" >/dev/null 2>&1; }
if [[ -z "${LIBCLANG_PATH:-}" ]] || ! _has_libclang "${LIBCLANG_PATH}"; then
  for _dir in \
    "$(llvm-config --libdir 2>/dev/null || true)" \
    /usr/lib/x86_64-linux-gnu \
    /usr/lib64 \
    /usr/lib \
    /usr/lib/llvm-*/lib; do
    if [[ -n "${_dir}" ]] && _has_libclang "${_dir}"; then
      export LIBCLANG_PATH="${_dir}"
      break
    fi
  done
  unset _dir
fi
_has_libclang "${LIBCLANG_PATH:-}" || \
  echo "⚠ libclang not found — install clang (Debian/Ubuntu: apt install libclang-dev, Fedora: dnf install clang-devel, Arch: pacman -S clang)" >&2
unset -f _has_libclang

# Ninja when installed (faster), else CMake's default Makefiles.
if command -v ninja >/dev/null 2>&1; then
  export CMAKE_GENERATOR="Ninja"
else
  export CMAKE_GENERATOR="Unix Makefiles"
fi
