# Personel Disiplin İncelemesi
Canlıya geçiş, demo kaldırma ve izin verilen iş akışı.

- Menü: **İnsan Kaynakları → Personel Disiplin İncelemesi**. Sadece etkin çalışma alanındaki aktif kurum sahibi açabilir; mevcut görev/veri yetkileri genişletilmez. Önceki salt okunur **Geciken Görevler ve Atamalar** paneli kalır.
- Yalnız son tarihi geçmiş, açık ve uygulayıcısı atanmış görevler dosya adayıdır. Uygulayıcı ve son tarih, dosya açılırken tekrar doğrulanır. Gecikme ihmal sayılmaz. Dosya açmak görev durumunu değiştirmez ve kimseye bildirim göndermez.
- Dosyada olay, savunmanın alındığı veya yanıt süresinin belgelendiği, kısa değerlendirme ve işlemler tutulur. Kişi/öğrenci hassas verilerini, sağlık ayrıntısı veya kimlik belgesini notlara kopyalamayın. Kurula iletilmemiş dosya gerekçeyle geri çekilebilir.
- **Karara Çıkar** açık bir Yönetim Kurulu toplantısına sadece rastgele dosya kodu ve işlem yapılmaması / düzeltme planı / hukuki incelemeye sevk önerisini ekler. Kimlik, görev adı, belge, savunma ya da ücret bilgisi toplantı kayıtlarına taşınmaz. Kurula gönderen kişi üye yetkisini ve dosyanın yalnızca yetkili kurulca gizli incelendiğini doğrular. Bu düğme katılımcıya bildirim göndermez.
- **Toplantı Merkezi → Yönetim Kurulu → Kararlar** mevcut oylamadır. Dosyanın kapanması için aynı değişmemiş sürüm, bu akıştan en az iki oyla ve katılanların tamamınca onaylanmalıdır. Onay otomatik kaydedilir; ikinci onay yoktur. Uygulamadaki oy, güvenli e-imza veya mevzuattaki toplantı/karar yeter sayısı doğrulaması değildir.
- Ücret oranı, kesinti ve bordro yoktur. Gerçek ücret işlemleri için personel kapsamı, yetki ve iş/toplu iş sözleşmesi dayanağı ayrı incelenmelidir.
- Veritabanı migration'ı hiçbir çalışma alanını tek başına etkinleştirmez. Etkinleştirme ayrı ve çalışma alanına özgüdür; acil durumda yetkili operatör aynı alanı devre dışı bırakabilir. Kapatma geçmiş kayıtları silmez. Kayda yönelik düzeltme, saklama ve imha işlemleri kurumun yetkili personel politikasıyla yürütülür.
- Yerel entegrasyon testi: `PGLITE_MODULE` ile onaylı PGlite test ortamını gösterin ve `node supabase/tests/personnel_review.integration.mjs` çalıştırın. Sahte veri kullanır ve canlıya bağlanmaz.
