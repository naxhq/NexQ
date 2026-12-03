# GigaAM Streaming

Select **GigaAM Streaming** for the microphone or system-audio side in Meeting Audio settings and select Russian or English for that side. The engine runs locally and emits interim and final text. Each audio source has its own streaming state.

Open **Settings → STT Providers → GigaAM Streaming** and download the model. NexQ downloads the INT8 ONNX export into its own models directory, verifies its SHA-256, and activates it after extraction. The original model is [ai-sage/GigaAM-v4](https://huggingface.co/ai-sage/GigaAM-v4); the ready-to-run export is [Tdhdcd/gigaam-v4-rnnt-stream-int8-onnx](https://huggingface.co/Tdhdcd/gigaam-v4-rnnt-stream-int8-onnx).

In **Audio & Devices**, each source using GigaAM has its own processing interval: 160 ms (default), 320 ms, or 640 ms. The interval controls how much audio is processed per step, not the total end-to-end delay. Changing it during a meeting restarts the audio capture.
