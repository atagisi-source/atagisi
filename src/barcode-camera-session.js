(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RehberBarcodeCameraSession = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  async function startBarcodeCameraSession({ video, signal, getUserMedia, decode, onError = () => {} }) {
    let stream = null;
    let controls = null;
    let stopped = Boolean(signal?.aborted);
    let startPromise = null;
    const release = () => {
      try { controls?.stop?.(); } catch {}
      controls = null;
      try { stream?.getTracks?.().forEach(track => track.stop()); } catch {}
      if (stream && video?.srcObject === stream) video.srcObject = null;
      try { video?.pause?.(); } catch {}
      stream = null;
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      release();
    };
    signal?.addEventListener('abort', stop, { once: true });

    const run = async () => {
      if (stopped) return { stop, isActive: () => false };
      try {
        stream = await getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (stopped) { release(); return { stop, isActive: () => false }; }
        video.srcObject = stream;
        await video.play();
        if (stopped) { release(); return { stop, isActive: () => false }; }
        controls = await decode(stream, video, () => !stopped);
        if (stopped) { release(); return { stop, isActive: () => false }; }
        return { stop, isActive: () => !stopped };
      } catch (error) {
        stopped = true;
        release();
        if (!signal?.aborted) onError(error);
        return { stop, isActive: () => false, error };
      }
    };
    const start = () => startPromise ||= run();
    const session = await start();
    return { ...session, start };
  }

  return { startBarcodeCameraSession };
});
