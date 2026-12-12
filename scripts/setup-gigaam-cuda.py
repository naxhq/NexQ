"""Install the optional GigaAM v4 CUDA runtime. Model weights stay in NexQ's picker."""

import argparse
import hashlib
import os
from pathlib import Path
import site
import subprocess
import sys
import urllib.request
import venv


ROOT = Path.home() / ".nexq" / "gigaam-v4-cuda"
MODEL = "https://huggingface.co/ai-sage/GigaAM-v4/resolve/180301a192bb45bc2b2ca122e0d4aab24ffe7a96"
PACKAGE = "https://codeload.github.com/salute-developers/GigaAM/zip/323ca6982c2238f9a7dd728e769dce09e1bcb908"


def fetch(url, name, digest):
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch for {name}")
    path = ROOT / name
    path.write_bytes(data)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--system-torch", action="store_true",
                        help="Reuse this Python installation's CUDA torch and torchaudio")
    args = parser.parse_args()
    if sys.platform not in ("win32", "linux") or not (3, 10) <= sys.version_info[:2] <= (3, 13):
        parser.error("Use Python 3.10–3.13 on Windows or Linux with NVIDIA CUDA")
    venv.create(ROOT, with_pip=True, system_site_packages=args.system_torch)
    python = ROOT / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    # -I also hides pip --user installs. Opt in only with --system-torch.
    packages = Path(subprocess.check_output(
        [python, "-I", "-c", "import sysconfig; print(sysconfig.get_path('purelib'))"],
        text=True).strip())
    user_site = packages / "nexq-system-torch.pth"
    if args.system_torch:
        user_site.write_text(site.getusersitepackages() + "\n")
    else:
        user_site.unlink(missing_ok=True)
    pip = [python, "-I", "-m", "pip", "install", "--disable-pip-version-check"]
    if not args.system_torch:
        subprocess.check_call([*pip, "--index-url", "https://download.pytorch.org/whl/cu124",
                               "torch==2.6.0", "torchaudio==2.6.0"])
    subprocess.check_call([python, "-I", "-c",
                           "import torch, torchaudio; print(torch.cuda.get_device_name(0))"])
    # Streaming PyTorch inference doesn't need the ONNX export dependencies.
    subprocess.check_call([*pip, "hydra-core==1.3.2", "numpy>=2,<3", "soundfile",
                           "sentencepiece==0.2.1", "tqdm", "safetensors>=0.5,<1"])
    archive = fetch(PACKAGE, "gigaam.zip",
                    "ebf5be9583bca7f1da466497be1c389f1d0a1b21e20c14ef0fe0ebab06acdea5")
    subprocess.check_call([*pip, "--no-deps", str(archive)])
    archive.unlink()
    fetch(f"{MODEL}/config.json", "config.json",
          "05bc09964ee47e29c1e926ef01d70978e3d686d102f1ca0324067bead88682ca")
    fetch(f"{MODEL}/e2e_tokenizer.model", "e2e_tokenizer.model",
          "f547bcb38e071694ef1ddb25d9d40c86b4ab88cd0b16ab9fd52f27dd52c48e39")
    subprocess.check_call([python, "-I", "-c", "import gigaam, safetensors.torch"])
    print(f"GigaAM CUDA runtime ready in {ROOT}")


if __name__ == "__main__":
    main()
