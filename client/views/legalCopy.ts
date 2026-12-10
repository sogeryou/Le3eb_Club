// Review templates, not a representation that production practices have been approved.
export const legalCopy = {
  en: {
    privacy: 'Privacy Policy', terms: 'Terms of Service', home: 'Home', language: 'Language',
    notice: 'Draft template — owner review required before publication. This is not an approved policy or contract.',
    operator: 'Operator: [待填]', contact: 'Contact email: [待填]',
    privacySections: [
      ['Scope and purposes', 'To be approved: covered services, operator identity and contact, legal bases and purposes for each data category.'],
      ['Code review inventory', 'The current code handles account email, password hashes where used, Google subject for linked accounts, profile nickname, country, birth date, gender, avatar and device identifier. It also handles orders, wallet balances and ledger records, community content, messages, reports and support information. This inventory must be checked against the actual launch configuration.'],
      ['Google sign-in and email', 'The code verifies Google identity tokens and may link the Google subject after email-code verification. Email-code delivery supports Resend. The owner must confirm the enabled providers, disclosures and the data they receive.'],
      ['Storage, recipients and retention', 'Code supports local JSON data and daily snapshots, optional Redis, S3-compatible avatar storage, optional private snapshot backups and optional Sentry error reporting. Approve actual providers, locations, recipients, retention periods, deletion and backup handling before publication. No production configuration is asserted here.'],
      ['Rights and contact', 'To be completed: applicable rights, request and deletion process, response time, international transfers, minors, policy changes and effective date. Contact: [待填]. No jurisdiction or response commitment has been selected.'],
    ],
    termsSections: [
      ['Parties and scope', 'Operator: [待填]. Contact email: [待填]. To be approved: service scope, availability, effective date and acceptance process.'],
      ['Accounts and eligibility', 'The registration code checks an adult birth date and requires a confirmed gender and nickname. The owner must approve eligibility, account responsibilities and permitted use for the intended markets.'],
      ['Services, orders and virtual balances', 'The code contains companion services, orders, wallet balances, settlement and dispute flows. Approve the rules, pricing, cancellations, refunds and virtual-balance terms against the launch features. This template does not promise payment availability or cash redemption.'],
      ['Community and enforcement', 'To be completed: acceptable conduct, content rights, moderation, reporting, suspension, appeals and termination.'],
      ['Legal terms requiring review', 'To be completed by the owner and legal reviewer: liability, warranties, dispute handling, governing law, jurisdiction, changes and notice. None is selected in this draft.'],
    ],
  },
  'zh-CN': {
    privacy: '隐私政策', terms: '服务条款', home: '首页', language: '语言',
    notice: '待审模板：发布前须经主人审定，当前不是已批准的隐私政策或合同。',
    operator: '主体：[待填]', contact: '联系邮箱：[待填]',
    privacySections: [
      ['范围与目的', '待审定：服务范围、主体与联系方式、各类数据的处理目的及法律依据。'],
      ['代码核对清单', '当前代码涉及账号邮箱、适用时的密码哈希、关联账号的 Google subject、昵称、国家、出生日期、性别、头像及设备标识；还涉及订单、钱包余额与流水、社区内容、消息、举报及客服信息。上线前须结合实际启用配置逐项核对。'],
      ['Google 登录与邮件', '代码校验 Google 身份令牌，可在邮箱验证码核验后关联 Google subject。验证码发送支持 Resend。实际启用的供应商、披露内容及其接收数据须由主人确认。'],
      ['存储、接收方与保留', '代码支持本地 JSON 与每日快照、可选 Redis、S3 兼容头像存储、可选私有快照备份和可选 Sentry 错误报告。实际供应商、地点、接收方、保留期限、删除及备份处理均待审定；这里不声明线上配置事实。'],
      ['权利与联系', '待填：适用权利、查询与删除流程、处理时限、跨境传输、未成年人、政策变更和生效日期。联系：[待填]。尚未确定司法辖区或回应承诺。'],
    ],
    termsSections: [
      ['主体与范围', '主体：[待填]。联系邮箱：[待填]。待审定：服务范围、可用性、生效日期及接受方式。'],
      ['账号与资格', '注册代码检查成年出生日期，并要求确认性别和昵称。主人须按目标市场审定资格、账号责任及允许的使用方式。'],
      ['服务、订单与虚拟余额', '代码包含陪玩服务、订单、钱包余额、结算及争议流程。规则、定价、取消、退款及虚拟余额条款须与上线功能核对审定。本模板不承诺支付可用性或现金兑换。'],
      ['社区与管理', '待填：行为准则、内容权利、审核、举报、暂停、申诉及终止。'],
      ['须法律审阅的条款', '由主人及法律审阅者填写：责任、保证、争议处理、适用法律、司法辖区、变更与通知。本稿未作选择。'],
    ],
  },
  ar: {
    privacy: 'سياسة الخصوصية', terms: 'شروط الخدمة', home: 'الرئيسية', language: 'اللغة',
    notice: 'مسودة نموذج تحتاج إلى مراجعة المالك قبل النشر. ليست سياسة أو عقداً معتمداً.',
    operator: 'الجهة المشغلة: [待填]', contact: 'البريد الإلكتروني للتواصل: [待填]',
    privacySections: [
      ['النطاق والأغراض', 'للمراجعة: نطاق الخدمات وهوية الجهة ووسائل التواصل وأغراض معالجة كل فئة من البيانات والأسس القانونية.'],
      ['جرد مستند إلى الكود', 'يتعامل الكود الحالي مع بريد الحساب وتجزئة كلمة المرور عند استخدامها ومعرّف Google للحساب المرتبط والاسم والدولة وتاريخ الميلاد والجنس والصورة ومعرّف الجهاز. ويشمل الطلبات وأرصدة المحفظة وسجلاتها ومحتوى المجتمع والرسائل والبلاغات ومعلومات الدعم. يجب مطابقة هذا الجرد مع إعدادات الإطلاق الفعلية.'],
      ['الدخول عبر Google والبريد', 'يتحقق الكود من رموز هوية Google ويمكن ربط المعرّف بعد التحقق برمز البريد. يدعم إرسال الرموز عبر Resend. على المالك تأكيد المزوّدين المفعّلين والإفصاحات والبيانات التي يتلقونها.'],
      ['التخزين والمستلمون والاحتفاظ', 'يدعم الكود بيانات JSON المحلية واللقطات اليومية وRedis الاختياري وتخزين الصور المتوافق مع S3 والنسخ الاحتياطي الخاص الاختياري وتقارير Sentry الاختيارية. يلزم اعتماد المزوّدين والمواقع والمستلمين ومدد الاحتفاظ والحذف ومعالجة النسخ. لا تؤكد هذه المسودة إعدادات الإنتاج.'],
      ['الحقوق والتواصل', 'يُستكمل: الحقوق المطبقة وطلبات الوصول والحذف ومدد الرد والنقل الدولي والقاصرون والتغييرات وتاريخ النفاذ. التواصل: [待填]. لم يُحدّد اختصاص قضائي أو التزام بمدة الرد.'],
    ],
    termsSections: [
      ['الأطراف والنطاق', 'الجهة المشغلة: [待填]. بريد التواصل: [待填]. للمراجعة: نطاق الخدمة وتوافرها وتاريخ النفاذ وآلية القبول.'],
      ['الحسابات والأهلية', 'يفحص كود التسجيل تاريخ ميلاد بالغ ويطلب تأكيد الجنس والاسم. على المالك اعتماد الأهلية ومسؤوليات الحساب والاستخدام المسموح للأسواق المستهدفة.'],
      ['الخدمات والطلبات والأرصدة الافتراضية', 'يتضمن الكود خدمات مرافقة اللعب والطلبات وأرصدة المحفظة والتسوية والنزاعات. تُراجع القواعد والأسعار والإلغاء والاسترداد وشروط الأرصدة وفق ميزات الإطلاق. لا يعد هذا النموذج بتوافر الدفع أو التحويل إلى نقد.'],
      ['المجتمع والإجراءات', 'يُستكمل: السلوك المقبول وحقوق المحتوى والإشراف والبلاغات والتعليق والاستئناف والإنهاء.'],
      ['بنود تحتاج إلى مراجعة قانونية', 'يستكملها المالك والمراجع القانوني: المسؤولية والضمانات وتسوية النزاعات والقانون والاختصاص والتغييرات والإشعارات. لم تُختَر في هذه المسودة.'],
    ],
  },
  tr: {
    privacy: 'Gizlilik Politikası', terms: 'Hizmet Şartları', home: 'Ana Sayfa', language: 'Dil',
    notice: 'Taslak şablon — yayımlanmadan önce sahibinin incelemesi gerekir. Bu metin onaylanmış bir politika veya sözleşme değildir.',
    operator: 'İşletmeci: [待填]', contact: 'İletişim e-postası: [待填]',
    privacySections: [
      ['Kapsam ve amaçlar', 'Onay bekleyen konular: kapsanan hizmetler, işletmecinin kimliği ve iletişim bilgileri, her veri kategorisinin işlenme amaçları ve hukuki dayanakları.'],
      ['Kod incelemesine dayalı envanter', 'Mevcut kod; hesap e-postasını, kullanıldığı durumlarda parola özetlerini, bağlı hesaplar için Google kimliğini, takma adı, ülkeyi, doğum tarihini, cinsiyeti, profil görselini ve cihaz tanımlayıcısını işler. Ayrıca siparişler, cüzdan bakiyeleri ve işlem kayıtları, topluluk içerikleri, mesajlar, bildirimler ve destek bilgileriyle ilgili işlemler içerir. Bu envanter, gerçek yayına alma yapılandırmasıyla karşılaştırılmalıdır.'],
      ['Google ile giriş ve e-posta', 'Kod, Google kimlik jetonlarını doğrular ve e-posta kodu doğrulamasından sonra Google kimliğini hesaba bağlayabilir. Doğrulama kodlarının gönderimi Resend desteği içerir. Etkin sağlayıcıları, açıklamaları ve aldıkları verileri işletmeci onaylamalıdır.'],
      ['Depolama, alıcılar ve saklama', 'Kod; yerel JSON verilerini ve günlük anlık görüntüleri, isteğe bağlı Redis kullanımını, S3 uyumlu profil görseli depolamasını, isteğe bağlı özel anlık görüntü yedeklerini ve isteğe bağlı Sentry hata raporlamasını destekler. Yayımlamadan önce gerçek sağlayıcılar, konumlar, alıcılar, saklama süreleri, silme ve yedeklerin yönetimi onaylanmalıdır. Burada üretim yapılandırmasına ilişkin bir iddia bulunmaz.'],
      ['Haklar ve iletişim', 'Tamamlanacak konular: uygulanabilir haklar, erişim ve silme talepleri, yanıt süreleri, uluslararası aktarımlar, reşit olmayan kişiler, politika değişiklikleri ve yürürlük tarihi. İletişim: [待填]. Yargı yetkisi veya yanıt süresi taahhüdü belirlenmemiştir.'],
    ],
    termsSections: [
      ['Taraflar ve kapsam', 'İşletmeci: [待填]. İletişim e-postası: [待填]. Onay bekleyen konular: hizmet kapsamı, kullanılabilirlik, yürürlük tarihi ve kabul süreci.'],
      ['Hesaplar ve uygunluk', 'Kayıt kodu, doğum tarihine göre yetişkinlik kontrolü yapar; cinsiyetin ve takma adın onaylanmasını ister. İşletmeci, hedef pazarlar için uygunluk şartlarını, hesap sorumluluklarını ve izin verilen kullanımı onaylamalıdır.'],
      ['Hizmetler, siparişler ve sanal bakiyeler', 'Kod; oyun arkadaşı hizmetleri, siparişler, cüzdan bakiyeleri, hesaplaşma ve uyuşmazlık süreçlerini içerir. Kurallar, fiyatlandırma, iptal, iade ve sanal bakiye şartları, yayına alınacak özelliklerle karşılaştırılarak onaylanmalıdır. Bu şablon, ödeme hizmetlerinin kullanılabilirliği veya nakde dönüştürme konusunda taahhüt vermez.'],
      ['Topluluk ve uygulama', 'Tamamlanacak konular: kabul edilebilir davranış, içerik hakları, moderasyon, bildirim, askıya alma, itiraz ve fesih.'],
      ['Hukuki inceleme gerektiren hükümler', 'İşletmeci ve hukuk danışmanı tarafından tamamlanacak konular: sorumluluk, garantiler, uyuşmazlıkların çözümü, uygulanacak hukuk, yargı yetkisi, değişiklikler ve bildirimler. Bu taslakta bunlar belirlenmemiştir.'],
    ],
  },
};
