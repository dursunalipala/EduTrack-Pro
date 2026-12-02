# Ortak Takip | Özel Okul Muhasebe ve Finans Merkezi

**Hedef:** Elit Anaokulu, Elit İlkokulu ve Elit Akşam Lisesi için aynı ekranda çalışabilmek; şirket, şube, okul, öğretim yılı ve hizmet bazında veriyi yetkiyle ayırmak. Muhasebecinin resmî kayıtları ile yönetimin günlük tahsilat ve nakit görünümünü birbirine karıştırmamak.

## Programın günlük akışı

Randevu > kayıt adayı > öğrenci / ödeme sorumlusu > fiyat teklifi > sözleşme > vade planı > tahsilat veya banka eşleştirmesi > belge > kapanış ve yönetim raporu. Randevuya “Kayıt” seçilmesi tek başına borç yaratmaz; yetkili kişi sözleşmeyi onaylar. Öğrenci, veli ve ödeyen farklı olabilir. Kardeşlerin tek havalesi birden çok öğrenciye bölünebilir; bir öğrencinin borcunu birden çok ödeyen kapatabilir.

## Ekranlar, işlemler ve kontroller

| Ekran | Kapsam |
|---|---|
| Yönetim özeti | Yeni kayıt ve yenileme, brüt sözleşme / indirim / net sözleşme, vadesi gelen, tahsil edilen, kalan, geciken, iadeler, bankaya geçecek POS, karşılıksız/açık senet, gider, kasa/banka ve kısa vadeli nakit tahmini. Okul–şube–yıl–tarih ve hizmet filtreleri; her toplamdan alttaki hareketlere gidilir. |
| Öğrenci ve veli cari | Öğrenci, fatura muhatabı, ödeme sorumluları, kardeş/aile grubu, sözleşme geçmişi, cari ekstre ve belge arşivi. Yalnız yetkili kullanıcılar kişisel alanları görür; kimlik ve iletişim bilgileri raporların varsayılan çıktısına girmez. |
| Fiyat ve sözleşme | Kurum/dönem/sınıf tarifesi; eğitim, yemek, servis, kitap, kıyafet, etüt/etkinlik ve diğer hizmetler ayrı kalem. Peşin/VİNOV/özel ödeme planı; kampanya, kardeş/personel indirimi ve burs için gerekçe, limit ve onay. İmzalı PDF sürümü, değişiklik zeyli, kayıt yenileme, nakil ve iptal. Tarife ve hizmetlerin uygunluğunu kurum yönetimi ile mali müşavir yayımdan önce teyit eder. |
| Taksit ve alacak | Peşinat, eşit/serbest vade, vade değiştirme ve revizyon geçmişi, kısmi ödeme, farklı vadeye elle dağıtım için yetki, aile ödeme bölüştürme, avans/emanet ve iade. 1–30 / 31–60 / 61–90 / 90+ gün yaşlandırma; onaylı iletişim taslakları ve takip görevi. Hukuk takibine otomatik bildirim gönderilmez. |
| Tahsilat | Nakit, EFT/havale, fizikî POS, sanal POS, VİNOV/benzeri banka tahsilatı, çek ve senet. Kaynak hesap ve dekont/fiş; aynı işlemin iki kez işlenmesini önleme, iptal/ters kayıt, parça iade, kasa sayımı. Muhasebe fişi, ödeme kanıtı ve resmî fatura ayrı kayıtlardır. |
| Banka ve POS | İlk aşama iki banka için ayrı Excel/CSV formatı, önizleme, hesap/dönem kontrolü, mükerrer/çelişen satır listesi, eşleştirme önerisi ve kullanıcı onayı. Ödeyen adının farklı olduğu havale ve tek ödemeyi birkaç takside bölme; POS brüt/net, komisyon, valör, iade/ters ibraz; kurum içi transfer gelir/gider sayılmaz. Entegre banka/POS daha sonra; kimlik bilgileri ve kart verisi uygulamada saklanmaz. |
| Gider ve tedarikçi | Mal/hizmet alımı, masraf merkezi ve okul dağıtımı, tedarikçi cari, vade ve ödeme planı, irsaliye/dekont/fatura eki, tekrarlayan kira/fatura, personel masrafı ve avans, gider onayı, kısmi ödeme, tedarikçi mutabakatı. |
| Bordro ve personel | İK’dan onaylı personel/kurum ve masraf merkezi, şirket bazında bordro sonuç aktarımı, net ücret ve ödeme listesi, SGK/vergi yükümlülük takvimi, avans/kesinti, gizli yetki. Pilot bordro hesaplamaz veya beyanname göndermez. |
| Bütçe ve maliyet | Aylık/yıllık bütçe ve gerçekleşen, okul/hizmet bazında maliyet, tahsilat öngörüsü, öğrenci başı gelir/gider, senaryo. Stok (kitap/kıyafet), alım ve demirbaş için teslim/zimmet ve amortisman dışa aktarımı. |
| Ortaklık ve hakediş | Kurumlar/ortaklar arasında dönemsel hakediş, açılış devri, mahsup, ödeme ve dönem kapatma. Hangi dönemin bölüneceği kural olarak ve onay kaydıyla tanımlanır; tutar elle teyitsiz dağıtılmaz. Kurumlar arası transferler konsolide raporda ayıklanır. |
| Resmî belgeler | e-Fatura/e-Arşiv taslağı, onaya gönderim, entegratör durum numarası ve hatalar, iptal/itiraz ve ters kayıt, XML/PDF saklama yetkileri, mali müşavire hesap planı/fiş çıkışı; e-Defter ve beyannameler ayrı aşama. Güncel yürürlük, belge senaryosu ve vergi haritaları kurum/VKN bazında mali müşavirle belirlenir; canlı gönderim entegratör testleri ve yetkili onayı olmadan açılmaz. |
| Rapor ve denetim | Öğrenci bakiye listesi ve ekstre, vade listesi, aylık tahsilat tablosu ve gecikme yaşlandırması, indirim/burs, nakit akışı, şube, banka ve kasa mutabakatı, tedarikçi borcu, hakediş, vergi/entegratör hata listesi. Excel/PDF, dışa aktarım günlüğü, dönem kapanış ve fark raporu. |

## Yetki ve veri kuralları

- **Sahip / finans yöneticisi:** yetkili şirketlerde konsolide görünüm, limitler, iade ve dönem kapanışı. **Muhasebe:** yetkili kurumda sözleşme, tahsilat, ekstre. **Kayıt danışmanı:** aday/teklif ve sözleşme taslağı, bordro ve banka yok. **Okul yönetimi:** kendi okulunun izinli raporları. **Mali müşavir:** gerekli belgeler ve dışa aktarım, ayrı rol. **Denetçi:** salt okunur ve sınırlı. Ekstre yükleyen kişi onay gerektiren işlemi tek başına kesinleştiremez.
- Uygulama ve veritabanı denetimi birlikte. Her finans hareketinde çalışma alanı, tüzel kişi, okul, dönem, oluşturan ve onaylayan. Şubeler arası yetki ayrıca tanımlanır. Dosyalar özel saklanır, imzalı bağlantılar kısa ömürlüdür.
- TL işlemleri kuruş olarak; yabancı para gerekiyorsa para birimi, kur, kur tarihi ve TL karşılığı ayrı. Para hareketleri kesinleştikten sonra silinmez; gerekçe ile iptal/ters hareket girilir. Kilitli dönem düzeltmesi sonraki açık dönemde tanımlanır. Finans hareketi, dağıtım, fiş ve mutabakat işlemleri tek atomik işlem içinde yazılır; eşzamanlı kayıt ile mükerrerlik testi zorunlu.
- Brüt kayıt bedeli ≠ net sözleşme ≠ tahsilat ≠ bankaya geçen net ≠ faturalanan gelir. Açık/ gecikmiş alacak bir tarih itibarıyla, nakit hareketi ise dönem aralığında hesaplanır. Vergi ve muhasebe politikaları kodda sabitlenmez. Excel formül enjeksiyonu önlemi, veri saklama ve denetim kayıtları çıkış öncesi kontrol edilir.

## Canlıya geçiş sırası

1. **Pilot:** örnek veride sözleşme, taksit, kısmi tahsilat, ters kayıt/iade, iki banka dosyası, kurum bazlı rapor. Bu dalda çalışan HTML prototip ve hesap motoru var; oturum verisi kalıcı değil.
2. **Üretim çekirdeği:** kurum/şirket erişimi ve ayrılmış test veritabanı; sözleşme kalemleri, kesin tahsilat ve dağıtım, dönem kilidi, fatura çıkışı ve gider/tedarikçi. Gerçek veri almadan önce izin ve denetim senaryoları.
3. **Veri geçişi:** Dersonet/K12/Excel dosyaları önce salt okunur önizleme. Kaynak kimliği, eşleşmeyen öğrenci ve banka satırı, devreden bakiye ve dönem kesim tarihi kontrol edilir. Öğrenci, kurum ve ödeme kanalı bazında eski sistem ile fark raporu sıfırlanmadan ana kayıt sistemi değişmez.
4. **Entegrasyonlar:** seçilen bankaların teknik dokümanı ve test hesapları, POS/VİNOV, e-belge entegratörü ve mali müşavir onayı. Tek kurumda paralel kullanım ve mutabakat, sonra diğer kurumlara açılış.

## İlk kabul testleri

- 100.000 TL brüt, 10.000 TL burs/indirim, altı vade: vade toplamı tam 90.000 TL.
- 400 TL kısmi ödeme ve 150 TL iade, açık borcu net 250 TL azaltır; iade tahsilat sınırını aşamaz.
- Aynı ekstre tekrar yüklendiğinde yeni tahsilat oluşmaz; aynı referans farklı tutarla gelirse işlem durur. Önceden işlenmiş havale ekstreye bağlandığında çift tahsilat oluşmaz.
- Başkasının kurumunun carisi, ekleri, bordrosu ve dışa aktarımları yetkisiz kullanıcıya görünmez. Yetkisiz istek yalnız ekran değil, doğrudan API seviyesinde de engellenir.
- Dönem kapanışında kasa, banka ve ödeme kaynağı mutabık; öğrenci bakiyelerinin toplamı raporu verir; birkaç saniye arayla iki kez onaylanan tek işlem yalnız bir kez kesinleşir.

## Referanslar

- [Dersonet finans modülleri](https://www.dersonet.com/egitim-yonetim-sistemi) ve [kayıt paketi](https://www.dersonet.com/dersonet-kayit-paketi)
- [K12Net personel ve muhasebe yetkileri](https://dokuman.k12net.com/dokuman/personel/personelgorev.pdf), [K12Net e-ödeme tanıtımı](https://www.k12net.com/wp-content/uploads/2017/04/k12-net-tanitim.pdf)
- [GİB e-Arşiv teknik kılavuzu](https://ebelge.gib.gov.tr/dosyalar/kilavuzlar/e-Arsiv_Teknik_Kilavuzu_V.1.18.pdf). Teknik referanstır; canlıya geçişte geçerli sürüm ve yükümlülükler ayrıca doğrulanır.


## Sözleşme ve taksit raporu: dosya ön kontrolü

Dosya adı veya uzantısı tek başına yeterli değildir. Excel'in çok dosyalı “Web Sayfası” çıktısındaki ana dosya, ayrı sayfa dosyalarına işaret eder; bunlar yokken boş sözleşme raporu olarak kabul edilmez. Pilotun “Dosya ön kontrolü” yalnızca biçimi tanır, yükleme yapmaz ve hücreleri içe aktarmaz.

Gerçek veri önizlemesi için kaynak yazılımdan Excel Çalışma Kitabı (.xlsx) dışa aktarın. Alternatif: tek tablonun sütun başlıklarıyla UTF-8 CSV çıktısı. İlk eşleştirmede öğrenci/hesap numarası, sözleşme numarası, kurum/şube, öğretim dönemi, taksit numarası, vade ve asıl taksit tutarı, tahsil edilen ve kalan tutar, varsa ödeme tarihi ve ödeme referansı aranır. Sütunların gerçekten mevcut olduğu dosya geldikten sonra doğrulanır. Özet tahsilat tutarı, ayrı tarihli ödeme hareketleriyle aynı şey değildir. Yalnızca açık bakiye mevcutsa geçmiş ödeme hareketleri uydurulmaz. Dosya Git deposuna eklenmez.
