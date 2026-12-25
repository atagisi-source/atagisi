# Supabase geçiş uyumluluk taslağı

**Durum:** İnceleme taslağı. Bu belge SQL değildir; veritabanına uygulanmamıştır. Mevcut yerel kayıtlar okunmamış veya değiştirilmemiştir.

## Amaç ve sınırlar

Supabase geçişi uygulamanın mevcut ekranlarını, renklerini, menülerini ve kullanım akışını değiştirmeden veri saklama katmanını buluta taşımayı hedefler. Geçiş başlamadan önce her tablo, yetki ve işlem mevcut iş kurallarıyla eşleştirilmelidir. Tarayıcıya yalnız Supabase URL'si ve publishable/anon anahtarı verilebilir. `service_role` veya secret anahtarı tarayıcıya konulmaz.

## Mevcut uygulama verisi

Uygulama `src/app.js` içinde `localStorage` kullanıyor. `normalize()` fonksiyonu aşağıdaki koleksiyonları destekliyor:

- `models`, `suppliers`, `customers`, `vehicles`
- `items`, `sales`, `payments`, `services`, `returns`, `warrantyCases`
- `supplierPayments`, `pendingPurchases`, `purchaseInvoices`
- `scrapBatteries`, `scrapDeposits`, `scrapMovements`, `supplierCredits`
- `reversals`, `audit` ve fiyatlama ayarları

Kayıtlar birbirine uygulama içi metin kimlikleriyle bağlanıyor. Supabase taslağındaki UUID alanlarına geçiş için kimlik eşlemesi veya istemcide üretilen UUID stratejisi ve doğrulanmış içe aktarma planı gerekecek. Tüm tutarlar kuruş hassasiyetinde `numeric(...,2)` olarak tutulmalı; tarih, KDV oranı, iskonto, seri numarası ve maliyet anlık görüntüleri korunmalı.

## Mevcut SQL taslağının karşılığı

`supabase/schema.sql` şu tabloları tanımlıyor: `organizations`, `organization_members`, `battery_models`, `suppliers`, `customers`, `vehicles`, `battery_units`, `sales`, `payments`, `field_services`, `transaction_reversals`, `audit_logs`.

| Uygulama akışı | Mevcut şema | Hazırlık notu |
|---|---|---|
| Model kartları ve seri bazlı stok | `battery_models`, `battery_units` | Temel karşılık var. Model satış fiyatı hedefi/yuvarlama ayarları, tedarikçi ürün kodu eşlemeleri, alış faturası bağlantısı ve yönetim maliyeti alanları eksik. |
| Müşteri ve araç | `customers`, `vehicles` | Temel alanlar var. Benzersiz plaka ve müşteri/kuruluş bağları korunmalı. |
| Satış | `sales` | Ürün ve müşteri satışı var. Fiyatın KDV dahil/hariç giriş temeli, yapılan işlem türü, indirim sonrası eski akü vergi dökümü ve satışla birlikte alınan ödeme bağı eksik. |
| Müşteri tahsilatı | `payments` | Genel tahsilat/ödeme var. Ödeme yöntemi ve isteğe bağlı satış bağlantısı eksik. Satışla tahsilat tek atomik işlem olmalı. |
| Alış faturası | Yok | Fatura başlığı ve satırları, satır bazlı iskonto/KDV, fatura toplamı, bedelsiz satır, ödeme durumu ve seri bağlantıları için tablolar gerekiyor. |
| Tedarikçi cari ve ödemesi | `suppliers` var, ödeme hareketi yok | Tedarikçiye yapılan ödeme/avans ve hurda iade alacağı kayıtları eksik. Borç/alacak bakiyesi hareketlerden türetilmeli. |
| Bekleyen sipariş/ürün | Yok | Beklenen miktar, tahmini ve gerçek teslim tutarı, teslim edilen seri listesi ve kısmi teslim akışı gerekiyor. |
| Eski akü ve depozito | Yok | Eski akü teslim/bedel türü, satış indirimi veya eski akü alış sınıflandırması, hurda durumu ve depozito kapatma hareketi gerekiyor. |
| Hurda çıkışı | Yok | Hurda satış/tedarikçiye iade hareketi, KDV, miktar/ağırlık ve geri alma geçmişi gerekiyor. |
| Yerinde hizmet | `field_services` | Yol/hizmet geliri ve giderleri var. Uygulamadaki KDV oranları, yakıt/diğer gider KDV'si, faturalama zamanı ve iptal aşaması kontrol edilmeli. |
| İade ve garanti vakası | Yok | Tam satış iadesi, fiili ödeme, garanti şikâyeti/test/gönderim/sonuç tabloları gerekiyor. |
| Geri alma | `transaction_reversals` | Şema yalnız satış, ödeme ve hizmeti listeliyor; alış faturası, hurda, bekleyen teslim ve bağlı hareketlerin atomik geri alınması tasarlanmalı. |
| Denetim ve roller | `organization_members`, `audit_logs` | Temel var. Her yeni tablo için RLS ve rol kuralları ayrıca tanımlanmalı. |

## Önerilen veri modeli genişletmeleri

Aşağıdaki isimler tasarım önerisidir; kesin şema ve alan tipleri migration yazılmadan önce doğrulanmalıdır:

1. **Alış faturaları:** `purchase_invoices` (başlık/toplam/tedarikçi/ödeme/tekrar kontrolü) ve `purchase_invoice_lines` (model, tedarikçi kodu, miktar, birim fiyat, iskonto ve KDV). Seri bazlı `battery_units` satırları fatura satırına bağlanır. %100 iskontolu ürünler sıfır fatura maliyetiyle kaydedilir; istenen yönetim maliyeti ayrı saklanır.
2. **Tedarikçi hareketleri:** `supplier_payments` ve gerekirse `supplier_credits`. Tedarikçi bakiyesi, vadeli fatura/alış, ödeme ve alacak hareketlerinin toplamından hesaplanır.
3. **Bekleyen ürün:** `pending_purchases` ve teslim ilişkisi. Her teslim transaction içinde seri kaydını oluşturur, bekleyen miktarı azaltır ve tedarikçi hareketini bir kez yazar.
4. **Hurda/depozito:** `scrap_batteries`, `scrap_deposits`, `scrap_movements`. Eski akü tutarının `discount` veya `scrap_purchase` niteliği korunur. Depozito gelir sayılmaz. Hurda satışı ve tedarikçiye iade ayrı hareket olur.
5. **İadeler/garanti:** `sales_returns`, `warranty_cases` ve gerekli durum geçmişi. Fiili para iadesi, cari alacak kaydından ayrı ama bağlantılı tutulur.
6. **Satış ayrıntısı:** satış fiyat giriş esası ve girilen tutar, operasyon türü, maliyet/KDV anlık görüntüleri, KDV dökümü. Satış sırasında tahsilat `payments.sale_id` ile bağlanır; satış ve tahsilat aynı veritabanı transaction'ında yazılır.
7. **Hesaplanan bakiyeler:** müşteri ve tedarikçi bakiyesi tek bir yerde elle güncellenmez. Güvenilir görünüm veya transaction içindeki hareket toplamları kullanılır; yinelenen kayıt ve eşzamanlı işlem engelleri gerekir.

## Güvenli bağlantı ve yetki şartları

- Gerekli istemci ayarları: `SUPABASE_URL` ve `SUPABASE_PUBLISHABLE_KEY`. Yerel `.env` dosyası sunucu tarafından okunmalı; örnek adlar `.env.example` içindedir. Mevcut statik sunucu `dotenv` kullanmadığından `.env` şu anda kendiliğinden yüklenmez.
- Gerçek entegrasyonda Supabase JS istemcisi paketlenmeli veya resmi CDN yöntemi seçilmeli. Publishable anahtar herkese açık yapılandırma değeridir; erişimi RLS ve kullanıcı oturumu sınırlar.
- Supabase Auth kullanıcı girişi uygulamaya eklenmeden RLS etkin tablolar boş/erişilemez olabilir. Her istek `auth.uid()` ve `organization_members` üzerinden kuruluş üyeliğiyle sınırlandırılmalı.
- Kuruluş kimliği istemcinin serbestçe gönderdiği değere güvenerek yetki veremez. Rol ve kayıt sahipliği veritabanında denetlenir.
- Yönetici/satış/servis/görüntüleyici rolleri için tablo bazlı okuma, ekleme, güncelleme ve silme hakları ayrı belirlenmeli. Geçmişi olan kayıtlar fiziksel silme yerine geri alınabilir durum/hareketle yönetilmelidir.
- Bir satış ve bağlı ilk tahsilat; fatura ve stok seri kayıtları; teslim ve tedarikçi hareketi; geri alma ve bağlı kayıtları sunucu tarafında atomik RPC/transaction olarak ele alınmalı. Tarayıcıdan birden fazla bağımsız REST isteğiyle muhasebe hareketi yazılmamalı.
- SQL uygulanmadan önce şema yeni, boş bir Supabase projesinde incelenip RLS testleriyle doğrulanmalı. Canlı şema değişiklikleri migration ve geri dönüş planıyla yapılmalı.

## Kayıt taşımadan önce gerekenler

1. Güncel `localStorage` JSON yedeğini kullanıcı kendi uygulamasından indirmeli; bu inceleme yerel tarayıcı verisini okumaz.
2. Yedek kopyada kayıt sayıları, tekrar eden seri/plaka/fatura kimlikleri, yetim ilişkiler ve tutar toplamları raporlanmalı. Belirsiz alanlar tahmin edilmemeli.
3. Eski uygulama ID'leri ile yeni UUID'ler arasında yeniden çalıştırılabilir eşleme dosyası oluşturulmalı.
4. Önce yalnız test Supabase projesine kopya veri aktarılmalı. Stok, satış, cari, tedarikçi, KDV ve bakiye toplamları kaynakla karşılaştırılmalı.
5. Giriş, RLS, çok kullanıcılı aynı seri satışı, iki kez tahsilat, işlem iptali, yedekten dönme ve yetkisiz erişim senaryoları doğrulanmalı.
6. Ancak kullanıcı açıkça onayladıktan ve testler tamamlandıktan sonra canlı proje için SQL/migration ve veri aktarımına geçilmeli.

## Önerilen uygulama sırası

1. Bu tasarım taslağını uygulama sahibiyle gözden geçirip iş kurallarındaki açık noktaları kapatın.
2. Mevcut SQL'i çalıştırmadan yeni migration dosyaları halinde genişletin; başlangıç yönetici üyeliğini güvenli ve açık bir kurulum adımına ayırın.
3. Tablo/RLS şemasını boş test projesinde uygulayın ve yetki testlerini yapın.
4. Arayüze dokunmadan veri erişim katmanı ve Auth bağlantısını ekleyin. Yerel moddan bulut moduna geçişi açık bir yapılandırma seçeneğiyle yönetin.
5. Test yedeğini içe aktarın, mutabakat ve çok kullanıcılı denemeleri tamamlayın.
6. Ayrı onay ve doğrulanmış yedek sonrasında üretim geçişini planlayın.

## Bulut bağlantısı uygulaması

- Sunucu başlangıcında proje kökündeki `.env` içinden `SUPABASE_URL` ve `SUPABASE_PUBLISHABLE_KEY` okunur. Anahtar değeri sunucu loglarına yazılmaz; yalnız publishable anahtar `/api/supabase-config` üzerinden tarayıcıya verilir.
- `src/supabase-client.js`, resmi `@supabase/supabase-js` istemcisini başlatır. Tarayıcı için paket çıktısı `src/supabase-client.bundle.js`; yeniden oluşturma komutu `npm run build:supabase-client`.
- `supabase/migrations/20261223_workspace_state.sql` var olan şemaya eklenir. Kuruluş/üyelik kayıtlarını veya mevcut tabloları silmez; yeni, kuruluş kimliğiyle ayrılmış JSONB çalışma alanı tablosu ve iki RPC oluşturur.
- İlk sürüm uygulamanın mevcut kayıt modelini JSONB halinde saklar. Bu, fatura, bekleyen alış, hurda/depozito, garanti ve geri alma dâhil tüm ekranların alanlarını taşır; temel tabloları yeniden düzenlemeyi gerektirmez. İleride raporlama ve muhasebe entegrasyonunu güçlendirmek için koleksiyonlar ilişkisel tablolara taşınmalıdır.
- `save_rehber_workspace_state` her yazmada beklenen sürümü kilit altında karşılaştırır. Eşzamanlı iki kullanıcının eski kopyayla diğerinin kayıtlarını sessizce ezmesi engellenir. Bulutta yeni sürüm görülürse uygulama yenileme seçeneği gösterir; iki veri kümesini otomatik birleştirmez.
- RLS kuruluş dışı erişimi kısıtlar. Okuma için üyelik, yazma için `admin`, `sales` veya `service` rolü gerekir. `viewer` yalnız okur. Tarayıcıya service-role anahtarı verilmez.
- Uygulama yerel kayıtları korur. İlk aktarım, ekran üzerinden ayrıca onaylanır ve kullanıcıya aktarılan kayıt türleri ile Supabase hedefi gösterilir. Bulut kayıtlarını açarken yerel kopya önce tarayıcıda yedeklenir.
- Her 20 saniyede bulut sürümü kontrol edilir. Bu ilk sürümde gerçek zamanlı push yerine sürüm kontrolü kullanılır; başka kullanıcı kayıt eklediğinde yenileme düğmesi çıkar.
- `SUPABASE_URL` ve `SUPABASE_PUBLISHABLE_KEY` değerleri yerel `.env` dosyasındadır. `.gitignore` `.env` ve `.env.*` dosyalarını dışlar; `.env.example` yalnız örnek/yer tutucu değerler içerir.
- `20261223_workspace_state.sql` Supabase projesine uygulandı. Salt okunur sorguda `rehber_workspace_state` tablosu, iki RPC ve `RLS=true` doğrulandı. Yerel iş kayıtları henüz buluta aktarılmadı; ilk aktarım kullanıcı girişinden sonra uygulama içinde açık onayla yapılır.
- Personel yönetimi için `supabase/migrations/20261224_staff_management.sql` 2026-12-24 tarihinde Supabase projesine uygulandı. Salt okunur doğrulamada `employee_invites` tablosu ve RLS, altı personel RPC'si, doğrudan davet tablosu okuması/üyelik eklemesi/rol güncellemesinin kapalı olduğu ve yönetici liste RPC'sinin authenticated rolüne açık olduğu görüldü. Personel davetleri yedi gün geçerlidir; davet oluşturma ve rol/personel yönetimi uygulama içinden yönetici hesabıyla yapılır. Henüz personele davet gönderilmedi ve yerel iş kayıtları taşınmadı.
- `supabase/migrations/20261224_staff_access_hardening.sql` 2026-12-24 tarihinde uygulandı. `organization_members` için `authenticated` ve `anon` doğrudan SELECT izni kaldırıldı; canlı sorguda SELECT/INSERT/UPDATE kapalı, personel RPC çağrısı açık doğrulandı. Uygulama oturumları rol değişikliğini 20 saniyelik kontrol sırasında algılar; yeni rolün sunucu filtresinden gelen veriyi yerel ana kayda yazar. Üyeliği kaldırılan oturumda bulut kaydı ve uygulamanın yerel otomatik bulut kopyaları temizlenir. Bulut oturumu kapatılınca yerel yönetici kipine dönülmez; yeniden giriş gerekir.
- Mevcut arayüz düzeni, renkleri ve ana menüleri korunmuştur; yalnız hesap düğmesi ve Veri/Ayarlar içindeki bulut bağlantı durumu işlev kazanmıştır.
