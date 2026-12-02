# SynthID AI Check — Manuel Test Listesi

Canlı synthid.com testleri için mevcut kullanıcı hesabı kullanılır. **Ayrı hesap
açılmaz.** Toplam canlı yükleme bütçesi **4**'tür: 1 keşif + 3 sonuç testi.
Giriş/şart/kota testleri yükleme yapmaz. Kalan senaryolar yerel fixture, mock
veya birim testleriyle doğrulanır.

## A. Kurulum ve popup

- [ ] **A1.** `chrome://extensions` → Geliştirici modu → Paketlenmemiş öğe yükle
      ile proje klasörünü yükle. Hata rozeti yok.
- [ ] **A2.** Popup açılır; durum kartı, ayarlar ve uyarı görünür.
- [ ] **A3.** **SynthID sekmesini aç** çalışır; synthid.com sekmesi açılır.
      Popup durumu “Hazır” olur.
- [ ] **A4.** Eklenti etkin kapatılınca sayfadaki AI Check düğmeleri kaybolur;
      açılınca geri gelir.
- [ ] **A5.** Görünüm “Her zaman göster” yapılınca büyük görsellerde AI Check
      rozetleri görünür; “Fareyle üzerine gelince” yapılınca temizlenir.
- [ ] **A6.** Minimum boyut 64/96/128/160 değiştirilince uygun görseller güncellenir.
- [ ] **A7.** **Bu sitede kapat** o sitede overlay'i kaldırır; **Bu sitede aç**
      geri getirir.
- [ ] **A8.** İlk uyarı “Anladım” ile kapanır ve sayfa yenilenince tekrar çıkmaz.

## B. Görsel seçimi ve overlay

- [ ] **B1.** `python3 -m http.server 8787 --directory tests/fixtures` çalıştır;
      `http://localhost:8787/image-page.html` aç.
- [ ] **B2.** Büyük görselin üzerine gelince sağ üstte **AI Check** görünür.
- [ ] **B3.** 60×45 render edilen görselde ve 32×32 ikonda düğme görünmez.
- [ ] **B4.** `srcset` görselinde en büyük aday kullanılır; `data:`/`blob:`
      görsellerde de kontrol başlar.
- [ ] **B5.** iframe içindeki büyük görselde AI Check görünür ve çalışır.
- [ ] **B6.** Lazy-load görsel 1 sn sonra yüklenince taranır; düğme görünür.
- [ ] **B7.** Sonsuz kaydırma/SPA gezinmesinde yeni görseller taranır; eski rozet
      yanlış görsele taşınmaz.
- [ ] **B8.** Sağ tık → **Bu görseli SynthID ile kontrol et**; görsel bulunursa
      rozet, bulunamazsa sağ altta toast gösterilir. Menü klavyeden de açılabilir.

## C. Canlı synthid.com sonuçları (4 yükleme bütçesi)

- [ ] **C1 (keşif).** Worker sekmesinde giriş yap, şartları elle kabul et; bir
      test görseli yükle. Sonuç sayfası metninin `result-texts.json` işaretleriyle
      eşleştiğini doğrula. Gerekirse seçicileri güncelle.
- [ ] **C2.** Gemini/Imagen ile üretilmiş, SynthID filigranlı bir görsel:
      rozet **“SynthID: var”**; ayrıntıda güven ve partner.
- [ ] **C3.** Normal bir fotoğraf: rozet **“SynthID izi yok”**; ayrıntıda
      “AI olmadığını kanıtlamaz” uyarısı.
- [ ] **C4.** Düşük çözünürlüklü/thumbnail bir görsel: **“Çözünürlük düşük”**
      veya **“Yetersiz ayrıntı”**.

## D. Engel ve hata durumları

- [ ] **D1.** Oturumu kapat; AI Check → **“Giriş gerekli”**, worker sekmesi öne
      gelir, yükleme başlamaz. Tekrar tıklama gerekir.
- [ ] **D2.** Worker sekmesinde `localStorage.removeItem('firstTime')` + reload;
      AI Check → **“Şartlar gerekli”**; eklenti otomatik kabul etmez.
- [ ] **D3.** Kota mesajı görülürse **“Kota aşıldı”** ve varsa sıfırlanma süresi
      gösterilir; otomatik yeniden deneme olmaz.
- [ ] **D4.** 20 MB üstü görsel → “Görsel 20 MB sınırını aşıyor.”
- [ ] **D5.** HTML döndüren bir görsel URL'si → “Görsel indirilemedi.”
- [ ] **D6.** Canvas fallback gerekirse ayrıntıda yeniden kodlama uyarısı görünür.

## E. Kuyruk, yaşam döngüsü ve performans

- [ ] **E1.** Aynı anda bir kontrol çalışır; hızlı tıklamalarda kuyruk en fazla
      3 bekleyen kabul eder; 4. istek “Sıra dolu” alır.
- [ ] **E2.** Worker sekmesini kapat; sonraki kontrol sekmeyi yeniden oluşturur.
- [ ] **E3.** `chrome://serviceworker-internals` üzerinden service worker'ı
      durdur; bekleyen kontroller iptal olur, worker tab kimliği korunur;
      kullanıcıya tekrar denemesi söylenir.
- [ ] **E4.** Kaynak sekmeyi kontrol sürerken kapat; yeni yükleme başlamaz,
      sonuç atılır.
- [ ] **E5.** Sayfa kaydırma/yeniden boyutlandırmada rozetler görselle hizalı
      kalır; sayfa düzeni ve görsel tıklamaları bozulmaz.
- [ ] **E6.** Aynı görsel 10 dk içinde tekrar kontrol edilirse önbellek kullanılır;
      “Yeniden kontrol et” yeni istek açar.

## F. Gizlilik ve güvenlik

- [ ] **F1.** `chrome.storage.local.get(null)` yalnızca `settings` içerir.
- [ ] **F2.** `chrome.storage.session` yalnızca worker tab kimliği ve sonuç
      özeti içerir; görsel/URL/rawText yok.
- [ ] **F3.** `grep -R "innerHTML" src/` site metnini basan bir kullanım
      göstermez (yalnızca statik iskelet kabul edilir).
- [ ] **F4.** Sayfa konsolunda yakalanmamış hata yok; service worker konsolunda
      hata yok.

## G. Kabul kriterleri

- [ ] Tek tıkla, mevcut oturumla sonuç alınabiliyor.
- [ ] Sonuç görselin üzerinde ve ayrıntıda doğru gösteriliyor.
- [ ] “İz yok” asla “AI değil” diye sunulmuyor.
- [ ] Giriş/şart yokken otomatik kabul/giriş yapılmıyor.
- [ ] Aynı anda birden fazla istek gitmiyor; kuyruk en fazla 3.
- [ ] Sayfa düzeni ve görsel tıklamaları korunuyor.
- [ ] SynthID dışındaki sitelerde ağ isteği yalnızca tıklama sonrası görsel
      indirme ve synthid.com yüklemesi için yapılıyor.
