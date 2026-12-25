import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

window.RehberBarcodeCamera = {
  async start(video, onCode, onError, signal) {
    const formats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.CODE_128, BarcodeFormat.QR_CODE];
    const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, formats]]);
    const reader = new BrowserMultiFormatReader(hints);
    let stream;
    let controls;
    let stopped = Boolean(signal?.aborted);
    let lastText = '';
    let lastAt = 0;
    const stop = () => {
      stopped = true;
      try { controls?.stop(); } catch {}
      stream?.getTracks().forEach(track => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      video.pause?.();
    };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (stopped) { stream.getTracks().forEach(track => track.stop()); return { stop }; }
      video.srcObject = stream;
      await video.play();
      controls = await reader.decodeFromStream(stream, video, (result, error) => {
        if (stopped || !result) return;
        const text = String(result.getText() || '').trim();
        const at = Date.now();
        if (!text || text === lastText && at - lastAt < 1400) return;
        lastText = text;
        lastAt = at;
        onCode(text, result.getBarcodeFormat?.());
      });
      if (stopped) {
        controls.stop();
        stream.getTracks().forEach(track => track.stop());
        return { stop };
      }
      return { stop };
    } catch (error) {
      stop();
      if (!signal?.aborted) onError(error);
      return { stop };
    }
  }
};
