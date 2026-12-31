# Kâmile Link

**[Türkçe](#türkçe)** · **[English](#english)** · **[العربية](#العربية)**

## Türkçe

Kâmile (**المكتبة الكاملة**) kütüphanesini Claude'a bağlayan Claude Desktop eklentisi. Claude, bilgisayarınızdaki yaklaşık 10.300 kitapta arar, sayfa okur ve künye verir.

> Kütüphanenin kendisi bu depoda **yoktur**. Eklenti yalnızca bilgisayarınızda zaten kurulu olan kopyayla çalışır. Bu proje المكتبة الكاملة'nın veya Anthropic'in resmî bir ürünü değildir.

### Kurulum

**Windows için kolay kurulum:** [Kurulum aracının son GitHub Actions çıktısını](https://github.com/ali-el-hanefi/kamile-link/actions/workflows/build-installers.yml) açın. En son başarılı `Build desktop installer` çalışmasının `KamileLinkSetup-windows-x64` adlı artifact'ini indirin, ZIP'i çıkarın ve `KamileLinkSetup.exe` dosyasını çalıştırın. Claude Desktop açıldığında kendi **Yükle / Install** onayını tamamlayın. Bu yardımcı Windows'ta kullanıcı tarafından denenmiştir.

**Mac:** Şimdilik aşağıdaki MCPB dosyasını Claude Desktop üzerinden kurun. Deneysel yardımcı henüz gerçek macOS cihazında doğrulanmadı.

1. Bilgisayarınıza uygun dosyayı indirin: **[Windows](https://github.com/ali-el-hanefi/kamile-link/raw/main/kamile.mcpb)** · **[Mac](https://github.com/ali-el-hanefi/kamile-link/raw/main/kamile-mac.mcpb)**
2. Dosyaya çift tıklayın, açılan pencerede **Yükle**'ye basın. Mac'te bir de kütüphane klasörünü seçmeniz istenir. Başka program gerekmez.
3. Claude'a "Kâmile dizin durumunu göster" yazın.
4. "Kâmile'de Hanefi kitaplarını dizine ekle" veya "tamamını dizine ekle" deyin. Dizin arka planda kurulur, Claude kapanırsa sonraki açılışta sürer.

Gereken: Windows veya Mac ve Claude Desktop'un güncel sürümü. Windows'ta kütüphane klasörü sürücülerin kökünde aranır, bulunamazsa eklentinin ayarlarından seçilir. Mac'te kütüphane programının çalışması gerekmez, içinde `Books` ve `Files` bulunan klasörün Mac'e kopyalanmış olması yeterlidir. Örnek ölçü: 3.120 kitaplık Hanefi ve usul bölümü 8 dakikadan kısa sürdü, 1,8 GB yer tuttu.

### Neler yapar?
| Araç | İş |
|---|---|
| `kamile_find`, `kamile_list_books`, `kamile_list_categories`, `kamile_get_book` | Kitap, müellif ve kategori bulma |
| `kamile_search` | Kelime, ibare ve yakın kelime araması. Kategori, müellif, kitap ve vefat yılıyla sınırlama |
| `kamile_search_titles`, `kamile_get_toc` | Bölüm başlıklarında arama, fihrist |
| `kamile_read` | Sayfa numarasıyla veya bölüm hâlinde okuma |
| `kamile_get_citation` | Künye |
| `kamile_index` | Arama dizinini kurma ve durumunu görme |

- Arama hareke, hemze, ة/ه ve ى/ي farklarına takılmaz. Okurken metin aslı gibi gösterilir.
- Metin ile şerh veya dipnot ayrı aranabilir. Kütüphanenin kısaltma harfleri (`Q` = `[البناية]` gibi) açık yazılır.
- Aynı metnin tekrar kayıtları sonuçlarda bir kez görünür.

### Bilinmesi gerekenler
- **Kütüphaneye asla yazılmaz.** Dizin, kullanıcı klasörünüzdeki `KamileDizini` klasöründedir. Eklenti internete bağlanmaz. Okunan sayfalar cevap için Claude'a gider.
- Şamile eklentisiyle birlikte kullanılabilir. İsteğinizde "Kâmile'de ara" veya "Şamile'de ara" demeniz iyi olur. Kitap numaraları ortak değildir, aynı eserin ikisinde de çıkması iki ayrı delil sayılmaz.
- Vefat yılları katalogdan otomatik çıkarılır, hatalı olabilir.
- Bazı kitapların kütüphanede fihristi yoktur.
- Sonuç çıkmaması yalnız dizindeki kitaplar için bir bilgidir. Alıntıları kullanmadan önce matbu nüshadan denetleyin.
- Kütüphaneye yeni kitap eklenirse "dizine ekle" isteğini tekrarlayın, yalnız yeni ve değişen kitaplar işlenir.

## English

A Claude Desktop extension that connects Claude to your own copy of **al-Maktaba al-Kamila** (المكتبة الكاملة), an offline library of about 10,300 Arabic books that is especially rich in Hanafi works. Claude can search it, read its pages and give you references.

> The library itself is **not** in this repository. The extension only works with a copy already on your computer. This is not an official product of al-Maktaba al-Kamila or of Anthropic.

### Installation
1. Download the file for your computer: **[Windows](https://github.com/ali-el-hanefi/kamile-link/raw/main/kamile.mcpb)** · **[Mac](https://github.com/ali-el-hanefi/kamile-link/raw/main/kamile-mac.mcpb)**
2. Double-click it and press **Install**. On a Mac you are also asked to choose the library folder. No other software is needed.
3. Ask Claude: "Show the Kamile index status."
4. Then ask: "Add the Hanafi books to the Kamile index", or "Add the whole library". Indexing runs in the background and resumes if Claude is closed.

You need Windows or a Mac, and an up-to-date Claude Desktop. On Windows the library folder is looked for on your drives; if it is not found, choose it in the extension's settings. On a Mac the library's own program does not have to run: a copy of the folder that contains `Books` and `Files` is enough. As a guide, indexing the 3,120 Hanafi and usul records took under 8 minutes and 1.8 GB on one PC.

### What it does
- Finds books, authors and categories.
- Searches for words, exact phrases or nearby words, limited by category, author, book or the author's death year.
- Searches chapter titles and shows tables of contents.
- Reads by printed page number or by chapter, and gives references.
- Ignores differences in vowel marks, hamza, ة/ه and ى/ي when searching, but shows the text as it stands in the library.
- Searches the main text separately from the commentary or footnotes below the line, and spells out the library's one-letter marks (such as `Q` for `[البناية]`).

### Good to know
- **It never writes to the library.** The index is kept in `KamileDizini` in your user folder. The extension itself makes no internet connections; the pages Claude reads are sent to Claude so that it can answer.
- The extension's own messages are in Turkish. Claude still answers in your language.
- It can be used alongside a Shamela extension. Tell Claude which library to search. Book ids are not shared, and the same work found in both is one witness, not two.
- Death years are extracted automatically from the catalogue and can be wrong.
- Some books have no table of contents in the library.
- An empty result only tells you about the books you have indexed. Check quotations against a printed edition before using them.

## العربية

<div dir="rtl">

إضافة لبرنامج Claude Desktop تصل كلود بنسختك من **المكتبة الكاملة**، وفيها نحو 10300 كتاب، وهي غنية بكتب الحنفية خاصة. يبحث كلود في كتبها، ويقرأ صفحاتها، ويوثّق النقل منها.

> المكتبة نفسها **ليست** في هذا المستودع، ولا تعمل الإضافة إلا مع نسخة موجودة على جهازك. وليس هذا المشروع إصدارا رسميا من المكتبة الكاملة ولا من شركة Anthropic.

### التثبيت

1. نزّل الملف المناسب لجهازك: **[ويندوز](https://github.com/ali-el-hanefi/kamile-link/raw/main/kamile.mcpb)** · **[ماك](https://github.com/ali-el-hanefi/kamile-link/raw/main/kamile-mac.mcpb)**
2. انقر عليه نقرا مزدوجا ثم اضغط زر التثبيت (**Install**). وفي ماك يُطلب منك أيضا اختيار مجلد المكتبة. ولا حاجة إلى برنامج آخر.
3. اكتب لكلود: «اعرض حالة فهرس الكاملة».
4. ثم اكتب: «أضف كتب الحنفية إلى فهرس الكاملة» أو «أضف المكتبة كلها». تجري الفهرسة في الخلفية، وتُستأنف من حيث توقفت إن أُغلق البرنامج.

يلزمك جهاز ويندوز أو ماك ونسخة حديثة من Claude Desktop. وتبحث الإضافة في ويندوز عن مجلد المكتبة في أقراص الجهاز، فإن لم تجده فاختره من إعدادات الإضافة. أما في ماك فلا يلزم تشغيل برنامج المكتبة نفسه، ويكفي نسخ المجلد الذي فيه `Books` و`Files` إلى الجهاز. وللتقدير: استغرقت فهرسة 3120 سجلا من كتب الحنفية والأصول أقل من 8 دقائق على أحد الأجهزة، وشغلت 1.8 غيغابايت.

### ماذا تفعل؟

- تعيين الكتب والمؤلفين والتصنيفات.
- البحث عن الكلمات أو العبارة بنصها أو الكلمات المتقاربة، مع حصر البحث في تصنيف أو مؤلف أو كتاب أو مدة وفاة.
- البحث في عناوين الأبواب وعرض فهارس الكتب.
- القراءة برقم الصفحة المطبوع أو بالباب كاملا، مع التوثيق.
- لا يتأثر البحث بالتشكيل ولا بالهمزات ولا بالفرق بين ة وه، وبين ى وي، ويُعرض النص كما هو في المكتبة.
- يمكن البحث في المتن وحده أو فيما تحت الخط من شرح أو حاشية، وتُكتب رموز المكتبة صريحة، مثل `Q` في «البناية» تُكتب `[البناية]`.

### تنبيهات

- **لا تكتب الإضافة في مجلد المكتبة أبدا.** ويُحفظ الفهرس في مجلد `KamileDizini` داخل مجلد المستخدم. والإضافة نفسها لا تتصل بالإنترنت، أما الصفحات التي يقرؤها كلود فتُرسل إليه ليجيب عن سؤالك.
- رسائل الإضافة نفسها بالتركية، ويجيبك كلود بلغتك.
- يمكن استعمالها مع إضافة المكتبة الشاملة، والأفضل أن تسمّي لكلود المكتبة التي تريد البحث فيها. وأرقام الكتب غير مشتركة بينهما، ووجود الكتاب الواحد في المكتبتين مصدر واحد لا مصدران.
- سنوات الوفاة مستخرجة آليا من بيانات المكتبة، وقد يقع فيها خطأ.
- بعض الكتب لا فهرس له في المكتبة.
- خلوّ النتيجة يخص الكتب المفهرسة عندك وحدها. وراجع النقول على المطبوع قبل الاعتماد عليها.

</div>

## Geliştirme / Development / التطوير
Node.js 22.16+
```
npm install
npm test        # no library files needed
npm run pack    # builds kamile.mcpb and kamile-mac.mcpb
```
`src/jet3.js` reads the Access 97 files, `src/library.js` knows the library's layout, `src/store.js` keeps the index, `src/search.js` searches.

## Lisans / License / الرخصة
[MIT](LICENSE). Third-party libraries in the package: [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
