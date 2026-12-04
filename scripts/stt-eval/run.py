#!/usr/bin/env python3
"""Runs one ignored eval test of the compiled test binary and reports the CPU time and the peak memory
of that process (Windows). Standard library only.

  python -I scripts/stt-eval/run.py --exe <nexq_lib-*.exe> --test eval_ort_wav --env NEXQ_EVAL_MODEL_DIR=... --env ...

The test binary is the one `cargo test --release --lib --no-run` prints. NEXQ_REQUIRE_ORT=1 is set.
"""
import argparse
import ctypes
import ctypes.wintypes as wt
import json
import os
import subprocess
import sys
import time


class Counters(ctypes.Structure):
    _fields_ = [("cb", wt.DWORD), ("PageFaultCount", wt.DWORD), ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t)]


def filetime(ft):
    return ((ft.dwHighDateTime << 32) | ft.dwLowDateTime) / 1e7


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--exe", required=True)
    p.add_argument("--test", required=True)
    p.add_argument("--env", action="append", default=[])
    p.add_argument("--log")
    p.add_argument("--json", help="write the measured wall/CPU/peak memory here")
    a = p.parse_args()
    env = dict(os.environ, NEXQ_REQUIRE_ORT="1")
    for item in a.env:
        k, v = item.split("=", 1)
        env[k] = v
    started = time.time()
    proc = subprocess.Popen([a.exe, a.test, "--exact", "--ignored", "--nocapture", "--test-threads=1"], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    out, _ = proc.communicate()
    wall = time.time() - started
    kernel32, psapi = ctypes.windll.kernel32, ctypes.windll.psapi
    handle = wt.HANDLE(int(proc._handle))
    create, exit_, kern, user = (wt.FILETIME() for _ in range(4))
    kernel32.GetProcessTimes(handle, ctypes.byref(create), ctypes.byref(exit_), ctypes.byref(kern), ctypes.byref(user))
    counters = Counters()
    counters.cb = ctypes.sizeof(counters)
    psapi.GetProcessMemoryInfo.argtypes = [wt.HANDLE, ctypes.POINTER(Counters), wt.DWORD]
    psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb)
    cpu = filetime(kern) + filetime(user)
    info = {"exit": proc.returncode, "wall_secs": wall, "cpu_secs": cpu, "peak_working_set_mb": counters.PeakWorkingSetSize / 1048576}
    if a.log:
        open(a.log, "w", encoding="utf-8").write(out)
    tail = "\n".join(out.strip().splitlines()[-6:])
    print(tail)
    print(json.dumps(info))
    if a.json:
        open(a.json, "w", encoding="utf-8").write(json.dumps(info))
    return proc.returncode


if __name__ == "__main__":
    sys.exit(main())
