/* Cloud persistence for the existing browser-first UI. The local copy remains
   available, while versioned Supabase snapshots protect concurrent edits. */
(function () {
  'use strict';

  const app = window.rehberAppApi;
  const state = { client: null, session: null, revision: null, active: false, blocked: false, queue: Promise.resolve(), timer: null, poll: null, row: null, seenSession: '', loadingFor: '', inviteActivation: null, passwordRecoveryActive: false, recoveryUserId: '', syncedHash: null, initializing: false, authTasks: new Map() };
  const recoveryIntent = window.rehberRecoveryIntent.create(window.sessionStorage);
  let recoveryEventUserId = '';
  let recoveryExitPending = false;
  // Keep pre-permission local work only in memory. A map lets an account switch
  // return to its own recovery prompt without exposing another account's data.
  const deferredRoleSnapshots = new Map();
  const pendingInviteKey = 'rehberOtoTakip.pendingEmployeeInviteCode';
  const pendingInviteEmailKey = 'rehberOtoTakip.pendingEmployeeInviteEmail';
  const inviteHashKey = 'rehber-personel-daveti';
  try {
    const inviteHash = new URLSearchParams(window.location.hash.replace(/^#/, '')).get(inviteHashKey);
    if (inviteHash && /^[0-9a-f-]{36}$/i.test(inviteHash)) {
      localStorage.setItem(pendingInviteKey, inviteHash);
      localStorage.removeItem(pendingInviteEmailKey);
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    }
  } catch {}
  const cloudBackupPrefix = 'rehberOtoAkuTakip.cloudBackup.';
  const cloudManagedKey = 'rehberOtoAkuTakip.cloudManaged';
  const syncedSnapshotKey = 'rehberOtoAkuTakip.cloudSyncedSnapshotHash';
  state.syncedHash = localStorage.getItem(syncedSnapshotKey);
  const syncMetaKey = 'rehberOtoAkuTakip.cloudSyncMeta';
  let syncMeta = {};
  try { syncMeta = JSON.parse(localStorage.getItem(syncMetaKey) || '{}') || {}; } catch {}
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function withTimeout(operation, timeoutMs, message) {
    let timer;
    return Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), timeoutMs); })
    ]).finally(() => clearTimeout(timer));
  }
  const counts = summary => `${summary.models} modeller · ${summary.batteryUnits} seri numaralı akü · ${summary.customers} müşteri · ${summary.sales} satış · ${summary.suppliers} tedarikçi`;
  const stateCounts = snapshot => {
    const arrays = Object.fromEntries(Object.entries(snapshot || {}).filter(([, value]) => Array.isArray(value)));
    const countable = Object.entries(arrays).filter(([key]) => !['expenseCategories', 'assetCategories'].includes(key));
    return { ...Object.fromEntries(Object.entries(arrays).map(([key, value]) => [key, value.length])), total: countable.reduce((sum, [, rows]) => sum + rows.length, 0) };
  };
  const stableValue = value => {
    if (value === undefined) return 'undefined';
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`;
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableValue(value[key])}`).join(',')}}`;
  };
  const snapshotHash = value => {
    const text = stableValue(value);
    let hash = 14695981039346656037n;
    for (let i = 0; i < text.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 1099511628211n);
    return `${text.length}:${hash.toString(16)}`;
  };
  function rememberSyncedSnapshot(snapshot) {
    const hash = snapshotHash(snapshot);
    localStorage.setItem(syncedSnapshotKey, hash);
    state.syncedHash = hash;
  }
  function localMatchesSyncedSnapshot() {
    const knownHash = state.syncedHash || localStorage.getItem(syncedSnapshotKey);
    return Boolean(knownHash && snapshotHash(app.snapshot()) === knownHash);
  }
  function mergeWorkspaceStates(local, cloud, { preferLocalModels = false } = {}) {
    const merged = structuredClone(cloud || {}), conflicts = [], additions = {};
    const names = new Set([...Object.keys(local || {}), ...Object.keys(cloud || {})]);
    for (const name of names) {
      const localValue = local?.[name], cloudValue = cloud?.[name];
      if (Array.isArray(localValue) || Array.isArray(cloudValue)) {
        if (!Array.isArray(localValue) || !Array.isArray(cloudValue)) { conflicts.push(`${name}: kayıt biçimi farklı`); continue; }
        const result = [...cloudValue], known = new Map();
        result.forEach((record, index) => known.set(record && typeof record === 'object' && record.id != null ? `id:${record.id}` : `value:${stableValue(record)}`, index));
        additions[name] = 0;
        for (const record of localValue) {
          const key = record && typeof record === 'object' && record.id != null ? `id:${record.id}` : `value:${stableValue(record)}`;
          const existingIndex = known.get(key);
          if (existingIndex === undefined) { known.set(key, result.length); result.push(structuredClone(record)); additions[name]++; }
          else if (stableValue(result[existingIndex]) !== stableValue(record)) {
            if (name === 'models' && preferLocalModels) result[existingIndex] = structuredClone(record);
            else conflicts.push(`${name} · ${record?.id || 'kayıt'}: aynı kimlikte farklı içerik`);
          }
        }
        merged[name] = result;
      } else if (localValue === undefined) merged[name] = cloudValue;
      else if (cloudValue === undefined) merged[name] = structuredClone(localValue);
      else if (stableValue(localValue) !== stableValue(cloudValue)) conflicts.push(`${name}: ayar değeri farklı`);
      else merged[name] = structuredClone(cloudValue);
    }
    const uniqueFields = {
      items: row => String(row.serial || '').trim().toLocaleUpperCase('tr-TR'),
      sales: row => String(row.itemId || ''),
      vehicles: row => String(row.plate || '').toLocaleUpperCase('tr-TR').replace(/[^A-Z0-9]/g, ''),
      products: row => String(row.barcode || '').trim().toLocaleUpperCase('tr-TR'),
      purchaseInvoices: row => row.invoiceNo ? `${row.supplierId || ''}|${String(row.invoiceNo).trim().toLocaleUpperCase('tr-TR')}` : '',
      workOrders: row => String(row.number || '')
    };
    for (const [collection, identity] of Object.entries(uniqueFields)) {
      const localKeys = new Map((local?.[collection] || []).map(row => [identity(row), row]).filter(([key]) => key));
      const cloudKeys = new Map((cloud?.[collection] || []).map(row => [identity(row), row]).filter(([key]) => key));
      for (const [key, localRecord] of localKeys) {
        const cloudRecord = cloudKeys.get(key);
        if (cloudRecord && localRecord.id !== cloudRecord.id) conflicts.push(`${collection} · aynı benzersiz değer farklı kayıtlarda`);
      }
    }
    return { state: merged, conflicts: [...new Set(conflicts)], additions };
  }
  const localSummary = () => app.localSummary();
  const closeAuthGate = () => {
    document.querySelector('[data-cloud-modal].auth-gate')?.remove();
    document.body.classList.remove('auth-gate-open');
  };
  const status = (name, extra = {}) => {
    if (name === 'connected') syncMeta.lastSuccessfulAt = new Date().toISOString();
    if (name === 'conflict') syncMeta.lastFailedAt = new Date().toISOString();
    try { localStorage.setItem(syncMetaKey, JSON.stringify({ lastSuccessfulAt: syncMeta.lastSuccessfulAt || '', lastFailedAt: syncMeta.lastFailedAt || '' })); } catch {}
    let localChangesPending = name === 'syncing';
    try { if (state.syncedHash && !localMatchesSyncedSnapshot()) localChangesPending = true; } catch {}
    app.setCloudStatus({ state: name, email: state.session?.user?.email || '', revision: state.revision, lastSuccessfulAt: syncMeta.lastSuccessfulAt || '', lastFailedAt: syncMeta.lastFailedAt || '', localChangesPending, remoteUpdatesPending: name === 'remote-changed', ...extra });
    if (!state.passwordRecoveryActive && ['connected', 'syncing', 'remote-changed', 'conflict'].includes(name)) closeAuthGate();
  };
  const modal = (title, html, { locked = false } = {}) => {
    const previous = document.querySelector('[data-cloud-modal]');
    if (previous?.classList.contains('auth-gate')) document.body.classList.remove('auth-gate-open');
    previous?.remove();
    const root = document.createElement('div');
    root.dataset.cloudModal = 'true';
    root.className = 'modal-backdrop';
    if (locked) { root.classList.add('auth-gate'); document.body.classList.add('auth-gate-open'); }
    root.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h3>${esc(title)}</h3>${locked ? '' : '<button class="close" data-cloud-close aria-label="Kapat">×</button>'}</div><div class="form" style="padding:0">${html}</div></section>`;
    root.addEventListener('click', event => { if (!locked && (event.target === root || event.target.closest('[data-cloud-close]'))) root.remove(); });
    document.body.append(root);
    return root;
  };
  const closeModal = () => {
    const root = document.querySelector('[data-cloud-modal]');
    if (root?.classList.contains('auth-gate')) document.body.classList.remove('auth-gate-open');
    root?.remove();
  };

  async function acceptPendingInvite(session = state.session) {
    const code = localStorage.getItem(pendingInviteKey);
    if (!code || !session?.user) return null;
    const accountEmail = String(session.user.email || '').trim().toLocaleLowerCase('en-US');
    const savedEmail = String(localStorage.getItem(pendingInviteEmailKey) || '').trim().toLocaleLowerCase('en-US');
    if (savedEmail && savedEmail !== accountEmail) {
      localStorage.removeItem(pendingInviteKey);
      localStorage.removeItem(pendingInviteEmailKey);
      throw new Error('Açık davet başka bir e-posta hesabına ait. Doğru personel davet bağlantısını açıp davet edilen e-posta ile giriş yapın.');
    }
    if (state.inviteActivation) return state.inviteActivation;
    state.inviteActivation = (async () => {
      const { data, error } = await withTimeout(
        () => state.client.rpc('accept_rehber_employee_invite', { p_code: code }),
        15000,
        'Davet doğrulaması zaman aşımına uğradı. Bağlantıyı kontrol edip yeniden giriş yapın.'
      );
      if (error) {
        if (/farklı bir e-posta adresi için oluşturulmuş/i.test(String(error.message || ''))) {
          localStorage.removeItem(pendingInviteKey);
          localStorage.removeItem(pendingInviteEmailKey);
          throw new Error('Açık davet başka bir e-posta hesabına ait. Doğru personel davet bağlantısını açıp davet edilen e-posta ile giriş yapın.');
        }
        throw error;
      }
      localStorage.removeItem(pendingInviteKey);
      localStorage.removeItem(pendingInviteEmailKey);
      return data;
    })();
    try { return await state.inviteActivation; }
    finally { state.inviteActivation = null; }
  }

  function friendlyAuthError(error, mode = 'login') {
    const message=String(error?.message||'').toLocaleLowerCase('en-US');
    const code=String(error?.code||'').toLocaleLowerCase('en-US');
    if(/otp_expired|token.*(expired|invalid)|invalid jwt|session.*missing/.test(message)||code==='otp_expired')return 'Parola yenileme bağlantısının süresi dolmuş veya bağlantı kullanılmış. Giriş ekranından bir kez yeni bağlantı isteyin.';
    if(code==='same_password'||/same[_\s-]?password|new password.*different from.*(old|current)|different from the (old|current) password/.test(message))return 'Yeni parolanız mevcut parolanızla aynı. Farklı bir parola seçin.';
    if(code==='weak_password'||/password.*(short|characters|length)|at least 8/.test(message))return 'Yeni parola en az 8 karakter olmalı.';
    if(/invalid login credentials|invalid email or password/.test(message))return 'E-posta veya parola doğru değil. Tekrar kontrol edin.';
    if(/email not confirmed|email confirmation/.test(message))return 'E-posta doğrulaması bekleniyor. Gelen kutunuzdaki doğrulama bağlantısını açın.';
    if(/already registered|user already exists/.test(message))return 'Bu e-posta ile hesap zaten var. Giriş yapmayı deneyin.';
    if(code==='over_email_send_rate_limit'||/email rate limit exceeded/.test(message))return 'E-posta gönderim sınırına ulaşıldı. Yeni aktivasyon e-postası istemeyin; gelen kutusu ve gereksiz klasörünü kontrol edin, daha sonra tek sefer deneyin.';
    if(/rate limit|too many requests/.test(message))return 'Kısa sürede çok fazla deneme yapıldı. Bir süre bekleyip tek seferde yeniden deneyin.';
    if(/network|fetch|timeout|timed out|zaman aşım|failed to connect|load failed/.test(message))return 'Bağlantı yanıt vermedi. İnternetinizi kontrol edip yeniden deneyin.';
    if(mode==='recovery')return 'Parola güncellenemedi. Farklı bir parola girip yeniden deneyin; sorun sürerse parola yenileme bağlantısını tekrar açın.';
    return mode==='register'?'Hesap oluşturulamadı. E-posta ve davet bilgilerini kontrol edin.':'Giriş yapılamadı. Bilgileri kontrol edip yeniden deneyin.';
  }
  function authEmailRedirectUrl() {
    const current = new URL(window.location.href);
    if (current.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(current.hostname)) return `${current.origin}/`;
    return 'https://rehber-oto-aku-takip.onrender.com/';
  }
  function authFeedback(form, message, kind = 'status') {
    form.querySelector('.auth-feedback')?.remove();
    const feedback=document.createElement('p');feedback.className=`form-note auth-feedback ${kind==='error'?'danger-text':''}`;feedback.setAttribute('role',kind==='error'?'alert':'status');feedback.textContent=message;form.append(feedback);return feedback;
  }
  function bindPasswordToggle(root) {
    root.querySelectorAll('[data-password-toggle]').forEach(button=>button.addEventListener('click',()=>{
      const input=root.querySelector(`#${CSS.escape(button.dataset.passwordToggle)}`);if(!input)return;
      const show=input.type==='password';input.type=show?'text':'password';button.textContent=show?'Gizle':'Göster';button.setAttribute('aria-pressed',String(show));
    }));
  }
  function openLogin(message = '', required = false) {
    if (state.passwordRecoveryActive && document.querySelector('#cloud-password-recovery-form')) return document.querySelector('[data-cloud-modal]');
    if (!state.client) {
      const root = modal('Oturum aç', `<div class="auth-brand"><span class="auth-brand-mark" aria-hidden="true">R</span><div><strong>Rehber Oto Teknoloji</strong><span>İşletme Yönetim Sistemi</span></div></div><p class="form-note" role="status">Bulut bağlantısı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.</p><div class="form-actions">${required ? '<button type="button" class="btn primary" id="cloud-login-retry">Bağlantıyı yeniden dene</button>' : '<button type="button" class="btn outline" data-cloud-close>Kapat</button>'}</div>`, { locked: required });
      root.querySelector('#cloud-login-retry')?.addEventListener('click', async event => {
        const button = event.currentTarget;button.disabled = true;button.textContent = 'Bağlanıyor…';
        try { await window.rehberSupabaseRetry?.(); }
        finally { if (!state.client) { button.disabled = false; button.textContent = 'Bağlantıyı yeniden dene'; } }
      });
      return;
    }
    const dismiss = required ? '' : '<button type="button" class="btn outline" data-cloud-close>Kapat</button>';
    const linkedInvite=localStorage.getItem(pendingInviteKey)||'';
    const inviteCodeField=linkedInvite?`<input type="hidden" name="inviteCode" value="${esc(linkedInvite)}">`:`<div class="field"><label for="cloud-register-code">Eski davet kodu</label><input id="cloud-register-code" name="inviteCode" autocomplete="off" autocapitalize="characters" required></div>`;
    const connectionNote=message&&message!=='İşletme kayıtlarına erişmek için giriş yapın.'?`<p class="form-note" role="status">${esc(/E-posta|parola|davet|zaman aşım|yanıt vermedi|bağlantı/i.test(message)?message:'Giriş işlemi tamamlanamadı. Bilgilerinizi ve bağlantınızı kontrol edip yeniden deneyin.')}</p>`:'';
    const root = modal('Oturum aç', `<div class="auth-brand"><span class="auth-brand-mark" aria-hidden="true">R</span><div><strong>Rehber Oto Teknoloji</strong><span>İşletme Yönetim Sistemi</span></div></div><p class="auth-intro">İşletme kayıtlarınıza erişmek için hesabınızla giriş yapın.</p>${connectionNote}<form id="cloud-login-form"><div class="field"><label for="cloud-login-email">E-posta</label><input id="cloud-login-email" type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required></div><div class="field"><label for="cloud-login-password">Parola</label><div class="auth-password-control"><input id="cloud-login-password" type="password" name="password" autocomplete="current-password" required><button type="button" class="auth-password-toggle" data-password-toggle="cloud-login-password" aria-label="Parolayı göster" aria-pressed="false">Göster</button></div></div><button type="button" class="auth-link auth-reset-link" id="cloud-reset-password">Parolamı unuttum</button><div class="form-actions">${dismiss}<button type="submit" class="btn primary">Giriş yap</button></div></form><div class="auth-register-prompt"><span>${linkedInvite?'Yönetici davet bağlantısı bulundu.':'Personel davetiniz mi var?'}</span><button type="button" class="auth-link" id="cloud-show-register">${linkedInvite?'Hesabı etkinleştir':'Davet bağlantısı ile hesap aç'}</button></div><form id="cloud-register-form" hidden><div class="auth-register-heading"><strong>Personel hesabını etkinleştir</strong><button type="button" class="auth-link" id="cloud-back-to-login">Girişe dön</button></div><p class="form-note">Davet edilen e-posta adresini girip kendi parolanızı belirleyin. Bağlantı tek kullanımlıktır.</p><div class="field"><label for="cloud-register-email">Davet e-postası</label><input id="cloud-register-email" type="email" name="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>${inviteCodeField}<div class="field"><label for="cloud-register-password">Yeni parola</label><div class="auth-password-control"><input id="cloud-register-password" type="password" name="password" autocomplete="new-password" aria-describedby="cloud-register-password-help" required><button type="button" class="auth-password-toggle" data-password-toggle="cloud-register-password" aria-label="Parolayı göster" aria-pressed="false">Göster</button></div><small id="cloud-register-password-help" aria-live="polite">En az 8 karakter</small></div><div class="field"><label for="cloud-register-confirm">Yeni parola tekrar</label><div class="auth-password-control"><input id="cloud-register-confirm" type="password" name="confirmPassword" autocomplete="new-password" aria-describedby="cloud-register-confirm-help" required><button type="button" class="auth-password-toggle" data-password-toggle="cloud-register-confirm" aria-label="Parola tekrarını göster" aria-pressed="false">Göster</button></div><small id="cloud-register-confirm-help" role="status" aria-live="polite"></small></div><div class="form-actions"><button type="submit" class="btn primary">Hesabı etkinleştir</button></div></form>`, { locked: required });
    bindPasswordToggle(root);
    const loginForm=root.querySelector('#cloud-login-form');
    const registerForm=root.querySelector('#cloud-register-form');
    const registerPassword=root.querySelector('#cloud-register-password');
    const registerConfirm=root.querySelector('#cloud-register-confirm');
    const registerPasswordHelp=root.querySelector('#cloud-register-password-help');
    const registerConfirmHelp=root.querySelector('#cloud-register-confirm-help');
    const updateInvitePasswordHints=()=>{
      const password=registerPassword.value,confirmation=registerConfirm.value;
      const tooShort=password.length>0&&password.length<8;
      const mismatch=confirmation.length>0&&password!==confirmation;
      registerPasswordHelp.textContent=tooShort?'Yeni parola en az 8 karakter olmalı.':'En az 8 karakter';
      registerPasswordHelp.classList.toggle('danger-text',tooShort);
      registerConfirmHelp.textContent=mismatch?'Parolalar eşleşmiyor. İki alanı aynı girin.':'';
      registerConfirmHelp.classList.toggle('danger-text',mismatch);
      return !tooShort&&!mismatch&&password.length>=8&&password===confirmation;
    };
    registerPassword.addEventListener('input',()=>{registerForm.querySelector('.auth-feedback')?.remove();updateInvitePasswordHints();});
    registerConfirm.addEventListener('input',()=>{registerForm.querySelector('.auth-feedback')?.remove();updateInvitePasswordHints();});
    root.querySelector('#cloud-show-register').addEventListener('click',()=>{loginForm.hidden=true;root.querySelector('.auth-register-prompt').hidden=true;registerForm.hidden=false;root.querySelector('#cloud-register-email').focus();});
    root.querySelector('#cloud-back-to-login').addEventListener('click',()=>{registerForm.hidden=true;loginForm.hidden=false;root.querySelector('.auth-register-prompt').hidden=false;root.querySelector('#cloud-login-email').value=String(root.querySelector('#cloud-register-email').value||'').trim();root.querySelector('#cloud-login-email').focus();});
    root.querySelector('#cloud-reset-password').addEventListener('click',async event=>{
      const button=event.currentTarget,email=String(root.querySelector('#cloud-login-email').value||'').trim(),field=root.querySelector('#cloud-login-email');
      if(!email){field.focus();field.setCustomValidity('Parola yenileme bağlantısını göndermek için e-posta adresinizi girin.');field.reportValidity();field.addEventListener('input',()=>field.setCustomValidity(''),{once:true});return;}
      button.disabled=true;button.textContent='Gönderiliyor…';
      try {const {error}=await state.client.auth.resetPasswordForEmail(email,{redirectTo:authEmailRedirectUrl()});if(error)throw error;authFeedback(loginForm,'Hesabınız varsa parola yenileme bağlantısı e-posta adresinize gönderildi. Gelen kutunuzu kontrol edin.');}
      catch(error){authFeedback(loginForm,friendlyAuthError(error),'error');}
      finally{button.disabled=false;button.textContent='Parolamı unuttum';}
    });
    loginForm.addEventListener('submit', async event => {
      event.preventDefault();const button=loginForm.querySelector('button[type="submit"]'),form=new FormData(loginForm);loginForm.querySelector('.auth-feedback')?.remove();button.disabled=true;button.textContent='Giriş yapılıyor…';
      try {
        const { data, error } = await withTimeout(
          () => state.client.auth.signInWithPassword({ email: String(form.get('email')).trim(), password: String(form.get('password')) }),
          20000,
          'Giriş isteği zaman aşımına uğradı. İnternetinizi kontrol edip yeniden deneyin.'
        );
        if (error) throw error;
        if (!required) closeModal();else {
          const session=data?.session;
          if(!session?.user?.id)throw new Error('Giriş oturumu doğrulanamadı. Giriş ekranından yeniden deneyin.');
          button.textContent = 'Oturum doğrulanıyor…'; button.disabled = true;
          const authTask=state.authTasks.get(session.user.id);
          await withTimeout(() => authTask || handleSession(session), 25000, 'Oturum açıldı ancak işletme bağlantısı zaman aşımına uğradı. Yeniden giriş yapın.');
          if(button.isConnected){button.disabled=false;button.textContent='Giriş yap';authFeedback(loginForm,'Oturum doğrulanamadı. Bağlantıyı kontrol edip yeniden deneyin.','error');}
        }
      } catch (error) {
        button.disabled=false;button.textContent='Giriş yap';authFeedback(loginForm,friendlyAuthError(error),'error');
      }
    });
    if(linkedInvite){loginForm.hidden=true;root.querySelector('.auth-register-prompt').hidden=true;root.querySelector('#cloud-register-form').hidden=false;}
    registerForm.addEventListener('submit', async event => {
      event.preventDefault();const form=new FormData(registerForm),code=String(form.get('inviteCode')||'').trim(),password=String(form.get('password')),confirmPassword=String(form.get('confirmPassword')),button=registerForm.querySelector('button[type="submit"]');registerForm.querySelector('.auth-feedback')?.remove();
      if(password.length<8){updateInvitePasswordHints();authFeedback(registerForm,'Yeni parola en az 8 karakter olmalı.','error');registerPassword.focus();return;}
      if(password!==confirmPassword){updateInvitePasswordHints();authFeedback(registerForm,'Parolalar eşleşmiyor. İki alanı aynı girin.','error');registerConfirm.focus();return;}
      updateInvitePasswordHints();button.disabled=true;button.textContent='Hesap oluşturuluyor…';localStorage.setItem(pendingInviteKey,code);localStorage.setItem(pendingInviteEmailKey,String(form.get('email')||'').trim().toLocaleLowerCase('en-US'));
      try {
        const { data, error } = await state.client.auth.signUp({email:String(form.get('email')).trim(),password,options:{emailRedirectTo:authEmailRedirectUrl()}});
        if(error)throw error;
        if(data.session){try{await acceptPendingInvite(data.session);}catch(acceptError){authFeedback(registerForm,'Hesap açıldı ancak davet etkinleştirilemedi. Kodu kontrol edin veya yöneticinizden yeni davet isteyin.','error');}await handleSession(data.session);}
        if(data.session&&state.row)closeModal();else{button.disabled=true;button.textContent=data.session?'Davet doğrulanıyor…':'E-posta onayı bekleniyor';authFeedback(registerForm,data.session?'Hesap açıldı; davet kabulü doğrulanıyor. Bu düğmeye tekrar basmayın.':'Hesap oluşturuldu; davet henüz kabul edilmedi. E-posta doğrulama bağlantısı geldiyse açın. Sonra “Girişe dön” düğmesine basıp davet edilen e-posta ve yeni parolanızla giriş yapın. Aktivasyonu tekrar göndermeyin.');}
      } catch(error){button.disabled=false;button.textContent='Personel hesabı oluştur';authFeedback(registerForm,friendlyAuthError(error,'register'),'error');}
    });
  }
  function openPasswordRecovery(session = state.session, remember = false) {
    if (!session?.user?.id) return;
    if (remember) recoveryIntent.remember(session.user.id);
    if (!recoveryIntent.matches(session.user.id)) return openLogin('Parola yenileme bağlantısı geçersiz veya süresi dolmuş. Giriş ekranından yeni bir bağlantı isteyin.', true);
    recoveryEventUserId = '';
    state.session = session;
    state.recoveryUserId = session.user.id;
    if (state.passwordRecoveryActive && document.querySelector('#cloud-password-recovery-form')) return document.querySelector('[data-cloud-modal]');
    state.passwordRecoveryActive = true;
    const root=modal('Parolayı yenile',`<div class="auth-brand"><span class="auth-brand-mark" aria-hidden="true">R</span><div><strong>Rehber Oto Teknoloji</strong><span>Güvenli hesap yenileme</span></div></div><p class="auth-intro">Yeni parolanızı belirleyin. En az 8 karakter kullanın.</p><form id="cloud-password-recovery-form"><div class="field"><label for="cloud-recovery-password">Yeni parola</label><div class="auth-password-control"><input id="cloud-recovery-password" type="password" name="password" autocomplete="new-password" aria-describedby="cloud-recovery-password-help" required><button type="button" class="auth-password-toggle" data-password-toggle="cloud-recovery-password" aria-label="Parolayı göster" aria-pressed="false">Göster</button></div><small id="cloud-recovery-password-help" aria-live="polite">En az 8 karakter; önceki parolanızdan farklı olmalı.</small></div><div class="field"><label for="cloud-recovery-confirm">Yeni parola tekrar</label><div class="auth-password-control"><input id="cloud-recovery-confirm" type="password" name="confirmPassword" autocomplete="new-password" aria-describedby="cloud-recovery-confirm-help" required><button type="button" class="auth-password-toggle" data-password-toggle="cloud-recovery-confirm" aria-label="Parola tekrarını göster" aria-pressed="false">Göster</button></div><small id="cloud-recovery-confirm-help" aria-live="polite"></small></div><div class="form-actions"><button type="button" class="btn outline" id="cloud-recovery-cancel">İptal et</button><button type="submit" class="btn primary">Parolayı güncelle</button></div></form>`,{locked:true});
    bindPasswordToggle(root);
    const recoveryForm=root.querySelector('#cloud-password-recovery-form');
    const recoveryPassword=root.querySelector('#cloud-recovery-password');
    const recoveryConfirm=root.querySelector('#cloud-recovery-confirm');
    const recoveryPasswordHelp=root.querySelector('#cloud-recovery-password-help');
    const recoveryConfirmHelp=root.querySelector('#cloud-recovery-confirm-help');
    const recoverySubmit=root.querySelector('#cloud-password-recovery-form button[type="submit"]');
    const leaveRecovery=async message=>{
      recoveryIntent.clear();state.passwordRecoveryActive=false;state.recoveryUserId='';state.session=null;state.seenSession='';state.loadingFor='';
      recoveryExitPending=true;
      const signOutPromise=Promise.resolve().then(()=>state.client.auth.signOut()).catch(()=>{});
      signOutPromise.then(()=>{recoveryExitPending=false;});
      try{await withTimeout(()=>signOutPromise,7000,'Oturum kapatma yanıt vermedi.');}catch{}
      openLogin(message,true);
    };
    root.querySelector('#cloud-recovery-cancel').addEventListener('click', async () => {
      await leaveRecovery('Parola yenileme iptal edildi. Giriş ekranından oturum açın.');
    });
    const recoverySubmitGate=window.rehberRecoveryIntent.createSubmitGate();
    let recoveryLastPointerActivation=0;
    const updateRecoveryHints=()=>{
      const password=recoveryPassword.value,confirmation=recoveryConfirm.value;
      const tooShort=password.length>0&&password.length<8;
      const mismatch=confirmation.length>0&&password!==confirmation;
      recoveryPasswordHelp.textContent=tooShort?'Yeni parola en az 8 karakter olmalı.':'En az 8 karakter; önceki parolanızdan farklı olmalı.';
      recoveryPasswordHelp.classList.toggle('danger-text',tooShort);
      recoveryConfirmHelp.textContent=mismatch?'Parolalar eşleşmiyor. İki alanı aynı girin.':'';
      recoveryConfirmHelp.classList.toggle('danger-text',mismatch);
      recoveryPassword.setAttribute('aria-invalid',String(tooShort));
      recoveryConfirm.setAttribute('aria-invalid',String(mismatch));
    };
    [recoveryPassword,recoveryConfirm].forEach(input=>input.addEventListener('input',()=>{recoveryForm.querySelector('.auth-feedback')?.remove();updateRecoveryHints();}));
    const handleRecoverySubmit=async event=>{
      event.preventDefault();
      const form=recoveryForm,values=new FormData(form),password=String(values.get('password')),confirmPassword=String(values.get('confirmPassword')),button=recoverySubmit;form.querySelector('.auth-feedback')?.remove();
      const passwordProblem=window.rehberRecoveryIntent.validatePasswordPair(password,confirmPassword);
      if(passwordProblem==='short'){const feedback=authFeedback(form,'Yeni parola en az 8 karakter olmalı.','error');form.prepend(feedback);root.querySelector('#cloud-recovery-password').focus();return;}
      if(passwordProblem==='mismatch'){const feedback=authFeedback(form,'Parolalar eşleşmiyor. İki alanı aynı girin.','error');form.prepend(feedback);root.querySelector('#cloud-recovery-confirm').focus();return;}
      if(!recoverySubmitGate.begin())return;
      button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Güncelleniyor…';
      const progress=authFeedback(form,'Parolanız güvenli biçimde güncelleniyor…');form.prepend(progress);
      let timeoutId;
      try {
        const updatePromise=state.client.auth.updateUser({password});
        const timeoutPromise=new Promise((_,reject)=>{timeoutId=setTimeout(()=>{const error=new Error('Password update response timed out');error.code='rehber_password_update_timeout';reject(error);},30000);});
        const {error}=await Promise.race([updatePromise,timeoutPromise]);if(error)throw error;
        recoveryIntent.clear();
        state.seenSession='';state.loadingFor='';
        const successRoot=modal('Parola güncellendi',`<div class="auth-brand"><span class="auth-brand-mark" aria-hidden="true">R</span><div><strong>Rehber Oto Teknoloji</strong><span>Güvenli hesap yenileme</span></div></div><p class="form-note" role="status">Yeni parolanız kaydedildi. Giriş ekranına dönüp yeni parolanızla oturum açın.</p><div class="form-actions"><button type="button" class="btn primary" id="cloud-recovery-finish">Giriş ekranına dön</button></div>`,{locked:true});
        successRoot.querySelector('#cloud-recovery-finish').dataset.authControl='true';
        successRoot.querySelector('#cloud-recovery-finish').addEventListener('click',()=>{void leaveRecovery('Yeni parolanız kaydedildi. Yeni parolanızla giriş yapın.');});
      }
      catch(error){
        if(error?.code==='rehber_password_update_timeout'){
          const actions=form.querySelector('.form-actions');
          const feedback=authFeedback(form,'Sunucudan 30 saniye içinde yanıt alınamadı. Parola değişikliği tamamlanmış olabilir. Bir dakika bekleyin, sonra yeni parolanızla giriş yapın. Giriş olmazsa parola yenilemeyi yeniden başlatın.','error');form.prepend(feedback);
          const finish=document.createElement('button');finish.type='button';finish.className='btn outline';finish.dataset.authControl='true';finish.textContent='Giriş ekranına dön';
          finish.addEventListener('click',()=>{void leaveRecovery('İşlemin sonucu doğrulanamadı. Bir dakika sonra yeni parolanızla giriş yapın.');});
          actions?.append(finish);
        } else {
          const expired=/otp_expired|token.*(expired|invalid)|invalid jwt|session.*missing/i.test(String(error?.message||''))||String(error?.code||'')==='otp_expired';
          if(expired){await leaveRecovery(window.rehberRecoveryIntent.passwordErrorMessage(error));return;}
          recoverySubmitGate.finish();button.disabled=false;button.removeAttribute('aria-busy');button.textContent='Parolayı güncelle';const feedback=authFeedback(form,window.rehberRecoveryIntent.passwordErrorMessage(error),'error');form.prepend(feedback);
        }
      }
      finally{clearTimeout(timeoutId);}
    };
    recoveryForm.addEventListener('submit',handleRecoverySubmit);
    const activateRecoverySubmit=event=>{
      if(event.type==='click'&&Date.now()-recoveryLastPointerActivation<600){event.preventDefault();return;}
      if(event.type==='pointerup')recoveryLastPointerActivation=Date.now();
      void handleRecoverySubmit(event);
    };
    recoverySubmit.addEventListener('pointerup',activateRecoverySubmit);
    recoverySubmit.addEventListener('click',activateRecoverySubmit);
  }

  function openInviteActivation() {
    if (!state.session?.user) return openLogin('Önce personel hesabıyla giriş yapın.');
    const root = modal('Personel davetini etkinleştir', `<p class="form-note">Parola oluşturduktan sonra e-posta doğrulaması istendiyse gelen bağlantıyı açın. Davet, personel hesabıyla ilk başarılı girişte kabul edilir. Eski bir kodla davet aldıysanız aşağıya girebilirsiniz.</p><form id="cloud-activate-invite-form"><div class="field"><label>Eski davet kodu</label><input name="inviteCode" value="${esc(localStorage.getItem(pendingInviteKey) || '')}" required autocomplete="off"></div><div class="form-actions"><button type="button" class="btn outline" data-cloud-close>Kapat</button><button type="submit" class="btn primary">Davetimi etkinleştir</button></div></form>`);
    root.querySelector('#cloud-activate-invite-form').addEventListener('submit', async event => {
      event.preventDefault();
      const code = String(new FormData(event.currentTarget).get('inviteCode')).trim();
      localStorage.setItem(pendingInviteKey, code);
      localStorage.setItem(pendingInviteEmailKey, String(state.session?.user?.email || '').trim().toLocaleLowerCase('en-US'));
      const button = root.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = 'Etkinleştiriliyor…';
      try {
        await acceptPendingInvite(state.session);
        state.seenSession = ''; state.loadingFor = ''; state.revision = null; state.row = null; state.active = false;
        closeModal(); await refreshWorkspace(false);
      } catch (error) {
        button.disabled = false; button.textContent = 'Davetimi etkinleştir';
        const feedback = document.createElement('p'); feedback.className = 'form-note'; feedback.setAttribute('role', 'alert'); feedback.textContent = `Davet etkinleştirilemedi: ${error.message}`; root.querySelector('form').append(feedback);
      }
    });
  }

  function backupLocal() {
    const key = `rehberOtoAkuTakip.cloudBackup.${new Date().toISOString().replace(/[:.]/g, '-')}`;
    const value = JSON.stringify(app.snapshot());
    localStorage.setItem(key, value);
    if (localStorage.getItem(key) !== value) throw new Error('Yerel yedek doğrulanamadı. Bulut kayıtları açılmadı.');
  }

  async function resetWorkspace() {
    if (!state.client || !state.session || !state.active || state.blocked || state.revision === null) {
      throw new Error('Bulut eşitlemesi hazır değil. Kayıtları değiştirmedim; bulut durumunu yenileyip tekrar deneyin.');
    }
    const latest = await readWorkspace();
    if (latest.member_role !== 'admin') throw new Error('Bulut kayıtlarını yalnızca yönetici sıfırlayabilir.');
    if (latest.revision !== state.revision) throw new Error('Bulut sürümü değişmiş. Hiçbir kayıt silinmedi; bulutu yenileyip tekrar kontrol edin.');
    if (!window.confirm('Rehber Oto bulutundaki ve bu cihazdaki tüm işletme kayıtları sıfırlanacak: stok modelleri, seri numaraları, faturalar, tedarikçiler, cariler, müşteriler, satışlar, araçlar, hizmetler, iş emirleri, hurda ve finans hareketleri. Personel hesabı ve kuruluş üyeliği korunur. İşlemden önce bulut ve cihaz yedeği saklanacak. Devam edilsin mi?')) return false;

    clearTimeout(state.timer);
    const remoteBackupKey = `${cloudBackupPrefix}remote-before-empty-reset.${new Date().toISOString().replace(/[:.]/g, '-')}`;
    const remoteBackup = JSON.stringify(latest.state);
    localStorage.setItem(remoteBackupKey, remoteBackup);
    if (localStorage.getItem(remoteBackupKey) !== remoteBackup) throw new Error('Bulut yedeği doğrulanamadı; sıfırlama yapılmadı.');
    backupLocal();

    const blank = app.emptyState();
    state.active = false;
    state.blocked = true;
    status('syncing', { organization: latest.organization_name || 'Rehber Oto Teknoloji', message: 'Bulut kayıtları yedeklendi; boş başlangıç kaydediliyor…' });
    const { data, error } = await state.client.rpc('save_rehber_workspace_state', {
      p_expected_revision: latest.revision,
      p_state: blank
    });
    if (error) {
      state.blocked = false;
      status('conflict', { organization: latest.organization_name || 'Rehber Oto Teknoloji', message: `Bulut sıfırlanamadı; kayıtlar korunuyor: ${error.message}` });
      throw error;
    }

    const newRevision = Number(data);
    const verified = await readWorkspace();
    const normalized = app.normalizeState(verified.state);
    if (verified.revision !== newRevision || stableValue(normalized) !== stableValue(blank)) {
      status('conflict', { organization: latest.organization_name || 'Rehber Oto Teknoloji', message: 'Buluta yazım sonrası doğrulama tamamlanamadı. Yedekler korundu; bulut durumunu yenileyin.' });
      throw new Error('Bulut sıfırlama sonucu doğrulanamadı. Yedekler korundu.');
    }

    app.replaceState(normalized);
    activateRemote({ ...verified, state: normalized, revision: newRevision });
    status('connected', { organization: verified.organization_name || 'Rehber Oto Teknoloji', message: 'Bulut ve bu cihaz boş başlangıca alındı. Personel hesabı korundu.' });
    return true;
  }

  function clearLocalCloudBackups() {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(cloudBackupPrefix)) localStorage.removeItem(key);
    }
  }

  function samePermissions(left, right) {
    const normalize = value => JSON.stringify(Object.fromEntries(Object.entries(value || {}).sort(([a],[b]) => a.localeCompare(b))));
    return normalize(left) === normalize(right);
  }

  function applyRoleChange(row) {
    const previousRole = state.row?.member_role;
    const permissionsChanged = !samePermissions(state.row?.member_permissions, row.member_permissions);
    if (!previousRole || (previousRole === row.member_role && !permissionsChanged)) return false;
    const userId = state.session?.user?.id || '';
    const organizationId = row.organization_id || state.row?.organization_id || '';
    let unsyncedSnapshot = null;
    try { if (!localMatchesSyncedSnapshot()) unsyncedSnapshot = app.snapshot(); } catch { unsyncedSnapshot = null; }
    const recoveryKey = userId && organizationId ? `${userId}:${organizationId}` : '';
    if (unsyncedSnapshot && recoveryKey && !deferredRoleSnapshots.has(recoveryKey)) {
      deferredRoleSnapshots.set(recoveryKey, { userId, organizationId, capturedAt: new Date().toISOString(), snapshot: unsyncedSnapshot });
    }
    state.active = false;
    state.blocked = true;
    if (row.member_role === 'service') clearLocalCloudBackups();
    app.setCloudUser({ email: state.session?.user?.email, role: row.member_role, permissions: row.member_permissions });
    try {
      app.replaceState(row.state);
      rememberSyncedSnapshot(app.snapshot());
    } catch (error) {
      app.clearState();
      throw error;
    }
    state.row = row;
    state.revision = row.revision;
    state.blocked = false;
    state.active = true;
    const hasOwnRecovery = Boolean(recoveryKey && deferredRoleSnapshots.has(recoveryKey));
    if (row.member_role === 'admin' && hasOwnRecovery) offerDeferredRoleSnapshot();
    const roleMessage = !hasOwnRecovery
      ? 'Personel yetkileriniz güncellendi; ekran yeni izinlere göre yenilendi.'
      : row.member_role === 'admin'
        ? 'Yetki öncesi eşitlenmemiş yerel kayıtlar otomatik gönderilmedi. Bu sekmede yönetici kurtarma dosyası alınabilir; sekmeyi kapatmayın.'
        : 'Yetki öncesi eşitlenmemiş kayıtlar otomatik gönderilmedi. Kurtarma için aynı kuruluşun yöneticisi bu sekmede oturum açmalı; sekmeyi kapatmayın.';
    status('connected', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: roleMessage });
    return true;
  }

  function offerDeferredRoleSnapshot() {
    const userId = state.session?.user?.id || '';
    const organizationId = state.row?.organization_id || '';
    const recoveryKey = `${userId}:${organizationId}`;
    const pending = deferredRoleSnapshots.get(recoveryKey);
    if (!pending || state.row?.member_role !== 'admin' || state.session?.user?.id !== pending.userId || state.row?.organization_id !== pending.organizationId || document.querySelector('#cloud-deferred-role-snapshot')) return;
    const root = modal('Yetki değişiminden önceki yerel kayıtlar', '<p class="form-note">Yetki değişimi sırasında bu tarayıcıda buluta gönderilmemiş kayıtlar bulundu. Bu veriler personele gösterilmedi ve otomatik olarak buluta gönderilmedi. Yönetici olarak yalnızca kurtarma dosyası indirebilir veya bu bekleyen kopyayı kaldırabilirsiniz.</p><p class="form-note">Dosya müşteri, cari, seri numarası ve işlem bilgileri içerebilir. İndirdikten sonra güvenli yerde saklayın.</p><div class="form-actions"><button type="button" class="btn outline" id="cloud-discard-role-snapshot">Bekleyen kopyayı kaldır</button><button type="button" class="btn primary" id="cloud-download-role-snapshot">Yönetici kurtarma dosyasını indir</button></div>');
    root.id = 'cloud-deferred-role-snapshot';
    root.querySelector('#cloud-download-role-snapshot').addEventListener('click', () => {
      if (state.row?.member_role !== 'admin' || state.session?.user?.id !== pending.userId || state.row?.organization_id !== pending.organizationId) return;
      const blob = new Blob([JSON.stringify({ format: 'rehber-oto-role-change-recovery', createdAt: pending.capturedAt, organizationId: pending.organizationId, data: pending.snapshot }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url; anchor.download = `rehber-oto-yonetici-kurtarma-${new Date().toISOString().slice(0, 10)}.json`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      deferredRoleSnapshots.delete(recoveryKey); closeModal();
    });
    root.querySelector('#cloud-discard-role-snapshot').addEventListener('click', () => { deferredRoleSnapshots.delete(recoveryKey); closeModal(); });
  }

  function clearRevokedWorkspace() {
    state.active = false;
    state.blocked = true;
    state.revision = null;
    state.row = null;
    state.syncedHash = null;
    localStorage.removeItem(syncedSnapshotKey);
    clearInterval(state.poll);
    clearLocalCloudBackups();
    app.setCloudUser({ email: state.session?.user?.email, role: 'viewer' });
    app.clearState();
    status('unavailable', { message: 'Bu hesap artık kuruluşta yetkili değil. Bu oturumdaki bulut kayıtları temizlendi; yöneticiyle görüşün.' });
    if (location.protocol !== 'file:') openLogin('Bu hesap kuruluşta yetkili değil. Yetkili personel hesabıyla giriş yapın.', true);
  }

  async function readWorkspace() {
    const { data, error } = await withTimeout(
      () => state.client.rpc('get_rehber_workspace_state'),
      15000,
      'İşletme verileri 15 saniyede yanıt vermedi. İnternetinizi kontrol edip yeniden deneyin.'
    );
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('Supabase kuruluş üyeliği veya çalışma alanı bulunamadı.');
    return { ...row, revision: Number(row.revision || 0), state: row.state && typeof row.state === 'object' ? row.state : {} };
  }

  function makeSnapshot() {
    return new Promise(resolve => {
      state.queue = state.queue.catch(() => {}).then(async () => {
        if (!state.active || state.blocked || !state.session || state.revision === null) return resolve(false);
        status('syncing');
        try {
          const snapshot = app.snapshot();
          const expected = state.revision;
          if (state.row?.revision === expected && stableValue(state.row.state) === stableValue(snapshot)) {
            state.blocked = false;
            rememberSyncedSnapshot(snapshot);
            status('connected', { organization: state.row.organization_name || 'Rehber Oto Teknoloji' });
            return resolve(true);
          }
          const { data, error } = await state.client.rpc('save_rehber_workspace_state', { p_expected_revision: expected, p_state: snapshot });
          if (error) throw error;
          state.revision = Number(data);
          state.row = { ...(state.row || {}), state: snapshot, revision: state.revision };
          rememberSyncedSnapshot(snapshot);
          state.blocked = false;
          status('connected', { organization: state.row.organization_name || 'Rehber Oto Teknoloji' });
          resolve(true);
        } catch (error) {
          state.blocked = true;
          const message = String(error?.message || 'Bilinmeyen bağlantı hatası.');
          status('conflict', { message: message.includes('workspace_conflict') ? 'Başka bir kullanıcı veriyi güncelledi. Değişiklikler bu tarayıcıda korundu; önce bulut sürümünü inceleyip yenileyin.' : `Buluta kaydedilemedi: ${message}` });
          resolve(false);
        }
      });
      state.queue.catch(error => {
        state.blocked = true;
        status('conflict', { message: `Buluta kaydedilemedi: ${error?.message || 'Bekleyen kayıt kuyruğu tamamlanamadı.'}` });
        resolve(false);
      });
    });
  }

  async function uploadLocal() {
    if (!state.row || state.row.revision !== 0) return;
    const summary = localSummary();
    if (!window.confirm(`Bu tarayıcıdaki Rehber Oto kayıtları ${state.row.organization_name || 'Rehber Oto Teknoloji'} kuruluşunun Supabase bulutuna gönderilecek. Müşteri iletişim/cari bilgileri, stok seri numaraları, alış ve satışlar, ödemeler, faturalar ve diğer iş kayıtları bu bulut projesinde saklanacak. Yerel kopya korunur. Aktarılsın mı?`)) return;
    state.active = true;
    state.revision = 0;
    const saved = await makeSnapshot();
    if (!saved) { state.active = false; return; }
    localStorage.setItem(cloudManagedKey, 'true');
    closeModal();
    status('connected', { organization: state.row.organization_name || 'Rehber Oto Teknoloji' });
  }

  function showInitialTransfer(row) {
    state.row = row;
    const summary = localSummary();
    const root = modal('Yerel kayıtları buluta aktar', `<p class="form-note"><strong>${esc(row.organization_name || 'Rehber Oto Teknoloji')}</strong> kuruluşuna ilk aktarım yapılacak. Bulut çalışma alanı henüz boş.</p><p class="form-note">${esc(counts(summary))}<br>${summary.total} kayıt aktarılabilir. Bu tarayıcıdaki yerel kopya korunacak.</p><p class="form-note">Hedef: <code>rtukdikzxthmaegkrneh.supabase.co</code>. Müşteri, finans, stok, fatura ve hizmet kayıtları bu Supabase projesine gidecek.</p><div class="form-actions"><button type="button" class="btn outline" data-cloud-close>Şimdilik yerelde kal</button><button type="button" class="btn primary" id="cloud-first-upload">Yerel kayıtları buluta aktar</button></div>`);
    root.querySelector('#cloud-first-upload').addEventListener('click', uploadLocal);
  }

  function activateRemote(row) {
    state.row = row;
    state.revision = row.revision;
    state.active = true;
    state.blocked = false;
    localStorage.setItem(cloudManagedKey, 'true');
    rememberSyncedSnapshot(app.snapshot());
    status('connected', { organization: row.organization_name || 'Rehber Oto Teknoloji' });
  }

  function applyLatestRemote(row) {
    backupLocal();
    const normalized = app.normalizeState(row.state);
    app.replaceState(normalized);
    activateRemote({ ...row, state: normalized });
    status('connected', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: `Bulutun en son sürümü (${row.revision}) yüklendi.` });
  }

  async function signOutSafely() {
    if (!state.client?.auth || !state.session?.user) return;
    clearTimeout(state.timer);
    if (state.active && !state.blocked) {
      const saved = await makeSnapshot();
      if (!saved) {
        modal('Bulut kaydı tamamlanmadı', '<p class="form-note">Bekleyen değişiklikler buluta kaydedilemedi. Veri kaybını önlemek için oturum açık bırakıldı. Bağlantıyı düzeltip bulut durumunu yenileyin, ardından tekrar deneyin.</p><div class="form-actions"><button type="button" class="btn outline" data-cloud-close>Kapat</button></div>');
        return;
      }
    } else if (state.blocked || state.revision !== null && state.row?.revision !== state.revision) {
      modal('Bulut eşleşmesi bekliyor', '<p class="form-note">Bu tarayıcıda buluta henüz eşleşmemiş kayıtlar olabilir. Önce “Buluttan yenile” ile yedek alıp eşleşmeyi tamamlayın. Oturum açık bırakıldı.</p><div class="form-actions"><button type="button" class="btn outline" data-cloud-close>Kapat</button></div>');
      return;
    }
    const { error } = await state.client.auth.signOut();
    if (error) status('unavailable', { message: `Bulut oturumu kapatılamadı: ${error.message}` });
  }

  function openRemoteChoice(row) {
    row = { ...row, state: app.normalizeState(row.state) };
    state.row = row;
    const local = app.snapshot(), localCounts = stateCounts(local), cloudCounts = stateCounts(row.state), plan = mergeWorkspaceStates(local, row.state), mergedCounts = stateCounts(plan.state);
    const modelOnlyConflict = plan.conflicts.length > 0 && plan.conflicts.every(item => item.startsWith('models · ') && item.endsWith('aynı kimlikte farklı içerik'));
    const conflictHtml = modelOnlyConflict
      ? `<div class="form-note"><strong>${plan.conflicts.length} model kartında yerel ve bulut verisi farklı.</strong><ul>${plan.conflicts.slice(0,8).map(item=>`<li>${esc(item)}</li>`).join('')}</ul>${plan.conflicts.length>8?`<span>${plan.conflicts.length-8} model kartı daha var.</span>`:''} Bu işlemde yerel model kartları korunur; stok, seri, fatura, cari ve diğer kayıtlar normal şekilde birleştirilir.</div>`
      : plan.conflicts.length ? `<div class="form-note" role="alert"><strong>${plan.conflicts.length} çakışma bulundu; hiçbir kayıt gönderilmeyecek.</strong><ul>${plan.conflicts.slice(0,8).map(item=>`<li>${esc(item)}</li>`).join('')}</ul>${plan.conflicts.length>8?`<span>${plan.conflicts.length-8} çakışma daha var.</span>`:''} Çakışan kayıtları inceleyip düzeltin, sonra eşleştirmeyi yeniden başlatın.</div>`
        : `<p class="form-note">Yerel: ${localCounts.total} kayıt · Bulut: ${cloudCounts.total} kayıt · Birleştirme sonrası: ${mergedCounts.total} kayıt. Aynı kimlikte aynı olan kayıt tek kalır; her iki taraftaki farklı kayıtlar korunur.</p>`;
    const mergeLabel = modelOnlyConflict ? 'Yerel model kartlarını koru ve eşleştir' : 'Yerel ve bulutu eşleştir';
    const root = modal('Yerel ve bulut kayıtlarını eşleştir', `<p class="form-note"><strong>${esc(row.organization_name || 'Rehber Oto Teknoloji')}</strong> kuruluşunda ${row.revision}. bulut sürümü var.</p>${conflictHtml}<p class="form-note">Eşleştirme, yerel ve bulut kayıtlarını bir araya getirip sonucu Supabase’e kaydeder ve bu tarayıcıda açar. Müşteri/cari, seri numarası, satış, ödeme, fatura ve diğer iş kayıtları gönderilebilir. Önce iki tarafın kopyası bu tarayıcıda yedeklenir.</p><div class="form-actions"><button type="button" class="btn outline" data-cloud-close>Şimdilik bekle</button><button type="button" class="btn primary" id="cloud-merge-local" data-prefer-local-models="${modelOnlyConflict}" ${plan.conflicts.length&&!modelOnlyConflict?'disabled':''}>${mergeLabel}</button></div>`);
    root.querySelector('#cloud-merge-local').addEventListener('click', async event => {
      const button = event.currentTarget;
      if (button.disabled) return;
      button.disabled = true;
      try {
        const latestRead = await readWorkspace();
        const latest = { ...latestRead, state: app.normalizeState(latestRead.state) };
        if (latest.revision !== row.revision) throw new Error('Eşleştirme sırasında bulut sürümü değişti. Hiçbir kayıt yazılmadı; pencereyi kapatıp bulutu yeniden kontrol edin.');
        const preferLocalModels = button.dataset.preferLocalModels === 'true';
        const currentLocal = app.snapshot(), currentPlan = mergeWorkspaceStates(currentLocal, latest.state, { preferLocalModels });
        if (currentPlan.conflicts.length) throw new Error(`${currentPlan.conflicts.length} kayıt çakışması bulundu. Hiçbir kayıt yazılmadı; çakışmaların çözülmesi gerekiyor.`);
        const finalCounts = stateCounts(currentPlan.state);
        const modelChoice = preferLocalModels ? ' Çakışan model kartlarında bu tarayıcıdaki sürüm kullanılacak; diğer kayıtlar buluttaki sürümle birleştirilecek.' : '';
        if (!window.confirm(`${latest.organization_name || 'Rehber Oto Teknoloji'} Supabase bulutuna yerel ve bulut kayıtlarının eşleşmiş kopyası gönderilecek. Müşteri/cari, seri numarası, alış/satış, ödeme, fatura, araç, hurda ve hizmet kayıtları dahil olabilir. ${finalCounts.total} kayıt eşleşmiş halde saklanacak.${modelChoice} Devam edilsin mi?`)) return;
        backupLocal();
        const remoteKey = `${cloudBackupPrefix}remote-before-merge.${new Date().toISOString().replace(/[:.]/g, '-')}`;
        const remoteBackup = JSON.stringify(latest.state);
        localStorage.setItem(remoteKey, remoteBackup);
        if (localStorage.getItem(remoteKey) !== remoteBackup) throw new Error('Bulut yedeği doğrulanamadı. Eşleştirme yapılmadı.');
        app.replaceState(currentPlan.state);
        const normalizedState = app.snapshot();
        const { data, error } = await state.client.rpc('save_rehber_workspace_state', { p_expected_revision: latest.revision, p_state: normalizedState });
        if (error) throw error;
        const mergedRow = { ...latest, state: normalizedState, revision: Number(data) };
        activateRemote(mergedRow);
        closeModal();
        status('connected', { organization: mergedRow.organization_name || 'Rehber Oto Teknoloji', message: `${finalCounts.total} yerel ve bulut kaydı eşleştirildi.` });
      } catch (error) {
        const p = document.createElement('p'); p.className = 'form-note'; p.setAttribute('role', 'alert'); p.textContent = error.message || 'Eşleştirme tamamlanamadı.'; root.querySelector('.form').append(p);
        button.disabled = false;
      }
    });
  }

  function openRefreshChoice(row) {
    const root = modal('Bulutta yeni kayıtlar var', `<p class="form-note">Bulutun en son sürümü ${row.revision}. Yerel veriler yedeklendikten sonra bu sürüm tek seferde açılacak.</p><p class="form-note">Bu tarayıcıda buluta aktarılmamış değişiklikler varsa yedekten geri alınabilir. Güncellemeler arasında tek tek ilerlenmez.</p><div class="form-actions"><button type="button" class="btn outline" data-cloud-close>Şimdilik bekle</button><button type="button" class="btn primary" id="cloud-confirm-refresh">Yedek al ve son sürümü yükle</button></div>`);
    root.querySelector('#cloud-confirm-refresh').addEventListener('click', () => {
      try { backupLocal(); app.replaceState(row.state); activateRemote(row); closeModal(); }
      catch (error) { const p = document.createElement('p'); p.className = 'form-note'; p.textContent = error.message; root.querySelector('.form').append(p); }
    });
  }

  async function refreshWorkspace(manual = false) {
    try {
      const row = await readWorkspace();
      if (applyRoleChange(row)) return;
      state.row = row;
      app.setCloudUser({ email: state.session?.user?.email, role: row.member_role, permissions: row.member_permissions });
      if (state.revision === null) {
        if (row.revision > 0) {
          const sameAsLatest = stableValue(app.snapshot()) === stableValue(app.normalizeState(row.state));
          if (sameAsLatest) activateRemote({ ...row, state: app.normalizeState(row.state) });
          else if (localSummary().total === 0 || localMatchesSyncedSnapshot()) applyLatestRemote(row);
          else {
            status('remote-changed', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: 'Giriş doğrulandı. Yerel ve bulut kayıtları eşleştirme bekliyor.' });
            openRemoteChoice(row);
          }
        } else if (localSummary().total > 0) {
          status('remote-changed', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: 'Giriş doğrulandı. Yerel kayıtları buluta aktarma seçimi bekliyor.' });
          showInitialTransfer(row);
        }
        else activateRemote(row);
        state.seenSession = state.session?.user?.id || '';
        return;
      }
      if (row.revision !== state.revision && (!state.blocked || manual)) {
        state.active = false;
        if (localMatchesSyncedSnapshot() && !document.querySelector('.modal-backdrop')) applyLatestRemote(row);
        else {
          status('remote-changed', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: `Bulutta ${row.revision}. sürüm var. Yerel bekleyen değişiklikler korunuyor.` });
          if (manual) openRefreshChoice(row);
        }
      } else if (manual && row.revision === state.revision && !state.blocked) {
        state.blocked = false;
        state.active = true;
        status('connected', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: 'Bulut sürümü güncel.' });
      }
    } catch (error) {
      state.active = false;
      if (error?.code === '42501') {
        clearRevokedWorkspace();
      } else {
        status('unavailable', { message: `Bulut çalışma alanı okunamadı: ${error.message}` });
        if (location.protocol !== 'file:') openLogin(`Bulut erişimi doğrulanamadı: ${error.message}`, true);
      }
    }
  }

  async function handleSession(session) {
    if (state.passwordRecoveryActive) {
      if (session?.user?.id === state.recoveryUserId) { state.session = session; return; }
      recoveryIntent.clear(); state.passwordRecoveryActive = false; state.recoveryUserId = '';
    }
    if (!session?.user && !recoveryEventUserId) recoveryIntent.clear();
    if (session?.user?.id && recoveryIntent.matches(session.user.id)) { openPasswordRecovery(session); return; }
    const cloudDataMustStayLocked = localStorage.getItem(cloudManagedKey) === 'true';
    state.session = session;
    if (!session?.user) {
      state.active = false;
      state.revision = null;
      state.blocked = false;
      state.row = null;
      state.seenSession = '';
      state.loadingFor = '';
      state.syncedHash = null;
      localStorage.removeItem(syncedSnapshotKey);
      clearInterval(state.poll);
      if (cloudDataMustStayLocked) {
        clearLocalCloudBackups();
        app.setCloudUser({ role: 'viewer', email: 'Bulut oturumu kapalı' });
        app.clearState();
        status('signed-out', { message: 'Bulut oturumu kapatıldı. Kayıtlara yeniden erişmek için yetkili hesabınızla giriş yapın.' });
      } else {
        app.setCloudUser({ role: 'admin', email: 'Yerel yönetici' });
        status(state.client ? 'signed-out' : 'unavailable');
      }
      if (state.client && location.protocol !== 'file:') openLogin('İşletme kayıtlarına erişmek için giriş yapın.', true);
      return;
    }
    const userId = session.user.id;
    if (state.seenSession === userId || state.loadingFor === userId) return;
    state.loadingFor = userId;
    state.active = false;
    state.revision = null;
    state.blocked = false;
    app.setCloudUser({ email: session.user.email, role: 'viewer' });
    status('checking');
    try { await acceptPendingInvite(session); }
    catch (error) {
      state.seenSession = userId;
      state.loadingFor = '';
      status('unavailable', { message: `Personel daveti etkinleştirilemedi: ${error.message}` });
      if (location.protocol !== 'file:') openLogin(`Personel daveti doğrulanamadı: ${error.message}`, true);
      return;
    }
    await refreshWorkspace(false);
    state.seenSession = userId;
    state.loadingFor = '';
    if (deferredRoleSnapshots.has(`${userId}:${state.row?.organization_id || ''}`) && state.row?.member_role === 'admin') offerDeferredRoleSnapshot();
    clearInterval(state.poll);
    if (state.blocked && !state.row) return;
    state.poll = setInterval(async () => {
      if (!state.session) return;
      try {
        const row = await readWorkspace();
        if (applyRoleChange(row)) return;
        if (row.revision !== state.revision && !state.blocked) {
          state.active = false;
          state.row = row;
          if (localMatchesSyncedSnapshot() && !document.querySelector('.modal-backdrop')) applyLatestRemote(row);
          else status('remote-changed', { organization: row.organization_name || 'Rehber Oto Teknoloji', message: `Bulutta ${row.revision}. sürüm var. Yerel bekleyen değişiklikler korunuyor.` });
        } else state.row = row;
      } catch (error) {
        if (error?.code === '42501') clearRevokedWorkspace();
      }
    }, 20000);
  }

  async function initialize() {
    if (state.client || state.initializing || !window.rehberSupabase) return;
    state.initializing = true;
    state.client = window.rehberSupabase;
    state.client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN') recoveryExitPending=false;
      if (event === 'PASSWORD_RECOVERY' && session?.user?.id) { recoveryEventUserId = session.user.id; recoveryIntent.remember(session.user.id); }
      if (event === 'SIGNED_OUT') {
        recoveryEventUserId = ''; recoveryIntent.clear(); state.passwordRecoveryActive = false; state.recoveryUserId = '';
        if(recoveryExitPending)return;
      }
      const userId=session?.user?.id;
      let task;
      task=new Promise((resolve,reject)=>setTimeout(()=>{
        Promise.resolve(event === 'PASSWORD_RECOVERY' && session?.user ? openPasswordRecovery(session) : handleSession(session)).then(resolve,reject);
      },0));
      if(userId)state.authTasks.set(userId,task);
      task.then(()=>{if(userId&&state.authTasks.get(userId)===task)state.authTasks.delete(userId);},()=>{if(userId&&state.authTasks.get(userId)===task)state.authTasks.delete(userId);});
    });
    try {
      const initialSession = Object.prototype.hasOwnProperty.call(window, 'rehberSupabaseInitialSession')
        ? window.rehberSupabaseInitialSession
        : (await withTimeout(() => state.client.auth.getSession(), 12000, 'Oturum kontrolü zaman aşımına uğradı. Bağlantıyı kontrol edip yeniden deneyin.')).data?.session;
      await withTimeout(() => handleSession(initialSession), 25000, 'İşletme oturumu zaman aşımına uğradı. Giriş ekranından yeniden deneyin.');
    } catch (error) {
      const message = /zaman aşım|yanıt vermedi/i.test(String(error?.message||''))
        ? error.message
        : 'Oturum başlatılamadı. İnternetinizi kontrol edip yeniden deneyin.';
      status('unavailable', { message });
      if (location.protocol !== 'file:') openLogin(message, true);
    } finally {
      state.initializing = false;
    }
  }

  async function staffRpc(name, params = {}) {
    if (!state.client || !state.session?.user) throw new Error('Önce bulut hesabıyla giriş yapın.');
    const { data, error } = await state.client.rpc(name, params);
    if (error) throw error;
    return data;
  }
  window.rehberCloudApi = {
    ready: () => Boolean(state.session?.user && state.row?.member_role === 'admin'),
    listEmployees: async () => staffRpc('list_rehber_employees'),
    listAppointmentStaff: async () => staffRpc('list_rehber_appointment_staff'),
    createInvite: async (displayName, email, phone, permissions) => {
      const rows = await staffRpc('create_rehber_employee_invite', { p_display_name: displayName, p_email: email, p_phone: phone, p_role: 'custom', p_permissions: permissions });
      return Array.isArray(rows) ? rows[0] : rows;
    },
    updateProfile: (userId, displayName, phone) => staffRpc('update_rehber_employee_profile', { p_user_id: userId, p_display_name: displayName, p_phone: phone }),
    updateRole: (userId, role) => staffRpc('update_rehber_employee_role', { p_user_id: userId, p_role: role }),
    updatePermissions: (userId, permissions) => staffRpc('update_rehber_employee_permissions', { p_user_id: userId, p_permissions: permissions }),
    updateInvitePermissions: (inviteId, permissions) => staffRpc('update_rehber_invite_permissions', { p_invite_id: inviteId, p_permissions: permissions }),
    revokeInvite: inviteId => staffRpc('revoke_rehber_employee_invite', { p_invite_id: inviteId }),
    removeEmployee: userId => staffRpc('remove_rehber_employee', { p_user_id: userId })
  };

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-action="cloud-account"], [data-action="cloud-signout"], [data-action="cloud-refresh"], [data-action="cloud-activate-invite"], [data-action="cloud-reset"]');
    if (!button) return;
    if (button.dataset.action === 'cloud-account') {
      if (!state.client) {
        status('checking', { message: 'Supabase bağlantısı yeniden deneniyor…' });
        Promise.resolve(window.rehberSupabaseRetry?.()).then(() => {
          if (state.client) {
            if (state.session) refreshWorkspace(true);
            else openLogin();
          } else openLogin(window.rehberSupabaseConnection?.message || 'Supabase bağlantısı kurulamadı.');
        });
        return;
      }
      if (state.session) return refreshWorkspace(true);
      openLogin();
    } else if (button.dataset.action === 'cloud-refresh') refreshWorkspace(true);
    else if (button.dataset.action === 'cloud-activate-invite') openInviteActivation();
    else if (button.dataset.action === 'cloud-reset') {
      const label = button.textContent;
      button.disabled = true;
      button.textContent = 'Sıfırlanıyor…';
      resetWorkspace().catch(error => {
        status('conflict', { message: `Bulut sıfırlanamadı: ${error?.message || 'Bilinmeyen hata.'}` });
      }).finally(() => {
        if (button.isConnected) { button.disabled = false; button.textContent = label; }
      });
    }
    else if (button.dataset.action === 'cloud-signout') signOutSafely();
  });

  window.addEventListener('rehber-local-state-saved', () => {
    if (!state.active || state.blocked || !state.session) return;
    clearTimeout(state.timer);
    state.timer = setTimeout(() => { makeSnapshot(); }, 450);
  });
  window.addEventListener('beforeunload', event => {
    if (!deferredRoleSnapshots.size) return;
    event.preventDefault();
    event.returnValue = '';
  });
  window.addEventListener('rehber-supabase-ready', initialize);
  window.addEventListener('rehber-supabase-error', () => {
    const message = window.rehberSupabaseConnection?.message || 'Supabase bağlantısı başlatılamadı.';
    status('unavailable', { message });
    if (location.protocol !== 'file:') openLogin(message, true);
  });
  const handleSupabaseNotConfigured = () => {
    const message = 'Bulut giriş ayarı eksik. Supabase bağlantısını yöneticiniz kontrol etmelidir.';
    if (location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname)) status('local', { message });
    else { status('unavailable', { message }); openLogin(message, true); }
  };
  window.addEventListener('rehber-supabase-not-configured', handleSupabaseNotConfigured);
  if (window.rehberSupabase) initialize();
  else if (window.rehberSupabaseConnection?.state === 'not-configured') handleSupabaseNotConfigured();
})();
