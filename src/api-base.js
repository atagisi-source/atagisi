/* Keep local and hosted browser behavior unchanged. The iOS shell uses the
   same Render API for Supabase configuration and document OCR. */
(function () {
  'use strict';
  const nativeApiOrigin = 'https://rehber-oto-aku-takip.onrender.com';
  window.rehberApiUrl = function (path) {
    const normalizedPath = String(path || '').startsWith('/') ? String(path || '') : `/${path}`;
    return location.protocol === 'capacitor:' ? `${nativeApiOrigin}${normalizedPath}` : normalizedPath;
  };
})();
