"""One local, stateful GigaAM v4 E2E RNN-T stream per capture source."""

import hashlib
import json
import os
from pathlib import Path
import struct
import sys


def load_stream(weights, interval):
    import torch
    from gigaam import GigaAMASR, GigaAMStreaming
    from omegaconf import OmegaConf
    from safetensors.torch import load_file

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable")
    torch.set_num_threads(1)
    root = Path(sys.prefix)
    config = (root / "config.json").read_bytes()
    # Hydra instantiates classes named by this config. Only accept the pinned config.
    if hashlib.sha256(config).hexdigest() != "05bc09964ee47e29c1e926ef01d70978e3d686d102f1ca0324067bead88682ca":
        raise ValueError("Unexpected GigaAM v4 config")
    cfg = OmegaConf.create(json.loads(config)["cfg"])
    cfg.head = cfg.heads.e2e
    cfg.decoding = cfg.decodings.e2e
    # SentencePiece on Windows can't open some non-ASCII absolute paths.
    weights = str(Path(weights).resolve())
    os.chdir(root)
    cfg.decoding.model_path = "e2e_tokenizer.model"
    cfg.encoder_autocast_dtype = "float16"
    model = GigaAMASR(cfg)
    model.encoder.half()
    # The official checkpoint has an FP16 encoder and FP32 RNN-T heads.
    # Keep only the punctuated head, as in the INT8 export.
    state = {
        key.removeprefix("model.").replace("heads.e2e.", "head."): value
        for key, value in load_file(weights).items()
        if not key.startswith("model.heads.raw.")
    }
    model.load_state_dict(state, strict=True)
    model.eval().cuda()
    if any(not p.is_cuda or p.dtype != torch.float16 for p in model.encoder.parameters()):
        raise RuntimeError("Expected FP16 encoder on CUDA")
    stream = GigaAMStreaming(model, future_context_ms=interval)
    # Fail before capture starts if this GPU can't execute the actual kernels.
    stream.transcribe_partial(torch.zeros(interval * 16 + 160))
    torch.cuda.synchronize()
    stream.reset_state()
    return stream


def serve():
    stream = load_stream(sys.argv[1], int(sys.argv[2]))
    import torch

    print(json.dumps({"ready": torch.cuda.get_device_name(0)}), flush=True)
    source = sys.stdin.buffer
    while header := source.read(4):
        size, = struct.unpack("<I", header)
        if size:
            data = bytearray(source.read(size))
            if len(data) != size:
                raise EOFError("Incomplete audio packet")
            audio = torch.frombuffer(data, dtype=torch.int16).float().div_(32768)
            delta = stream.transcribe_partial(audio).text
        else:
            delta = stream.flush().text
            stream.reset_state()
        print(json.dumps({"delta": delta}), flush=True)


if __name__ == "__main__":
    try:
        serve()
    except Exception as error:
        print(json.dumps({"error": str(error)}), flush=True)
        sys.exit(1)
