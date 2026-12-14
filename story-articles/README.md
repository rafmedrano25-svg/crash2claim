# Story articles

One Markdown file per story, named after its slug in `story-library.js`:
`story-articles/<slug>.md`. `tools/build.js` turns it into the full
editorial article under the video on `/stories/<slug>`. Stories without
a file keep the short "About this story" block.

An article for a scheduled story can be added ahead of time: it stays
hidden (the page keeps its "coming soon" layout) until the video is
public and the story goes live, then appears automatically.

Write each article from the participant's real interview material (for
example their Riverside newsletter). Keep their facts and voice, never
add injuries, losses, settlement amounts or insurance outcomes they
didn't describe, and paraphrase any quote you can't verify word for word.

```
---
seoTitle: Rear-Ended at a Crosswalk: Max's Story | Crash2Claim
metaDescription: 140–160 characters summarising the story for search results.
headline: Rear-Ended at a Crosswalk: Max's Story
subheadline: One sentence shown under the headline.
published: 2026-12-15
---
## First section heading

Short paragraphs, separated by a blank line. Internal links:
[auto insurance guide](/resources/auto-insurance).

> A verified direct quote, word for word (shown with the orange accent line).

## Next section heading
...
```

The build stops if a file contains HTML or entities such as `&#x20;`,
uses `#` instead of `##` for a heading, or doesn't match a story slug.
