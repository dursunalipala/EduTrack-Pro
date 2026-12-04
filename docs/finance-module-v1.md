# Ortak Takip — Muhasebe V1

Durum: teknik tasarım; canlı ödeme ve veri tabanı değişikliği yok.

- Mevcut edu_enrollments, edu_students, edu_guardians, edu_years, edu_classes ve hr_organizations kayıtları esas alınır. Öğrenci tekrar oluşturulmaz.
- Kurum ve workspace sınırları her finans işleminde sunucu tarafında doğrulanır. İK yetkisi tek başına finans yetkisi değildir. Finans erişimi ayrıca tanımlanır.
- Sözleşme, taksit, tahsilat, tahsilat dağılımı, kasa/banka, gider, cari, mutabakat, denetim kayıtları ayrı tutulur. Para tutarları kuruş cinsinden tam sayı veya kesin numeric olarak tutulur.
- Manuel ödeme ilk sürümde; SoftPOS, fiziksel POS, ödeme linki, TR Karekod, sanal POS, FAST/EFT ve VİNOV sağlayıcı adaptörleri sonraki aşamada. Google Sheets entegrasyonu yok; Excel aktarımı kontrollü.
- Ödeme isteği, doğrulanmış tahsilat ve banka mutabakatı ayrı durumlar. Sağlayıcı işlem kimliği ve idempotency anahtarı ile tekrar kayıt önlenir. İmzalı webhook sunucuda doğrulanır; tarayıcı dönüşü tek başına ödeme kanıtı değildir.
- Kart numarası, CVV, PIN saklanmaz. Sağlayıcı sırları yalnız sunucu tarafında. Canlı ödeme varsayılan kapalı.
- Tahsilat iptali/iadesi ters kayıtla, yetkili onayı ve denetim izi ile yapılır. Banka aktarımı önce önizleme ve eşleştirme, sonra onay.
- Raporlar: kurum, yıl, sınıf, öğrenci, vade, ödeme yöntemi, brüt/komisyon/net, gecikme ve mutabakat. WhatsApp, telefon, e-posta, SMS takip seçenekleri.
- Kabul testleri: kurumlar arası erişim reddi, mükerrer webhook, kısmi ödeme, iade, komisyon, vade, mobil ekran, boş veri, eski kayıt aktarımı. Resmi muhasebe/e-fatura ayrı entegrasyon.
