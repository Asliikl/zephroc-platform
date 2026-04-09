# Zephroc

**App Store ekran görüntülerinizi ve mağaza metinlerinizi tek panelden yönetin.**  
Zephroc; Google Gemini ile çok dilli ekran görüntüsü üretimi, görsel boyutlandırma ve App Store Connect ile entegre ASO (App Store Optimization) metin akışını bir araya getiren, tarayıcıda çalışan bir araçtır.

---

## Neden Zephroc?

| İhtiyaç | Zephroc’ta |
|--------|----------------|
| Onlarca dil için mağaza görselleri hazırlamak | Gemini görüntü modelleri ile toplu veya tekli üretim, dil seçimi ve maliyet tahmini |
| Farklı cihaz boyutlarına göre kırpmak / ölçeklemek | Ayrı **Ekran Boyutlandırıcı** modülü |
| Alt başlık, anahtar kelime, tanıtım ve açıklama metinlerini çoğaltmak | **ASO** modülü: çeviri veya sıfırdan üretim, Excel/JSON dışa aktarım, isteğe bağlı App Store’a gönderim |

Arayüz **Türkçe** ve **İngilizce** desteklidir; açık/koyu tema ile kullanılabilir.

---

## Özellikler

### 1. Ekran görüntüsü yerelleştirme (Generator)

- PNG/JPG yükleyin (en fazla 10 görsel); sırayı sürükleyerek değiştirin.
- Hedef dilleri seçin (arama ve sayfalama ile).
- **Üretim modu:**
  - **Toplu (Batch):** Tüm görseller tek istekte — genelde daha ekonomik.
  - **Tekli (Single):** Görsel başına ayrı istek — daha ayrıntılı kontrol.
- **Sıralı işleme:** Çok dil seçildiğinde dilleri tek tek işleyerek daha kararlı sonuç.
- Tahmini ve harcanan maliyet takibi (resim başı maliyet ayarlanabilir).
- Hata durumunda dil veya tek görsel için yeniden deneme.

### 2. Ekran boyutlandırıcı (Resizer)

- Mağaza gereksinimlerine uygun görsel hazırlığı için ayrı bir akış.

### 3. ASO metin üretici

- **Çeviri:** Kaynak dildeki alanları (alt başlık, anahtar kelimeler, tanıtım metni, açıklama) hedef dillere taşıyın.
- **Üretim:** Uygulama tanımından metin üretin.
- Çıktıları inceleyin; **Excel** veya panoya kopyalama gibi seçenekler.
- **App Store Connect API** bilgileri tanımlıysa yerelleştirmeleri API üzerinden güncelleyebilirsiniz (geliştirme sunucusunda proxy kullanılır — aşağıdaki notlara bakın).

---

## Teknoloji yığını

| Bileşen | Açıklama |
|---------|----------|
| [React](https://react.dev/) 19 | Arayüz |
| [Vite](https://vite.dev/) 8 | Derleme ve geliştirme sunucusu |
| [@google/generative-ai](https://www.npmjs.com/package/@google/generative-ai) | Gemini entegrasyonu |
| [jose](https://github.com/panva/jose) | App Store Connect JWT (ES256) |
| [JSZip](https://stuk.github.io/jszip/) / [SheetJS (xlsx)](https://sheetjs.com/) | Arşiv ve tablo dışa aktarım |

---

## Kurulum

Gereksinimler: **Node.js** (LTS önerilir) ve **npm**.

```bash
git clone <depo-adresi> zephroc
cd zephroc
npm install
```

### Geliştirme sunucusu

```bash
npm run dev
```

Tarayıcıda Vite’ın verdiği adresi açın (genelde `http://localhost:5173`).

**Geliştirme modu notu:** API anahtarı boşken bile bazı akışlar **sahte (mock)** çıktı ile önizlenebilir; gerçek Gemini çıktısı için ayarlardan **Gemini API anahtarı** girin.

### Üretim derlemesi

```bash
npm run build
npm run preview
```

`dist/` klasörü statik hosting için hazırdır.

---

## Yapılandırma

Ayarlar menüsünden aşağıdakiler `localStorage` üzerinde saklanır (tarayıcıya özel).

### Gemini (zorunlu: gerçek üretim için)

1. [Google AI Studio](https://aistudio.google.com/apikey) veya Google Cloud üzerinden API anahtarı oluşturun.
2. **Ayarlar → Gemini API Key** alanına yapıştırın.
3. İsterseniz **görüntü modeli**, **metin modeli (ASO)**, **çeviri / ASO promptları** ve **resim başı maliyet** değerlerini güncelleyin.

### App Store Connect API (isteğe bağlı — ASO’da mağazaya gönderim)

Apple Developer hesabında **Keys** altında App Store Connect API anahtarı oluşturun ve şunları girin:

- **Issuer ID**
- **Key ID**
- **Private key (.p8)** içeriği

Bu bilgiler yalnızca sizin tarayıcı oturumunuzda saklanır; sunucuya gönderilmez (istekler doğrudan sizin tarayıcınızdan, geliştirmede Vite proxy’si üzerinden gider).

---

## Geliştirme sunucusunda App Store Connect proxy’si

`vite.config.js` içinde `/api/appstore` yolu `https://api.appstoreconnect.apple.com` adresine yönlendirilir. Böylece yerel geliştirmede CORS sorunu azaltılır.

**Üretim ortamında** statik dosya barındırıyorsanız, aynı proxy’yi sağlayan bir reverse proxy (ör. Nginx, Cloudflare Workers) veya küçük bir backend gerekir; aksi halde tarayıcıdan doğrudan Apple API’sine istek CORS nedeniyle engellenebilir.

---

## Uygulama rotaları

| Yol | Sayfa |
|-----|--------|
| `/` | Ana sayfa — araç seçimi |
| `/generator` | Ekran görüntüsü yerelleştirme sihirbazı |
| `/resizer` | Ekran boyutlandırıcı |
| `/aso` | ASO metin üretici |

---

## Komutlar

| Komut | Açıklama |
|-------|----------|
| `npm run dev` | Geliştirme sunucusu |
| `npm run build` | Üretim derlemesi |
| `npm run preview` | Derlemeyi yerel önizleme |
| `npm run lint` | ESLint |

---

## Mimari özeti

```mermaid
flowchart LR
  subgraph ui [Arayüz]
    G[Generator]
    R[Resizer]
    A[ASO]
  end
  subgraph ai [Yapay zeka]
    Gemini[Gemini API]
  end
  subgraph apple [Apple]
    ASC[App Store Connect API]
  end
  G --> Gemini
  A --> Gemini
  A -.->|JWT + istek| ASC
```

---

## Gizlilik ve güvenlik

- API anahtarları ve `.p8` içeriği **yalnızca tarayıcıda** (localStorage) tutulur; bu repoda bir backend yoksa bu veriler proje sunucusuna gitmez.
- Depoyu veya cihazı paylaşıyorsanız anahtarları düzenli olarak **yenileyin** ve ekran paylaşımında ayarlar penceresini açık bırakmayın.

---

## Sorun giderme

| Sorun | Olası çözüm |
|-------|-------------|
| “API key” uyarısı / üretim başlamıyor | Ayarlardan Gemini anahtarını girin; üretim build’inde boş anahtarla mock kullanılmaz. |
| Model listesi gelmiyor | Anahtarı kaydedip **Modelleri Yenile** deyin; anahtarın Generative Language API erişimi olduğundan emin olun. |
| ASO’da App Store’a bağlanamıyorum | Yerelde `npm run dev` ile deneyin; production’da proxy veya backend gerekebilir. |
| Apple tarafında yetki hatası | Key’in App Store Connect’te doğru role sahip olduğunu ve `.p8` içeriğinin eksiksiz olduğunu kontrol edin. |

---

**Zephroc** ile App Store hazırlığınızı hızlandırın: görselleri çoğaltın, metinleri düzenleyin, mağaza sürecinizi tek yerden yönetin.
