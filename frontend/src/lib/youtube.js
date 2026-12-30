// YouTube URL parsing and IFrame Player API loading.
// Embedding only — no scraping, downloading or unofficial playback services.

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{10,64}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

const asHttpUrl = (value) => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url;
  } catch {
    return null;
  }
};

/**
 * Parse a YouTube URL without network access.
 * Returns null when the value is not a supported YouTube video or playlist URL.
 * Supports watch?v=, youtu.be/, embed/, shorts/, live/, and playlist/list= URLs.
 */
export function parseYouTubeUrl(value) {
  const url = asHttpUrl(value);
  if (!url) return null;

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const first = (segments[0] || '').toLowerCase();
  let videoId = null;
  let playlistId = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const candidate = segments[0] || '';
    if (VIDEO_ID_PATTERN.test(candidate)) videoId = candidate;
  } else if (first === 'watch') {
    const candidate = url.searchParams.get('v') || '';
    if (VIDEO_ID_PATTERN.test(candidate)) videoId = candidate;
  } else if (first === 'embed' || first === 'shorts' || first === 'live' || first === 'v') {
    const candidate = segments[1] || '';
    if (VIDEO_ID_PATTERN.test(candidate)) videoId = candidate;
  }

  const list = url.searchParams.get('list') || '';
  if (PLAYLIST_ID_PATTERN.test(list)) playlistId = list;

  // A plain /playlist?list=... URL has a playlist but no single video.
  if (first === 'playlist' && !playlistId) return null;
  if (!videoId && !playlistId) return null;

  const watchUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}${playlistId ? `&list=${playlistId}` : ''}`
    : `https://www.youtube.com/playlist?list=${playlistId}`;

  return { videoId, playlistId, watchUrl };
}

/**
 * Direct YouTube watch link for a lesson URL (falls back to the original
 * http(s) URL when it is not a supported YouTube URL).
 */
export function directYouTubeUrl(value) {
  const parsed = parseYouTubeUrl(value);
  if (parsed) return parsed.watchUrl;
  const url = asHttpUrl(value);
  return url ? url.toString() : null;
}

let apiPromise = null;

/**
 * Load the official YouTube IFrame Player API script once.
 * Resolves with window.YT once YT.Player is available.
 */
export function loadYouTubeIframeApi() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube player is unavailable in this environment.'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (apiPromise) return apiPromise;

  apiPromise = new Promise((resolve, reject) => {
    let settled = false;
    let pollId = null;

    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      if (pollId) window.clearInterval(pollId);
      callback(value);
    };

    const previousHandler = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousHandler === 'function') {
        try {
          previousHandler();
        } catch {
          // Ignore a failing third-party handler; our own setup still runs.
        }
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        finish(resolve, window.YT);
      } else {
        finish(reject, new Error('YouTube IFrame API did not initialise.'));
      }
    };

    if (!document.querySelector('script[data-oneedu-youtube-api]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.oneeduYoutubeApi = 'true';
      script.onerror = () => finish(reject, new Error('YouTube IFrame API could not be loaded.'));
      document.head.appendChild(script);
    }

    const startedAt = Date.now();
    pollId = window.setInterval(() => {
      if (window.YT && typeof window.YT.Player === 'function') {
        finish(resolve, window.YT);
      } else if (Date.now() - startedAt > 12000) {
        finish(reject, new Error('YouTube IFrame API timed out.'));
      }
    }, 300);
  });

  // Allow a later retry if the first attempt failed.
  apiPromise.catch(() => {
    apiPromise = null;
  });

  return apiPromise;
}
