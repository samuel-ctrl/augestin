import { hasSegment, type VideoSegment } from "./videoSegment";

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTNAMES = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const YOUTUBE_PATH_PREFIXES = ["/shorts/", "/embed/", "/live/", "/v/"];

export function getYouTubeId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  let candidate: string | null = null;

  if (parsed.hostname === "youtu.be") {
    candidate = parsed.pathname.split("/")[1] ?? null;
  } else if (YOUTUBE_HOSTNAMES.has(parsed.hostname)) {
    candidate = parsed.searchParams.get("v");
    if (!candidate) {
      const prefix = YOUTUBE_PATH_PREFIXES.find((p) => parsed.pathname.startsWith(p));
      if (prefix) {
        candidate = parsed.pathname.slice(prefix.length).split("/")[0];
      }
    }
  }

  return candidate && YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
}

export function isYouTubeUrl(url: string): boolean {
  return getYouTubeId(url) !== null;
}

/** A start timestamp pasted into the link: ?t=90, ?t=90s or ?start=90. */
function startFromLink(url: string): number | null {
  try {
    const parsed = new URL(url);
    const t = parsed.searchParams.get("t") || parsed.searchParams.get("start");
    const seconds = t ? parseInt(t, 10) : NaN;
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export function toYouTubeEmbedUrl(url: string, segment?: VideoSegment | null): string {
  const id = getYouTubeId(url);
  if (!id) return "";

  // enablejsapi=1 lets the parent page send player commands over postMessage.
  // The student portal's eye-break overlay uses it to pause a lesson before
  // blocking the screen — without it the video plays on behind the overlay
  // and the student loses twenty seconds of the explanation.
  let embedUrl = `https://www.youtube-nocookie.com/embed/${id}?rel=0&enablejsapi=1`;

  // A topic's segment replaces any timestamp in the link. YouTube honours
  // both start and end natively, and replays from start after the end.
  const start = hasSegment(segment) ? segment.start ?? null : startFromLink(url);
  if (start && start > 0) embedUrl += `&start=${start}`;
  if (hasSegment(segment) && segment.end != null) embedUrl += `&end=${segment.end}`;

  return embedUrl;
}
