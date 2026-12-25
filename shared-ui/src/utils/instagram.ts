const INSTAGRAM_HOSTNAMES = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
  "instagr.am",
  "www.instagr.am",
]);

// The path segment before a shortcode, mapped to the path Instagram serves its
// embed at. Reels embed under /reel/; posts and old IGTV links under /p/.
const EMBED_PATH_BY_KIND: Record<string, "reel" | "p"> = {
  reel: "reel",
  reels: "reel",
  p: "p",
  tv: "p",
};

const SHORTCODE_REGEX = /^[A-Za-z0-9_-]{5,64}$/;

function getInstagramPost(url: string): { embedPath: "reel" | "p"; shortcode: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!INSTAGRAM_HOSTNAMES.has(parsed.hostname)) return null;

  // Covers /reel/{code}, /reels/{code}, /p/{code}, /tv/{code}, and the newer
  // share format /{username}/reel/{code}. /reels/audio/{id} is an audio page.
  const segments = parsed.pathname.split("/").filter(Boolean);
  for (let i = 0; i < segments.length - 1; i++) {
    const embedPath = EMBED_PATH_BY_KIND[segments[i]];
    const candidate = segments[i + 1];
    if (embedPath && candidate !== "audio" && SHORTCODE_REGEX.test(candidate)) {
      return { embedPath, shortcode: candidate };
    }
  }
  return null;
}

export function isInstagramUrl(url: string): boolean {
  return getInstagramPost(url) !== null;
}

export function toInstagramEmbedUrl(url: string): string {
  const post = getInstagramPost(url);
  if (!post) return "";
  // Only the /embed/ page may be framed: the post page itself sends
  // X-Frame-Options: DENY. Share-link query strings (igsh, bqrl) are tracking
  // and are dropped.
  return `https://www.instagram.com/${post.embedPath}/${post.shortcode}/embed/`;
}
