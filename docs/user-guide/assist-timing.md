# Adjust Auto-Answer during a meeting

Open the arrow next to **Assist**. The switch shares its saved value with **Settings → AI Actions**. Enable question detection in Settings first. Switching Auto-Answer off cancels a pending wait. Manual Assist remains available.

- **GigaAM silence** controls how much continuous silence finalizes a speech segment. Changing it updates both live GigaAM channels even with Auto-Answer off. The default is 1,000 ms. Shorter pauses may split a sentence.
- **Answer delay** controls how long to wait after a detected question. More speech or changing the delay restarts that wait. The default is 1,500 ms. A value of zero schedules the answer immediately. Engines that report turn boundaries keep using those signals.

These settings persist between meetings. They do not change the model or the time it takes to generate a response.
