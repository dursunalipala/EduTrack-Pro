# Öğrenci Kayıt Merkezi: akış ve kimlik okuma

## Tek kayıt akışı
1. **Randevudan Kayıt Başlat / Yeni Öğrenci.** Varsa aday, şube ve iletişim bilgisi taslağa gelir. Ön kayıt öğrenci borcu veya sözleşme yaratmaz.
2. **Öğrenci.** Kurum, öğretim yılı, sınıf ve kayıt türü (yeni kayıt, yenileme, nakil). Kayıt anahtarı uygulamanın ürettiği öğrenci numarasıdır; kimlik numarası anahtar olarak dışa verilmez. Kurum/dönem/sınıf değişimi öğrenci kartını çoğaltmaz; yeni dönem kaydı açar.
3. **Veli ve ödeme sorumlusu.** Mevcut veliyi bul ve bağla veya yeni ekle. Kardeşler için veli/telefon tekrar girilmez. Anne, baba veya yasal vasi ilişkisi; aranacak kişi; sözleşmeyi imzalayan; ödemeyi yapacak kişi ve fatura muhatabı ayrı ayrı seçilebilir. Kimlik kartı velayet veya imza yetkisini ispatlamaz; personel yetkiyi ayrı kontrol eder. Telefon, e-posta ve ilişki elle girilir.
4. **Belge ve kontrol.** Eksikler başlık halinde görünür. Taslak kaydedilip sonra tamamlanabilir. Desteklenmeyen/yabancı kimlik, pasaport, kamera reddi veya okunamayan kart için elle giriş kalır.
5. **Sözleşme.** Öğrenci ve yetkili imzacı seçildikten sonra eğitim, yemek, servis ve diğer hizmetlerde teklif ve taksit planı hazırlanır. Açık onayla sözleşme kesinleşir ve muhasebede alacak açılır. Bu tasarım e-Okul’a resmî gönderim içermez.

## Kimlik Oku
- Öğrenci ve veli kartı için ayrı düğme, ilk sürümde kameradan ön yüz metnini okuma (OCR); NFC/çip, yüz tanıma ve uzaktan kimlik doğrulama yok. Kalite düşükse yeniden çek veya elle gir.
- Fotoğrafı cihazda geçici işle, sunucuya/üçüncü tarafa gönderme ve galeride/dosya arşivinde tutma. Ham görüntü, ham OCR metni ve kimlik numarası loglara yazılmaz.
- Önizlemede ad, soyad ve kayıt için gerekli ise doğum tarihi gösterilir; T.C. kimlik numarası yalnız gerekliliği ve erişim yetkisi teyit edilmiş akışta alınır. Kart seri numarası, fotoğraf ve diğer alanlar saklanmaz. Personel ekrandaki önerileri kimliğin aslıyla karşılaştırıp onaylamadan kayıt oluşmaz. Okuma, kimlik doğrulaması değildir.
- İzinli kapsamda kesin eşleşme: normalleştirilmiş kimlik numarası. Ad/doğum tarihi yalnız olası eşleşme önerisi verir; otomatik birleştirme yok. Başka kurumda bir kaydın varlığını veya kişi bilgisini yetkisiz personele gösterme.
- Kayıt görevlisi yalnız yetkili kurumda işlem yapar; muhasebe işlem için gereken özet bilgileri görür. Kimlik numarası görünümü ve dışa aktarım ayrıca yetkilendirilir; normal listede maskelidir. İşlemi yapan ve zaman kaydı tutulur, ham kart içeriği tutulmaz.
- Üretim öncesinde kurum bazında gerekli alanlar, işleme dayanağı, aydınlatma ve saklama süresi doğrulanır; gerçek kartla deneme yerine yapay test kartı verisiyle tarama, yanlış okuma, iptal ve izin testleri yapılır. Ortak Takip web ekranında mobil kamera önceliklidir; seçilecek cihaz içi OCR yöntemi pilotta doğrulanır.

Referans: [KVKK Veri İşleme Envanteri Rehberi](https://www.kvkk.gov.tr/SharedFolderServer/CMSFiles/224af10e-ff71-4cc9-9e18-c6c142f8da05.pdf).
