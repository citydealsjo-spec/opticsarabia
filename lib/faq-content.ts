/**
 * FAQ content — bilingual (ar/en), grouped into topics.
 *
 * Content is owned here so the /faq page stays a thin view. When the rules
 * change, update the related sections (returns window, shipping fees…).
 */

export type FaqItem = {
  qAr: string
  qEn: string
  aAr: string
  aEn: string
}

export type FaqGroup = {
  id: string
  titleAr: string
  titleEn: string
  items: FaqItem[]
}

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: "ordering",
    titleAr: "الطلب والتوصيل",
    titleEn: "Ordering & delivery",
    items: [
      {
        qAr: "كيف أطلب من نظّارات JO؟",
        qEn: "How do I order on NazaratJO?",
        aAr: "تصفّح المنتجات أو ابحث عنها، اختر المنتج والخيار المناسب (اللون/الحجم إن وُجد) ثم أضفه إلى السلة. عند إتمام الطلب أدخل بيانات التوصيل واختر طريقة الدفع المناسبة: الدفع عند الاستلام أو البطاقة الائتمانية.",
        aEn: "Browse or search for a product, pick the option you want (colour/size when available) and add it to your cart. At checkout enter your delivery details and choose your payment method: cash on delivery or card payment.",
      },
      {
        qAr: "هل أستطيع الطلب من أكثر من محل في الطلب نفسه؟",
        qEn: "Can I order from several shops at once?",
        aAr: "نعم. السلة تجمع منتجات من محلات مختلفة، ويُقسَّم الطلب تلقائيًا إلى طلب فرعي لكل محل. كل محل يشحن طلبك الخاص به ويحسب رسوم توصيله، وسيتواصل معك كل بائع على حدة.",
        aEn: "Yes. Your cart can mix products from different shops — at checkout the cart is automatically split into one order per shop. Each shop ships its own parcel and charges its own delivery fee, and each seller contacts you separately.",
      },
      {
        qAr: "كم تستغرق مدة التوصيل؟",
        qEn: "How long does delivery take?",
        aAr: "توصيل داخل عمّان عادة خلال 1–2 يوم عمل، وبقية المحافظات 2–4 أيام عمل حسب موقع المحل البائع. يمكنك متابعة حالة طلبك لحظة بلحظة من صفحة حسابي.",
        aEn: "Delivery inside Amman usually takes 1–2 business days; other governorates take 2–4 business days depending on the selling shop's location. You can follow your order status live from the My Account page.",
      },
      {
        qAr: "كم رسوم التوصيل؟",
        qEn: "How much is delivery?",
        aAr: "تُحدَّد الرسوم حسب المحافظة (تبدأ من 2.50 دينار لعمّان) ويظهر المبلغ في سلة التسوق قبل إتمام الطلب. توجد أيضًا شحنات مجانية لدى تجاوز حد معين يحدده كل محل.",
        aEn: "Fees depend on your governorate (starting at 2.50 JOD for Amman) and are shown in the cart before you place the order. Some shops also offer free shipping above a minimum amount.",
      },
    ],
  },
  {
    id: "payment",
    titleAr: "الدفع",
    titleEn: "Payment",
    items: [
      {
        qAr: "ما طرق الدفع المتاحة؟",
        qEn: "Which payment methods are available?",
        aAr: "الدفع عند الاستلام نقدًا، أو الدفع بالبطاقة الائتمانية/مدى عبر بوابة دفع آمنة. عند الدفع عند الاستلام يلزم التحقق من رقم هاتفك برمز نصي قبل إتمام الطلب لتأكيد جدية الطلب.",
        aEn: "Cash on delivery, or card (credit/debit) payment through a secure payment gateway. For cash on delivery we verify your phone number with a one-time SMS code before you can place the order.",
      },
      {
        qAr: "هل الدفع بالبطاقة آمن؟",
        qEn: "Is card payment safe?",
        aAr: "نعم. تُنفَّذ عملية الدفع بالكامل على صفحة مزوّد خدمة الدفع المعتمد، ولا نرى أو نخزّن بيانات بطاقتك على المنصة إطلاقًا.",
        aEn: "Yes. The payment is processed entirely on the certified payment provider's page — we never see or store your card details on the platform.",
      },
      {
        qAr: "كيف تعمل أكواد الخصم؟",
        qEn: "How do discount codes work?",
        aAr: "أدخل الرمز في حقل الخصم داخل سلة التسوق ثم اضغط «تطبيق» — يظهر الخصم فورًا في ملخص الطلب إن كان الرمز صالحًا ولم ينتهِ استخدامه.",
        aEn: "Enter the code in the discount field in your cart and press Apply — the discount appears immediately in the order summary if the code is valid and hasn't expired.",
      },
    ],
  },
  {
    id: "prescriptions",
    titleAr: "النظارات الطبية والوصفات",
    titleEn: "Prescription glasses",
    items: [
      {
        qAr: "كيف أطلب نظارة طبية بعدسات طبق وصفتي؟",
        qEn: "How do I order prescription glasses with my lenses?",
        aAr: "المنتجات التي تدعم التركيب بعدسة طبية تحمل شارة «وصفة طبية». عند طلبها اختر: إدخال قياسات النظر مباشرة (القيمة الكروية والأسطوانية والمحور لكل عين + المسافة بين البؤرتين)، أو «سأرسل الوصفة لاحقًا» وسيتواصل معك المحل لاستلامها عبر واتساب أو عند الفرع.",
        aEn: "Products that can be fitted with prescription lenses carry a “Prescription” badge. When ordering, either enter your measurements directly (sphere, cylinder and axis per eye + pupillary distance) or choose “I'll send my prescription later” and the shop will contact you to collect it via WhatsApp or in store.",
      },
      {
        qAr: "أين أجد قياسات نظري على الوصفة؟",
        qEn: "Where do I find the values on my prescription?",
        aAr: "تكون القياسات مدوّنة عند طبيب العيون: SPH (القيمة الكروية)، CYL (القيمة الأسطوانية)، AXIS (المحور) لكل عين OD اليمنى وOS اليسرى، وPD (المسافة بين البؤرتين). إن لم تكن متأكدًا اختر إرسال الوصفة لاحقًا وسيقرأها لك النظّاراتي.",
        aEn: "Your optometrist writes them on the prescription: SPH (sphere), CYL (cylinder) and AXIS per eye — OD (right) and OS (left) — plus PD (pupillary distance). If you're unsure, choose “send later” and the optician will read it for you.",
      },
      {
        qAr: "هل يمكن إرجاع النظارات الطبية المصنوعة طبق الوصفة؟",
        qEn: "Can made-to-prescription glasses be returned?",
        aAr: "العدسات المصنوعة خصيصًا طبق وصفتك غير قابلة للإرجاع ما لم يكن هناك عيب في التصنيع، أما الإطار فيتبع سياسة الإرجاع المعتمدة. راجع صفحة سياسة الاستبدال والاسترداد للتفاصيل الكاملة.",
        aEn: "Lenses custom-made to your prescription can't be returned unless there is a manufacturing defect; frames follow the standard return policy. See the Returns & refunds policy page for full details.",
      },
    ],
  },
  {
    id: "returns",
    titleAr: "الإرجاع والاسترداد",
    titleEn: "Returns & refunds",
    items: [
      {
        qAr: "ما سياسة الإرجاع؟",
        qEn: "What is the return policy?",
        aAr: "يمكنك طلب إرجاع المنتجات خلال 14 يومًا من الاستلام بشرط أن تكون بحالتها الأصلية. افتح صفحة «حسابي» واختر الطلب ثم «طلب إرجاع»، وسيتولى المحل مراجعة الطلب وتنفيذ الاسترداد.",
        aEn: "You can request a return within 14 days of delivery as long as items are in original condition. Open “My account”, pick the order and press “Request return” — the shop reviews it and executes the refund.",
      },
      {
        qAr: "كيف أستلم مستردادات الدفع بالبطاقة؟",
        qEn: "How are card payments refunded?",
        aAr: "تُنفَّذ الاستردادات على البطاقة نفسها التي دفعت بها عبر بوابة الدفع، وتظهر المبالغ عادة خلال أيام عمل قليلة حسب بنكك.",
        aEn: "Refunds are issued back to the same card you paid with, through the payment gateway. Amounts usually appear within a few business days depending on your bank.",
      },
    ],
  },
  {
    id: "selling",
    titleAr: "البيع على المنصة",
    titleEn: "Selling on NazaratJO",
    items: [
      {
        qAr: "كيف أنضم كمحل نظارات؟",
        qEn: "How do I join as an optics shop?",
        aAr: "اضغط «افتح محلًا» في الأعلى وأنشئ حساب المحل خلال دقيقتين: اسم المحل والمدينة فقط. بعدها مباشرة ترفع منتجاتك من لوحة تحكم المحل وتبيع لكل الأردن. العمولة الافتراضية 10% من قيمة البضاعة فقط، ورسوم التوصيل تصل كاملة إلى المحل.",
        aEn: "Press “Open a shop” at the top and create your shop account in two minutes — just a shop name and city. You can immediately list products from the shop dashboard and sell across Jordan. The default commission is 10% of the goods value only; shipping fees pass through to you untouched.",
      },
      {
        qAr: "متى أستلم مستحقاتي من المبيعات؟",
        qEn: "When do I receive my sales payouts?",
        aAr: "يُسجَّل كل طلب في سجل مالي لحسابك لحظة تنفيذه، وتظهر أرصدتك المستحقة في تبويب «الأرباح». تُحوَّل المستحقات إليك عبر دفعات يسجلها فريق المنصة في تبويب «الدفعات».",
        aEn: "Every order is recorded in your money ledger as soon as it happens, and your outstanding balance is shown in the Earnings tab. Payouts are transferred to you and recorded by the platform team in the Payouts tab.",
      },
    ],
  },
]
