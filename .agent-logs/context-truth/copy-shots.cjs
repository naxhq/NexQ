const fs = require("fs");
const src = "C:/Users/Vahid/.claude/projects/D--VahidVibeProject-NexQ/ca37f0c2-d278-408a-ade3-341563002673/tool-results/mcp-Claude_Browser-blob-";
const shots = {
  "en-both-legend": "1796328860970-jximnd",
  "en-both-estimate-help": "1796328863536-i4h2n2",
  "en-both-always-sent-help": "1796328868121-7tvm15",
  "en-empty": "1796328880650-k092yo",
  "en-folders": "1796328880650-4dzary",
  "en-note": "1796328889377-duqf9b",
  "en-chat": "1796328889377-8wfvtm",
  "de-both": "1796328898129-d72vuq",
  "ja-both": "1796328898129-ylydn9",
};
for (const [name, id] of Object.entries(shots)) {
  fs.copyFileSync(src + id + ".jpg", ".agent-logs/context-truth/" + name + ".jpg");
}
console.log(fs.readdirSync(".agent-logs/context-truth").filter((f) => f.endsWith(".jpg")).join("\n"));
