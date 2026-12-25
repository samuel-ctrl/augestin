import { hasSegment, type VideoSegment } from "./videoSegment";

const VIMEO_HOSTNAMES = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);

const VIDEO_ID_REGEX = /^\d+$/;

// Unlisted videos carry a privacy hash, either after the id (vimeo.com/{id}/{hash})
// or as ?h= on player links. The player refuses an unlisted video without it.
const HASH_REGEX = /^[0-9a-f]{6,}$/i;

// A numeric segment straight after one of these is a showcase, album, live
// event, channel or group id, not a video id.
const NON_VIDEO_PARENTS = new Set(["showcase", "album", "event", "channels", "groups"]);

// Share links can carry a start time as a fragment: #t=90, #t=90s, #t=1m30s.
const START_TIME_REGEX = /^#t=((?:\d+h)?(?:\d+m)?(?:\d+s?)?)$/;

function getVimeoVideo(url: string): { id: string; hash: string | null } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!VIMEO_HOSTNAMES.has(parsed.hostname)) return null;

  // Covers vimeo.com/{id}, /{id}/{hash}, /channels/{name}/{id},
  // /groups/{name}/videos/{id}, /showcase/{sid}/video/{id}, /manage/videos/{id}
  // and player.vimeo.com/video/{id}. Scans forward so an all-digit hash after
  // the id is never mistaken for the id.
  const segments = parsed.pathname.split("/").filter(Boolean);
  for (let i = 0; i < segments.length; i++) {
    if (!VIDEO_ID_REGEX.test(segments[i])) continue;
    if (i > 0 && NON_VIDEO_PARENTS.has(segments[i - 1])) continue;

    const hash = parsed.searchParams.get("h") ?? segments[i + 1] ?? null;
    return { id: segments[i], hash: hash && HASH_REGEX.test(hash) ? hash : null };
  }
  return null;
}

export function isVimeoUrl(url: string): boolean {
  return getVimeoVideo(url) !== null;
}

export function toVimeoEmbedUrl(url: string, segment?: VideoSegment | null): string {
  const video = getVimeoVideo(url);
  if (!video) return "";

  // dnt=1 stops the player setting tracking cookies, as youtube-nocookie does
  // for YouTube. The cost is that the video owner's Vimeo stats don't count it.
  let embedUrl = `https://player.vimeo.com/video/${video.id}?${video.hash ? `h=${video.hash}&` : ""}dnt=1`;

  // A topic's segment replaces any start time in the link. The embed URL can
  // only set the start (Vimeo ignores start_time/end_time here); VideoPlayer
  // holds the end through the player's message API.
  if (hasSegment(segment)) {
    if (segment.start) embedUrl += `#t=${segment.start}s`;
  } else {
    const start = new URL(url).hash.match(START_TIME_REGEX)?.[1];
    if (start) embedUrl += `#t=${start}`;
  }

  return embedUrl;
}
