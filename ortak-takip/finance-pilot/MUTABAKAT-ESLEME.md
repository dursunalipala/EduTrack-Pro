# Tahsilat ve vade özeti: içe aktarım eşlemesi

Bu kurallar yalnız önizleme için tasarlanmıştır. Kaynak dosya, kayıt kimlikleri, kişisel bilgiler ve gerçek finans tutarları depoya alınmaz.

| Rapor bölümü | Kaynak alanları | Önizleme hedefi |
|---|---|---|
| Gelen ödemeler | Öğr. no, söz. no, taksit no | Öğrenci ve sözleşme bağlantısı; taksit dağıtımı ayrı eşleşir |
| Gelen ödemeler | Sözleşme tarihi/tutarı, taksit tarihi/tutarı | Karşılaştırma ve doğrulama; tekrar eden sözleşme toplamı toplanmaz |
| Gelen ödemeler | Ödenen tutar, ödeme tarihi, ödeme türü | Tahsilat adayı; tahsilatın tarihi olarak işlem tarihi kullanılmaz |
| Gelen ödemeler | Maltepe ve SLT | Aynı tahsilatın kurum/lokasyon dağılımı; ayrı tahsilat yaratılmaz, toplam ödenen tutarla kontrol edilir |
| Vade özeti | Kurum kodu, dönem, öğrenci no, söz. no, taksit no | Kurum ve dönem kapsamlı vadeli alacak anahtarı |
| Vade özeti | Taksit tarihi, taksit tutarı, geciken tutar, geciken gün | Kaynak bakiye alanı ve vade kontrolü; geciken gün bilgisi tek başına sınıflandırma için kullanılmaz |

- Ödeme raporunun grup devam satırlarında yalnızca öğrenci ve sözleşme bağlamı devralınır; taksit numarası, ödeme tarihi, ödeme tutarı ve lokasyon dağılımı devralınmaz. Taksit no yoksa satır otomatik takside bağlanmaz, incelemeye gider. Başlıktan/grup ayracından sonra bağlam sıfırlanır.
- Vade tarihi, rapor kesim tarihinden önceyse gecikmiş; aynı günse bugün vadesi gelen; sonraysa ileri vadelidir. Kaynak sekme/kolon adı bu kuralı değiştirmez.
- Banka/dekont işlem kimliği bulunmuyorsa kaynak satırları adaydır. Dosya ve satır parmak izi tekrar yüklemeye yardımcı olur ancak farklı dosyalardaki aynı gün/tutar hareketlerini kesin banka mutabakatı saydırmaz. Teyitsiz aday canlı muhasebe hareketi olmaz.
- İki rapor, tam sözleşme-taksit dizisi veya dönem açılış bakiyesi yerine kullanılmaz. Açılış için tüm aktif sözleşme/vade satırları, ödenmiş ve ödenmemiş tutarlar, iptaller ve varsa devir kaydı gereklidir.
- Kişisel alanlar, otomatik hesap veya dışa aktarma için alınmaz. Varsayılan kaynak işlem salt okunurdur; önizleme bir ödeme, iade veya resmî belge oluşturmaz.
