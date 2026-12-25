import React, { useRef, useEffect, useCallback, useState } from "react";
import { isGoogleDriveUrl, toEmbedUrl } from "../utils/googleDrive";
import { isYouTubeUrl, toYouTubeEmbedUrl } from "../utils/youtube";
import { isVimeoUrl, toVimeoEmbedUrl } from "../utils/vimeo";
import { isInstagramUrl, toInstagramEmbedUrl } from "../utils/instagram";
import { canPlaySegment, formatSegment, hasSegment, type VideoSegment } from "../utils/videoSegment";

interface VideoPlayerProps {
  src: string;
  /** Play only this part of the video. Omitted or empty: the whole video. */
  segment?: VideoSegment | null;
  startPosition?: number;
  onProgress?: (data: { watchPercentage: number; lastPositionSeconds: number }) => void;
  progressInterval?: number;
}

export function VideoPlayer({
  src,
  segment,
  startPosition = 0,
  onProgress,
  progressInterval = 10000,
}: VideoPlayerProps) {
  const clip = hasSegment(segment) ? segment : null;
  // Primitives, so effects re-run only when the times change, not on every
  // render's fresh segment object.
  const clipStart = clip?.start ?? null;
  const clipEnd = clip?.end ?? null;

  let player: React.ReactNode;
  if (isGoogleDriveUrl(src)) {
    player = <DriveVideoPlayer src={src} />;
  } else if (isYouTubeUrl(src)) {
    player = <YouTubeVideoPlayer src={src} clipStart={clipStart} clipEnd={clipEnd} />;
  } else if (isVimeoUrl(src)) {
    player = <VimeoVideoPlayer src={src} clipStart={clipStart} clipEnd={clipEnd} />;
  } else if (isInstagramUrl(src)) {
    player = <InstagramVideoPlayer src={src} />;
  } else {
    player = (
      <NativeVideoPlayer
        src={src}
        clipStart={clipStart}
        clipEnd={clipEnd}
        startPosition={startPosition}
        onProgress={onProgress}
        progressInterval={progressInterval}
      />
    );
  }

  if (!clip) return <>{player}</>;
  return (
    <div>
      {player}
      <SegmentCaption segment={clip} enforced={canPlaySegment(src)} />
    </div>
  );
}

function SegmentCaption({ segment, enforced }: { segment: VideoSegment; enforced: boolean }) {
  const range = formatSegment(segment);
  if (enforced) {
    return (
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        This topic plays <span className="font-medium">{range}</span> of the video.
      </p>
    );
  }
  // Drive and Instagram can't be trimmed: say which part to watch instead.
  return (
    <p className="mt-2 text-sm text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
      For this topic, watch <span className="font-semibold">{range}</span> of the video.
    </p>
  );
}

function DriveVideoPlayer({ src }: { src: string }) {
  return (
    <EmbedVideoFrame
      embedUrl={toEmbedUrl(src)}
      allow="autoplay; encrypted-media"
      sandbox="allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox"
      // min-height is a floor, not a ratio: Drive's own control bar can wrap to two rows
      // on narrower widths and needs more vertical room than 16:9 alone provides.
      iframeClassName="w-full aspect-video min-h-[360px] rounded-lg"
      errorHint='Check that the file is shared as "Anyone with the link can view".'
    />
  );
}

const YOUTUBE_PLAYER_ORIGIN = "https://www.youtube-nocookie.com";

function YouTubeVideoPlayer({ src, clipStart, clipEnd }: { src: string; clipStart: number | null; clipEnd: number | null }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const hasClip = clipStart !== null || clipEnd !== null;

  // start/end in the embed URL only set where playback begins and first
  // stops: YouTube still lets the student drag the seek bar anywhere and play
  // on past the end. So hold the segment through the player's message API.
  // "listening" asks the embed to report its state; it then sends
  // infoDelivery messages with currentTime several times a second. A time
  // past the end pauses and rewinds to the start (ready to replay); a time
  // before the start jumps to it. (Opening the video on youtube.com itself
  // is outside our page and can't be limited.)
  useEffect(() => {
    if (!hasClip) return;
    const start = clipStart ?? 0;
    const send = (message: object) =>
      frameRef.current?.contentWindow?.postMessage(JSON.stringify({ ...message, id: 1, channel: "widget" }), YOUTUBE_PLAYER_ORIGIN);
    const command = (func: string, args: unknown[] = []) => send({ event: "command", func, args });

    // Repeat the handshake until the player answers: before the iframe has
    // loaded, a message to it is silently dropped.
    let answered = false;
    let tries = 0;
    const handshake = window.setInterval(() => {
      if (answered || ++tries > 120) window.clearInterval(handshake);
      else send({ event: "listening" });
    }, 250);

    const onMessage = (e: MessageEvent) => {
      if (!e.origin.endsWith("youtube-nocookie.com") && !e.origin.endsWith("youtube.com")) return;
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      let msg: { event?: string; info?: { currentTime?: number } | null };
      try {
        msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (msg?.event === "onReady" || msg?.event === "initialDelivery") answered = true;
      const t = msg?.info?.currentTime;
      if (typeof t !== "number") return;
      if (clipEnd !== null && t >= clipEnd - 0.25) {
        command("pauseVideo");
        command("seekTo", [start, true]);
      } else if (t < start - 1) {
        command("seekTo", [start, true]);
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(handshake);
      window.removeEventListener("message", onMessage);
    };
  }, [hasClip, clipStart, clipEnd]);

  const embedUrl = toYouTubeEmbedUrl(src, hasClip ? { start: clipStart, end: clipEnd } : null);
  return (
    <EmbedVideoFrame
      // origin: YouTube asks for it when the page uses the player API, and
      // reports playback state back to it.
      embedUrl={hasClip && embedUrl ? `${embedUrl}&origin=${encodeURIComponent(window.location.origin)}` : embedUrl}
      frameRef={frameRef}
      // No sandbox: sandboxing the YouTube player breaks playback ("Video unavailable").
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      referrerPolicy="strict-origin-when-cross-origin"
      iframeClassName="w-full aspect-video rounded-lg"
      errorHint="Check that the video is public or unlisted and allows embedding."
    />
  );
}

const VIMEO_PLAYER_ORIGIN = "https://player.vimeo.com";

function VimeoVideoPlayer({ src, clipStart, clipEnd }: { src: string; clipStart: number | null; clipEnd: number | null }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const hasClip = clipStart !== null || clipEnd !== null;

  // The embed URL sets where a segment starts (#t=), but Vimeo has no URL
  // parameter for where it ends. So hold the segment through the player's
  // message API: on each timeupdate, a time past the end pauses and rewinds
  // to the start (ready to replay), and a seek before the start jumps back.
  useEffect(() => {
    if (!hasClip) return;
    const start = clipStart ?? 0;
    const post = (method: string, value?: unknown) =>
      frameRef.current?.contentWindow?.postMessage(value === undefined ? { method } : { method, value }, VIMEO_PLAYER_ORIGIN);

    const onMessage = (e: MessageEvent) => {
      if (e.origin !== VIMEO_PLAYER_ORIGIN) return;
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      let msg: { event?: string; data?: { seconds?: number } };
      try {
        msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (msg?.event === "ready") {
        post("addEventListener", "timeupdate");
      } else if (msg?.event === "timeupdate") {
        const seconds = Number(msg.data?.seconds);
        if (!Number.isFinite(seconds)) return;
        if (clipEnd !== null && seconds >= clipEnd) {
          post("pause");
          post("setCurrentTime", start);
        } else if (seconds < start - 1) {
          post("setCurrentTime", start);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [hasClip, clipStart, clipEnd]);

  return (
    <EmbedVideoFrame
      embedUrl={toVimeoEmbedUrl(src, hasClip ? { start: clipStart, end: clipEnd } : null)}
      frameRef={frameRef}
      allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media; web-share"
      // Vimeo checks the referrer for videos restricted to specific domains.
      referrerPolicy="strict-origin-when-cross-origin"
      iframeClassName="w-full aspect-video rounded-lg"
      errorHint="Check that the video's privacy settings allow embedding on other sites."
    />
  );
}

// Fits a portrait reel at the card's full 400px width, for when Instagram
// never reports its height.
const INSTAGRAM_FALLBACK_HEIGHT = 720;

function InstagramVideoPlayer({ src }: { src: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(INSTAGRAM_FALLBACK_HEIGHT);

  // Instagram's embed is a card (header, media, likes bar) whose height
  // depends on the post, and it posts that height to the parent page as a
  // MEASURE message. That is how Instagram's own embed.js sizes the frame,
  // but it is not a documented API, hence the fixed fallback above.
  useEffect(() => {
    setHeight(INSTAGRAM_FALLBACK_HEIGHT);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== "https://www.instagram.com") return;
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      try {
        const msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        const reported = msg?.type === "MEASURE" ? Number(msg.details?.height) : NaN;
        if (reported >= 200 && reported <= 2000) setHeight(Math.ceil(reported));
      } catch {
        // Not a message we understand.
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [src]);

  return (
    <EmbedVideoFrame
      embedUrl={toInstagramEmbedUrl(src)}
      frameRef={frameRef}
      // No sandbox: the card's links open instagram.com in a new tab.
      allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
      referrerPolicy="strict-origin-when-cross-origin"
      // A phone-width card, centred: reels are portrait, and stretching the
      // card to the page's width would make it taller than the screen.
      wrapperClassName="mx-auto w-full max-w-[400px] rounded-lg border border-gray-200 bg-white"
      iframeClassName="block w-full rounded-lg"
      iframeStyle={{ height }}
      errorHint="Check that the post is public. Posts from private accounts can't be embedded."
    />
  );
}

interface EmbedVideoFrameProps {
  embedUrl: string;
  allow: string;
  sandbox?: string;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  wrapperClassName?: string;
  iframeClassName: string;
  iframeStyle?: React.CSSProperties;
  frameRef?: React.Ref<HTMLIFrameElement>;
  errorHint: string;
}

function EmbedVideoFrame({
  embedUrl,
  allow,
  sandbox,
  referrerPolicy,
  wrapperClassName = "bg-black rounded-lg",
  iframeClassName,
  iframeStyle,
  frameRef,
  errorHint,
}: EmbedVideoFrameProps) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    // Reset status when src changes
    setStatus("loading");
    // Timeout fallback: if iframe hasn't loaded in 15s, show error
    const timer = setTimeout(() => {
      setStatus((prev) => (prev === "loading" ? "error" : prev));
    }, 15000);
    return () => clearTimeout(timer);
  }, [embedUrl]);

  if (!embedUrl) {
    return (
      <div className="relative bg-gray-100 rounded-lg overflow-hidden aspect-video flex items-center justify-center">
        <p className="text-sm text-gray-500">Invalid video URL</p>
      </div>
    );
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      {status === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900 z-10 rounded-lg">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-sm text-gray-300">Loading video...</p>
          </div>
        </div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-100 z-10 rounded-lg">
          <div className="text-center px-4">
            <p className="text-sm text-gray-600 font-medium">Video unavailable</p>
            <p className="text-xs text-gray-400 mt-1">{errorHint}</p>
          </div>
        </div>
      )}
      {/* The wrapper must never clip the iframe with overflow-hidden — Drive's control
          bar renders below the 16:9 box on narrower widths, and clipping turns
          "slightly short" into "controls gone". */}
      <iframe
        ref={frameRef}
        src={embedUrl}
        className={iframeClassName}
        style={iframeStyle}
        allow={allow}
        allowFullScreen
        sandbox={sandbox}
        referrerPolicy={referrerPolicy}
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
      />
    </div>
  );
}

interface NativeVideoPlayerProps extends Omit<VideoPlayerProps, "segment"> {
  clipStart: number | null;
  clipEnd: number | null;
}

function NativeVideoPlayer({
  src,
  clipStart,
  clipEnd,
  startPosition = 0,
  onProgress,
  progressInterval = 10000,
}: NativeVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastReportRef = useRef(0);
  const hasSeenRef = useRef(false);

  // Auto-resume on load
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoaded = () => {
      if (startPosition > 0 && !hasSeenRef.current) {
        video.currentTime = startPosition;
        hasSeenRef.current = true;
      }
    };

    video.addEventListener("loadedmetadata", handleLoaded);
    return () => video.removeEventListener("loadedmetadata", handleLoaded);
  }, [startPosition]);

  // Hold playback to the segment: begin at its start (unless a resume
  // position already lies inside it), stop at its end and rewind to the start
  // ready to replay, and pull any seek outside it back to the start.
  // Registered after the resume effect, so it sees the resumed position.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || (clipStart === null && clipEnd === null)) return;
    const start = clipStart ?? 0;
    const outside = (t: number) => t < start - 0.5 || (clipEnd !== null && t >= clipEnd);

    const handleLoaded = () => {
      if (outside(video.currentTime)) video.currentTime = start;
    };
    const handleTimeUpdate = () => {
      if (clipEnd !== null && video.currentTime >= clipEnd) {
        video.pause();
        video.currentTime = start;
      } else if (video.currentTime < start - 0.5) {
        video.currentTime = start;
      }
    };

    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) handleLoaded();
    video.addEventListener("loadedmetadata", handleLoaded);
    video.addEventListener("timeupdate", handleTimeUpdate);
    return () => {
      video.removeEventListener("loadedmetadata", handleLoaded);
      video.removeEventListener("timeupdate", handleTimeUpdate);
    };
  }, [clipStart, clipEnd]);

  // Progress reporting
  const reportProgress = useCallback(() => {
    const video = videoRef.current;
    if (!video || !onProgress || video.duration === 0) return;

    const percentage = (video.currentTime / video.duration) * 100;
    onProgress({
      watchPercentage: Math.min(100, Math.round(percentage * 100) / 100),
      lastPositionSeconds: video.currentTime,
    });
  }, [onProgress]);

  useEffect(() => {
    if (!onProgress) return;

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (video && !video.paused) {
        const now = Date.now();
        if (lastReportRef.current === 0 || now - lastReportRef.current >= progressInterval) {
          lastReportRef.current = now;
          reportProgress();
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [onProgress, progressInterval, reportProgress]);

  // Report on pause/ended
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !onProgress) return;

    const handlePauseOrEnd = () => reportProgress();

    video.addEventListener("pause", handlePauseOrEnd);
    video.addEventListener("ended", handlePauseOrEnd);
    return () => {
      video.removeEventListener("pause", handlePauseOrEnd);
      video.removeEventListener("ended", handlePauseOrEnd);
    };
  }, [onProgress, reportProgress]);

  return (
    <div className="relative bg-black rounded-lg overflow-hidden">
      <video
        ref={videoRef}
        src={src}
        controls
        className="w-full aspect-video"
        controlsList="nodownload"
      />
    </div>
  );
}
