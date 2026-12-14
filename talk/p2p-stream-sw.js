// Service Worker extension for 1024KB block-by-block P2P HTTP 206 video range streaming

self.addEventListener('activate', (event) => {
  if (self.clients && typeof self.clients.claim === 'function') {
    event.waitUntil(self.clients.claim());
  }
});

let ytAdGuardEnabled = false;

const YT_AD_HOST_PATTERNS = [
  /(^|\.)doubleclick\.net$/i,
  /(^|\.)googlesyndication\.com$/i,
  /(^|\.)googleadservices\.com$/i,
  /(^|\.)adservice\.google\./i,
  /(^|\.)imasdk\.googleapis\.com$/i,
  /(^|\.)2mdn\.net$/i,
];

const YT_AD_PATH_PATTERNS = [
  /\/pagead\//i,
  /\/api\/stats\/ads/i,
  /\/api\/stats\/qoe.*adformat/i,
  /\/ptracking/i,
  /\/get_midroll_info/i,
  /\/youtubei\/v1\/log_event/i,
  /\/pcs\/activeview/i,
];

function isYouTubeAdRequestUrl(url) {
  try {
    const host = (url.hostname || '').toLowerCase();
    for (let i = 0; i < YT_AD_HOST_PATTERNS.length; i += 1) {
      if (YT_AD_HOST_PATTERNS[i].test(host)) return true;
    }
    if (
      host.endsWith('youtube.com') ||
      host.endsWith('youtube-nocookie.com') ||
      host.endsWith('googlevideo.com')
    ) {
      const fullPath = `${url.pathname || ''}${url.search || ''}`;
      for (let i = 0; i < YT_AD_PATH_PATTERNS.length; i += 1) {
        if (YT_AD_PATH_PATTERNS[i].test(fullPath)) return true;
      }
      if (host.endsWith('googlevideo.com') && /[?&](oad|adformat)=/i.test(url.search || '')) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

self.addEventListener('message', (event) => {
  const sourceUrl = event?.source && typeof event.source.url === 'string' ? event.source.url : '';
  if (sourceUrl) {
    try {
      if (new URL(sourceUrl).origin !== self.location.origin) return;
    } catch {
      return;
    }
  }
  if (event?.data && event.data.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    self.skipWaiting();
  } else if (event?.data && event.data.type === 'P2P_YT_AD_GUARD') {
    ytAdGuardEnabled = Boolean(event.data.enabled);
  }
});

function queryClientRange(client, swRequestId, msgId, rangeHeader, method, signal, timeoutMs) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      channel.port1.onmessage = null;
      try {
        channel.port1.close();
      } catch {
        // Ignore close errors
      }
    };

    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        client.postMessage({
          type: 'P2P_VIDEO_RANGE_ABORT',
          swRequestId,
          msgId,
        });
      } catch {
        // Ignore postMessage failure
      }
      resolve({ status: 504, ok: false, reason: 'Stream range timeout' });
    }, timeoutMs);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      cleanup();
      try {
        client.postMessage({
          type: 'P2P_VIDEO_RANGE_ABORT',
          swRequestId,
          msgId,
        });
      } catch {
        // Ignore postMessage failure
      }
      resolve({ status: 499, ok: false, reason: 'Aborted' });
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    channel.port1.onmessage = (msgEvent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      cleanup();
      resolve(msgEvent.data || { status: 503, ok: false, reason: 'Empty range payload' });
    };

    try {
      client.postMessage(
        {
          type: 'P2P_VIDEO_RANGE_REQUEST',
          swRequestId,
          msgId,
          rangeHeader,
          method,
        },
        [channel.port2]
      );
    } catch {
      try {
        channel.port2.close();
      } catch {
        // Ignore close errors
      }
      if (!settled) {
        settled = true;
        clearTimeout(timeoutId);
        cleanup();
        resolve({ status: 500, ok: false, reason: 'Failed to dispatch range request' });
      }
    }
  });
}

function sanitizeStreamContentType(raw) {
  if (typeof raw !== 'string') return 'application/octet-stream';
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'application/pdf') {
    return base;
  }
  if (/^(video|audio)\/[a-z0-9.+-]{1,64}$/.test(base) && !base.includes('xml') && !base.includes('html') && !base.includes('svg')) {
    return base;
  }
  return 'application/octet-stream';
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (ytAdGuardEnabled && url.origin !== self.location.origin && isYouTubeAdRequestUrl(url)) {
    event.respondWith(
      new Response(null, {
        status: 204,
        statusText: 'No Content',
        headers: { 'Cache-Control': 'no-store' },
      })
    );
    return;
  }
  if (url.origin !== self.location.origin) return;
  const marker = '/p2p-video-stream/';
  const markerIndex = url.pathname.indexOf(marker);
  if (markerIndex === -1) return;

  const rawMsgId = url.pathname.slice(markerIndex + marker.length);
  if (!rawMsgId) return;

  if (rawMsgId === '__ping__') {
    event.respondWith(
      new Response(null, {
        status: 204,
        headers: {
          'X-P2P-Stream-SW': 'ready',
          'Cache-Control': 'no-store',
          'Cross-Origin-Resource-Policy': 'same-origin',
        },
      })
    );
    return;
  }

  let msgId = rawMsgId;
  try {
    msgId = decodeURIComponent(rawMsgId);
  } catch {
    event.respondWith(new Response('Invalid stream id', { status: 400 }));
    return;
  }

  if (
    !msgId ||
    msgId.length > 180 ||
    msgId.includes('..') ||
    msgId.includes('/') ||
    msgId.includes('\\') ||
    /[\x00-\x1f\x7f]/.test(msgId)
  ) {
    event.respondWith(new Response('Invalid stream id', { status: 400 }));
    return;
  }

  event.respondWith(
    (async () => {
      const candidates = [];
      try {
        if (event.clientId) {
          const directClient = await self.clients.get(event.clientId);
          if (directClient) candidates.push(directClient);
        }
        if (candidates.length === 0) {
          const allClients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          allClients.sort((a, b) => {
            if (a.visibilityState === 'visible' && b.visibilityState !== 'visible') return -1;
            if (a.visibilityState !== 'visible' && b.visibilityState === 'visible') return 1;
            return 0;
          });
          candidates.push(...allClients);
        }
      } catch {
        // Ignore clients lookup errors
      }

      if (candidates.length === 0) {
        return new Response('Video stream client unavailable', { status: 503 });
      }

      const rangeHeader = event.request.headers.get('range') || '';
      const method = (event.request.method || 'GET').toUpperCase();

      let payload = null;
      for (let i = 0; i < candidates.length; i++) {
        const swRequestId = `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 10)}`;
        const isLastCandidate = i === candidates.length - 1;
        const candidateTimeout = !event.clientId && !isLastCandidate ? 6000 : 45000;
        payload = await queryClientRange(
          candidates[i],
          swRequestId,
          msgId,
          rangeHeader,
          method,
          event.request.signal,
          candidateTimeout
        );
        if (payload && payload.ok) break;
        if (event.request.signal?.aborted || payload?.status === 499) break;
        if (payload?.status !== 404 && payload?.status !== 504) break;
      }

      if (!payload || !payload.ok) {
        return new Response(payload?.reason || 'Range unavailable', {
          status: payload?.status || 503,
        });
      }

      const status = payload.status === 200 || payload.status === 206 ? payload.status : 206;
      const totalSize = Number.isFinite(Number(payload.totalSize)) && Number(payload.totalSize) >= 0 ? Math.floor(Number(payload.totalSize)) : 0;
      const start = Number.isFinite(Number(payload.start)) && Number(payload.start) >= 0 ? Math.floor(Number(payload.start)) : 0;
      const end = Number.isFinite(Number(payload.end)) && Number(payload.end) >= start ? Math.floor(Number(payload.end)) : start;
      const contentType = sanitizeStreamContentType(payload.contentType || 'video/mp4');
      const buffer = payload.buffer instanceof ArrayBuffer ? payload.buffer : new ArrayBuffer(0);

      const headers = new Headers({
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'none'; media-src 'self'",
      });

      if (method === 'HEAD') {
        headers.set('Content-Length', String(totalSize));
        return new Response(null, { status: 200, headers });
      }

      headers.set('Content-Length', String(buffer.byteLength));
      if (status === 206 && totalSize > 0 && end < totalSize) {
        headers.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      }

      return new Response(buffer, { status, headers });
    })()
  );
});
