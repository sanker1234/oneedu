import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { directYouTubeUrl, loadYouTubeIframeApi, parseYouTubeUrl } from '../lib/youtube';
import { Spinner } from './ui';
import { cx } from '../lib/styles';

const errorMessageForCode = (code) => {
  if (code === 101 || code === 150) {
    return "This video's creator has disabled embedding, so it can't play inside OneEdu. You can still watch it directly on YouTube.";
  }
  if (code === 100) {
    return 'This video is unavailable — it may be private, removed, or region-restricted. You can still try it on YouTube.';
  }
  if (code === 2) {
    return 'This YouTube video link is invalid or incomplete. Open it on YouTube to check it.';
  }
  return 'This video could not be embedded right now. You can still watch it directly on YouTube.';
};

const YouTubePlayer = ({ sourceUrl, title = 'Lesson video', className = '' }) => {
  const parsed = useMemo(() => parseYouTubeUrl(sourceUrl), [sourceUrl]);
  const fallbackUrl = useMemo(() => directYouTubeUrl(sourceUrl), [sourceUrl]);
  const [phase, setPhase] = useState('loading');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const hostRef = useRef(null);
  const playerRef = useRef(null);

  useEffect(() => {
    if (!parsed) return undefined;
    const host = hostRef.current;
    if (!host) return undefined;

    let cancelled = false;
    const priorPlayer = playerRef.current;
    playerRef.current = null;
    if (priorPlayer && typeof priorPlayer.destroy === 'function') {
      try {
        priorPlayer.destroy();
      } catch {
        // Player may already be detached by React's ref cleanup.
      }
    }
    host.innerHTML = '';

    // A playlist-only URL uses YouTube's official playlist embed.
    if (!parsed.videoId && parsed.playlistId) {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(parsed.playlistId)}&rel=0&modestbranding=1&playsinline=1`;
      iframe.title = title;
      iframe.allow =
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.className = 'absolute inset-0 h-full w-full border-0';
      iframe.addEventListener('load', () => {
        if (!cancelled) setPhase('ready');
      });
      iframe.addEventListener('error', () => {
        if (!cancelled) {
          setPhase('error');
          setMessage('This playlist could not be embedded. You can still open it on YouTube.');
        }
      });
      host.appendChild(iframe);
      return () => {
        cancelled = true;
        if (iframe.parentNode === host) host.removeChild(iframe);
      };
    }

    const mount = document.createElement('div');
    mount.className = 'absolute inset-0 h-full w-full';
    host.appendChild(mount);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        const config = {
          host: 'https://www.youtube.com',
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 1,
            ...(parsed.playlistId ? { list: parsed.playlistId } : {}),
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const iframe = event.target?.getIframe?.();
              if (iframe) {
                iframe.setAttribute('title', title);
                iframe.setAttribute('allowfullscreen', '');
                iframe.style.position = 'absolute';
                iframe.style.inset = '0';
                iframe.style.width = '100%';
                iframe.style.height = '100%';
                iframe.style.border = '0';
              }
              setPhase('ready');
            },
            onError: (event) => {
              if (cancelled) return;
              setPhase('error');
              setMessage(errorMessageForCode(event?.data));
            },
          },
        };
        if (parsed.videoId) config.videoId = parsed.videoId;
        playerRef.current = new YT.Player(mount, config);
      })
      .catch((err) => {
        if (cancelled) return;
        setPhase('error');
        setMessage(
          err?.message || 'The YouTube player could not be loaded. You can still watch on YouTube.'
        );
      });

    return () => {
      cancelled = true;
      const player = playerRef.current;
      playerRef.current = null;
      if (player && typeof player.destroy === 'function') {
        try {
          player.destroy();
        } catch {
          // Ignore destroy errors on unmount.
        }
      }
      host.innerHTML = '';
    };
  }, [parsed, title, attempt]);

  const activePhase = parsed ? phase : 'invalid';

  return (
    <div
      className={cx(
        'relative aspect-video w-full overflow-hidden rounded-card border border-line bg-ink shadow-soft',
        className
      )}
    >
      <div
        ref={hostRef}
        aria-hidden={activePhase !== 'ready'}
        className={cx(
          'absolute inset-0 h-full w-full [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0',
          activePhase !== 'ready' && 'invisible opacity-0'
        )}
      />

      {activePhase === 'loading' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-raised px-4 text-center">
          <Spinner size={22} className="text-forest" />
          <p className="text-[13px] text-muted">Loading lesson video…</p>
        </div>
      ) : null}

      {activePhase === 'invalid' || activePhase === 'error' ? (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 overflow-y-auto bg-raised px-5 py-4 text-center"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-clay/25 bg-clay/[0.08] text-clay">
            <AlertCircle size={16} aria-hidden="true" />
          </span>
          <div className="max-w-md">
            <p className="font-display text-[1rem] font-semibold leading-snug text-ink">
              {activePhase === 'invalid' ? 'Video link not supported' : 'Video cannot be embedded'}
            </p>
            <p className="mt-1 text-pretty text-xs leading-relaxed text-muted">
              {activePhase === 'invalid'
                ? 'This lesson does not have a supported YouTube video URL. Open the original resource instead.'
                : message}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {fallbackUrl ? (
              <a
                href={fallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3 py-1.5 text-xs font-semibold text-cream shadow-soft transition-colors hover:bg-forest-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                {parsed ? 'Watch on YouTube' : 'Open resource'}{' '}
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : null}
            {parsed && activePhase === 'error' ? (
              <button
                type="button"
                onClick={() => {
                  setPhase('loading');
                  setMessage('');
                  setAttempt((count) => count + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-forest/35 hover:bg-raised"
              >
                <RefreshCw size={12} aria-hidden="true" /> Try again
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default YouTubePlayer;
