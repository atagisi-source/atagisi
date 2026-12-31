import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import cameraSession from './barcode-camera-session.js';
import scanPayload from './scan-payload.js';

window.RehberBarcodeCamera = {
  async start(video, onCode, onError, signal) {
    const formats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.CODE_128, BarcodeFormat.QR_CODE];
    const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, formats]]);
    const reader = new BrowserMultiFormatReader(hints);
    const shouldEmit = scanPayload.createScanDeduper({ interval: 1400 });
    return cameraSession.startBarcodeCameraSession({
      video,
      signal,
      getUserMedia: constraints => navigator.mediaDevices.getUserMedia(constraints),
      decode: (stream, target, isActive) => reader.decodeFromStream(stream, target, result => {
        if (!isActive() || !result) return;
        const text = String(result.getText() || '').trim();
        if (!shouldEmit(text)) return;
        onCode(text, result.getBarcodeFormat?.());
      }),
      onError
    });
  }
};
