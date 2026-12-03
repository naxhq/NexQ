const fs = require("fs");
const p = "src/workspace/contextStates.test.tsx";
let s = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const rep = (a, b, all = false) => {
  if (!s.includes(a)) throw new Error("missing: " + a);
  s = all ? s.split(a).join(b) : s.replace(a, b);
};
rep("/Using 0 of 24k tokens/", "/About 0 of 24k tokens [(]estimate[)]/", true);
rep("/Using 640 of 24k tokens/", "/About 664 of 24k tokens [(]estimate[)]/");
rep("/Using 740 of 24k tokens/", "/About 764 of 24k tokens [(]estimate[)]/", true);
rep("// 100 for the instructions, 640 for the note", "// 100 for the instructions, 640 and a 24 token wrapper for the note");
rep('expect(row(container, "Meetings")).toBe("3 meetings");', 'expect(row(container, "Meetings")).toBe("3 recaps sent · 3 meetings");');
rep("/next answer will see: 0 of 24k/", "/next answer will see: About 0 of 24k/");
rep("/next answer will see: 740 of 24k/", "/next answer will see: About 764 of 24k/", true);
// the Documents rows of the estimated states (the 'after a chat' state keeps its mocked 640)
const lines = s.split("\n");
let seenAfterChat = false;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes("after a chat: the chat's own numbers")) seenAfterChat = true;
  if (lines[i].includes('expect(row(container, "Documents")).toBe("640");')) {
    const isAfterChatTest = seenAfterChat && i < lines.findIndex((l) => l.includes("has the same legend"));
    if (!isAfterChatTest) lines[i] = lines[i].replace('"640"', '"664"');
  }
}
s = lines.join("\n");
fs.writeFileSync(p, s.replace(/\n/g, "\r\n"));
