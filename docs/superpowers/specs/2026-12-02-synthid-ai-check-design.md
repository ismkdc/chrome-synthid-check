# SynthID AI Check — Chrome Eklentisi Tasarımı

- Tarih: 2026-12-02
- Durum: Onay bekliyor
- Kapsam: Chrome (Manifest V3), kişisel kullanım, yayınlanmayacak
- Seçilen yaklaşım: **A — synthid.com worker sekmesi + sitenin kendi arayüzünün otomasyonu**

## 1. Amaç ve neden

Kullanıcı, tarayıcıda gezinirken gördüğü görselleri tek tıkla Google'ın
SynthID Detector'ında kontrol etmek istiyor. Amaç, görseli indirip
synthid.com'a yüklemek, oradaki mevcut oturumu kullanmak ve sonucu
görselin üzerinde göstermek. SynthID, Google/OpenAI/NVIDIA/Kakao gibi
ortakların AI üretimi medyaya gömdüğü filigranı arar; genel bir "AI mı?"
sınıflandırıcısı değildir.

Kullanıcı, siteyi otomatik kullanmanın synthid.com ek şartlarına aykırı
olduğunu ve hesabının askıya alınabileceğini bilerek bu yolu seçti.
Eklenti bu riski azaltacak şekilde tek tek, düşük hacimli ve kullanıcı
tetiklemeli çalışır; kota aşma veya toplu sorgu mekanizması içermez.

## 2. Kapsam

### Hedefler

- `<img>` görsellerinin üzerinde, fareyle üzerine gelince bir **AI Check**
  düğmesi göstermek.
- Tıklanınca görselin **orijinaline en yakın** dosyasını alıp synthid.com'a
  göndermek.
- Kullanıcının tarayıcısındaki mevcut synthid.com oturumunu kullanmak.
- Sonucu görselin üzerinde kalıcı bir rozet ve ayrıntı balonuyla göstermek.
- Türkçe arayüz, anlaşılır ve yanıltmayan sonuç metinleri.
- Aynı anda tek kontrol, en fazla 3 bekleyen istek; kullanıcı tetiklemesi
  olmadan hiçbir görsel gönderilmemesi.

### Hedef olmayanlar

- Genel AI görsel tespiti; SynthID dışındaki sinyalleri kontrol etmek.
- Toplu/tarama modu, "sayfadaki tüm görselleri kontrol et" düğmesi.
- Video, ses, metin kontrolü (v1 yalnızca görseller).
- SynthID'nin private API'sine doğrudan erişim (B yaklaşımı reddedildi).
- Chrome Web Store'da yayınlama, mağaza politikalarına uyum, uzaktan
  güncelleme.
- Giriş, şartlar veya kota kontrollerini atlatmak.
- Sonucu "AI değil" diye kesin bir yargı olarak sunmak.

### Anti-hedefler

- Kullanıcı tıklamadan görsel yüklemek.
- Kota aşmak için çoklu hesap, IP değiştirme veya birden fazla eşzamanlı
  istek kullanmak.
- SynthID'nin "iz bulunamadı" sonucunu "görsel AI ile üretilmedi" diye
  göstermek.
- Sayfa düzenini bozmak, görselin tıklanmasını engellemek veya sayfayı
  yavaşlatmak.
- Sonuç metnini sayfadan `innerHTML` ile basmak (XSS/güvenilmeyen içerik).

## 3. Kısıtlar ve riskler

- **ToS riski:** synthid.com ek şartları otomatik gönderimi, arayüzün
  programatik kullanımını, scraping'i ve frontend'in API gibi
  kullanılmasını yasaklar. Bu eklenti kullanıcının kendi oturumuyla
  arayüzü otomatik sürer; yine de ihlal sayılabilir. Kullanıcı riski
  kabul etti. README ve popup'ta bu uyarı görünür.
- **Resmî API yok:** Google Cloud AI Content Detection API yalnızca seçili
  ortaklara açık önizlemede. Bu yüzden private uçlara değil, sitenin
  arayüzüne bağlıyız.
- **Oturum:** Site Google/Apple/ChatGPT ile giriş istiyor. Eklenti giriş
  yapmaz; mevcut oturumu kullanır. Oturum yoksa worker sekmesini öne
  çıkarıp kullanıcıdan giriş ister.
- **Şartlar:** İlk kullanımda site "Welcome to the SynthID Detector"
  şartlar penceresini gösterebilir. Eklenti bunu otomatik kabul etmez;
  kullanıcıya bırakır.
- **Kota:** Site kullanıcı başına görsel kotası uygular. Eklenti kota
  hatasını aynen gösterir, otomatik yeniden denemez.
- **Görsel kalitesi:** SynthID tespiti dosyanın orijinal/yüksek kaliteli
  olmasını ister. Thumbnail, yeniden sıkıştırılmış görsel veya canvas
  kopyası sonucu düşürebilir. Eklenti orijinal URL'yi tercih eder;
  canvas yalnızca son çaredir ve bunu sonuç ayrıntısında belirtir.
- **Kapsam sınırı:** SynthID yalnızca ortakların filigranını bulur.
  "İz bulunamadı" sonucu, görselin AI olmadığını kanıtlamaz. Arayüz bunu
  her sonuçta hatırlatır.
- **Site değişikliği:** Sonuç sayfasının DOM'u ve metinleri değişebilir.
  Tüm seçiciler/metinler tek bir dosyada toplanır; okunamazsa kullanıcıya
  "Sonuç okunamadı" ve worker sekmesini açma seçeneği sunulur.
- **MV3 yaşam süresi:** Service worker boşta sonlandırılabilir. Kontrol
  boyunca worker content script'i 5 sn'de bir heartbeat gönderir; durum
  `chrome.storage.session`'da tutulur.
- **İzin genişliği:** Görsel indirmek için `<all_urls>` host izni gerekir.
  Yalnızca kullanıcı tıkladığında fetch yapılır; görsel veya URL kalıcı
  olarak saklanmaz.
- **Tarayıcı sınırı:** Chrome masaüstü. Firefox/Safari kapsam dışı.

## 4. Yaklaşımlar

### A. Worker sekmesi + site arayüzü otomasyonu (seçilen)

Arka planda `https://synthid.com/` açık bir sekme tutulur. Eklenti görsel
baytlarını indirir, synthid.com content script'ine iletir; script dosyayı
sitenin `<input type="file">` alanına normal bir seçim gibi verir. Site
kendi yükleme, oturum ve sonuç akışını çalıştırır. Script sonuç kartını
DOM'dan okur.

- Artı: Gerçek oturumu kullanır; private API/protobuf tersine
  mühendisliği yok; giriş ve şartlar akışını site yönetir.
- Eksi: Kontrol başına 5–15 sn, tek eşzamanlılık, görünür bir arka plan
  sekmesi, DOM değişikliklerine karşı kırılganlık.
- Neden seçildi: En kısa sürede çalışan, oturum ayrıntılarından bağımsız
  ve site şartlarına B'den daha az agresif bir çözüm.

### B. Doğrudan internal API (reddedildi)

Sitenin kullandığı `content-push` yükleme uçlarına ve `batchexecute`
sorgusuna oturumla doğrudan istek atmak.

- Artı: Hızlı, sekmesiz, toplu kontrol.
- Eksi: Protobuf istek/yanıt ve oturum token'ı tersine mühendislik
  gerektirir; kırılgan; "frontend'i API gibi kullanma" yasağına daha açık.
- Neden reddedildi: v1 için gereğinden riskli ve uzun; A çalıştıktan
  sonra ölçülürse gelecekte değerlendirilebilir.

### C. Yarı otomatik yardımcı (reddedildi)

Görseli panoya kopyalayıp synthid.com'u açmak, yapıştırma ve sonucu
kullanıcıya bırakmak. ToS riski en düşük, ancak "sonucu göster" hedefini
karşılamıyor.

## 5. Kullanıcı deneyimi

### 5.1 Akış

1. Kullanıcı bir sayfada 96×96 CSS px ve üzeri, anlamlı bir görselin
   üzerine gelir.
2. Görselin sağ üst köşesinde **AI Check** düğmesi belirir.
3. Tıklar. Düğme "Kontrol ediliyor…" durumuna geçer; görselin üzerinde
   küçük bir ilerleme göstergesi kalır.
4. Eklenti görseli (mümkünse orijinal URL'den) indirir ve worker
   sekmesine iletir. Worker sekmesi yoksa arka planda oluşturulur.
5. Site giriş/şart istiyorsa worker sekmesi öne çıkar ve rozet
   "Giriş gerekli" / "Şartlar gerekli" olur. Kullanıcı siteyi kullanarak
   bu adımı tamamlar ve tekrar dener.
6. Sonuç geldiğinde görselin sağ üstünde kalıcı rozet görünür:
   "SynthID: var", "SynthID izi yok", "Belirsiz", "Düşük çözünürlük",
   "Kota aşıldı", "Sonuç okunamadı" gibi.
7. Rozete tıklanınca ayrıntı balonu açılır: durum, güven düzeyi (varsa),
   partner (varsa), sitenin ham mesajı, "SynthID yalnızca filigran arar"
   uyarısı, "synthid.com'da aç" ve "Yeniden kontrol et" bağlantıları.
8. Aynı görsel URL'si tekrar kontrol edilirse 10 dakika boyunca önbellek
   kullanılır; kullanıcı "Yeniden kontrol et" ile zorlayabilir.
9. Klavye/erişilebilirlik yolu: görsele sağ tıklanıp **Bu görseli SynthID
   ile kontrol et** seçilebilir; bu menü klavyeden menü tuşuyla da
   açılabilir. Sonuç, görsel bulunursa üzerinde rozet, bulunamazsa
   sayfanın sağ alt köşesindeki bildirimde gösterilir.

### 5.2 Düğme ve rozet

- Varsayılan: **hover** modu. Yalnızca fare görselin üzerindeyken tek bir
  ortak düğme gösterilir; her görsele ayrı DOM düğmesi eklenmez.
- Ayar: "Her zaman göster" seçilirse uygun her görselin sağ üstünde küçük
  bir "AI" rozeti sürekli görünür.
- Sonuç rozeti, kontrol edilen her görsel için ayrı konumlandırılır ve
  sayfa kaydırıldığında `requestAnimationFrame` ile güncellenir.
- Görsel görünümden çıkarsa rozet gizlenir; geri gelince tekrar görünür.
- Düğme/rozet bir gölge DOM (shadow DOM) içinde, sayfa CSS'inden izole
  şekilde render edilir. `pointer-events: none` katman; yalnızca düğme ve
  balon tıklanabilir.
- Görselin kendi tıklama davranışı (lightbox, link) korunur; düğme
  tıklaması `stopPropagation` eder.
- Erişilebilirlik: gerçek `<button>`, `aria-label`, klavye odağı, Esc ile
  kapanan balon, `aria-live` ile sonuç duyurusu.
- Klavye yolu: hover düğmesi klavye-only kullanıcı için yeterli değildir.
  Bu yüzden görsel bağlam menüsüne **Bu görseli SynthID ile kontrol et**
  eklenir; menü klavyeden de açılabilir. "Her zaman göster" modunda
  rozetler sekme sırasına girer; hover modunda düğme yalnızca görünürken
  odaklanabilir.
- Tam ekran: `fullscreenchange` olduğunda overlay tam ekran elementine
  taşınır.

### 5.3 Hangi görseller?

Dahil:
- `HTMLImageElement` (`<img>`), `naturalWidth` ve `naturalHeight` en az
  96 px; görünen boyut da en az 96×96 CSS px.
- `src`, `currentSrc`, `srcset` veya lazy-load veri özniteliklerinden
  çözülebilen görseller.

Hariç:
- `alt=""` ve dekoratif işaretli görseller.
- SVG (`image/svg+xml`), 1×1 izleme pikselleri, data-URI SVG'ler.
- Gizli (`display:none`, `visibility:hidden`, opaklık 0) görseller.
- synthid.com'un kendi sayfaları ve eklentinin kendi arayüzü.
- v1'de CSS `background-image`, `<canvas>`, `<video poster>` (gelecek).

### 5.4 Sonuç durumları ve Türkçe etiketler

| Site işareti / durum | Rozet metni | Renk | Anlam |
|---|---|---|---|
| `SynthID was detected` | SynthID: var | mor | Ortak filigranı bulundu |
| `SynthID was not detected` | SynthID izi yok | nötr gri | Filigran bulunamadı; AI değildir demek değil |
| `Unsure` | Belirsiz | amber | Zayıf/şüpheli sinyal |
| `Low resolution` | Çözünürlük düşük | amber | Daha yüksek çözünürlüklü dosya gerekli |
| `Not enough details` | Yetersiz ayrıntı | amber | Filigran için yeterli detay yok |
| `Low quality` | Kalite düşük | amber | Daha kaliteli dosya gerekli |
| `Empty file` | Boş dosya | kırmızı | Dosya okunamadı |
| `Quota exceeded` | Kota aşıldı | kırmızı | Site kotası; sıfırlanma süresi varsa gösterilir |
| `Something went wrong` | Sonuç okunamadı | kırmızı | Site hatası |
| Giriş penceresi | Giriş gerekli | mavi | Worker sekmesi öne çıkar |
| Şartlar penceresi | Şartlar gerekli | mavi | Worker sekmesi öne çıkar |
| Zaman aşımı | Zaman aşımı | kırmızı | 90 sn içinde sonuç yok |
| Görsel indirilemedi | Görsel alınamadı | kırmızı | URL/canvas başarısız |

Her "izi yok" ve "belirsiz" sonucunun ayrıntısında şu uyarı bulunur:
"SynthID yalnızca ortakların filigranını arar. 'İz yok' sonucu, görselin
AI ile üretilmediğini kanıtlamaz."

### 5.5 Popup ve ayarlar

Popup (tarayıcı eylem simgesi):
- Durum: "SynthID sekmesi: hazır / giriş bekliyor / kapalı", kuyruk
  "0/3", son kontrol özeti.
- Düğmeler: "SynthID sekmesini aç", "Bu sitede kapat/aç".
- Ayarlar:
  - Eklenti açık/kapalı.
  - Görünüm: "Fareyle üzerine gelince" (varsayılan) / "Her zaman göster".
  - Minimum görsel boyutu: 64 / 96 (varsayılan) / 128 / 160 px.
- Alt bilgi: "synthid.com arayüzü otomatik kullanılır; site şartları
  otomasyonu yasaklar, hesap riski kullanıcıya aittir."
- İlk açılışta kısa bir bilgilendirme bloğu; "Anladım" ile kapanır
  (ayar olarak saklanır).
- v1'de ayrı options sayfası yok; popup yeterli.

## 6. Mimari

### 6.1 Bileşenler

- `background.js` (service worker)
  - Kuyruk, eşzamanlılık, zaman aşımları.
  - Görsel indirme ve MIME/tür çözümleme.
  - Worker sekmesi yaşam döngüsü.
  - Popup ve content script'ler arasında mesaj yönlendirme.
  - Görsel bağlam menüsü; seçilen görseli kaynak content script'e
    bildirme.
- `content/page.js`
  - Uygun görselleri bulma, hover düğmesi, rozetler, ayrıntı balonu.
  - Görsel URL'sini çözme; gerekirse canvas fallback.
  - Sonuç önbelleği (frame bazında).
- `content/synthid.js`
  - synthid.com'da dosya input'una baytları verme, drop fallback.
  - Giriş/şart/kota/sonuç DOM'unu izleme.
  - Sonucu ayrıştırıp background'a iletme; heartbeat.
- `shared/` (paylaşılan saf fonksiyonlar)
  - Sabitler, mesaj tipleri, MIME algılama, srcset seçimi, sonuç
    ayrıştırıcı, Türkçe etiketler.
- `popup/`
  - Durum, ayarlar, worker sekmesini açma.

### 6.2 Veri akışı

```
[Görsel sayfası]
  hover → AI Check
    │ CHECK_IMAGE {url, pageUrl, width, height, element info}
    ▼
[background.js]
  görseli indir (credentials: omit, referrer: pageUrl)
  MIME + dosya adı üret, 20 MB sınırı
  kuyruğa al (tek aktif, max 3)
    │ RUN_CHECK {base64, mime, filename}
    ▼
[synthid.com worker sekmesi / content/synthid.js]
  input.files = File; change event
  (gerekirse drop event fallback)
  URL /image-detection + sonuç kartını izle
  heartbeat (5 sn)
    │ CHECK_PROGRESS / CHECK_RESULT {status, confidence, ...}
    ▼
[background.js]
  sonucu Türkçe etiketle eşle
    │ CHECK_RESULT {checkId, result}
    ▼
[Görsel sayfası]
  rozet + ayrıntı balonu
```

- Kaynak content script, uzun istekte mesaj portunu açık tutmaz.
  Background hemen `{accepted, checkId}` döner; sonucu ayrı bir
  `tabs.sendMessage` ile gönderir.
- Aynı görselden gelen ikinci tıklama, devam eden kontrol varsa ona
  bağlanır; yeni istek açmaz.

### 6.3 Worker sekmesi yaşam döngüsü

- `workerTabId` `chrome.storage.session`'da tutulur.
- Yoksa `chrome.tabs.create({url: 'https://synthid.com/', active: false})`
  ile oluşturulur; `autoDiscardable: false` yapılır.
- Content script hazır değilse `chrome.scripting.executeScript` ile
  enjekte edilir; başarısızsa sekme yeniden yüklenir.
- Her kontrolden önce sekme ana sayfaya (`/`) alınır; input hazır olana
  kadar beklenir.
- Kontrol sonrası sekme sonuç sayfasında bırakılır; kullanıcı isterse
  inceleyebilir. Sonraki kontrol başında ana sayfaya dönülür.
- Kullanıcı sekmeyi kapatırsa bir sonraki kontrolde yeniden oluşturulur.
- Worker sekmesi, kullanıcının kendi synthid.com sekmelerinden ayrıdır;
  eklenti yalnızca kendi oluşturduğu sekmeyi sürer.

### 6.4 Görsel çözümleme ve transfer

Sıra:
1. `srcset` içindeki en büyük genişlik adayı (varsa) veya `currentSrc`.
2. Lazy-load öznitelikleri (`data-src`, `data-original`, `data-lazy-src`).
3. Sayfa içi `fetch` (aynı origin / CORS izinliyse).
4. Canvas kopyası (son çare; yeniden kodlama uyarısı ile).

Kuyrukta görsel baytları tutulmaz. Bekleyen bir istek yalnızca URL, MIME
ipucu, boyut, kaynak tab/frame ve zaman damgası taşır. İndirme, istek
kuyruktan çıktığında başlar; 20 sn'lik indirme zaman aşımı tıklama
anında değil, bu anda başlar. Böylece service worker belleğinde 20 MB'lık
baytlar biriktirilmez ve `storage.session` kotası zorlanmaz.

- Background fetch: `credentials: 'omit'`, `referrer: pageUrl`,
  `referrerPolicy: 'strict-origin-when-cross-origin'`, 20 sn timeout.
- `blob:` URL'leri background fetch edemez; kaynak content script
  `blob`u okuyup base64 gönderir.
- `data:` URL'leri doğrudan çözülür.
- Yanıt `Content-Type` görsel değilse veya sihirli baytlar eşleşmiyorsa
  hata verilir; HTML hata sayfası görsel sanılmaz.
- Desteklenen MIME: jpeg, png, webp, avif, gif, bmp, tiff, heic, heif.
  Uzantı MIME'dan türetilir; dosya adı
  `synthid-check-<timestamp>.<ext>`.
- Boyut sınırı 20 MB (base64 ~27 MB). Aşılırsa kullanıcıya "Görsel çok
  büyük" denir; görsel küçültülmez (filigranı bozabilir).
- Canvas fallback yalnızca görünen çözünürlükte olur; sonuç ayrıntısında
  "yeniden kodlanmış kopya" notu gösterilir.

### 6.5 SynthID sayfası otomasyonu

Kontrollü ve geri alınabilir adımlar:

1. `location.pathname === '/'` değilse ana sayfaya dön; input bekle.
2. Giriş/şart penceresi varsa dur ve background'a `signin_required` /
   `terms_required` bildir; sekmeyi öne çıkar. Otomatik kabul/tıklama yok.
   Aktif kontrol `blocked` olarak biter, bekleyen kuyruk temizlenir;
   giriş/şart tamamlandıktan sonra kullanıcı yeniden tıklar. Otomatik
   devam yoktur.
3. `input[type=file]` bulunana kadar (en fazla 15 sn) bekle.
4. `DataTransfer` ile `File` oluştur, `input.files` ata, `change` ve
   `input` olaylarını gönder.
5. 10 sn içinde URL `/image-detection` olmazsa upload panelinde
   `drop` olayını dene (DragEvent + DataTransfer). Hâlâ olmuyorsa
   "Yükleme başlatılamadı" hatası.
6. Sonuç kartını 90 sn boyunca 500 ms aralıkla izle; her 5 sn'de
   background'a heartbeat gönder.
7. Bilinen işaretlerden ilkini bul; durum, güven ve ham kart metnini
   çıkar. Sonucu bir kez gönder, izlemeyi durdur.
8. Zaman aşımında `timeout` gönder; worker sekmesini kapatma.

- Dosya adı/uzantısı site tarafından kontrol edilir; yanlış uzantı
  "Unsupported file type" snackbar'ına yol açar; bu durum yakalanır.
- `input.files` ataması Angular'ın `(change)` işleyicisini tetikler;
  `isTrusted` kontrolü yapılmaz. Drop fallback, sitenin mevcut
  sürükle-bırak işleyicisini kullanır.
- Metin işaretleri `shared/result-parser.js` içinde tek yerde tutulur;
  DOM seçicileri `content/synthid-selectors.js` içindedir. Site
  dili/İngilizce metin değişirse tek yerden güncellenir.
- Google çerez bildirimi otomatik kabul/reddedilmez. Yükleme input'una
  erişimi engellemiyorsa yok sayılır; engelliyorsa `terms_required`
  benzeri bir engel olarak raporlanır.
- Sonuç metni asla `innerHTML` ile basılmaz; `textContent` kullanılır.

### 6.6 Sonuç ayrıştırma

- `detectStatus(text)` saf fonksiyonu, sırayla şu işaretleri arar:
  giriş, şartlar, kota, boş dosya, düşük çözünürlük, yetersiz ayrıntı,
  düşük kalite, tespit edildi, tespit edilmedi, belirsiz, hata.
- Güven: `/SynthID confidence:\s*(Very High|High|Mid)/i`.
- Partner: sonuç kartındaki "This media was made or edited with …"
  çevresindeki metin; ayrıştırılamazsa boş bırakılır.
- Ham mesaj: sonuç kartının `innerText`'i (en fazla 2000 karakter),
  ayrıntı balonunda gösterilir.
- Aynı anda birden fazla işaret varsa öncelik sırası: giriş/şart >
  kota > hata > sonuç.
- Site ana sayfasının SSS metniyle yanlış eşleşmemek için izleme
  yalnızca dosya gönderildikten ve `/image-detection` yoluna
  geçildikten sonra başlar.

### 6.7 Kuyruk, zaman aşımı ve hata yönetimi

- Tek aktif kontrol; en fazla 3 bekleyen. Doluysa "Sıra dolu" hatası.
- Kontroller arasında en az 1 sn boşluk.
- Görsel indirme: 20 sn; worker hazır: 30 sn; yükleme tetikleme: 10 sn;
  sonuç: 90 sn.
- Kuyrukta yalnızca URL/MIME/boyut, kaynak tab/frame kimliği ve zaman
  damgası tutulur; görsel baytları yalnızca aktif kontrol sırasında
  bellekte bulunur.
- Kuyrukta 90 sn'den uzun bekleyen istek iptal edilir; kullanıcıya
  "Sıra zaman aşımı" denir.
- Kaynak sekme veya frame, istek başlamadan kapanır/gezinirse bekleyen
  istek iptal edilir. Kontrol siteye çoktan iletilmişse tamamlanır ama
  sonucu atılır; yeni bir yükleme başlatılmaz.
- Giriş/şart engeli aktif kontrolü bitirir ve kuyruğu temizler; otomatik
  devam yoktur. Kullanıcı engeli çözdükten sonra yeniden tıklar.
- Otomatik yeniden deneme yok (kota/ToS riski). Kullanıcı "Yeniden
  kontrol et" ile açıkça tetikler.
- Worker content script'ten gelen 5 sn'lik heartbeat 15 sn boyunca
  kesilirse aktif kontrol hata ile kapanır; kuyruk devam eder.
- Service worker yeniden başlarsa aktif ve bekleyen tüm kontroller iptal
  edilir; baytlar kalıcı olmadığı için otomatik devam yoktur.
  `storage.session`'dan yalnızca `workerTabId` ve durum geri yüklenir;
  kullanıcıya "Kontrol kesildi, tekrar deneyin" gösterilir.
- Aynı URL için 10 dakikalık bellek içi önbellek (en fazla 50 kayıt);
  "Yeniden kontrol" önbelleği atlar.
- Sonuç yalnızca kaynak sekmeye/frame'e gönderilir; kaynak kapanmışsa
  sessizce yok sayılır.

### 6.8 Görsel katmanı ve performans

- Tek bir shadow host (`position: fixed; inset: 0; z-index: 2147483647;
  pointer-events: none`) oluşturulur; tüm düğme/rozet/balonlar burada.
- Hover tespiti için belge seviyesinde `pointerover`/`pointerout`
  delege edilir; her `<img>` için ayrı dinleyici yok.
- Görünürlük `IntersectionObserver` ile izlenir; rozet konumları
  scroll/resize sırasında rAF ile güncellenir.
- MutationObserver yalnızca yeni görselleri ve lazy-load değişimlerini
  yakalamak için; her DOM değişiminde tam tarama yapılmaz (debounce).
- Stil, `CSSStyleSheet` + `adoptedStyleSheets` ile verilir; sayfa CSP'si
  inline `<style>`'ı engellese bile çalışır. Desteklenmezse `<style>`
  fallback.
- Sayfa `documentElement`'i değiştirirse host yeniden eklenir.

## 7. Dosya yapısı

```
synthid-ai-check/
  manifest.json
  README.md
  docs/superpowers/specs/2026-12-02-synthid-ai-check-design.md
  src/
    background.js
    shared/
      constants.js
      messages.js
      image-type.js        # MIME/magic byte algılama
      srcset.js            # en büyük aday seçimi
      result-parser.js     # saf sonuç ayrıştırıcı
      strings.tr.js        # Türkçe etiketler/uyarılar
    content/
      page.js
      synthid.js
      synthid-selectors.js
      overlay.css.js       # shadow DOM stilleri (string)
    popup/
      popup.html
      popup.css
      popup.js
  icons/
    icon16.png
    icon48.png
    icon128.png
  tests/
    image-type.test.js
    srcset.test.js
    result-parser.test.js
    manual-checklist.md
    fixtures/
      synthid-result-cases.html
      test-images/          # yerel, ağa çıkmayan örnekler
```

- Derleme adımı yok; klasör "Load unpacked" ile yüklenir.
- Paylaşılan dosyalar UMD benzeri bir desenle hem content script hem
  Node testlerinde kullanılabilir (`globalThis.SynthIDCheck` ve
  `module.exports`).
- Harici kütüphane yok. Testler Node'un yerleşik `node --test` ile.
- Manifest V3, `type: "module"` yalnızca service worker'da değil; klasik
  script + `importScripts` kullanılır (content script uyumu için).

## 8. İzinler ve gizlilik

`manifest.json`:

- `permissions`: `storage`, `tabs`, `scripting`, `contextMenus`
- `host_permissions`: `<all_urls>`, `https://synthid.com/*`
- `content_scripts`:
  - `<all_urls>`: `shared/constants.js`, `shared/image-type.js`,
    `shared/srcset.js`, `shared/result-parser.js`, `content/page.js`
    (`all_frames: true`, `run_at: document_idle`)
  - `https://synthid.com/*`: `shared/constants.js`,
    `content/synthid-selectors.js`, `content/synthid.js`
- `action.default_popup`: `src/popup/popup.html`
- `background.service_worker`: `src/background.js`
- `icons`: 16/48/128 PNG

Gizlilik:
- Görseller yalnızca kullanıcı tıkladığında ve yalnızca synthid.com'a
  gönderilir; başka sunucuya telemetri yok.
- Görsel baytları kalıcı saklanmaz; yalnızca kontrol süresince bellekte.
- `storage.local`: ayarlar, izin verilen site listesi, ilk uyarı durumu.
- `storage.session`: worker sekmesi kimliği, kuyruk, son sonuç özeti.
- Önbellek yalnızca bellekte; URL'ler kalıcı saklanmaz.
- README'de synthid.com gizlilik/şartlar bağlantıları ve veri akışı
  açıklanır.

## 9. Test planı

### Birim testleri (Node)

- `detectImageType`: her desteklenen format + HTML sahte yanıtı.
- `pickLargestSrcset`: width descriptor, density descriptor, göreli URL.
- `parseResult`: tüm durumlar, öncelik sırası, güven regex'i, ham metin
  kırpma, giriş/şart/kota.
- Kuyruk politikası (saf fonksiyon): tek aktif, max 3, tekrar birleştirme.

### Manuel testler

1. Eklentiyi Load unpacked ile yükle; büyük bir görselde hover düğmesi.
2. SynthID oturumu açıkken Gemini ile üretilmiş bir görseli kontrol et;
   "SynthID: var" ve güven düzeyi.
3. Normal bir fotoğrafta "SynthID izi yok" ve uyarı metni.
4. Küçük ikonlarda (<96 px) düğme çıkmadığını doğrula.
5. Cross-origin görsel (ör. Wikipedia) ve `data:` görsel.
6. Lazy-load / sonsuz kaydırma / SPA gezinmesi.
7. iframe içindeki görsel.
8. Oturumu kapat: "Giriş gerekli", worker sekmesi öne gelir.
9. Şartlar penceresi: otomatik kabul edilmediğini doğrula.
10. Kota: hata metni ve sıfırlanma süresi.
11. Worker sekmesini kapat; sonraki kontrol yeniden oluşturur.
12. Service worker'ı durdur (`chrome://serviceworker-internals`); bekleyen
    kontrollerin iptal edildiğini, `workerTabId`'nin korunduğunu ve
    kullanıcıya "tekrar deneyin" denildiğini doğrula.
13. 20 MB üstü görsel: "Görsel çok büyük".
14. Canvas fallback: yeniden kodlama uyarısı.
15. Aynı görseli tekrar kontrol: önbellek; "Yeniden kontrol" zorlar.
16. Sağ tık bağlam menüsüyle kontrol; sonucun rozet/bildirim olarak
    görünmesi.
17. Klavye-only: menü tuşuyla bağlam menüsü, sonuç duyurusu, Esc.

### Canlı test bütçesi

synthid.com kullanıcı başına kota uygular. Testler için **ayrı hesap
açılmayacak** (site şartlarındaki çoklu hesap/kota kaçınma yasağı
nedeniyle). Mevcut hesapla en fazla **4 canlı yükleme** yapılır:

1. SynthID filigranlı bir görsel (Gemini/Imagen çıktısı) — `detected`.
2. Normal bir fotoğraf — `not_detected`.
3. Düşük çözünürlüklü/thumbnail bir görsel — `low_resolution` veya
   `not_enough_detail`.
4. Bir hata/kenar durumu (gerekirse).

Kalan manuel senaryolar (iframe, SPA, worker yeniden başlatma, kota
metni, giriş/şart penceresi, 20 MB sınırı, canvas fallback) yerel bir
synthid.com DOM fixture'ı veya ağ isteği mock'u ile doğrulanır. Canlı
testlerde her yükleme arasında en az 10 sn beklenir; kota mesajı
görülürse test durur.

### Kabul kriterleri

- Tek tıkla, mevcut oturumla sonuç alınabiliyor.
- Sonuç görselin üzerinde ve ayrıntıda doğru gösteriliyor.
- "İz yok" sonucu asla "AI değil" diye sunulmuyor.
- Oturum/şart yokken otomatik kabul/giriş yapılmıyor.
- Aynı anda birden fazla istek gitmiyor; kuyruk en fazla 3.
- Sayfa düzeni ve görsel tıklamaları bozulmuyor.
- SynthID dışındaki sitelerde ağ isteği yalnızca görsel indirme için ve
  yalnızca tıklama sonrası oluyor.

## 10. Yapımcıya bırakılanlar

- Canlı synthid.com sonuç sayfasının kesin DOM yapısı ve metin
  işaretleri; ilk uygulama sırasında gerçek oturumla doğrulanacak.
- İkon tasarımı (16/48/128 PNG) ve README ekran görüntüleri.
- Popup'ın görsel yerleşimi ve küçük animasyonlar.
- Tarayıcı sürümü hedefi (MV3 için Chrome 110+ önerilir).
- Test görsellerinin nereden temin edileceği (Gemini/Imagen çıktısı +
  normal fotoğraf).

## 11. Bilinen sınırlamalar ve gelecek

- v1 yalnızca `<img>`; CSS arka plan görselleri, canvas ve video poster
  kapsam dışı.
- SynthID yalnızca ortak filigranlarını bulur; genel AI tespiti değildir.
- Thumbnail/ yeniden sıkıştırılmış görsellerde yanlış negatif olabilir.
- Worker sekmesi görünür; tamamen görünmez bir arka plan işçisi için
  B yaklaşımı gerekir.
- Site arayüzü değişirse `synthid-selectors.js` güncellenmelidir.
- Toplu kontrol yok; bilinçli olarak eklenmeyecek.
- Gelecek: kullanıcı isteğiyle B (direct API) araştırması; CSS arka plan
  görselleri; sonuç geçmişi (kalıcı değil); İngilizce arayüz.

## 12. Karar kaydı

| Karar | Seçim | Gerekçe |
|---|---|---|
| Site | synthid.com | Kullanıcı istedi; SynthID filigranı için tek portal |
| Yaklaşım | A (worker sekmesi + UI) | Oturumdan bağımsız, daha az kırılgan, B'den az agresif |
| Tetikleme | Yalnızca kullanıcı tıklaması | ToS riskini ve kotayı sınırlar |
| Eşzamanlılık | 1 aktif, max 3 kuyruk | Site kotası ve otomasyon riski |
| Düğme | Hover varsayılan, min 96 px | Sayfa kalabalığını önler |
| Sonuç dili | Türkçe | Kullanıcı dili |
| "İz yok" anlamı | Kesin AI değil uyarısı | Yanıltıcı olmamak |
| Görsel kaynağı | Orijinal URL öncelikli | Filigran tespiti için kalite |
| Gizlilik | Görsel/URL kalıcı saklanmaz | Gereksiz veri tutmamak |
| ToS uyarısı | README + popup | Bilinçli kullanım |
| Worker çökmesi | Bekleyenleri iptal et, otomatik devam yok | Baytlar kalıcı değil; geç yükleme yapmamak |
| Giriş/şart engeli | Kuyruğu temizle, yeniden tıklat | Kullanıcı onayı olmadan devam etmemek |
| Klavye yolu | Görsel bağlam menüsü + "her zaman göster" | Hover-only erişilebilir değil |
| Çerez bildirimi | Otomatik kapatma yok | Kullanıcı adına seçim yapmamak |
| Canlı test | En fazla 4 yükleme, ayrı hesap yok | Kota ve çoklu hesap yasağı |
