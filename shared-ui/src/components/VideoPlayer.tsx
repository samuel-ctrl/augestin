import React, { useRef, useEffect, useCallback, useState } from "react";
import { isGoogleDriveUrl, toEmbedUrl } from "../utils/googleDrive";
import { isYouTubeUrl, toYouTubeEmbedUrl } from "../utils/youtube";
import { isVimeoUrl, toVimeoEmbedUrl } from "../utils/vimeo";
import { isInstagramUrl, toInstagramEmbedUrl } from "../utils/instagram";

interface VideoPlayerProps {
  src: string;
  startPosition?: number;
  onProgress?: (data: { watchPercentage: number; lastPositionSeconds: number }) => void;
  progressInterval?: number;
}

export function VideoPlayer({
  src,
  startPosition = 0,
  onProgress,
  progressInterval = 10000,
}: VideoPlayerProps) {
  if (isGoogleDriveUrl(src)) {
    return <DriveVideoPlayer src={src} />;
  }

  if (isYouTubeUrl(src)) {
    return <YouTubeVideoPlayer src={src} />;
  }

  if (isVimeoUrl(src)) {
    return <VimeoVideoPlayer src={src} />;
  }

  if (isInstagramUrl(src)) {
    return <InstagramVideoPlayer src={src} />;
  }

  return <NativeVideoPlayer src={src} startPosition={startPosition} onProgress={onProgress} progressInterval={progressInterval} />;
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

function YouTubeVideoPlayer({ src }: { src: string }) {
  return (
    <EmbedVideoFrame
      embedUrl={toYouTubeEmbedUrl(src)}
      // No sandbox: sandboxing the YouTube player breaks playback ("Video unavailable").
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      referrerPolicy="strict-origin-when-cross-origin"
      iframeClassName="w-full aspect-video rounded-lg"
      errorHint="Check that the video is public or unlisted and allows embedding."
    />
  );
}

function VimeoVideoPlayer({ src }: { src: string }) {
  return (
    <EmbedVideoFrame
      embedUrl={toVimeoEmbedUrl(src)}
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

function NativeVideoPlayer({
  src,
  startPosition = 0,
  onProgress,
  progressInterval = 10000,
}: VideoPlayerProps) {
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
