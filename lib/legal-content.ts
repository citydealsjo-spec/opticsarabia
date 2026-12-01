/**
 * Legal documents (bilingual ar/en), rendered by app/legal/[slug]/page.tsx.
 *
 * The numeric policies match the code:
 *  - 14-day return window  → DEFAULT_RETURN_WINDOW_DAYS in lib/returns.ts
 *  - COD requires verified phone → lib/otp.ts
 * Placeholders in [brackets] must be filled by the operating company.
 */

export type LegalSection = {
  id: string
  titleAr: string
  titleEn: string
  bodyAr: string[]
  bodyEn: string[]
}

export type LegalDoc = {
  slug: string
  titleAr: string
  titleEn: string
  updatedAr: string
  updatedEn: string
  sections: LegalSection[]
}

export const LEGAL_DOCS: LegalDoc[] = [
  // ------------------------------------------------------------- TERMS ----
  {
    slug: "terms",
    titleAr: "الشروط والأحكام",
    titleEn: "Terms of Service",
    updatedAr: "آخر تحديث: نوفمبر 2026",
    updatedEn: "Last updated: November 2026",
    sections: [
      {
        id: "intro",
        titleAr: "1. عن المنصة وطبيعتها",
        titleEn: "1. About the platform",
        bodyAr: [
          "نظّارات جو (NazaratJO) منصة إلكترونية تعمل كوسيط تجاري تجمع بين محلات النظارات وتجار الجملة والعملاء في المملكة الأردنية الهاشمية. المنصة تتيح للمحلات عرض منتجاتها واستقبال الطلبات، وتتيح للعملاء التصفّح والشراء من هذه المحلات.",
          "المنصة ليست بائعًا للمنتجات المذكورة إلا في حالة المنتجات التي يشغّلها فريق المنصة مباشرة ويظهر ذلك بوضوح في صفحة المنتج. في جميع الحالات الأخرى، عقد البيع يتم بين العميل والمحل (البائع) الذي يظهر في صفحة المنتج وفاتورة الطلب.",
        ],
        bodyEn: [
          "NazaratJO is an online marketplace that connects optics shops, wholesalers, and customers in the Hashemite Kingdom of Jordan. The platform enables shops to list their products and receive orders, and enables customers to browse and purchase from those shops.",
          "The platform is not the seller of listed products except for products operated directly by the NazaratJO team and clearly marked as such on the product page. In all other cases, the sales contract is between the customer and the shop (seller) shown on the product page and the order receipt.",
        ],
      },
      {
        id: "accounts",
        titleAr: "2. الحسابات والأهلية",
        titleEn: "2. Accounts & eligibility",
        bodyAr: [
          "يجب أن يكون عمر المستخدم 18 عامًا فأكثر لإنشاء حساب أو إجراء عملية شراء. أنت مسؤول عن دقة بياناتك (الاسم ورقم الهاتف والعنوان) وصحة استخدام حسابك وكلمة المرور.",
          "لا يجوز إنشاء أكثر من حساب واحد لكل شخص دون إذن مسبق من المنصة، ولا يجوز استخدام الحساب لأي غرض غير قانوني أو مخالف لهذه الشروط.",
        ],
        bodyEn: [
          "You must be at least 18 years old to create an account or make a purchase. You are responsible for the accuracy of your details (name, phone number, address) and for keeping your account and password secure.",
          "You may not create more than one account per person without prior permission, and you may not use the account for any unlawful purpose or in violation of these terms.",
        ],
      },
      {
        id: "vendors",
        titleAr: "3. التزامات المحلات والبائعين",
        titleEn: "3. Vendor obligations",
        bodyAr: [
          "المحل المسجّل في المنصة يعلن ويضمن أن لديه ترخيصًا ساريًا المفعول لمزاولة نشاطه التجاري في الأردن، وأن المنتجات المعروضة أصلية ومطابقة للوصف ومتوفرة بالكمية المعلنة.",
          "يتعهد البائع بتجهيز الطلبات في مدة معقولة، وتحديث حالة الطلب في لوحة التحكم، ومعاملة بيانات العميل بسرّية وعدم استخدامها إلا لتنفيذ الطلب.",
          "تحتفظ المنصة بحق تعليق أو إزالة أي محل أو منتج مخالف، دون إشعار مسبق عند وجود خطر على العملاء أو على المنصة.",
        ],
        bodyEn: [
          "By registering on the platform, a shop declares and warrants that it holds a valid business license in Jordan, and that listed products are genuine, match their description, and are available in the advertised quantity.",
          "Vendors commit to preparing orders within a reasonable time, updating the order status in the dashboard, and treating customer data as confidential — using it only to fulfil the order.",
          "The platform may suspend or remove any non-compliant shop or product, without prior notice when there is a risk to customers or the platform.",
        ],
      },
      {
        id: "orders",
        titleAr: "4. الطلبات والأسعار والدفع",
        titleEn: "4. Orders, pricing & payment",
        bodyAr: [
          "جميع الأسعار بالدينار الأردني (JOD) وتشمل الضرائب حيث تنطبق. يتم التحقق من سعر الطلب ومخزونه على الخادم قبل تأكيد الطلب، وللمنصة رفض أي طلب في حالة نفاد الكمية أو اشتباه بحدوث خطأ في السعر.",
          "طرق الدفع المتاحة: الدفع عند الاستلام (COD) ويتطلب التحقق من رقم هاتفك عبر رمز يُرسل برسالة نصية، أو الدفع بالبطاقة عبر مزوّد خدمة الدفع المرخّص (تتم معالجة بيانات البطاقة بالكامل لدى مزوّد الدفع ولا تصل إلى المنصة).",
          "يستحق البائع ثمن المنتجات، وتستحق المنصة عمولة على البائع مقابل خدمات الوساطة وفق الاتفاقية المبرمة معه.",
        ],
        bodyEn: [
          "All prices are in Jordanian Dinar (JOD) and include applicable taxes. Prices and stock are re-validated on the server before an order is confirmed, and the platform may reject any order when stock runs out or a pricing error is suspected.",
          "Available payment methods: cash on delivery (COD), which requires verifying your phone number with a code sent by SMS; or card payment through the licensed payment service provider (card data is processed entirely by the provider and never reaches the platform).",
          "Product proceeds belong to the seller; the platform earns a commission from the seller for its intermediation services under their agreement.",
        ],
      },
      {
        id: "prohibited",
        titleAr: "5. المحظورات",
        titleEn: "5. Prohibited conduct & items",
        bodyAr: [
          "يُحظر عرض أو طلب: المنتجات المقلّدة، الأدوية أو المستحضرات الطبية التي تتطلب وصفة طبية دون ترخيص، المنتجات المستعملة (إلا إذا أعلن البائع عنها بوضوح وبموافقة المنصة)، وأي منتج يخالف القوانين الأردنية النافذة.",
          "يُحظر إساءة استخدام المنصة: استخراج البيانات آليًا، إرسال رسائل تجارية غير مرغوبة، أو التلاعب بالتقييمات والطلبات.",
        ],
        bodyEn: [
          "It is prohibited to list or order: counterfeit products, prescription medicines or medical devices without a license, used products (unless clearly disclosed and approved by the platform), and any product that violates the laws of Jordan.",
          "Abusing the platform is prohibited: automated data scraping, unsolicited commercial messages, or manipulating ratings and orders.",
        ],
      },
      {
        id: "ip",
        titleAr: "6. الملكية الفكرية",
        titleEn: "6. Intellectual property",
        bodyAr: [
          "الاسم التجاري والشعار وتصميم المنصة ملك للمنصة. المحتوى الذي يرفعه البائعون (صور، أوصاف) مسؤولية البائع، ويضمن البائع امتلاكه حقوق استخدامه.",
          "الماركات التجارية المذكورة ملك لأصحابها، وذكرها لغرض وصف المنتجات المباعة من موزعين معتمدين.",
        ],
        bodyEn: [
          "The platform's trade name, logo, and design belong to the platform. Content uploaded by vendors (images, descriptions) is the vendor's responsibility, and vendors warrant they hold the rights to use it.",
          "Trademarks mentioned belong to their respective owners and are used to describe products sold by authorized distributors.",
        ],
      },
      {
        id: "liability",
        titleAr: "7. حدود المسؤولية",
        titleEn: "7. Limitation of liability",
        bodyAr: [
          "تقوم المنصة بواجب عناية معقولة في تشغيل الخدمة، لكنها لا تضمن الاستمرارية غير المنقطعة للخدمة ولا تتحمل مسؤولية الأعطال الخارجة عن إرادتها.",
          "في حدود القانون، تكون مسؤولية المنصة تجاه العميل محدودة بقيمة الطلب المعني، وتقتصر مسؤولية جودة المنتجات وضمانها وتركيبها على البائع.",
        ],
        bodyEn: [
          "The platform exercises reasonable care in operating the service but does not guarantee uninterrupted availability and is not liable for failures beyond its control.",
          "To the extent permitted by law, the platform's liability to a customer is limited to the value of the relevant order; product quality, warranty, and fitting remain the seller's responsibility.",
        ],
      },
      {
        id: "changes",
        titleAr: "8. تعديل الشروط والقانون الواجب التطبيق",
        titleEn: "8. Changes & governing law",
        bodyAr: [
          "يجوز للمنصة تحديث هذه الشروط، ويُعمل بالنسخة المحدثة من تاريخ نشرها في هذه الصفحة مع إشعار المستخدمين المسجّلين بالتغييرات الجوهرية.",
          "تخضع هذه الشروط وتُفسَّر وفق قوانين المملكة الأردنية الهاشمية، وتختص محاكم عمّان بأي ناشئ عنها بعد استنفاد قنوات التظلم الموضحة في قسم التواصل.",
        ],
        bodyEn: [
          "The platform may update these terms; the updated version applies from its publication date on this page, and registered users are notified of material changes.",
          "These terms are governed by and construed under the laws of the Hashemite Kingdom of Jordan, and the courts of Amman have jurisdiction over any dispute arising from them, after the contact channels in the contact section have been exhausted.",
        ],
      },
      {
        id: "contact",
        titleAr: "9. التواصل",
        titleEn: "9. Contact",
        bodyAr: [
          "لأي استفسار حول هذه الشروط: البريد الإلكتروني [support@nazaratjo.com] أو من خلال صفحة التواصل في الموقع.",
        ],
        bodyEn: [
          "For any question about these terms: email [support@nazaratjo.com] or use the contact page on the website.",
        ],
      },
    ],
  },

  // ----------------------------------------------------------- PRIVACY ----
  {
    slug: "privacy",
    titleAr: "سياسة الخصوصية",
    titleEn: "Privacy Policy",
    updatedAr: "آخر تحديث: نوفمبر 2026",
    updatedEn: "Last updated: November 2026",
    sections: [
      {
        id: "collect",
        titleAr: "1. البيانات التي نجمعها",
        titleEn: "1. Data we collect",
        bodyAr: [
          "بيانات الحساب: الاسم، البريد الإلكتروني، رقم الهاتف، والعنوان الذي تدخله لتسهيل الطلبات.",
          "بيانات الطلبات: المنتجات، المبالغ، حالة الطلب، وسجل الطلبات. بيانات التحقق من الهاتف (رمز مُشفّر فقط — لا نحفظ الرمز نفسه).",
          "بيانات الاستخدام الأساسية: عنوان IP لأغراض الحماية من الاستخدام المسيء وتحديد معدل الطلبات.",
        ],
        bodyEn: [
          "Account data: name, email, phone number, and the delivery address you enter to speed up checkout.",
          "Order data: products, amounts, order status, and order history. Phone-verification data (a hashed code only — we never store the code itself).",
          "Basic usage data: IP address for abuse prevention and request rate limiting.",
        ],
      },
      {
        id: "use",
        titleAr: "2. كيف نستخدم البيانات",
        titleEn: "2. How we use your data",
        bodyAr: [
          "لتنفيذ الطلبات وإشعارك بحالتها، ولإرسال رسائل الخدمة (تأكيد الطلب، تحديثات الاسترداد).",
          "لتشغيل الخدمة وتحسينها ومنع الاستخدام المسيء. لا نبيع بياناتك لأي طرف ثالث.",
        ],
        bodyEn: [
          "To fulfil orders, notify you of their status, and send service messages (order confirmation, refund updates).",
          "To operate and improve the service and prevent abuse. We never sell your data to third parties.",
        ],
      },
      {
        id: "sharing",
        titleAr: "3. المشاركة مع الغير",
        titleEn: "3. Sharing with others",
        bodyAr: [
          "يستلم البائع المعني بيانات الضرورية لتنفيذ طلبك (الاسم، الهاتف، العنوان، محتويات الطلب).",
          "مزوّد خدمة الدفع (لطلبات البطاقة) يتلقى المبلغ ومرجع الطلب وبيانات التواصل اللازمة لإتمام الدفع. مزوّدو البريد الإلكتروني والرسائل القصيرة يستخدمون لإرسال إشعارات الخدمة.",
          "قد نفصح عن البيانات عند الإلزام القانوني أو بأمر قضائي وفق القوانين الأردنية.",
        ],
        bodyEn: [
          "The relevant seller receives the data needed to fulfil your order (name, phone, address, order contents).",
          "The payment service provider (for card orders) receives the amount, order reference, and the contact details needed to complete payment. Email and SMS providers are used to deliver service notifications.",
          "We may disclose data when legally required or ordered by a court under Jordanian law.",
        ],
      },
      {
        id: "payments",
        titleAr: "4. بيانات الدفع",
        titleEn: "4. Payment data",
        bodyAr: [
          "لا تمر بيانات بطاقتك عبر خوادمنا ولا نخزنها؛ تُدخل مباشرة في صفحة مزوّد خدمة الدفع المرخّص وتُعالج لديه وفق معايير PCI DSS.",
        ],
        bodyEn: [
          "Your card details never pass through or are stored on our servers; they are entered directly on the licensed payment provider's page and processed there under PCI DSS standards.",
        ],
      },
      {
        id: "cookies",
        titleAr: "5. ملفات تعريف الارتباط والتخزين المحلي",
        titleEn: "5. Cookies & local storage",
        bodyAr: [
          "نستخدم التخزين المحلي في متصفحك لحفظ لغة الواجهة المفضلة ومحتوى سلة التسوق بين الزيارات، ولا نستخدم ملفات تتبّع إعلانية.",
        ],
        bodyEn: [
          "We use your browser's local storage to remember your preferred interface language and cart contents between visits; we do not use advertising trackers.",
        ],
      },
      {
        id: "security",
        titleAr: "6. الاحتفاظ والأمان وحقوقك",
        titleEn: "6. Retention, security & your rights",
        bodyAr: [
          "تُخزّن البيانات لدى خدمات سحابية مؤمّنة، ويمكنك في أي وقت طلب الوصول إلى بياناتك أو تصحيحها أو حذف حسابك عبر التواصل معنا، مع مراعاة الالتزامات المحاسبية بالاحتفاظ بفواتير الطلبات للمدة التي يقررها القانون.",
          "يقتصر الوصول إلى بياناتك على الموظفين المصرّح لهم وللبائع المعني بطلبك.",
        ],
        bodyEn: [
          "Data is stored on secured cloud services. At any time you may request access to, correction of, or deletion of your account data by contacting us, subject to accounting obligations to retain order invoices for the period required by law.",
          "Access to your data is limited to authorized staff and the seller handling your order.",
        ],
      },
      {
        id: "contact",
        titleAr: "7. التواصل",
        titleEn: "7. Contact",
        bodyAr: ["مسؤول حماية البيانات: [support@nazaratjo.com]"],
        bodyEn: ["Data protection contact: [support@nazaratjo.com]"],
      },
    ],
  },

  // ------------------------------------------------------------ RETURNS ----
  {
    slug: "returns",
    titleAr: "سياسة الاستبدال والاسترداد",
    titleEn: "Returns & Refunds Policy",
    updatedAr: "آخر تحديث: نوفمبر 2026",
    updatedEn: "Last updated: November 2026",
    sections: [
      {
        id: "overview",
        titleAr: "1. نظرة عامة",
        titleEn: "1. Overview",
        bodyAr: [
          "رضاك مهم لنا. يمكنك إلغاء طلبك قبل شحنه، أو طلب إرجاع المنتج خلال 14 يومًا من تاريخ الاستلام وفق الشروط أدناه. تُدار الطلبات من صفحة حسابي ← الطلبات ← «طلب إرجاع/إلغاء».",
        ],
        bodyEn: [
          "Your satisfaction matters. You can cancel an order before it ships, or request a return within 14 days of delivery under the conditions below. Requests are managed from My Account → Orders → “Request return/cancel”.",
        ],
      },
      {
        id: "cancel",
        titleAr: "2. الإلغاء قبل الشحن",
        titleEn: "2. Cancellation before shipping",
        bodyAr: [
          "يمكنك إلغاء الطلب مجانًا ما دامت حالته «قيد المعالجة» أو «مؤكد». بعد الشحن يتحول الطلب إلى إجراء إرجاع.",
        ],
        bodyEn: [
          "You can cancel an order free of charge while its status is “pending” or “confirmed”. Once shipped, the order moves to the return process.",
        ],
      },
      {
        id: "window",
        titleAr: "3. مدة الإرجاع والحالات غير القابلة للإرجاع",
        titleEn: "3. Return window & non-returnable items",
        bodyAr: [
          "المدة: 14 يومًا من تاريخ التسليم، بشرط أن يكون المنتج بحالته الأصلية مع العلبة والملحقات.",
          "لأسباب صحية، لا تُقبل الإرجاع: العدسات اللاصقة المفتوحة ومحاليل العدسات المفتوحة. كذلك لا تُقبل العدسات الطبية المصنّعة بقياساتك الخاصة إلا إذا كانت معيبة.",
          "لا يُقبل الإرجاع في حالة التلف الناتج عن سوء الاستخدام أو فقدان الملحقات.",
        ],
        bodyEn: [
          "Window: 14 days from delivery, provided the product is in its original condition with its box and accessories.",
          "For hygiene reasons, opened contact lenses and opened lens solutions cannot be returned. Custom-made prescription lenses cannot be returned unless defective.",
          "Returns are not accepted for damage caused by misuse or missing accessories.",
        ],
      },
      {
        id: "damaged",
        titleAr: "4. منتج تالف أو غير مطابق",
        titleEn: "4. Damaged or wrong items",
        bodyAr: [
          "إذا وصلك منتج تالف أو غير مطابق للطلب، أبلغنا خلال 48 ساعة من الاستلام عبر طلب الإرجاع مع توضيح المشكلة أو بالتواصل مع البائع — الإرجاع والإسترداد في هذه الحالة مجاني بالكامل.",
        ],
        bodyEn: [
          "If you receive a damaged or wrong item, report it within 48 hours of delivery via the return request (describing the problem) or by contacting the seller — return and refund are fully free in this case.",
        ],
      },
      {
        id: "process",
        titleAr: "5. آلية المراجعة والاسترداد",
        titleEn: "5. Review & refund process",
        bodyAr: [
          "يستلم البائع طلبك ويراجعه، وله قبوله أو رفضه وفق هذه السياسة، مع إمكانية تدخل فريق المنصة عند الخلاف. بمجرد الموافقة يُنفَّذ الاسترداد.",
          "مدفوعات البطاقة تُسترد إلى نفس البطاقة خلال 5–14 يوم عمل حسب بنكك. طلبات الدفع عند الاستلام تُسترد نقدًا أو عبر تحويل بنكي يرتبه البائع.",
          "رسوم الشحن الأصلية غير مستردة إلا إذا كان الإرجاع بسبب منتج تالف أو غير مطابق.",
        ],
        bodyEn: [
          "The seller receives and reviews your request and may accept or decline it under this policy, with the platform team able to step in on disputes. Once approved, the refund is executed.",
          "Card payments are refunded to the same card within 5–14 business days depending on your bank. Cash-on-delivery orders are refunded in cash or via a bank transfer arranged by the seller.",
          "Original shipping fees are non-refundable unless the return is due to a damaged or wrong item.",
        ],
      },
    ],
  },

  // ----------------------------------------------------------- SHIPPING ----
  {
    slug: "shipping",
    titleAr: "سياسة الشحن والتوصيل",
    titleEn: "Shipping & Delivery Policy",
    updatedAr: "آخر تحديث: نوفمبر 2026",
    updatedEn: "Last updated: November 2026",
    sections: [
      {
        id: "coverage",
        titleAr: "1. التغطية والمدة",
        titleEn: "1. Coverage & timing",
        bodyAr: [
          "نغطي جميع محافظات المملكة. المدة التقديرية: عمّان الكبرى 1–3 أيام عمل، بقية المحافظات 2–5 أيام عمل، وقد تختلف حسب جهة الشحن التي يتعامل معها البائع.",
        ],
        bodyEn: [
          "We cover all governorates of Jordan. Estimated delivery: Greater Amman 1–3 business days; other governorates 2–5 business days, depending on the courier arranged by the seller.",
        ],
      },
      {
        id: "fees",
        titleAr: "2. الرسوم وطريقة الدفع",
        titleEn: "2. Fees & payment",
        bodyAr: [
          "تُحسب أجرة التوصيل عند التسليم حسب المحافظة وحجم الطلب، وتُدفع مع قيمة الطلب عند اختيار الدفع عند الاستلام، أو مسبقًا مع الطلب عند الدفع بالبطاقة.",
          "إذا كان طلبك من عدة محلات فسيصلك في شحنات منفصلة، وكل شحنة تُحسب لها أجرة توصيل.",
        ],
        bodyEn: [
          "Delivery fees are settled at delivery, based on governorate and order size: paid with the order for COD, or upfront with the order for card payments.",
          "If your order contains items from multiple shops, it arrives as separate shipments, each with its own delivery fee.",
        ],
      },
      {
        id: "confirmation",
        titleAr: "3. التأكيد قبل التوصيل",
        titleEn: "3. Pre-delivery confirmation",
        bodyAr: [
          "لهذا نطلب التحقق من رقم هاتفك: يتواصل معك البائع أو مندوب التوصيل هاتفيًا لتأكيد الطلب والعنوان قبل الشحن. تأكد من إدخال رقم يعمل ووصف عنوان واضح (الحي، الشارع، علامة مميزة).",
        ],
        bodyEn: [
          "This is why we verify your phone number: the seller or courier calls you to confirm the order and address before shipping. Make sure to enter a working number and a clear address (neighbourhood, street, landmark).",
        ],
      },
      {
        id: "failed",
        titleAr: "4. تعذّر التوصيل",
        titleEn: "4. Failed delivery",
        bodyAr: [
          "في حال عدم الرد، يحاول المندوب مرة أخرى أو بترتيب جديد. بعد ثلاث محاولات فاشلة يُعاد الطلب إلى البائع ويُلغى، ويمكنك إعادة الطلب لاحقًا.",
        ],
        bodyEn: [
          "If you are unreachable, the courier tries again or reschedules. After three failed attempts the order returns to the seller and is cancelled; you can place it again later.",
        ],
      },
    ],
  },
]

export function getLegalDoc(slug: string): LegalDoc | undefined {
  return LEGAL_DOCS.find((doc) => doc.slug === slug)
}
