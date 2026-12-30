// User-facing legal text. Production pages have no draft banner; development may show a preview notice. Legal review remains a release obligation.
// A section body is a list of paragraphs; a nested array renders as a bullet list.
export type LegalSection = { heading: string; body: Array<string | string[]> };
export type LegalLanguage = 'en' | 'ar' | 'tr';

// Replaceable display name; this does not assert incorporation in Singapore.
export const LEGAL_OPERATOR = 'Laeeb';
export const LEGAL_CONTACT_EMAIL = 'support@le3eb.club';

type LegalCopy = {
  privacy: string; terms: string; home: string; language: string; notice: string;
  operatorLabel: string; contactLabel: string; effectiveLabel: string; effectivePending: string;
  privacySections: LegalSection[]; termsSections: LegalSection[];
};

const E = LEGAL_CONTACT_EMAIL;
const O = LEGAL_OPERATOR;

export const legalCopy: Record<LegalLanguage, LegalCopy> = {
  en: {
    privacy: 'Privacy Policy', terms: 'Terms of Service', home: 'Home', language: 'Language',
    notice: 'Draft — pending owner review before publication.',
    operatorLabel: 'Operator', contactLabel: 'Contact email', effectiveLabel: 'Effective date',
    effectivePending: 'Takes effect on the official launch date',
    privacySections: [
      { heading: 'About this policy', body: [
        `Le3eb is operated by ${O} ("we", "us"). This Privacy Policy explains what information we collect when you use the Le3eb app and website, why we collect it, how we use and share it, and the choices you have. By using Le3eb you acknowledge this policy.`,
      ] },
      { heading: 'Information we collect', body: [
        'Information you give us:',
        [
          'Account details: email address, password (stored only in protected form), nickname, profile photo, gender, country and date of birth.',
          'Companion profile details if you offer companion services, such as games, rank, prices and a short introduction.',
          'Content and communications: messages, posts, comments, reviews, reports, dispute materials and support requests.',
        ],
        'Information created when you use Le3eb:',
        [
          'Purchases and orders: coin purchases, orders, coin balance and transaction history. If you buy through an app store, that store handles your payment card details under its privacy policy.',
          'Device and usage information: device identifier, app version, language setting, log data, and crash or error reports.',
        ],
        'Information from Google sign-in: if you choose to sign in with Google, Google shares your email address and an account identifier with us. We never receive your Google password.',
      ] },
      { heading: 'How we use your information', body: [[
        'To create and secure your account and let you sign in, including sending verification codes by email.',
        'To connect players with companions, process orders, maintain coin balances and resolve disputes.',
        'To show your public profile and content to other users.',
        'To keep the community safe: preventing fraud and abuse, reviewing reports and enforcing our Terms of Service.',
        'To answer support requests and send service notices.',
        'To fix problems and improve Le3eb.',
        'To comply with legal obligations.',
      ]] },
      { heading: 'How we share your information', body: [
        'We do not sell your personal information. We share it only as described below:',
        [
          'Service providers that work on our behalf: email delivery services (to send verification codes and notices), cloud hosting and storage providers (to store account data and profile photos), and error monitoring services (to find and fix problems). They may use the information only to provide these services to us.',
          'Google, when you choose to sign in with Google.',
          'App stores (such as Apple App Store and Google Play), which process your purchases and refunds.',
          'Other users: your nickname, profile photo, gender, country, companion profile, and the posts and reviews you publish are visible to others. Messages are visible to the people you send them to.',
          'Authorities or other parties when required by law, or when needed to protect the rights, property or safety of our users, the public or us.',
          'A successor organization if Le3eb is involved in a merger, acquisition or sale of assets, subject to this policy.',
        ],
      ] },
      { heading: 'How long we keep information', body: [
        "After account closure, we delete account profile information within 30 days. Security and anti-fraud records are retained for 1 year, and transaction and financial records for 5 years. These exceptions do not mean we keep all profile information for those periods. Where the law requires specific records to be kept longer, we retain only the necessary records for the required period.",
      ] },
      { heading: 'Your rights and choices', body: [[
        'Access: you can view most of your information in the app, or ask us for a copy.',
        'Correction: you can edit your profile in the app, or ask us to correct information.',
        `Deletion: you can delete your account in the app under Settings > Delete account, confirming with a code sent to your account email. You can also email ${E} from your registered email address. A verified request has a 7-day cooling-off period during which you may cancel it. A request cannot be confirmed or completed while ongoing or unsettled orders, pending payments or withdrawals, or held funds remain, or while a region change request is pending. If you have an outstanding coin balance to repay, or you own an agency, contact support first. Banned or risk-restricted accounts may apply through the same identity-verification and request process; an application does not lift those restrictions. Once account deletion takes effect, the bodies of posts, comments and reviews you published and the bodies of chat messages you sent will be removed, and the other participants will see a deletion notice in their conversations.`,
        'Depending on where you live, you may also have the right to object to or restrict certain processing, to data portability, to withdraw consent, and to complain to your local data protection authority.',
        'We will respond to your request within the time required by applicable law and may need to verify your identity first.',
      ]] },
      { heading: 'Age requirement', body: [
        'Le3eb is only for people aged 18 or older. You may not use Le3eb if you are under 18. We do not knowingly collect information from anyone under 18; if we learn that we have, we will delete the account and its information.',
      ] },
      { heading: 'International transfers', body: [
        'We and our service providers may store and process your information in countries other than the one where you live, which may have different data protection laws. When we transfer information, we take appropriate steps, such as contractual safeguards, to keep it protected as described in this policy.',
      ] },
      { heading: 'Security', body: [
        'We use reasonable technical and organizational measures to protect your information. No method of transmission or storage is completely secure, so please keep your password private and tell us right away if you suspect unauthorized access.',
      ] },
      { heading: 'Changes to this policy', body: [
        'We may update this policy from time to time. The effective date at the top of this page shows when it last changed. If we make material changes, we will notify you in the app or by email before they take effect.',
      ] },
      { heading: 'Contact us', body: [
        `If you have questions or requests about this policy or your information, contact ${O} at ${E}.`,
      ] },
    ],
    termsSections: [
      { heading: 'Acceptance of these terms', body: [
        `These Terms of Service are an agreement between you and ${O} ("we", "us"), the operator of Le3eb. By creating an account or using Le3eb you agree to these terms and to our Privacy Policy. If you do not agree, do not use Le3eb.`,
      ] },
      { heading: 'Your account', body: [[
        'You must be at least 18 years old to create an account or use Le3eb.',
        'Provide accurate information and keep it up to date. Each account is for one person only and may not be sold, transferred or shared.',
        'Keep your password and sign-in methods secure. You are responsible for activity on your account. Tell us right away if you suspect unauthorized use.',
      ]] },
      { heading: 'Companion services', body: [
        'Le3eb connects players with companions who play online games with them. Companions are independent users, not our employees or agents, and they are responsible for the services they offer.',
        [
          'Companion services are limited to online gaming companionship. Offline meetings, sexual or romantic services, gambling, account boosting that breaks a game\'s rules, and any illegal service are not allowed.',
          'The price of an order is shown in coins before you confirm it. Coins for an order are reserved when you place it and paid to the companion after the order is completed, according to the order rules shown in the app.',
          'If an order is cancelled or a dispute is resolved in your favor, the reserved coins are returned to your coin balance. Our decision on a dispute is based on the information available to us.',
          'Companions must provide the service as described, and all users must leave honest ratings and reviews.',
        ],
      ] },
      { heading: 'Coins and purchases', body: [[
        'Coins are virtual items used only within Le3eb. They are not money, have no cash value, and cannot be exchanged for cash, sold, or transferred outside Le3eb.',
        'Where coin purchases are offered, the available purchase method and price are shown before confirmation. A reference to app-store purchases does not mean that this website currently offers app-store payment.',
        'If you buy through an app store, refund requests follow the rules of that store and applicable law. No statement that a purchase is final removes a refund or other remedy required by law.',
        'We may correct coin balances that result from errors, fraud, refunds or chargebacks. Any adjustment to unused coins must respect applicable law and your mandatory rights.',
        'Companion earnings shown in the app are subject to the companion rules shown in the app and may be withheld while fraud or a violation is investigated.',
      ]] },
      { heading: 'Account closure, region changes and withdrawals', body: [
        `A verified account-closure request has a 7-day cooling-off period and can be cancelled during that period. Ongoing or unsettled orders, pending payments or withdrawals, or held funds block confirmation and completion, as does a pending region change request. If you have an outstanding coin balance to repay, or you own an agency, contact support first. Banned or risk-restricted accounts may apply through the same verification and request process; restrictions are not lifted by applying. You can request account closure in the app under Settings > Delete account, or by emailing ${E} from your registered email address.`,
        'When account closure takes effect, all remaining coins and all unwithdrawn diamonds are forfeited. This does not remove any refund or other remedy required by applicable law. Once account closure takes effect, the bodies of posts, comments and reviews you published and the bodies of chat messages you sent will be removed, and the other participants will see a deletion notice in their conversations.',
        'Only authorized staff can change your account region. Coins convert at the ratio of the lowest top-up package prices per credited coin, rounded down. Diamonds are cleared. Changing the display language does not change your region.',
        'USDT withdrawals are not currently available. Displayed diamond-to-dollar figures are quotes, not a promise of USDT payment. If withdrawals become available, the supported network, address requirements, conversion rate, minimum, increments and fees will be shown before confirmation; network fees are not guaranteed by a quote.',
      ] },
      { heading: 'Prohibited conduct', body: [
        'You must not:',
        [
          'Harass, threaten, discriminate against, or abuse other users.',
          'Post content that is sexual, violent, hateful, illegal, or that infringes someone else\'s rights.',
          'Impersonate others or provide false information.',
          'Commit fraud, misuse payments or refunds, or trade coins or accounts outside Le3eb.',
          'Arrange payments outside Le3eb to avoid the order process.',
          'Use cheats, bots, or automated tools, or interfere with Le3eb\'s security or operation.',
          'Use Le3eb if you are under 18, or help anyone under 18 to use it.',
        ],
      ] },
      { heading: 'Your content', body: [
        'You keep ownership of the content you post. You give us a non-exclusive, worldwide, royalty-free license to host, display and share it as needed to operate Le3eb. We may remove content that breaks these terms.',
      ] },
      { heading: 'Suspension and termination', body: [
        `We may warn you, limit features, suspend or close your account if you break these terms, if we suspect fraud, or if required by law. Where appropriate we will tell you the reason. If you believe we made a mistake, contact ${E}. You may stop using Le3eb at any time and ask us to delete your account.`,
      ] },
      { heading: 'Disclaimers and limitation of liability', body: [
        "Le3eb is provided \"as is\" and \"as available\"; uninterrupted or error-free service and game outcomes are not guaranteed. To the extent permitted by law, we exclude indirect or consequential losses and limit our total liability to the greater of the amount you spent on Le3eb in the one month before the claim and US$100. These exclusions and this cap do not apply to death or personal injury caused by our negligence, fraud or fraudulent misrepresentation, or any other liability that the law does not allow us to exclude or limit. Your mandatory consumer rights, including those under applicable local law, remain unaffected.",
      ] },
      { heading: 'Governing law and disputes', body: [
        "These terms are governed by Singapore law. The courts of Singapore have jurisdiction over disputes, subject to any mandatory right you have to bring a claim before another competent court, including where you live. Your mandatory local consumer protections remain unaffected. You can contact us at support@le3eb.club to seek an informal resolution; this does not prevent you from exercising your legal rights.",
      ] },
      { heading: 'Changes to these terms', body: [
        'We may update these terms. If we make material changes, we will notify you in the app or by email before they take effect. If you continue to use Le3eb after the changes take effect, you accept the updated terms.',
      ] },
      { heading: 'Contact us', body: [`Questions about these terms: ${O}, ${E}.`] },
    ],
  },
  ar: {
    privacy: 'سياسة الخصوصية', terms: 'شروط الخدمة', home: 'الرئيسية', language: 'اللغة',
    notice: 'مسودة — بانتظار مراجعة المالك قبل النشر.',
    operatorLabel: 'الجهة المشغلة', contactLabel: 'البريد الإلكتروني للتواصل', effectiveLabel: 'تاريخ السريان',
    effectivePending: 'تسري اعتباراً من تاريخ الإطلاق الرسمي',
    privacySections: [
      { heading: 'حول هذه السياسة', body: [
        `يُشغّل تطبيق Le3eb بواسطة ${O} ("نحن"). توضح سياسة الخصوصية هذه المعلومات التي نجمعها عند استخدامك تطبيق Le3eb وموقعه الإلكتروني، وسبب جمعها، وكيفية استخدامها ومشاركتها، والخيارات المتاحة لك. باستخدامك Le3eb فإنك تقر بهذه السياسة.`,
      ] },
      { heading: 'المعلومات التي نجمعها', body: [
        'المعلومات التي تقدمها لنا:',
        [
          'بيانات الحساب: البريد الإلكتروني، وكلمة المرور (تُحفظ بصيغة محمية فقط)، والاسم المستعار، وصورة الملف الشخصي، والجنس، والدولة، وتاريخ الميلاد.',
          'بيانات ملف المرافق إذا كنت تقدم خدمات مرافقة اللعب، مثل الألعاب والمستوى والأسعار ونبذة تعريفية.',
          'المحتوى والمراسلات: الرسائل والمنشورات والتعليقات والتقييمات والبلاغات ومستندات النزاعات وطلبات الدعم.',
        ],
        'المعلومات الناتجة عن استخدامك Le3eb:',
        [
          'المشتريات والطلبات: شراء العملات، والطلبات، ورصيد العملات، وسجل المعاملات. إذا اشتريت عبر متجر تطبيقات، فإنه يعالج بيانات بطاقة الدفع وفق سياسة الخصوصية الخاصة به.',
          'معلومات الجهاز والاستخدام: معرّف الجهاز، وإصدار التطبيق، وإعداد اللغة، وبيانات السجلات، وتقارير الأعطال أو الأخطاء.',
        ],
        'المعلومات من تسجيل الدخول عبر Google: إذا اخترت تسجيل الدخول عبر Google، فإن Google تشارك معنا بريدك الإلكتروني ومعرّف الحساب. لا نتلقى كلمة مرور Google الخاصة بك أبداً.',
      ] },
      { heading: 'كيف نستخدم معلوماتك', body: [[
        'لإنشاء حسابك وحمايته وتمكينك من تسجيل الدخول، بما في ذلك إرسال رموز التحقق بالبريد الإلكتروني.',
        'لربط اللاعبين بالمرافقين، ومعالجة الطلبات، وإدارة أرصدة العملات، وحل النزاعات.',
        'لعرض ملفك العام ومحتواك للمستخدمين الآخرين.',
        'للحفاظ على أمان المجتمع: منع الاحتيال وإساءة الاستخدام، ومراجعة البلاغات، وتطبيق شروط الخدمة.',
        'للرد على طلبات الدعم وإرسال إشعارات الخدمة.',
        'لإصلاح المشكلات وتحسين Le3eb.',
        'للامتثال للالتزامات القانونية.',
      ]] },
      { heading: 'مع من نشارك معلوماتك', body: [
        'لا نبيع معلوماتك الشخصية. نشاركها فقط على النحو التالي:',
        [
          'مقدمو الخدمات الذين يعملون نيابة عنا: خدمات البريد الإلكتروني (لإرسال رموز التحقق والإشعارات)، وخدمات الاستضافة والتخزين السحابي (لحفظ بيانات الحساب وصور الملف الشخصي)، وخدمات مراقبة الأخطاء (لاكتشاف المشكلات وإصلاحها). ولا يجوز لهم استخدام المعلومات إلا لتقديم هذه الخدمات لنا.',
          'Google، عندما تختار تسجيل الدخول عبر Google.',
          'متاجر التطبيقات (مثل Apple App Store وGoogle Play) التي تعالج مشترياتك والمبالغ المستردة.',
          'المستخدمون الآخرون: يظهر للآخرين اسمك المستعار وصورتك وجنسك ودولتك وملف المرافق والمنشورات والتقييمات التي تنشرها. وتظهر الرسائل لمن ترسلها إليهم.',
          'السلطات أو أطراف أخرى عندما يقتضي القانون ذلك، أو عند الحاجة لحماية حقوق مستخدمينا أو الجمهور أو حقوقنا أو ممتلكاتهم أو سلامتهم.',
          'الجهة الخلف في حال اندماج Le3eb أو الاستحواذ عليه أو بيع أصوله، مع بقاء هذه السياسة سارية.',
        ],
      ] },
      { heading: 'مدة الاحتفاظ بالمعلومات', body: [
        "بعد إغلاق الحساب، نحذف بيانات ملف الحساب خلال 30 يوماً. نحتفظ بسجلات الأمان ومكافحة الاحتيال لمدة سنة واحدة، وبسجلات المعاملات والسجلات المالية لمدة 5 سنوات. لا تعني هذه الاستثناءات الاحتفاظ بجميع بيانات الملف لهذه المدد. إذا ألزم القانون بالاحتفاظ بسجلات محددة مدة أطول، فنحتفظ فقط بالسجلات اللازمة للمدة المطلوبة.",
      ] },
      { heading: 'حقوقك وخياراتك', body: [[
        'الاطلاع: يمكنك عرض معظم معلوماتك في التطبيق أو طلب نسخة منها.',
        'التصحيح: يمكنك تعديل ملفك الشخصي في التطبيق أو طلب تصحيح معلوماتك.',
        `الحذف: يمكنك حذف حسابك من التطبيق عبر «الإعدادات» ثم «حذف الحساب»، مع التأكيد برمز يُرسل إلى بريد حسابك. ويمكنك أيضاً مراسلة ${E} من بريدك المسجل. للطلب الموثّق فترة تراجع مدتها 7 أيام يمكنك خلالها إلغاؤه. لا يمكن تأكيد الطلب أو إكمال الحذف مع وجود طلبات جارية أو غير مسوّاة، أو مدفوعات أو سحوبات معلّقة، أو أموال محجوزة، أو طلب تغيير منطقة قيد المراجعة. إذا كان عليك مبلغ مستحق من العملات أو كنت مالك وكالة، فتواصل مع الدعم أولاً. الحسابات المحظورة أو المقيّدة بسبب المخاطر يمكنها التقديم عبر إجراءات التحقق من الهوية والطلب نفسها؛ ولا يرفع الطلب تلك القيود. بعد سريان حذف الحساب، ستُزال نصوص المنشورات والتعليقات والتقييمات التي نشرتها وكذلك نصوص رسائل الدردشة التي أرسلتها، وسيرى المشاركون الآخرون إشعاراً بالحذف في محادثاتهم.`,
        'بحسب مكان إقامتك، قد يحق لك أيضاً الاعتراض على بعض المعالجة أو تقييدها، وطلب نقل البيانات، وسحب الموافقة، وتقديم شكوى إلى سلطة حماية البيانات المحلية.',
        'سنرد على طلبك خلال المدة التي يحددها القانون المعمول به، وقد نحتاج أولاً إلى التحقق من هويتك.',
      ]] },
      { heading: 'شرط العمر', body: [
        'Le3eb مخصص فقط لمن بلغوا 18 عاماً أو أكثر، ولا يجوز لمن هم دون 18 عاماً استخدامه. لا نجمع عن علم معلومات من أي شخص دون 18 عاماً، وإذا علمنا بذلك فسنحذف الحساب ومعلوماته.',
      ] },
      { heading: 'النقل الدولي للبيانات', body: [
        'قد نقوم نحن ومقدمو خدماتنا بتخزين معلوماتك ومعالجتها في دول غير الدولة التي تقيم فيها، وقد تختلف قوانين حماية البيانات فيها. وعند نقل المعلومات نتخذ خطوات مناسبة، مثل الضمانات التعاقدية، لحمايتها وفق هذه السياسة.',
      ] },
      { heading: 'الأمان', body: [
        'نستخدم تدابير تقنية وتنظيمية معقولة لحماية معلوماتك. لا توجد وسيلة نقل أو تخزين آمنة تماماً، لذا يُرجى الحفاظ على سرية كلمة المرور وإبلاغنا فوراً إذا اشتبهت في دخول غير مصرح به.',
      ] },
      { heading: 'التغييرات على هذه السياسة', body: [
        'قد نحدّث هذه السياسة من وقت لآخر. يوضح تاريخ السريان في أعلى هذه الصفحة آخر تغيير. وإذا أجرينا تغييرات جوهرية، فسنبلغك داخل التطبيق أو بالبريد الإلكتروني قبل سريانها.',
      ] },
      { heading: 'تواصل معنا', body: [`لأي أسئلة أو طلبات بشأن هذه السياسة أو معلوماتك، تواصل مع ${O} عبر ${E}.`] },
    ],
    termsSections: [
      { heading: 'قبول الشروط', body: [
        `شروط الخدمة هذه اتفاق بينك وبين ${O} ("نحن")، الجهة المشغلة لتطبيق Le3eb. بإنشائك حساباً أو استخدامك Le3eb فإنك توافق على هذه الشروط وعلى سياسة الخصوصية. إذا لم توافق، فلا تستخدم Le3eb.`,
      ] },
      { heading: 'حسابك', body: [[
        'يجب أن يكون عمرك 18 عاماً على الأقل لإنشاء حساب أو استخدام Le3eb.',
        'قدّم معلومات صحيحة وحدّثها باستمرار. كل حساب مخصص لشخص واحد فقط، ولا يجوز بيعه أو نقله أو مشاركته.',
        'حافظ على أمان كلمة المرور ووسائل تسجيل الدخول. أنت مسؤول عن النشاط الذي يتم عبر حسابك، وأبلغنا فوراً إذا اشتبهت في استخدام غير مصرح به.',
      ]] },
      { heading: 'خدمات مرافقة اللعب', body: [
        'يربط Le3eb اللاعبين بمرافقين يلعبون معهم الألعاب عبر الإنترنت. المرافقون مستخدمون مستقلون وليسوا موظفين لدينا أو وكلاء عنا، وهم مسؤولون عن الخدمات التي يقدمونها.',
        [
          'تقتصر خدمات المرافقة على مرافقة اللعب عبر الإنترنت. ويُحظر اللقاء خارج الإنترنت، والخدمات الجنسية أو العاطفية، والقمار، ورفع مستوى الحسابات بما يخالف قواعد اللعبة، وأي خدمة غير قانونية.',
          'يظهر سعر الطلب بالعملات قبل تأكيده. تُحجز العملات عند تقديم الطلب وتُدفع للمرافق بعد إتمام الطلب وفق قواعد الطلبات الظاهرة في التطبيق.',
          'إذا أُلغي الطلب أو حُسم النزاع لصالحك، تُعاد العملات المحجوزة إلى رصيدك. ونبني قرارنا في النزاعات على المعلومات المتاحة لنا.',
          'يجب على المرافقين تقديم الخدمة كما هو موصوف، وعلى جميع المستخدمين تقديم تقييمات صادقة.',
        ],
      ] },
      { heading: 'العملات والشحن', body: [[
        'العملات عناصر افتراضية تُستخدم داخل Le3eb فقط. وهي ليست نقوداً، ولا قيمة نقدية لها، ولا يمكن استبدالها بالنقد أو بيعها أو نقلها خارج Le3eb.',
        'عند إتاحة شراء العملات، تُعرض طريقة الشراء المتاحة والسعر قبل التأكيد. ولا تعني الإشارة إلى مشتريات متجر التطبيقات أن هذا الموقع يوفر حالياً الدفع عبر المتجر.',
        'إذا اشتريت عبر متجر تطبيقات، تخضع طلبات الاسترداد لقواعد ذلك المتجر والقانون المطبق. ولا يسقط أي وصف للشراء بأنه نهائي حقاً إلزامياً في الاسترداد أو أي وسيلة إنصاف أخرى.',
        'يجوز لنا تصحيح أرصدة العملات الناتجة عن أخطاء أو احتيال أو استرداد أو اعتراض على الدفع. ويجب أن يحترم أي تعديل على العملات غير المستخدمة القانون المطبق وحقوقك الإلزامية.',
        'تخضع أرباح المرافقين الظاهرة في التطبيق لقواعد المرافقين المعروضة فيه، وقد يُعلّق صرفها أثناء التحقيق في احتيال أو مخالفة.',
      ]] },
      { heading: 'إغلاق الحساب وتغيير المنطقة والسحب', body: [
        `للطلب الموثّق لإغلاق الحساب فترة تراجع مدتها 7 أيام يمكن إلغاؤه خلالها. تمنع الطلبات الجارية أو غير المسوّاة والمدفوعات أو السحوبات المعلّقة والأموال المحجوزة تأكيد الطلب وإتمام الإغلاق، وكذلك وجود طلب تغيير منطقة قيد المراجعة. إذا كان عليك مبلغ مستحق من العملات أو كنت مالك وكالة، فتواصل مع الدعم أولاً. يمكن للحسابات المحظورة أو المقيّدة بسبب المخاطر استخدام إجراءات التحقق والطلب نفسها؛ ولا يرفع الطلب القيود. يمكنك طلب إغلاق الحساب من التطبيق عبر «الإعدادات» ثم «حذف الحساب»، أو بمراسلة ${E} من بريدك المسجل.`,
        'عند سريان إغلاق الحساب، يُلغى الرصيد المتبقي من جميع العملات وجميع الألماس غير المسحوب. ولا يسقط ذلك أي استرداد أو وسيلة إنصاف يفرضها القانون المطبق. وبعد سريان إغلاق الحساب، ستُزال نصوص المنشورات والتعليقات والتقييمات التي نشرتها وكذلك نصوص رسائل الدردشة التي أرسلتها، وسيرى المشاركون الآخرون إشعاراً بالحذف في محادثاتهم.',
        'لا يغيّر منطقة حسابك إلا الموظفون المخوّلون. تُحوّل العملات حسب نسبة سعر العملة المضافة في أصغر باقة شحن في كل منطقة مع التقريب لأسفل، ويُصفّر الماس. تغيير لغة العرض لا يغيّر المنطقة.',
        'السحب بعملة USDT غير متاح حالياً. أرقام تحويل الألماس إلى الدولار المعروضة عروض حسابية وليست وعداً بالدفع بعملة USDT. عند إتاحة السحب، تُعرض الشبكة المدعومة ومتطلبات العنوان وسعر التحويل والحد الأدنى والزيادات والرسوم قبل التأكيد؛ ولا يضمن العرض رسوم الشبكة.',
      ] },
      { heading: 'السلوك المحظور', body: [
        'لا يجوز لك:',
        [
          'مضايقة المستخدمين الآخرين أو تهديدهم أو التمييز ضدهم أو الإساءة إليهم.',
          'نشر محتوى جنسي أو عنيف أو يحض على الكراهية أو غير قانوني أو ينتهك حقوق الآخرين.',
          'انتحال شخصية الآخرين أو تقديم معلومات كاذبة.',
          'الاحتيال أو إساءة استخدام الدفع أو الاسترداد، أو تداول العملات أو الحسابات خارج Le3eb.',
          'الاتفاق على الدفع خارج Le3eb للتحايل على نظام الطلبات.',
          'استخدام الغش أو الروبوتات أو الأدوات الآلية، أو التدخل في أمان Le3eb أو تشغيله.',
          'استخدام Le3eb إذا كان عمرك أقل من 18 عاماً، أو مساعدة من هم دون 18 عاماً على استخدامه.',
        ],
      ] },
      { heading: 'المحتوى الخاص بك', body: [
        'تحتفظ بملكية المحتوى الذي تنشره، وتمنحنا ترخيصاً غير حصري وعالمياً ومجانياً لاستضافته وعرضه ومشاركته بالقدر اللازم لتشغيل Le3eb. ويجوز لنا إزالة المحتوى المخالف لهذه الشروط.',
      ] },
      { heading: 'التعليق والإنهاء', body: [
        `يجوز لنا توجيه تحذير، أو تقييد الميزات، أو تعليق حسابك أو إغلاقه إذا خالفت هذه الشروط، أو اشتبهنا في احتيال، أو اقتضى القانون ذلك، وسنبلغك بالسبب عند الاقتضاء. إذا رأيت أننا أخطأنا، فتواصل مع ${E}. ويمكنك التوقف عن استخدام Le3eb في أي وقت وطلب حذف حسابك.`,
      ] },
      { heading: 'إخلاء المسؤولية وحدودها', body: [
        "يُقدَّم Le3eb \"كما هو\" و\"حسب توافره\"؛ ولا نضمن استمرارية الخدمة أو خلوها من الأخطاء أو نتائج معينة في الألعاب. بالقدر الذي يسمح به القانون، نستبعد الخسائر غير المباشرة أو التبعية، ونحدد مسؤوليتنا الإجمالية بالمبلغ الأعلى بين إنفاقك على Le3eb خلال الشهر الواحد السابق للمطالبة و100 دولار أمريكي. لا تسري هذه الاستثناءات أو هذا الحد على الوفاة أو الإصابة الشخصية الناجمة عن إهمالنا، أو الاحتيال أو التدليس، أو أي مسؤولية أخرى لا يسمح القانون باستبعادها أو تقييدها. ولا تتأثر حقوقك الإلزامية كمستهلك، بما فيها الحقوق بموجب القانون المحلي المطبق.",
      ] },
      { heading: 'القانون الواجب التطبيق وحل النزاعات', body: [
        "تخضع هذه الشروط لقوانين سنغافورة، وتختص محاكم سنغافورة بالنزاعات، مع مراعاة أي حق إلزامي لك في رفع دعوى أمام محكمة مختصة أخرى، بما فيها محاكم مكان إقامتك. تبقى الحماية المحلية الإلزامية للمستهلك سارية. يمكنك التواصل عبر support@le3eb.club لمحاولة حل ودي، دون أن يمنعك ذلك من ممارسة حقوقك القانونية.",
      ] },
      { heading: 'التغييرات على الشروط', body: [
        'قد نحدّث هذه الشروط. وإذا أجرينا تغييرات جوهرية، فسنبلغك داخل التطبيق أو بالبريد الإلكتروني قبل سريانها. ويُعد استمرارك في استخدام Le3eb بعد سريان التغييرات قبولاً للشروط المحدثة.',
      ] },
      { heading: 'تواصل معنا', body: [`للأسئلة المتعلقة بهذه الشروط: ${O}، ${E}.`] },
    ],
  },
  tr: {
    privacy: 'Gizlilik Politikası', terms: 'Hizmet Şartları', home: 'Ana Sayfa', language: 'Dil',
    notice: 'Taslak — yayımlanmadan önce sahibinin incelemesi bekleniyor.',
    operatorLabel: 'İşletmeci', contactLabel: 'İletişim e-postası', effectiveLabel: 'Yürürlük tarihi',
    effectivePending: 'Resmi yayına alındığı tarihte yürürlüğe girer',
    privacySections: [
      { heading: 'Bu politika hakkında', body: [
        `Le3eb, ${O} ("biz") tarafından işletilmektedir. Bu Gizlilik Politikası, Le3eb uygulamasını ve web sitesini kullandığınızda hangi bilgileri topladığımızı, neden topladığımızı, bunları nasıl kullandığımızı ve paylaştığımızı ve sahip olduğunuz seçenekleri açıklar. Le3eb'i kullanarak bu politikayı okuduğunuzu kabul etmiş olursunuz.`,
      ] },
      { heading: 'Topladığımız bilgiler', body: [
        'Bize verdiğiniz bilgiler:',
        [
          'Hesap bilgileri: e-posta adresi, parola (yalnızca korumalı biçimde saklanır), takma ad, profil fotoğrafı, cinsiyet, ülke ve doğum tarihi.',
          'Oyun arkadaşı hizmeti sunuyorsanız oyunlar, seviye, fiyatlar ve kısa tanıtım gibi profil bilgileri.',
          'İçerik ve iletişim: mesajlar, gönderiler, yorumlar, değerlendirmeler, şikâyetler, uyuşmazlık belgeleri ve destek talepleri.',
        ],
        'Le3eb\'i kullanırken oluşan bilgiler:',
        [
          'Satın almalar ve siparişler: jeton satın alımları, siparişler, jeton bakiyesi ve işlem geçmişi. Bir uygulama mağazasından satın alırsanız kart bilgileriniz o mağazanın gizlilik politikasına göre işlenir.',
          'Cihaz ve kullanım bilgileri: cihaz tanımlayıcısı, uygulama sürümü, dil ayarı, kayıt verileri ve çökme veya hata raporları.',
        ],
        'Google ile girişten gelen bilgiler: Google ile giriş yapmayı seçerseniz Google, e-posta adresinizi ve bir hesap tanımlayıcısını bizimle paylaşır. Google parolanızı hiçbir zaman almayız.',
      ] },
      { heading: 'Bilgilerinizi nasıl kullanırız', body: [[
        'Hesabınızı oluşturmak, korumak ve giriş yapmanızı sağlamak için; buna e-postayla doğrulama kodu göndermek de dahildir.',
        'Oyuncuları oyun arkadaşlarıyla buluşturmak, siparişleri işlemek, jeton bakiyelerini yönetmek ve uyuşmazlıkları çözmek için.',
        'Herkese açık profilinizi ve içeriklerinizi diğer kullanıcılara göstermek için.',
        'Topluluğu güvende tutmak için: dolandırıcılığı ve kötüye kullanımı önlemek, şikâyetleri incelemek ve Hizmet Şartlarını uygulamak.',
        'Destek taleplerini yanıtlamak ve hizmet bildirimleri göndermek için.',
        'Sorunları gidermek ve Le3eb\'i geliştirmek için.',
        'Yasal yükümlülüklere uymak için.',
      ]] },
      { heading: 'Bilgilerinizi kimlerle paylaşırız', body: [
        'Kişisel bilgilerinizi satmayız. Yalnızca aşağıdaki durumlarda paylaşırız:',
        [
          'Bizim adımıza çalışan hizmet sağlayıcılar: e-posta hizmetleri (doğrulama kodları ve bildirimler göndermek için), bulut barındırma ve depolama hizmetleri (hesap verilerini ve profil fotoğraflarını saklamak için) ve hata izleme hizmetleri (sorunları bulup gidermek için). Bu sağlayıcılar bilgileri yalnızca bize bu hizmetleri sunmak için kullanabilir.',
          'Google ile giriş yapmayı seçtiğinizde Google.',
          'Satın almalarınızı ve iadelerinizi işleyen uygulama mağazaları (Apple App Store ve Google Play gibi).',
          'Diğer kullanıcılar: takma adınız, profil fotoğrafınız, cinsiyetiniz, ülkeniz, oyun arkadaşı profiliniz ve yayımladığınız gönderiler ile değerlendirmeler başkalarına görünür. Mesajlar, gönderdiğiniz kişilere görünür.',
          'Kanunen gerekli olduğunda veya kullanıcılarımızın, kamunun ya da bizim haklarımızı, mülkiyetimizi veya güvenliğimizi korumak için gerektiğinde yetkili makamlar veya diğer taraflar.',
          'Le3eb bir birleşme, devralma veya varlık satışına konu olursa, bu politikaya tabi olmak üzere halef kuruluş.',
        ],
      ] },
      { heading: 'Bilgileri ne kadar süre saklarız', body: [
        "Hesap kapatıldıktan sonra hesap profili bilgilerini 30 gün içinde sileriz. Güvenlik ve dolandırıcılıkla mücadele kayıtları 1 yıl, işlem ve mali kayıtlar 5 yıl saklanır. Bu istisnalar tüm profil bilgilerinin bu süreler boyunca saklanacağı anlamına gelmez. Hukuk belirli kayıtların daha uzun tutulmasını gerektirirse yalnızca gerekli kayıtları zorunlu süre boyunca saklarız.",
      ] },
      { heading: 'Haklarınız ve seçenekleriniz', body: [[
        'Erişim: Bilgilerinizin çoğunu uygulamada görebilir veya bizden bir kopyasını isteyebilirsiniz.',
        'Düzeltme: Profilinizi uygulamada düzenleyebilir veya bilgilerinizin düzeltilmesini isteyebilirsiniz.',
        `Silme: Hesabınızı uygulamada Ayarlar > Hesabı sil yolundan, hesap e-postanıza gönderilen kodla onaylayarak silebilirsiniz. Ayrıca kayıtlı e-posta adresinizden ${E} adresine yazabilirsiniz. Doğrulanmış taleplerde, talebi iptal edebileceğiniz 7 günlük vazgeçme süresi vardır. Devam eden veya hesaplaşması tamamlanmamış siparişler, bekleyen ödemeler veya çekimler ya da bloke tutarlar varken talep onaylanamaz veya silme tamamlanamaz; bekleyen bir bölge değişikliği talebi de buna engeldir. Ödenmemiş jeton borcunuz varsa veya bir ajansın sahibiyseniz önce destek ekibiyle iletişime geçin. Yasaklı veya risk nedeniyle kısıtlı hesaplar aynı kimlik doğrulama ve başvuru sürecini kullanabilir; başvuru bu kısıtlamaları kaldırmaz. Hesap silme işlemi yürürlüğe girdiğinde yayımladığınız gönderilerin, yorumların ve değerlendirmelerin metinleri ile sizin gönderdiğiniz sohbet mesajlarının metinleri kaldırılır ve diğer katılımcıların konuşmalarında bir silinme bildirimi gösterilir.`,
        'Yaşadığınız yere bağlı olarak belirli işlemelere itiraz etme veya bunları kısıtlatma, veri taşınabilirliği, rızanızı geri çekme ve yerel veri koruma otoritesine şikâyette bulunma haklarınız da olabilir.',
        'Talebinizi yürürlükteki hukukun öngördüğü süre içinde yanıtlarız; öncesinde kimliğinizi doğrulamamız gerekebilir.',
      ]] },
      { heading: 'Yaş şartı', body: [
        'Le3eb yalnızca 18 yaş ve üzeri kişiler içindir; 18 yaşından küçükler Le3eb\'i kullanamaz. 18 yaşından küçük kişilerden bilerek bilgi toplamayız; bunu öğrenirsek ilgili hesabı ve bilgilerini sileriz.',
      ] },
      { heading: 'Yurt dışına aktarım', body: [
        'Biz ve hizmet sağlayıcılarımız bilgilerinizi yaşadığınız ülke dışındaki, veri koruma kuralları farklı olabilecek ülkelerde saklayabilir ve işleyebiliriz. Bilgileri aktarırken, bu politikada açıklandığı şekilde korunmaları için sözleşmesel güvenceler gibi uygun önlemler alırız.',
      ] },
      { heading: 'Güvenlik', body: [
        'Bilgilerinizi korumak için makul teknik ve idari önlemler kullanırız. Hiçbir iletim veya depolama yöntemi tamamen güvenli değildir; bu nedenle parolanızı gizli tutun ve yetkisiz erişimden şüphelenirseniz bize hemen bildirin.',
      ] },
      { heading: 'Politika değişiklikleri', body: [
        'Bu politikayı zaman zaman güncelleyebiliriz. Sayfanın üst kısmındaki yürürlük tarihi son değişikliği gösterir. Önemli değişikliklerde, yürürlüğe girmeden önce sizi uygulama içinde veya e-postayla bilgilendiririz.',
      ] },
      { heading: 'Bize ulaşın', body: [`Bu politika veya bilgilerinizle ilgili soru ve talepleriniz için ${O} ile ${E} adresinden iletişime geçin.`] },
    ],
    termsSections: [
      { heading: 'Şartların kabulü', body: [
        `Bu Hizmet Şartları, sizinle Le3eb'in işletmecisi ${O} ("biz") arasında bir sözleşmedir. Hesap oluşturarak veya Le3eb'i kullanarak bu şartları ve Gizlilik Politikamızı kabul etmiş olursunuz. Kabul etmiyorsanız Le3eb'i kullanmayın.`,
      ] },
      { heading: 'Hesabınız', body: [[
        'Hesap oluşturmak veya Le3eb\'i kullanmak için en az 18 yaşında olmalısınız.',
        'Doğru bilgi verin ve güncel tutun. Her hesap yalnızca bir kişiye aittir; satılamaz, devredilemez veya paylaşılamaz.',
        'Parolanızı ve giriş yöntemlerinizi güvende tutun. Hesabınızdaki etkinliklerden siz sorumlusunuz; yetkisiz kullanımdan şüphelenirseniz bize hemen bildirin.',
      ]] },
      { heading: 'Oyun arkadaşı hizmetleri', body: [
        'Le3eb, oyuncuları kendileriyle çevrim içi oyun oynayan oyun arkadaşlarıyla buluşturur. Oyun arkadaşları bağımsız kullanıcılardır; çalışanlarımız veya temsilcilerimiz değildir ve sundukları hizmetlerden kendileri sorumludur.',
        [
          'Oyun arkadaşı hizmetleri yalnızca çevrim içi oyun arkadaşlığıyla sınırlıdır. Yüz yüze buluşmalar, cinsel veya romantik hizmetler, kumar, oyun kurallarını ihlal eden hesap yükseltme ve her türlü yasa dışı hizmet yasaktır.',
          'Siparişin jeton cinsinden fiyatı onaylamadan önce gösterilir. Jetonlar sipariş verildiğinde ayrılır ve sipariş tamamlandıktan sonra uygulamada gösterilen sipariş kurallarına göre oyun arkadaşına ödenir.',
          'Sipariş iptal edilirse veya bir uyuşmazlık lehinize sonuçlanırsa ayrılan jetonlar bakiyenize iade edilir. Uyuşmazlıklarda kararımızı elimizdeki bilgilere dayanarak veririz.',
          'Oyun arkadaşları hizmeti açıklandığı gibi sunmalı, tüm kullanıcılar dürüst puan ve değerlendirme vermelidir.',
        ],
      ] },
      { heading: 'Jetonlar ve satın almalar', body: [[
        'Jetonlar yalnızca Le3eb içinde kullanılan sanal öğelerdir. Para değildir, nakit değeri yoktur; nakde çevrilemez, satılamaz veya Le3eb dışına aktarılamaz.',
        'Jeton satın alma sunulduğunda, kullanılabilen satın alma yöntemi ve fiyat onaydan önce gösterilir. Uygulama mağazası alımlarına yapılan atıf, bu web sitesinde şu anda mağaza ödemesi bulunduğu anlamına gelmez.',
        'Bir uygulama mağazasından satın alırsanız iade talepleri o mağazanın kurallarına ve uygulanabilir hukuka tabidir. Satın alımın kesin olduğu yönündeki hiçbir ifade, hukukun zorunlu tuttuğu iade veya diğer çözüm haklarını ortadan kaldırmaz.',
        'Hata, dolandırıcılık, iade veya ters ibrazdan kaynaklanan jeton bakiyelerini düzeltebiliriz. Kullanılmamış jetonlara ilişkin her düzeltme, uygulanabilir hukuka ve emredici haklarınıza uygun olmalıdır.',
        'Uygulamada gösterilen oyun arkadaşı kazançları, uygulamadaki oyun arkadaşı kurallarına tabidir ve dolandırıcılık ya da ihlal incelemesi sürerken bekletilebilir.',
      ]] },
      { heading: 'Hesap kapatma, bölge değişikliği ve çekimler', body: [
        `Doğrulanmış hesap kapatma taleplerinde, talebin iptal edilebildiği 7 günlük vazgeçme süresi vardır. Devam eden veya hesaplaşması tamamlanmamış siparişler, bekleyen ödemeler veya çekimler ya da bloke tutarlar talebin onaylanmasını ve kapatmanın tamamlanmasını engeller; bekleyen bir bölge değişikliği talebi de buna engeldir. Ödenmemiş jeton borcunuz varsa veya bir ajansın sahibiyseniz önce destek ekibiyle iletişime geçin. Yasaklı veya risk nedeniyle kısıtlı hesaplar aynı doğrulama ve başvuru sürecini kullanabilir; başvuru kısıtlamaları kaldırmaz. Hesap kapatma talebini uygulamada Ayarlar > Hesabı sil yolundan veya kayıtlı e-posta adresinizden ${E} adresine yazarak iletebilirsiniz.`,
        'Hesap kapatma yürürlüğe girdiğinde, kalan tüm jetonlar ile çekilmemiş tüm elmaslar geçersiz olur. Bu, uygulanabilir hukukun zorunlu tuttuğu iade veya diğer çözüm haklarını ortadan kaldırmaz. Hesap kapatma yürürlüğe girdiğinde yayımladığınız gönderilerin, yorumların ve değerlendirmelerin metinleri ile sizin gönderdiğiniz sohbet mesajlarının metinleri de kaldırılır ve diğer katılımcıların konuşmalarında bir silinme bildirimi gösterilir.',
        'Hesap bölgenizi yalnızca yetkili personel değiştirebilir. Jetonlar iki bölgedeki en küçük pakette hesaba geçen jeton başına fiyat oranıyla çevrilir ve aşağı yuvarlanır. Elmaslar sıfırlanır. Görüntüleme dili bölgeyi değiştirmez.',
        'USDT çekimleri şu anda kullanılamaz. Gösterilen elmas-dolar tutarları hesaplama teklifidir; USDT ödeme taahhüdü değildir. Çekimler kullanılabilir olduğunda desteklenen ağ, adres şartları, dönüşüm oranı, alt sınır, artış adımları ve ücretler onaydan önce gösterilir; ağ ücretleri bir teklifle garanti edilmez.',
      ] },
      { heading: 'Yasak davranışlar', body: [
        'Şunları yapamazsınız:',
        [
          'Diğer kullanıcıları taciz etmek, tehdit etmek, ayrımcılığa uğratmak veya onlara hakaret etmek.',
          'Cinsel, şiddet içeren, nefret söylemi barındıran, yasa dışı veya başkalarının haklarını ihlal eden içerik paylaşmak.',
          'Başkalarının kimliğine bürünmek veya yanlış bilgi vermek.',
          'Dolandırıcılık yapmak, ödemeleri veya iadeleri kötüye kullanmak ya da jeton veya hesapları Le3eb dışında alıp satmak.',
          'Sipariş sürecini atlatmak için Le3eb dışında ödeme ayarlamak.',
          'Hile, bot veya otomatik araçlar kullanmak ya da Le3eb\'in güvenliğine veya işleyişine müdahale etmek.',
          '18 yaşından küçükken Le3eb\'i kullanmak veya 18 yaşından küçüklerin kullanmasına yardım etmek.',
        ],
      ] },
      { heading: 'İçerikleriniz', body: [
        'Paylaştığınız içeriklerin sahibi siz olarak kalırsınız. Le3eb\'i işletmek için gerektiği ölçüde bu içerikleri barındırmamız, göstermemiz ve paylaşmamız için bize münhasır olmayan, dünya çapında ve ücretsiz bir lisans verirsiniz. Bu şartlara aykırı içerikleri kaldırabiliriz.',
      ] },
      { heading: 'Askıya alma ve fesih', body: [
        `Bu şartları ihlal etmeniz, dolandırıcılıktan şüphelenmemiz veya kanunen gerekmesi hâlinde sizi uyarabilir, özellikleri kısıtlayabilir, hesabınızı askıya alabilir veya kapatabiliriz; uygun olduğunda gerekçesini bildiririz. Hata yaptığımızı düşünüyorsanız ${E} adresine yazın. Le3eb'i istediğiniz zaman kullanmayı bırakabilir ve hesabınızın silinmesini isteyebilirsiniz.`,
      ] },
      { heading: 'Sorumluluk reddi ve sınırlandırılması', body: [
        "Le3eb \"olduğu gibi\" ve \"mevcut olduğu şekilde\" sunulur; kesintisiz veya hatasız hizmet ya da belirli oyun sonuçları garanti edilmez. Hukukun izin verdiği ölçüde dolaylı veya sonuç olarak ortaya çıkan zararları kapsam dışında tutarız ve toplam sorumluluğumuzu, talepten önceki bir ay içinde Le3eb üzerinde harcadığınız tutar ile 100 ABD doları tutarından yüksek olanıyla sınırlarız. Bu istisnalar ve üst sınır; ihmalimizden kaynaklanan ölüm veya bedensel yaralanma, dolandırıcılık veya hileli yanlış beyan ya da hukuken hariç tutulamayan veya sınırlandırılamayan diğer sorumluluklar için geçerli değildir. Uygulanabilir yerel hukuk kapsamındakiler dahil emredici tüketici haklarınız saklıdır.",
      ] },
      { heading: 'Uygulanacak hukuk ve uyuşmazlıklar', body: [
        "Bu şartlar Singapur hukukuna tabidir ve uyuşmazlıklarda Singapur mahkemeleri yetkilidir. Yaşadığınız yerdeki mahkemeler dahil başka bir yetkili mahkemeye başvurmaya ilişkin emredici haklarınız saklıdır. Yerel hukukun emredici tüketici korumaları geçerliliğini korur. Dostane çözüm aramak için support@le3eb.club adresine yazabilirsiniz; bu, yasal haklarınızı kullanmanızı engellemez.",
      ] },
      { heading: 'Şartlardaki değişiklikler', body: [
        'Bu şartları güncelleyebiliriz. Önemli değişikliklerde, yürürlüğe girmeden önce sizi uygulama içinde veya e-postayla bilgilendiririz. Değişiklikler yürürlüğe girdikten sonra Le3eb\'i kullanmaya devam etmeniz güncellenmiş şartları kabul ettiğiniz anlamına gelir.',
      ] },
      { heading: 'Bize ulaşın', body: [`Bu şartlarla ilgili sorularınız için: ${O}, ${E}.`] },
    ],
  },
};
