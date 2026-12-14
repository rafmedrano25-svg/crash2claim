#!/usr/bin/env node
/**
 * Writes COPY-DECK.md from concepts/*.json, so the Meta copy, the on-image
 * copy and the angle for every concept live in one reviewed source.
 *
 *   node tools/copydeck.js
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const campaign = JSON.parse(fs.readFileSync(path.join(ROOT, "campaign.json"), "utf8"));
const concepts = fs.readdirSync(path.join(ROOT, "concepts")).filter((f) => f.endsWith(".json")).sort()
  .map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(ROOT, "concepts", f), "utf8")) }));

const plain = (s) => String(s).replace(/\[\[(.+?)\]\]/g, "$1").replace(/\n/g, " ");
const quote = (s) => s.split("\n").map((l) => "> " + l).join("\n");

let md = `# Crash2Claim static Meta ads: copy deck

Generated from \`concepts/*.json\` by \`node tools/copydeck.js\`. Edit the JSON, not this file.

Campaign: ${campaign.campaign}. Placements: Facebook and Instagram feed (1:1, 4:5) and Stories / Reels (9:16).

**On-image disclosure on every ad:** ${campaign.disclaimer}
Photographic concepts add "Illustrative image."

| # | Concept | On-image CTA | Meta headline | Meta CTA button |
|---|---|---|---|---|
${concepts.map((c) => `| ${c.concept.split(" — ")[0]} | ${c.concept.split(" — ")[1]} | ${plain(c.copy.cta)} | ${c.meta.headline} | ${c.meta.cta_button} |`).join("\n")}

`;

for (const c of concepts) {
  const copy = c.copy;
  md += `---

## ${c.concept}

![${c.concept}](exports/${c.id}/${c.id}_1080x1350.png)

**Format:** ${c.format}
**Files:** \`exports/${c.id}/\` (1080×1080, 1080×1350, 1080×1920) · template \`templates/${c.template}\` · config \`concepts/${c.file}\`

### Marketing angle
${c.angle}

### On-image copy
- **Headline:** ${plain(copy.headline)}
${copy.sub ? `- **Supporting message:** ${plain(copy.sub)}\n` : ""}${copy.deck ? `- **Standfirst:** ${plain(copy.deck)}\n` : ""}${copy.points ? `- **List:** ${copy.points.map(plain).join(" / ")}\n` : ""}${copy.steps ? `- **Steps:** ${copy.steps.map((s, i) => `${i + 1}. ${plain(s.text)}`).join(" ")}\n` : ""}- **CTA:** ${plain(copy.cta)}

### Meta ad copy
**Primary text**

${quote(c.meta.primary_text)}

- **Headline:** ${c.meta.headline}
- **Description:** ${c.meta.description}
- **CTA button:** ${c.meta.cta_button}

`;
}
fs.writeFileSync(path.join(ROOT, "COPY-DECK.md"), md);
console.log("wrote COPY-DECK.md");
