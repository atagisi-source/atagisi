# Rehber Oto Akü Takip

Rehber Oto Teknoloji için tasarlanan ilk çalışan sürüm. Aküleri **model stok kartı + tekil seri numarası** ile izler; alış, satış, müşteri cari hareketi, tahsilat, garanti sorgusu ve model bazlı stok raporlarını kapsar.

## Çalıştırma

Makinenizde Node.js 20+ ile proje klasöründe şunu çalıştırın:

```bash
npm run dev
```

Ardından `http://localhost:4173` adresini açın. Yeni tarayıcılarda uygulama boş açılır; mevcut yerel kayıtlar kendiliğinden silinmez. Ekrandaki **Veri ve Ayarlar → Yedek indir** ile mevcut verinin JSON yedeğini alabilirsiniz. **Kayıtları boşalt** işlemi öncesindeki veriler aynı tarayıcıda bir kopyada tutulur ve aynı ekrandan geri yüklenebilir. Tarayıcı verileri temizlenirse bu kopya da kaybolur; ayrıca indirilen bir yedek daha güvenlidir.

## İlk sürümde çalışanlar

- Model stok kartı oluşturma ve minimum stok uyarısı
- Mevcut model kartını düzenleme; teknoloji, voltaj, CCA, kutup, ölçüler ve bağlantı tipi alanları
- Model kodunda marka ve kod birlikte tekildir; farklı markalar aynı kodu kullanabilir
- Seri numarasıyla alış girişi; KDV hariç alış bedeli, iskonto, KDV ve toplam maliyet hesabı; tekrar eden seri numarası engeli
- Satışta yalnız stoktaki seri numarasını seçme, KDV/iskonto ile toplam tutar hesabı ve otomatik stok düşümü
- Hızlı Satış ekranında ürün veya seri arama, müşteri ve araç seçimi / ekleme, yapılan iş ve anlaşılan fiyatı doğrudan girme
- Satışta eski aküyü cari indirimiyle teslim alma veya bedeli işlem sırasında girilen depozito ile sonradan teslim takibi
- Hurda stok, adet / kg ile çıkış ve tedarikçiye iade; tedarikçi iade alacağı ve gerekçeli geri alma
- Aylık hurda fiyat listesi PDF/görsel/CSV okuma, voltaj ve Ah aralığına göre eşleştirme, sürüm geçmişi ve eşleşen iadeyi tedarikçi carisine alacak yazma
- Seri numarası stok kayıtlarını düzenleme; yalnız yöneticide, satış/garanti geçmişi olmayan kayıtlar için silme
- Satış toplamı, tarih, müşteri/cari, belge no ve garanti başlangıç-bitiş kaydı
- Seri numarasıyla garanti sorgusu
- Garanti şikâyeti, test, tedarikçiye gönderim ve sonuç takibi
- Tam satış iadesinde cari alacak ve isteğe bağlı müşteriye fiili ödeme kaydı
- Tedarikçi kartı, vadeli alış belgesi ve ödeme takibi; eski ödeme durumu bilinmeyen alışlar otomatik borçlandırılmaz
- Araç kaydı, plaka ile arama ve müşteriye bağlı araç satış geçmişi
- Araç formundan yeni müşteri açma; yönetici için müşteri ve araç düzenleme/silme (işlem geçmişi olan kayıtlar korunur)
- Cari kartından yerinde hizmet kaydı: konum, tarih, araç, müşteriye yol/hizmet ücreti, yakıt ve diğer giderler
- Cari bazında ciro, maliyet ve tahmini kâr: satış ve hizmet gelirleri eksi akü alış maliyeti ve hizmet giderleri
- Yönetici için satış, tahsilat/ödeme ve yerinde hizmet geri alma; gerekçe ve önceki kaydın yerel yedekte saklanması
- Yerinde hizmetler için talep alındı, yolda, adrese varıldı ve tamamlandı aşamaları
- Satış ekranında klavye gibi çalışan barkod okuyucuyla seri numarası seçimi; stok arama alanında barkodla arama
- macOS üzerinde fotoğraftan plaka okuma (görüntü yerel bilgisayarda işlenir, sonuç kullanıcı tarafından doğrulanır)
- Stokta / satıldı / iade / arızalı durum takibi
- Geliştirilmiş cari kartı: yetkili, iletişim, vergi/kimlik, adres, plaka, vade ve risk limiti
- Cari hareket, tahsilat ve KDV dahil bakiye hesaplaması
- Kasa / banka bölümünde kategori bazlı işletme masrafı kaydı, KDV oranı, belge, vade, tedarikçi ve kısmi ödeme takibi
- Demirbaş kartında alış tarihi / bedeli, seri numarası, garanti, konum, sorumlu ve kullanım durumu; tedarikçi bakiyesi ve kasa ödemesi takibi
- Yönetici tarafından masraf ve demirbaş kategori türlerini ekleme, yeniden adlandırma ve kullanılmayanları silme
- KDV bilgisi tamamlanan işletme masraflarını KDV hariç kâr raporuna dahil etme; demirbaş alımlarını ayrı gösterme
- Ortak ürün kataloğunda marka ve tedarikçi ürün kodu; CSV şablonu ve tedarikçi CSV listesinden marka / ürün eşleştirme
- CSV ile yeni ürün kartı açma veya aynı tedarikçi kodundan mevcut ürünü güncelleme; aktarım stok miktarını ve satış fiyatını değiştirmez
- Yalnız yönetici rolünde, seri numarası bağlantısı olmayan model stok kartını silme yetkisi
- Model bazlı stok, satış ve temel brüt kâr raporları
- Uygulama genelinde müşteri, plaka, seri numarası, iş emri, ürün, tedarikçi ve alış faturası araması
- Genel Bakış ekranında açık işler, minimum stok, bekleyen ürün, tahsilat ve yaklaşan garanti için günlük takip; kasa/banka, cari, stok ve hurda tahminini ayrı finans özeti
- İş emri aşama geçmişi; aşama, zaman ve işlemi yapan kullanıcı ayrıntı görünümünde izlenir
- Şahsi ödeme carileri: kişilerin işletme için kendi paralarıyla karşıladığı giderler, her gider kalemi ve KDV oranıyla kaydedilir; cari borç, geri ödemeler ve net bakiye takip edilir
- Yerel JSON yedek indirme ve geri yükleme

## Bulut ve canlı kullanım

Uygulama PWA manifestiyle iPhone ana ekranına eklenebilir. Safari’de **Paylaş → Ana Ekrana Ekle** yolunu kullanın. Service worker yalnız arayüz dosyalarını önbelleğe alır; Supabase oturumu, veri eşitlemesi ve dosya okuma istekleri çevrimdışı olarak taklit edilmez. iPhone kamerası HTTPS ister; aynı Wi‑Fi üzerindeki yerel TLS adresi test için yeterlidir. Günlük çok kullanıcılı kullanım için kalıcı, herkese açık HTTPS yayın adresi gerekir.

Uygulama Supabase Auth ile giriş ve sürüm denetimli çalışma alanı eşitlemesini içerir. Oturum açılmadan yapılan kayıtlar bu tarayıcının yerel deposunda kalır. Yetkili kullanıcı giriş yaptığında uygulama, ilk aktarım veya bulut kayıtlarını açma adımını kullanıcıya sorar; iki veri kümesini sessizce birleştirmez. Birden fazla kullanıcının aynı anda düzenlemesinde sürüm çakışması algılanır.

Herkese açık HTTPS yayın adresi henüz oluşturulmadı. Render yayını için hazırlanan servis dosyası ve adımlar [`docs/cloud-deployment.md`](docs/cloud-deployment.md) içindedir. Bu yayın ayarı Supabase şemasını çalıştırmaz veya bulut kayıtlarını değiştirmez.

Plaka fotoğrafı macOS'ta Vision/Swift, Linux bulut sunucusunda Tesseract ile okunur; kullanıcı plakayı doğrular veya elle düzeltir. Akü QR/barkodu benzersiz seri numarasını içerebilir; yalnız model/ürün barkodu fiziksel aküyü tek başına belirleyemez. Sunucuda yapılan değişiklikler için çalışan `npm run dev` sürecini durdurup yeniden başlatın.

Yerinde hizmet ücretleri KDV dahil girilir. Yakıt ve diğer giderler yalnız maliyete eklenir. Cari raporundaki tahmini kâr, KDV dahil kaydedilmiş gelirler eksi KDV dahil maliyetlerdir; muhasebe kârı değildir, tüm vergileri ve işletme giderlerini içermez. Yeni satışlarda o andaki alış maliyeti korunur; eski satışlarda ilk yükleme sırasında kayıtlı olan maliyet esas alınır, geçmişteki gerçek maliyet geriye dönük tespit edilemez. Tam ürün iadesi satış cirosundan ve cari borçtan düşülür; kısmi iade henüz desteklenmez.

Eski akü için girilen tutar müşteri carisine ayrı indirim olarak kaydedilir; e-fatura veya KDV düzeltmesi yapılmaz. Depozito cari borca eklenir, gelir veya kâr sayılmaz; eski akü sonradan teslim alındığında cari borçtan düşülür. Fiili tahsilat ve müşteriye iade ödemesi ayrıca kaydedilmelidir. Hurda satışları Hurda ve Depozito ekranında ayrı gösterilir; genel kâr raporuna otomatik eklenmez. Hurda / depozito bağlı satışların tam iadesi henüz desteklenmez; koşullar uygunsa satış gerekçeli geri alınabilir. Hurda çıkışı veya sonradan teslim tamamlandıysa önce ilgili hareketlerin geri alınması gerekir.

Yeni yerinde hizmetlerin ücretleri yalnız tamamlandığında cari bakiyeye yansır; iptal edilirse yansımaz. Daha önceki hizmetlerin mevcut cari etkisi değişmesin diye eski kural korunur; eski bir hizmet açıkça iptal edilirse ücret borçtan çıkarılır. Giderler tüm aşamalarda maliyete dahildir. Geri alınan satış tekrar stoğa döner ve aktif garanti kaydı kaldırılır; ilişkili tahsilatlar ayrıca ele alınmalıdır. Tahsilatın geri alınması gerçek para hareketini iptal etmez. Geri alınan işlemler Veri ve Ayarlar ekranında ve yedek dosyasında görünür. Bulut çalışma alanındaki geri alma akışı ayrıca doğrulanmalıdır.

Yanlış cari hareketlerini düzeltmek için **Cariler ve Tahsilat → Hareketler → Yanlış işlem düzeltme** alanından satış, tahsilat/ödeme veya yerinde hizmet seçin. Sistem geri alma öncesi ve sonrası bakiyeyi gösterir, gerekçe ve onay ister. Aynı müşterinin geçmiş geri alma kayıtları cari hareketlerinin altında görüntülenir. İşlemden önce yerel yedek alınması önerilir.

`supabase/schema.sql` eski şema taslağıdır; mevcut uygulama akışlarıyla tam uyumu doğrulanmadan Supabase'e uygulanmamalıdır. Tarayıcıya **Supabase service-role anahtarını asla koymayın**; arayüz yalnız `sb_publishable_...` gibi açık istemci anahtarını kullanır.

## Canlı kullanım notları

- Her kullanıcı kişisel girişle oturum açmalı; ortak kullanıcı hesabı kullanılmamalı.
- Roller: `admin`, `sales`, `service`, `viewer`. Yeni personel yetki ekranında her modül için görüntüleme ve işlem yapma ayrı seçilir; rol seçimi izinlerin üst sınırı olarak kalır. Yönetici hesabı tam yetkilidir. Bağlı iş akışları gereken görüntüleme izinlerini açık tutar.
- Personel bazlı modül yetkileri için `supabase/migrations/20261226_individual_staff_permissions.sql` Supabase SQL Editor üzerinden uygulandı. Personel liste RPC'si artık izin JSON alanını da döndürür; rol profili modül izinlerinin üst sınırı olarak kalır.
- Supabase yedekleme ve geri yükleme adımları işletme kullanımı başlamadan doğrulanmalı; uygulama içinden ayrıca yedek indirilmeli.
- HTTPS, güçlü parola/MFA ve oturum zaman aşımı etkinleştirilmeli.
- Silme yerine denetlenebilir durum değişikliği tercih edilmeli; fiyat, seri numarası ve cari hareket düzeltmeleri loglanmalı.
- Yetkisiz erişim, yedek geri yükleme ve iade/arıza iş akışları canlıya almadan önce test edilmelidir.

İş kuralları ve ikinci aşama konuları için [`docs/requirements.md`](docs/requirements.md) dosyasına bakın.
