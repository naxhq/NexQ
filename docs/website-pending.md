# Website updates waiting

Changes from past releases that the owner chose not to put on the website yet. They are offered again after the next release (see "Website after a release" in CLAUDE.md). Remove an item once it ships.

Format: `- vX.Y.Z: what changed → section(s) it would touch`

- Next release: meeting detection on macOS 14 or later and Linux (PR 316) → Download (`needs` for Linux) and the FAQ answer on Linux still say it is not on Linux yet, in all 8 languages; translated docs: getting-started and meeting-detection
- Next release: screenshots and screen text on macOS and Linux (PR 317), macOS 12.3 is the new minimum → `fact3` says "into Ask on Windows", the shortcut list says "Windows only", Download needs the macOS version and still lists capture as missing on Linux, in all 8 languages; translated docs: keyboard-shortcuts, claude-subscription and getting-started
- Next release: the Windows uninstaller also deletes saved API keys when someone ticks "Also delete my meetings, recordings, settings and API keys" → docs only: a line under API keys in `ai-providers` and `troubleshooting`, plus their translations
- Next release: a voice note that could not be saved now survives closing NexQ (it is stored on the PC until it is saved or discarded) → docs only: the "Voice notes" section of `keyboard-shortcuts` in the 7 translated guides still says quitting drops it and that nothing is written to disk
