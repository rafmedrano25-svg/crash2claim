/**
 * Scheduled publishing check (Netlify Scheduled Function, hourly)
 * -----------------------------------------------------------------
 * Reads /story-status.json from the live site. For every story that
 * is still "upcoming" and whose publishDate has arrived, it asks
 * YouTube (oEmbed) whether the video is now public. If any is, it
 * triggers a Netlify rebuild via a build hook; the build
 * (tools/build.js) then verifies it again, saves the video's own
 * thumbnail, and publishes the story page, sitemap entry and
 * structured data. It also rebuilds when a live story still has no
 * VideoObject uploadDate and the channel's YouTube feed now lists
 * that video's publication time. If nothing changed, it does nothing.
 *
 * Schedule: netlify.toml  [functions."publish-check"] schedule
 * Environment variable:
 *   NETLIFY_BUILD_HOOK_URL   build hook URL for the production branch
 *                            (Netlify > Site configuration > Build &
 *                            deploy > Build hooks). Required.
 * Scheduled functions only run on the published (production) deploy.
 *
 * Backup trigger: .github/workflows/publish-stories.yml runs the same
 * check hourly on GitHub and, when a story goes live, pushes the
 * rebuilt files to main (Netlify then deploys). It needs no Netlify
 * settings, so stories still publish if this hook is missing.
 * -----------------------------------------------------------------
 */

function todayIn(timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

exports.handler = async function () {
  const site = process.env.URL || "https://crash2claim.com";
  const hook = process.env.NETLIFY_BUILD_HOOK_URL;
  try {
    const res = await fetch(`${site}/story-status.json?ts=${Date.now()}`);
    if (!res.ok) throw new Error(`story-status.json ${res.status}`);
    const status = await res.json();
    const today = todayIn(status.timeZone || "America/New_York");

    const due = Object.entries(status.stories || {}).filter(([, s]) => !s.live && (!s.publishDate || s.publishDate <= today));
    const nowPublic = [];
    for (const [slug, s] of due) {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + s.youtubeId)}`);
      if (r.ok) nowPublic.push(slug);
    }

    // Live stories whose real YouTube publication time wasn't known at
    // publish time (VideoObject needs it): rebuild once the feed has it.
    const undated = Object.entries(status.stories || {}).filter(([, s]) => s.live && !s.uploadDate);
    if (undated.length && status.youtubeChannelId) {
      const f = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(status.youtubeChannelId)}`);
      const xml = f.ok ? await f.text() : "";
      for (const [slug, s] of undated) if (xml.includes(`<yt:videoId>${s.youtubeId}</yt:videoId>`)) nowPublic.push(slug);
    }

    if (!nowPublic.length) {
      console.log(`publish-check: nothing to publish (${due.length} due, still private)`);
      return { statusCode: 200, body: "nothing to publish" };
    }
    if (!hook) {
      console.error("publish-check: videos are public but NETLIFY_BUILD_HOOK_URL is not set:", nowPublic.join(", "));
      return { statusCode: 500, body: "build hook not configured" };
    }
    const b = await fetch(`${hook}?trigger_title=${encodeURIComponent("Publish stories: " + nowPublic.join(", "))}`, { method: "POST" });
    console.log(`publish-check: triggered rebuild for ${nowPublic.join(", ")} (${b.status})`);
    return { statusCode: 200, body: "rebuild triggered" };
  } catch (e) {
    console.error("publish-check failed:", e.message);
    return { statusCode: 500, body: "error" };
  }
};
