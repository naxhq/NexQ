const fs = require("fs");
const M = { es: "{{count}} de recapitulaciones enviadas", fr: "{{count}} de récapitulatifs envoyés", "pt-BR": "{{count}} de recapitulações enviadas" };
for (const [l, v] of Object.entries(M)) {
  const p = "src/i18n/locales/" + l + "/context.json";
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  const out = {};
  for (const [k, x] of Object.entries(j.voiceprint.legend)) {
    out[k] = x;
    if (k === "recapsSent_one") out.recapsSent_many = v;
  }
  j.voiceprint.legend = out;
  fs.writeFileSync(p, JSON.stringify(j, null, 2).replace(/\n/g, "\r\n") + "\r\n");
}
