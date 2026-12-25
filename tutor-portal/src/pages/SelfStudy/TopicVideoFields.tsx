import type { Topic } from "@shared";
import { canPlaySegment, formatSegment, formatTimecode, parseTimecode } from "@shared";

/** The segment inputs as typed: times are text until the form is saved. */
export interface SegmentInput {
  enabled: boolean;
  startText: string;
  endText: string;
}

export const NO_SEGMENT: SegmentInput = { enabled: false, startText: "", endText: "" };

export function segmentInputFromTopic(topic: Pick<Topic, "video_start_seconds" | "video_end_seconds">): SegmentInput {
  const start = topic.video_start_seconds ?? null;
  const end = topic.video_end_seconds ?? null;
  if (start === null && end === null) return NO_SEGMENT;
  return {
    enabled: true,
    startText: start !== null ? formatTimecode(start) : "",
    endText: end !== null ? formatTimecode(end) : "",
  };
}

/** The segment in seconds, or what is wrong with the inputs. Off means the whole video. */
export function readSegmentInput(input: SegmentInput): { start: number | null; end: number | null; error: string | null } {
  const none = { start: null, end: null };
  if (!input.enabled) return { ...none, error: null };
  const start = parseTimecode(input.startText);
  const end = parseTimecode(input.endText);
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return { ...none, error: "Use a time like 1:30 or 1:02:30." };
  }
  if (start === null && end === null) {
    return { ...none, error: "Enter a start time, an end time, or both." };
  }
  if (end !== null && end <= (start ?? 0)) {
    return { ...none, error: "The end time must be after the start time." };
  }
  return { start, end, error: null };
}

function describeTopicSegment(topic: Topic): string {
  const start = topic.video_start_seconds ?? null;
  const end = topic.video_end_seconds ?? null;
  return start === null && end === null ? "whole video" : formatSegment({ start, end });
}

function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 48) + (url.length > 56 ? "…" : "");
}

interface TopicVideoFieldsProps {
  videoUrl: string;
  onVideoUrlChange: (url: string) => void;
  segment: SegmentInput;
  onSegmentChange: (segment: SegmentInput) => void;
  /** The book's other topics, to offer their videos for reuse. */
  otherTopics: Topic[];
  inputClass: string;
}

export default function TopicVideoFields({
  videoUrl,
  onVideoUrlChange,
  segment,
  onSegmentChange,
  otherTopics,
  inputClass,
}: TopicVideoFieldsProps) {
  const url = videoUrl.trim();

  // One entry per distinct URL, in topic order, naming every topic using it.
  const reusable = new Map<string, Topic[]>();
  for (const topic of [...otherTopics].sort((a, b) => a.position - b.position)) {
    if (topic.video_url) reusable.set(topic.video_url, [...(reusable.get(topic.video_url) ?? []), topic]);
  }
  const sharingThisUrl = url ? reusable.get(url) ?? [] : [];

  const reuse = (chosenUrl: string) => {
    if (!chosenUrl) return;
    onVideoUrlChange(chosenUrl);
    // Splitting one recording across topics usually continues where the last
    // part ended, so offer that as the start.
    const ends = (reusable.get(chosenUrl) ?? [])
      .map((t) => t.video_end_seconds)
      .filter((end): end is number => typeof end === "number");
    if (ends.length > 0) {
      onSegmentChange({ enabled: true, startText: formatTimecode(Math.max(...ends)), endText: "" });
    }
  };

  const parsed = readSegmentInput(segment);
  const trimmable = canPlaySegment(url);

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Video URL (optional)</label>
        <input
          type="url"
          value={videoUrl}
          onChange={(e) => onVideoUrlChange(e.target.value)}
          placeholder="YouTube, Vimeo, Instagram or Google Drive link"
          className={inputClass}
        />
        <p className="mt-1 text-xs text-gray-400">
          YouTube, Vimeo, Instagram (public posts only), Google Drive, or any direct video URL. Students must watch to complete this topic.
        </p>
      </div>

      {reusable.size > 0 && (
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Or reuse a video from another topic</label>
          <select value="" onChange={(e) => reuse(e.target.value)} className={inputClass}>
            <option value="">Choose a video…</option>
            {[...reusable.entries()].map(([reuseUrl, topics]) => (
              <option key={reuseUrl} value={reuseUrl}>
                {topics.map((t) => `${t.title} (${describeTopicSegment(t)})`).join(", ")} · {shortUrl(reuseUrl)}
              </option>
            ))}
          </select>
        </div>
      )}

      {sharingThisUrl.length > 0 && (
        <p className="text-xs text-gray-500">
          This video is also used in:{" "}
          {sharingThisUrl.map((t) => `${t.title} (${describeTopicSegment(t)})`).join(", ")}
        </p>
      )}

      {url && (
        <div className="rounded-lg border border-gray-200 p-3 space-y-3">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={segment.enabled}
              onChange={(e) => onSegmentChange({ ...segment, enabled: e.target.checked })}
              className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
            />
            Show only part of this video
          </label>

          {segment.enabled && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Start time</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={segment.startText}
                    onChange={(e) => onSegmentChange({ ...segment, startText: e.target.value })}
                    placeholder="0:00"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">End time</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={segment.endText}
                    onChange={(e) => onSegmentChange({ ...segment, endText: e.target.value })}
                    placeholder="e.g. 5:00"
                    className={inputClass}
                  />
                </div>
              </div>
              <p className="text-xs text-gray-400">
                Minutes and seconds (5:00) or hours too (1:05:00). Leave start empty to begin at 0:00, or end empty to play to the end.
              </p>
              {parsed.error ? (
                <p className="text-xs text-red-600">{parsed.error}</p>
              ) : (
                <p className="text-xs text-green-700">
                  Students will see {formatSegment(parsed)}
                  {parsed.end !== null && ` (${formatTimecode(parsed.end - (parsed.start ?? 0))} long)`}.
                </p>
              )}
              {!trimmable && !parsed.error && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                  Google Drive and Instagram videos can't be trimmed. Students will see the whole video with a note to watch {formatSegment(parsed)}.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
