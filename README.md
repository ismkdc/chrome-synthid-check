# SynthID AI Check

Chrome'da gezinirken gördüğünüz görsellerin üzerine **AI Check** düğmesi ekler.
Tıkladığınızda görseli, synthid.com'daki mevcut oturumunuzu kullanarak Google'ın
**SynthID Detector** servisine gönderir ve sonucu görselin üzerinde rozet olarak
gösterir.

> **Önemli:** SynthID genel bir “AI mı?” dedektörü değildir. Yalnızca Google,
> OpenAI, NVIDIA, Kakao gibi ortakların AI üretimi medyaya gömdüğü SynthID
> filigranını arar. “SynthID izi yok” sonucu, görselin AI ile üretilmediğini
> **kanıtlamaz**.

## Kullanım şartları uyarısı

synthid.com'un ek şartları arayüzün programatik kullanımını, otomatik istek
göndermeyi, scraping'i ve frontend'in API gibi kullanılmasını yasaklar. Bu
eklenti, sizin oturumunuzla site arayüzünü otomatik sürer; bu nedenle site
şartlarına aykırı sayılabilir ve hesabınız askıya alınabilir.

- Eklenti yalnızca kişisel kullanım için tasarlandı.
- Toplu tarama, kota aşma veya çoklu hesap mekanizması yoktur.
- Riski kabul ederek kullanın. Google veya synthid.com ile bir bağlantısı
  yoktur.

## Kurulum

1. Chrome'da `chrome://extensions` adresini açın.
2. **Geliştirici modu**nu açın.
3. **Paketlenmemiş öğe yükle** ile bu proje klasörünü seçin.
4. Araç çubuğundaki SynthID AI Check simgesine tıklayın.

Runtime bağımlılığı yoktur; derleme adımı gerekmez. Testler için Node.js 20+
gerekir. Bir geliştirme aracı/paket eklenecekse en son kararlı sürüm kullanılır.

## İlk kullanım

1. Popup'ta **SynthID sekmesini aç** düğmesine basın.
2. Açılan synthid.com sekmesinde Google/Apple/ChatGPT ile giriş yapın.
3. Şartlar penceresini **kendiniz** kabul edin. Eklenti şartları otomatik kabul
   etmez.
4. Görselin bulunduğu sayfaya dönün; görselin üzerine gelin ve **AI Check**'e
   basın.

## Nasıl çalışır?

- **Hover modu (varsayılan):** 96×96 px ve üzeri, `alt` metni olan görsellerin
  üzerine gelince düğme görünür.
- **Her zaman göster:** Uygun görsellerin sağ üstünde küçük bir **AI Check**
  rozeti sürekli görünür.
- **Sonuç rozeti:** “SynthID: var”, “SynthID izi yok”, “Belirsiz”, “Çözünürlük
  düşük”, “Kota aşıldı”, “Giriş gerekli” gibi durumlar.
- **Ayrıntı balonu:** Rozete tıklayınca güven düzeyi, partner, sitenin ham mesajı
  ve yasal uyarı görünür. “Yeniden kontrol et” ile önbellek atlanır.
- **Sağ tık:** Görsele sağ tıklayıp **Bu görseli SynthID ile kontrol et**
  seçeneğini kullanabilirsiniz. Bu yol klavyeden de erişilebilir.
- **Kuyruk:** Aynı anda 1 aktif kontrol, en fazla 3 bekleyen istek. Kontroller
  arasında en az 1 sn boşluk vardır.
- **Önbellek:** Aynı görsel URL'si 10 dakika boyunca yeniden sorgulanmaz;
  “Yeniden kontrol et” bunu atlar.

### Sınırlar

- Görsel boyutu en fazla **20 MB**.
- Sonuç zaman aşımı **90 sn**; worker sekmesi yanıt vermezse heartbeat
  zaman aşımı **15 sn**.
- Giriş/şart/kota engelinde kuyruk temizlenir; otomatik devam edilmez.
- v1 yalnızca `<img>` görsellerini destekler. CSS arka plan görselleri,
  `<canvas>` ve video poster'ları kapsam dışıdır.
- Thumbnail veya yeniden sıkıştırılmış görsellerde yanlış negatif olabilir;
  mümkünse orijinal dosya kullanılır.

## Gizlilik

- Görseller yalnızca siz **AI Check**'e tıkladığınızda ve yalnızca synthid.com'a
  gönderilir.
- Görsel baytları kalıcı saklanmaz; yalnızca kontrol süresince bellekte tutulur.
- `chrome.storage.local` yalnızca ayarları saklar.
- `chrome.storage.session` worker sekmesi kimliğini ve sonuç özetini saklar;
  görsel veya URL saklamaz.
- Telemetri, analitik veya üçüncü taraf sunucu yoktur.

## Test

```bash
npm test
```

Birim testleri Node'un yerleşik `node --test` altyapısını kullanır. Manuel test
listesi: `tests/manual-checklist.md`.

Yerel fixture sunucusu:

```bash
python3 -m http.server 8787 --directory tests/fixtures
# http://localhost:8787/image-page.html
```

## Sorun giderme

- **Düğme görünmüyor:** Görsel 96 px'den küçük, `alt` metni boş, SVG veya
  gizli olabilir. Popup'ta eklenti/site kapalı olabilir.
- **“Giriş gerekli” / “Şartlar gerekli”:** Worker sekmesini açıp synthid.com'da
  giriş yapın veya şartları kabul edin; sonra yeniden deneyin.
- **“Kota aşıldı”:** Site kotası dolmuştur; otomatik yeniden deneme yoktur.
  Mesajdaki sıfırlanma süresini bekleyin.
- **Sonuç okunamadı:** Site arayüzü değişmiş olabilir. Metin işaretleri
  `src/shared/result-parser.js`, DOM seçicileri
  `src/content/synthid-selectors.js` içindedir.
- **Kontrol kesildi / zaman aşımı:** Service worker veya worker sekmesi
  kapanmış olabilir; sayfayı yenileyip tekrar deneyin. Eklenti otomatik devam
  etmez.
- **Worker sekmesi açılmıyor:** `chrome://extensions` üzerinden eklentiyi
  yeniden yükleyin; synthid.com'a erişiminiz olduğundan emin olun.

## Lisans / sorumluluk

Bu proje eğitim ve kişisel kullanım amaçlıdır. synthid.com, Google, OpenAI,
NVIDIA veya Kakao ile bağlantılı değildir. Site şartlarına uymak kullanıcının
sorumluluğundadır.
