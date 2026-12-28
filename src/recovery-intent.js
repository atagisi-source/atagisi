(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.rehberRecoveryIntent = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const key = 'rehberOtoTakip.passwordRecoveryIntent';
  const lifetimeMs = 20 * 60 * 1000;
  function validatePasswordPair(password, confirmation) {
    if (String(password || '').length < 8) return 'short';
    if (String(password) !== String(confirmation)) return 'mismatch';
    return '';
  }
  function passwordErrorMessage(error) {
    const message = String(error?.message || '').toLocaleLowerCase('en-US');
    const code = String(error?.code || '').toLocaleLowerCase('en-US');
    if (/otp_expired|token.*(expired|invalid)|invalid jwt|session.*missing/.test(message) || code === 'otp_expired') return 'Parola yenileme bağlantısının süresi dolmuş veya bağlantı kullanılmış. Giriş ekranından yeni bir bağlantı isteyin.';
    if (code === 'same_password' || /same[_\s-]?password|new password.*different from.*(old|current)|different from the (old|current) password/.test(message)) return 'Yeni parolanız mevcut parolanızla aynı. Farklı bir parola seçin.';
    if (code === 'weak_password' || /password.*(short|characters|length)|at least 8/.test(message)) return 'Yeni parola en az 8 karakter olmalı.';
    if (/network|fetch|timeout|failed to connect|load failed/.test(message)) return 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';
    return 'Parola güncellenemedi. Farklı bir parola girip yeniden deneyin; sorun sürerse parola yenileme bağlantısını tekrar açın.';
  }
  function createSubmitGate() {
    let pending = false;
    return { begin() { if (pending) return false; pending = true; return true; }, finish() { pending = false; }, isPending() { return pending; } };
  }
  function create(storage, now = () => Date.now()) {
    const clear = () => { try { storage?.removeItem(key); } catch {} };
    const remember = userId => {
      if (!userId) return clear();
      try { storage?.setItem(key, JSON.stringify({ userId: String(userId), expiresAt: now() + lifetimeMs })); } catch {}
    };
    const matches = userId => {
      if (!userId) { clear(); return false; }
      try {
        const value = JSON.parse(storage?.getItem(key) || 'null');
        const valid = Boolean(value && value.userId === String(userId) && Number.isFinite(value.expiresAt) && value.expiresAt > now());
        if (!valid) clear();
        return valid;
      } catch { clear(); return false; }
    };
    return { remember, matches, clear };
  }
  return { create, createSubmitGate, validatePasswordPair, passwordErrorMessage, lifetimeMs };
});
