import { isGoogleDriveUrl } from "./googleDrive";
import { isInstagramUrl } from "./instagram";

/**
 * The part of a video a topic shows, in whole seconds. A missing start means
 * "from the beginning", a missing end "to the end". Both missing: the whole video.
 */
export interface VideoSegment {
  start?: number | null;
  end?: number | null;
}

export function hasSegment(segment: VideoSegment | null | undefined): segment is VideoSegment {
  return !!segment && (segment.start != null || segment.end != null);
}

/**
 * "90", "1:30" or "1:02:30" to seconds. Returns null for blank input and NaN
 * for anything that is not a time.
 */
export function parseTimecode(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(value)) return NaN;
  const parts = value.split(":").map(Number);
  // Every part after the first is minutes or seconds.
  if (parts.slice(1).some((part) => part >= 60)) return NaN;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** 75 to "1:15", 3930 to "1:05:30". */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** "1:00 – 5:00", or "1:00 to the end" when there is no end. */
export function formatSegment(segment: VideoSegment): string {
  const start = formatTimecode(segment.start ?? 0);
  return segment.end != null ? `${start} – ${formatTimecode(segment.end)}` : `${start} to the end`;
}

/**
 * Whether the player can hold playback to a segment for this URL. Google
 * Drive and Instagram embeds take no start or end and expose no player API,
 * so for them the segment can only be shown as text beside the full video.
 */
export function canPlaySegment(url: string): boolean {
  return !isGoogleDriveUrl(url) && !isInstagramUrl(url);
}
