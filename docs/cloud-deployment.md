# Bulut yayını hazırlığı

## Hazırlanan yayın profili

`render.yaml`, mevcut Node sunucusunu Render Web Service olarak yayınlamak için hazırlandı. Uygulama Türkiye'ye yakın Frankfurt bölgesinde, ücretsiz deneme planında açılır. Render HTTPS bağlantısını ve alan adını sağlar. Ücretsiz servis 15 dakika boşta kalınca uykuya geçer; sonraki açılış yaklaşık bir dakika sürebilir. Günlük işletme kullanımı için Render'da sürekli açık bir plana geçmek gerekir.

Build sırasında Supabase ve kamera okuyucu dosyaları yeniden paketlenir. `PORT` Render tarafından verilir; sunucu dış erişim için `0.0.0.0` üzerinde dinler. `/health` sadece servis sağlığını döndürür. Tarayıcıya yalnızca arayüz dosyalarının listesi açılır; `.env`, sunucu kodu, bağımlılıklar, OCR işçileri ve SQL şemaları HTTP üzerinden sunulmaz.

## Yayına almak için gerekenler

1. Proje klasörünü **özel bir GitHub deposuna** koyun. Bu klasörde henüz Git deposu veya uzak depo bağlantısı yok.
2. Render hesabında **New → Blueprint** ile bu depoyu seçin. Kök dizindeki `render.yaml` yayın servisini oluşturur.
3. İlk kurulumda Render şu iki değeri ister:
   - `SUPABASE_URL`: mevcut Supabase projesinin HTTPS adresi.
   - `SUPABASE_PUBLISHABLE_KEY`: `sb_publishable_...` biçimli açık istemci anahtarı.
4. Yayın adresi oluşunca Supabase Dashboard → Authentication → URL Configuration bölümündeki **Site URL** ve izin verilen yönlendirme adreslerini bu HTTPS adresine göre güncelleyin. SQL çalıştırmayın; bu yayın ayarı veritabanı kayıtlarını değiştirmez.
5. Yayın adresini iPhone Safari'de açıp yetkili Supabase hesabıyla giriş yapın. Cloud kayıtları, uygulama ekranındaki ilk aktarım/onay akışı üzerinden Supabase'e gider. Yerel tarayıcı verisi otomatik taşınmaz.

`PUBLIC_APP_ORIGIN`, Render'ın verdiği HTTPS adresinden otomatik alınır. Fatura ve plaka görseli okuma sunucu tarafında çalışır; iPhone Safari'deki “Plaka okut” alanı arka kamerayla fotoğraf alır ve plaka sonucunu kullanıcıya doğrulatır. Seri numarası / QR taraması da iPhone kamerasını kullanır.

## Güvenlik ve veri

- Render ortamına yalnızca Supabase URL'si ve publishable key girilir. `service_role` veya secret key eklenmez.
- `.env` Git'e alınmamalıdır; `.gitignore` bunu zaten dışarıda tutar.
- İş kayıtlarının kalıcı yeri Render diski değil Supabase'tir. İlk aktarım öncesinde uygulamanın yedek indirme işlevini kullanın.
- Bu yayın profili Supabase tablolarını, RLS politikalarını veya mevcut bulut kayıtlarını değiştirmez; SQL çalıştırmaz.
- `.env` ve sunucu dosyalarının web üzerinden açılmasını engellemek için sunucu yalnız gerekli arayüz dosyalarını sunar.
