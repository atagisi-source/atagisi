#!/bin/zsh

# This launcher keeps the local server running in its Terminal window.
APP_DIR='/Users/huseyinatagisi/Documents/Codex/2026-12-22/referenced-chatgpt-conversation-this-is-an'
APP_URL='http://localhost:4173/'
NODE='/opt/homebrew/bin/node'

cd "$APP_DIR" || { print 'Uygulama klasörü bulunamadı.'; read '?Kapatmak için Enter tuşuna basın.'; exit 1; }

is_app_ready() {
  /usr/bin/curl -fsS --max-time 2 "$APP_URL" 2>/dev/null | /usr/bin/grep -q '<title>Rehber Oto Teknoloji | İşletme Yönetim Sistemi</title>'
}

if is_app_ready; then
  /usr/bin/open -a Safari "$APP_URL"
  exit
fi

if [[ ! -x "$NODE" ]]; then
  print 'Node.js bulunamadı. Uygulamayı başlatmak için Node.js gereklidir.'
  read '?Kapatmak için Enter tuşuna basın.'
  exit 1
fi

"$NODE" server.js &
server_pid=$!
for attempt in {1..15}; do
  if is_app_ready; then
    print 'Rehber Oto açıldı. Kullanım sırasında bu pencereyi açık tutun.'
    /usr/bin/open -a Safari "$APP_URL"
    wait "$server_pid"
    exit $?
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then
    print 'Uygulama başlatılamadı. 4173 numaralı bağlantı noktası kullanımda olabilir.'
    read '?Kapatmak için Enter tuşuna basın.'
    exit 1
  fi
  sleep 1
done

kill "$server_pid" 2>/dev/null
print 'Uygulama zamanında başlatılamadı.'
read '?Kapatmak için Enter tuşuna basın.'
exit 1
