# Güvenlik, eşitleme ve yedek doğrulama planı

**Hazırlık:** Yerel değişiklik ve test taslağı. Canlı Supabase'e SQL gönderilmedi; gerçek kayıtlar bu işte okunmadı, yedeklenmedi veya değiştirilmedi. Üretime gönderim yapılmadı.

## Önce uygulanan yerel kontroller

- OCR artık geçerli Supabase oturumunu, çalışma alanı üyeliğini ve ilgili personel iznini ister. Dosya boyutu, işlem süresi, istek hızı ve eşzamanlılık sınırlandırılır; OCR hata ayrıntıları istemciye sızdırılmaz.
- Stok ve fatura OCR'si `inventory.manage` veya `scrap.manage`, plaka OCR'si `vehicles.manage` iznine bağlıdır.
- Satış ve stok hâlâ var olan revision kilitli çalışma alanı RPC'sinden yazılır. Ek migration, aynı seri için yeni satışta tek satış/seri ilişkisi arar.
- Personel görünümünde şahsi ödeme cari koleksiyonları `cash.view` izni yoksa boşaltılır. `marketReports`, `reports.view` yoksa görünmez; personele rapor düzenleme yetkisi verilmediğinden kayıt mevcut save fonksiyonu tarafından korunur.
- Son başarılı/başarısız eşitleme zamanı ve bekleyen yerel/bulut değişikliği ayarı ekranında görünür. Eşitleme zamanı ayrıca günlük bağımsız veritabanı yedeği olarak adlandırılmaz.
- Yönetici ana ekranında vadesi geçmiş müşteri/tedarikçi tutarı ve 90+ günlük stok uyarısı gösterilir. Finans, stok, satış, iş emri ve iz kayıtları ilgili görüntüleme izni yoksa ana ekranda saklanır.

## İzole Supabase test matrisi

Yalnız üretimden ayrı, sentetik kayıtlı bir Supabase projesinde çalıştırılmalı. İlk önce staging yedeği alınmalı; migration SQL Editor'de elle incelenmeli. Uygulama verisi silinmemeli.

| Hesap profili | Beklenen okuma | Beklenen yazma / kontrol |
|---|---|---|
| Yönetici | Tüm sentetik çalışma alanı | Normal iş akışları; satış, tahsilat ve stok tek transaction'da |
| Satış personeli | Verilen müşteri, stok ve satış alanları | Yetkili satış; başka seriyle tekrar satış reddedilir |
| Servis personeli | İzinli araç, iş emri, hizmet, garanti | İş emri aşaması; stok hareketi ve mali tutar yetkisiz değişmez |
| Görüntüleyici | Seçilen görüntüleme izinleri | Her yazma reddedilir; satış/fatura/iş emri düzenlenmez |
| Özel izinli personel | `cash.view` kapalıysa partner cari/gider/ödeme yok; `reports.view` kapalıysa rapor arşivi yok | İzin dışı koleksiyon kaydetme girişimi eski değeri korur |

Ek sınamalar:

1. Aynı beklenen revision ile iki cihazdan farklı kayıt gönderin; yalnız ilk işlem başarılı olmalı, diğeri çakışma görmeli ve cihazdaki değişiklikleri korumalı.
2. Aynı seri için iki yeni satış, iki farklı kimlikli tekrar istek ve küçük/büyük harf farkıyla seri tekrarı deneyin; ikinci kayıt reddedilmeli.
3. Tek satıştaki ürün, ödeme, cari, garanti, hurda/depozito ve iş emri yan etkilerini kontrol edin; hata verdirilen bir denemede kısmi satır kalmamalı.
4. Mevcut satış, iade, geçmiş seri durumu ve eski fatura toplamlarının migration öncesi/sonrası sayı ve tutarlarını kıyaslayın.
5. Yönetici, satış, servis ve görüntüleyici için veri dışa aktarma/geri yükleme denemesini yalnız sentetik snapshot ile yapın.

## Yedek yaklaşımı ve açık işletim adımı

Mevcut uygulamada JSON yedeği indirme/geri yükleme ve yerel geri yükleme kontrolü vardır. Bu, günlük otomatik bağımsız yedek değildir. Günlük iş için güvenli otomatik yedek henüz kurulu değildir; Supabase projesinin mevcut yedek planı ve özel yedek hedefi doğrulanmadan otomasyon eklenmemeli.

Staging onayından sonra işletim kararı:

1. Supabase projesindeki kullanılabilir yönetilen yedek sıklığı ve saklama süresini proje sahibinden doğrulayın.
2. Gerekirse her gün çalışan sunucu taraflı yedek görevi oluşturun. Veritabanı bağlantı sırrı yalnız hizmetin şifreli ortamında tutulmalı; istemci, Git ve loglara konmamalı. Yedekler şifreli, erişimi sınırlı ve 30 gün saklanan özel hedefte tutulmalı.
3. Her başarılı/başarısız görev zamanını uygulama durum ekranına aktarın; “yerel kayıt bekliyor”, “bulut güncel” ve “bağımsız yedek başarısız” durumları ayrı gösterilsin.
4. Sentetik staging yedeğini ayda en az bir kez ayrı test veritabanına geri yükleyin; tablo/kayıt sayısı ve temel toplamları doğrulayın.
5. Üretim doğrulama ve ayrı onay gelmeden bu migration'ı veya yedek işini canlıya uygulamayın.

## Bu turda yapılamayan doğrulama

- Tam otomatik günlük yedek işi kurulmadı; mevcut yedek hizmeti/hedefi ve şifreli sunucu sırrı için proje sahibinin ortamında yapılandırma ve staging geri yükleme doğrulaması gerekiyor. Ana ekrandaki ve ayarlardaki durum göstergeleri yedek başarılı demek değildir.
- İzole Supabase hesabı, gerçek kullanıcı/rol test hesapları ve yedek hedefi sağlanmadığından migration çalıştırma, RLS entegrasyon testi ve geri yükleme testi yapılamadı.
- Yerel HTTP dinleyicisi ortam izinleri nedeniyle başlatılamadı; OCR endpoint'i gerçek HTTP üzerinden uçtan uca denenmedi. Uygulama iş kuralları ve güvenlik yardımcıları otomatik test edildi: `npm test` 79/79 geçti.
- Web/iPhone için 15 dosya `www` içine kopyalandı ve Capacitor bunları `ios/App/App/public` içine kopyaladı. Capacitor kopya işlemi başarılı raporladı; ardından kullanıcı kitaplığına IPC logu yazma denemesi ortam izinleri nedeniyle `EPERM` verdi. Gerçek iPhone Safari ve Xcode çalıştırma testi bu turda yapılamadı.
- Açık `localhost:4173` tarayıcı sekmesi güncel checkout'u göstermiyor; sekme `app.js?v41` yüklerken bu çalışma ağacı `app.js?v70` kullanıyor. Eski sunucu kapatılmadı, tarayıcı deposu temizlenmedi ve kullanıcı verisi/kimlik bilgisiyle giriş yapılmadı. Güncel arayüzü doğrulamak için yerel sunucuyu bu proje klasöründen yeniden başlatmak gerekiyor.
