# Rehber Oto Teknoloji — İlk sürüm kapsamı

## Netleşen iş akışı

1. **Model kartı:** Her akü modelinin bir stok kartı vardır. Marka, model kodu, kapasite, varsayılan garanti süresi ve minimum stok seviyesi burada tutulur.
2. **Fiziksel akü:** Her gelen akü, model kartına bağlı fakat benzersiz seri numarası olan ayrı bir kayıttır. Aynı seri numarası ikinci kez girilemez.
3. **Alış:** Seri numarası, tedarikçi, KDV hariç alış bedeli, iskonto oranı, KDV oranı, toplam maliyet, alış tarihi ve not kaydedilir. Başlangıç durumu `stokta`dır.
4. **Satış:** Kullanıcı yalnız stoktaki bir seri numarasını seçebilir. KDV hariç liste bedeli, iskonto oranı, KDV oranı ve toplam satış tutarı hesaplanır; müşteri/cari, tarih, belge no ve garanti tarihleri kaydedilir; seri numarası `satıldı` durumuna geçer.
5. **Garanti:** Sorgu seri numarasıyla yapılır. Satış, müşteri ve garanti başlangıç/bitiş tarihleri gösterilir.
6. **Cari:** Müşteri kartında tür, yetkili, telefon/e-posta, vergi ve kimlik bilgileri, adres, araç plakası, vade, risk limiti ve not tutulur. Bakiyesi `KDV dahil satışlar + müşteriye yapılan iadeler − tahsilatlar` şeklinde hesaplanır. Pozitif tutar müşterinin işletmeye borcudur; negatif tutar işletmenin müşteriye borcudur.
7. **Durumlar:** `stokta`, `satıldı`, `iade`, `arızalı`. İade veya arıza fiziksel seri numarasıyla izlenmeye devam eder.
8. **Stok kartı silme:** Yalnızca yönetici rolü boş bir model stok kartını silebilir. En az bir seri numarası bağlanmış kartlar, satış/garanti izlenebilirliğini korumak için silinemez.
9. **Stok kaydı düzenleme ve silme:** Seri numarası, model, tedarikçi, alış tarihi, KDV/iskonto ve not alanları düzenlenebilir. Satışa bağlı serilerde seri numarası/model kilitlenir. Fiziksel stok kaydını silme yalnız yöneticidedir ve satış/garanti geçmişi bulunan seri numaraları silinemez.
10. **Hurda fiyat listesi:** Tedarikçinin aylık listesi PDF, görsel veya CSV olarak okunur; voltaj ve Ah aralığı ile eski akülere eşleştirilir. Her ay/sürüm korunur. Eşleşmeyen veya etiketsiz aküler otomatik değerlendirilmez; manuel inceleme gerekir. Tedarikçi seçilince eşleşen iade tutarı cari alacağına işlenebilir.

## İlk sürüm varsayımları

- Varsayılan garanti 24 aydır; model bazında değiştirilir ve satışta düzenlenebilir.
- Tek para birimi Türk lirasıdır. Vergi dahil tutar farkı muhasebe kârı olarak kullanılmamalıdır.
- Bir seri numarası en fazla bir satış kaydına bağlanır.
- Tam satış iadesinde seri numarası `iade`ye alınır, cari alacak kaydedilir ve varsa fiili ödeme ayrı hareket olarak aynı işlemde kaydedilir. Kısmi iade henüz desteklenmez.
- Hurda listesi tutarları tahminidir; tedarikçi seçilmeden cari hareket oluşmaz. Listeye göre iade aküleri stoktan çıkarır ve alacak yazar; fiili ödeme/vergi belgesi işlemi değildir.

## Sonraki kısa kararlar

- Garanti süresi marka/model yerine araç sınıfı veya satış kanalına göre de değişmeli mi?
- Satış fiyatlarına KDV dahil mi, hariç mi girilecek?
- Servis/garanti incelemesi için arıza nedeni, test sonucu, tedarikçiye gönderim ve sonuç akışı gerekli mi?
- E-fatura/e-arşiv, barkod okuyucu veya muhasebe entegrasyonu ilk canlı sürümde kapsamda mı?

Bu kararlar ilk sürümün temel kayıt yapısını değiştirmez; canlıya alma öncesi iş kuralları olarak eklenir.
