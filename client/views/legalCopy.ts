// User-facing legal text. Draft pending owner review: the notice at the top of each page stays until approved.
// A section body is a list of paragraphs; a nested array renders as a bullet list.
export type LegalSection = { heading: string; body: Array<string | string[]> };
export type LegalLanguage = 'en' | 'zh-CN' | 'ar' | 'tr';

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
          'Purchases and orders: coin purchases, orders, coin balance and transaction history. Payment card details are handled by the app store; we do not receive them.',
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
        'We keep your information for as long as your account is active. When you delete your account, we delete or anonymize your personal information within a reasonable period, except for information we must keep to meet legal, tax or accounting obligations, to resolve disputes, or to prevent fraud (for example, transaction records). Backup copies are removed as backups expire on a regular cycle.',
      ] },
      { heading: 'Your rights and choices', body: [[
        'Access: you can view most of your information in the app, or ask us for a copy.',
        'Correction: you can edit your profile in the app, or ask us to correct information.',
        `Deletion: you can ask us to delete your account and personal information by emailing ${E} from your registered email address.`,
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
        'Coins are purchased through app stores at the prices shown at the time of purchase. Purchases are final once completed.',
        'Refunds are handled by the app store you purchased from, under its refund rules, and as required by applicable law.',
        'We may correct coin balances that result from errors, fraud, refunds or chargebacks. Unused coins may be lost if your account is closed for breaking these terms.',
        'Companion earnings shown in the app are subject to the companion rules shown in the app and may be withheld while fraud or a violation is investigated.',
      ]] },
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
        'Le3eb is provided "as is" and "as available". We do not guarantee that it will always be available or error-free, and we are not responsible for the conduct of users or companions. To the extent permitted by law, we are not liable for indirect or consequential losses, and our total liability to you is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits any liability that cannot be limited under applicable law, or your mandatory consumer rights.',
      ] },
      { heading: 'Governing law and disputes', body: [
        `These terms are governed by the laws of the place where ${O} is established, without regard to conflict-of-law rules. Mandatory consumer protection laws of your country of residence still apply. Before starting any formal claim, please contact us at ${E} so we can try to resolve the issue informally.`,
      ] },
      { heading: 'Changes to these terms', body: [
        'We may update these terms. If we make material changes, we will notify you in the app or by email before they take effect. If you continue to use Le3eb after the changes take effect, you accept the updated terms.',
      ] },
      { heading: 'Contact us', body: [`Questions about these terms: ${O}, ${E}.`] },
    ],
  },
  'zh-CN': {
    privacy: '隐私政策', terms: '服务条款', home: '首页', language: '语言',
    notice: '草稿：发布前须经主人审定。',
    operatorLabel: '运营主体', contactLabel: '联系邮箱', effectiveLabel: '生效日期',
    effectivePending: '正式上线之日起生效',
    privacySections: [
      { heading: '关于本政策', body: [
        `Le3eb 由 ${O}（下称“我们”）运营。本隐私政策说明你使用 Le3eb 应用和网站时，我们收集哪些信息、为什么收集、如何使用和共享，以及你拥有的选择。使用 Le3eb 即表示你已了解本政策。`,
      ] },
      { heading: '我们收集的信息', body: [
        '你提供给我们的信息：',
        [
          '账号信息：邮箱地址、密码（仅以加密保护形式保存）、昵称、头像、性别、国家/地区和出生日期。',
          '如果你提供陪玩服务：游戏、段位、价格和个人简介等陪玩资料。',
          '内容与沟通：消息、动态、评论、评价、举报、争议材料和客服请求。',
        ],
        '你使用 Le3eb 时产生的信息：',
        [
          '购买与订单：金币购买、订单、金币余额和交易记录。支付卡信息由应用商店处理，我们不会获得。',
          '设备与使用信息：设备标识、应用版本、语言设置、日志数据，以及崩溃或错误报告。',
        ],
        '来自 Google 登录的信息：如果你选择用 Google 登录，Google 会向我们提供你的邮箱地址和账号标识。我们不会获得你的 Google 密码。',
      ] },
      { heading: '我们如何使用信息', body: [[
        '创建并保护你的账号、让你登录，包括通过邮件发送验证码。',
        '为玩家匹配陪玩、处理订单、维护金币余额和处理争议。',
        '向其他用户展示你的公开资料和内容。',
        '维护社区安全：防范欺诈和滥用、处理举报、执行服务条款。',
        '回复客服请求、发送服务通知。',
        '修复问题、改进 Le3eb。',
        '履行法律义务。',
      ]] },
      { heading: '我们与谁共享信息', body: [
        '我们不会出售你的个人信息，仅在以下情况共享：',
        [
          '代表我们提供服务的服务商：邮件服务（发送验证码和通知）、云托管与云存储服务（保存账号数据和头像）、错误监控服务（发现并修复问题）。它们只能为向我们提供这些服务而使用信息。',
          '你选择用 Google 登录时的 Google。',
          '应用商店（如 Apple App Store 和 Google Play），由其处理你的购买和退款。',
          '其他用户：你的昵称、头像、性别、国家/地区、陪玩资料以及你发布的动态和评价对他人可见；消息对收件人可见。',
          '法律要求时，或为保护用户、公众或我们的权利、财产或安全时，向主管机关或其他相关方提供。',
          '如 Le3eb 发生合并、收购或资产出售，向继受方提供，并继续受本政策约束。',
        ],
      ] },
      { heading: '信息保存期限', body: [
        '在你的账号有效期间，我们会保存你的信息。你删除账号后，我们会在合理期限内删除或匿名化你的个人信息；但为履行法律、税务或会计义务、处理争议或防范欺诈而必须保留的信息（例如交易记录）除外。备份副本会随备份定期过期而清除。',
      ] },
      { heading: '你的权利与选择', body: [[
        '查看：你可以在应用中查看大部分信息，也可以向我们索取副本。',
        '更正：你可以在应用中编辑个人资料，也可以请我们更正信息。',
        `删除：你可以用注册邮箱发送邮件至 ${E}，要求删除账号及个人信息。`,
        '根据你所在地的法律，你还可能有权反对或限制某些处理、要求数据可携、撤回同意，以及向当地数据保护机构投诉。',
        '我们会在适用法律要求的期限内答复，答复前可能需要核实你的身份。',
      ]] },
      { heading: '年龄要求', body: [
        'Le3eb 仅供年满 18 周岁的人使用，未满 18 周岁不得使用。我们不会故意收集未满 18 周岁者的信息；一经发现，我们会删除相关账号及其信息。',
      ] },
      { heading: '跨境传输', body: [
        '我们和我们的服务商可能在你所在国家/地区以外存储和处理你的信息，这些地方的数据保护法律可能与你所在地不同。传输信息时，我们会采取合同保障等适当措施，按本政策保护你的信息。',
      ] },
      { heading: '信息安全', body: [
        '我们采取合理的技术和管理措施保护你的信息。但任何传输或存储方式都无法做到绝对安全，请妥善保管密码；如怀疑账号被盗用，请立即告知我们。',
      ] },
      { heading: '政策变更', body: [
        '我们可能不时更新本政策，本页顶部的生效日期表示最近一次变更。如有重大变更，我们会在生效前通过应用内通知或邮件告知你。',
      ] },
      { heading: '联系我们', body: [`如对本政策或你的信息有疑问或请求，请联系 ${O}：${E}。`] },
    ],
    termsSections: [
      { heading: '接受条款', body: [
        `本服务条款是你与 Le3eb 运营方 ${O}（下称“我们”）之间的协议。创建账号或使用 Le3eb，即表示你同意本条款和我们的隐私政策。如不同意，请勿使用 Le3eb。`,
      ] },
      { heading: '账号', body: [[
        '你必须年满 18 周岁才能注册账号或使用 Le3eb。',
        '请提供真实信息并及时更新。每个账号仅限一人使用，不得出售、转让或共用。',
        '请妥善保管密码和登录方式。你需对账号下的活动负责；如怀疑账号被盗用，请立即告知我们。',
      ]] },
      { heading: '陪玩服务', body: [
        'Le3eb 为玩家和陪玩牵线，陪玩与玩家一起在线玩游戏。陪玩是独立用户，不是我们的员工或代理人，并对其提供的服务负责。',
        [
          '陪玩服务仅限线上游戏陪伴。禁止线下见面、色情或情感服务、赌博、违反游戏规则的代练，以及任何违法服务。',
          '确认订单前会显示以金币计的价格。下单时相应金币会被冻结，订单完成后按应用内显示的订单规则支付给陪玩。',
          '订单取消或争议裁定对你有利时，冻结的金币退回你的金币余额。我们根据所掌握的信息处理争议。',
          '陪玩须按描述提供服务，所有用户须如实评分和评价。',
        ],
      ] },
      { heading: '金币与充值', body: [[
        '金币是仅在 Le3eb 内使用的虚拟物品，不是货币，没有现金价值，不能兑换现金、出售或转移到 Le3eb 之外。',
        '金币通过应用商店购买，价格以购买时显示为准。购买完成后不可撤销。',
        '退款由你购买所用的应用商店按其退款规则处理，并遵守适用法律的要求。',
        '因错误、欺诈、退款或拒付造成的金币余额，我们可以予以更正。如账号因违反本条款被关闭，未使用的金币可能作废。',
        '应用中显示的陪玩收益适用应用内显示的陪玩规则；在调查欺诈或违规期间可能暂缓发放。',
      ]] },
      { heading: '禁止行为', body: [
        '你不得：',
        [
          '骚扰、威胁、歧视或辱骂其他用户。',
          '发布色情、暴力、仇恨、违法或侵犯他人权利的内容。',
          '冒充他人或提供虚假信息。',
          '欺诈、滥用支付或退款，或在 Le3eb 之外交易金币或账号。',
          '在 Le3eb 之外私下付款以绕过订单流程。',
          '使用外挂、机器人或自动化工具，或干扰 Le3eb 的安全和运行。',
          '未满 18 周岁使用 Le3eb，或帮助未满 18 周岁者使用。',
        ],
      ] },
      { heading: '你的内容', body: [
        '你保留所发布内容的所有权，并授予我们非独占、全球范围、免使用费的许可，在运营 Le3eb 所需范围内存储、展示和分享这些内容。违反本条款的内容我们可以删除。',
      ] },
      { heading: '封禁与终止', body: [
        `如你违反本条款、我们怀疑存在欺诈或法律要求，我们可以警告、限制功能、暂停或关闭你的账号，并在适当时告知原因。如认为处理有误，请联系 ${E}。你可以随时停止使用 Le3eb 并要求删除账号。`,
      ] },
      { heading: '免责与责任限制', body: [
        'Le3eb 按“现状”和“现有”基础提供。我们不保证服务始终可用或没有错误，也不对用户或陪玩的行为负责。在法律允许的范围内，我们不对间接或附带损失承担责任，对你的全部责任以你在索赔前 12 个月内向我们支付的金额为限。本条款不限制依法不得限制的责任，也不影响你作为消费者的强制性权利。',
      ] },
      { heading: '法律适用与争议解决', body: [
        `本条款适用 ${O} 设立地的法律，不适用其冲突法规则；你居住国的强制性消费者保护法律仍然适用。在提起正式索赔前，请先通过 ${E} 联系我们，以便尝试友好解决。`,
      ] },
      { heading: '条款变更', body: [
        '我们可能更新本条款。如有重大变更，我们会在生效前通过应用内通知或邮件告知你。变更生效后继续使用 Le3eb，即表示你接受更新后的条款。',
      ] },
      { heading: '联系我们', body: [`对本条款有疑问，请联系 ${O}：${E}。`] },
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
          'المشتريات والطلبات: شراء العملات، والطلبات، ورصيد العملات، وسجل المعاملات. يتولى متجر التطبيقات معالجة بيانات بطاقة الدفع، ولا نتلقاها.',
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
        'نحتفظ بمعلوماتك طالما كان حسابك نشطاً. عند حذف حسابك، نحذف معلوماتك الشخصية أو نجعلها مجهولة الهوية خلال مدة معقولة، باستثناء المعلومات التي يلزمنا الاحتفاظ بها للوفاء بالتزامات قانونية أو ضريبية أو محاسبية، أو لحل النزاعات، أو لمنع الاحتيال (مثل سجلات المعاملات). وتُزال النسخ الاحتياطية عند انتهاء صلاحيتها ضمن دورة منتظمة.',
      ] },
      { heading: 'حقوقك وخياراتك', body: [[
        'الاطلاع: يمكنك عرض معظم معلوماتك في التطبيق أو طلب نسخة منها.',
        'التصحيح: يمكنك تعديل ملفك الشخصي في التطبيق أو طلب تصحيح معلوماتك.',
        `الحذف: يمكنك طلب حذف حسابك ومعلوماتك الشخصية بمراسلة ${E} من بريدك الإلكتروني المسجل.`,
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
        'تُشترى العملات عبر متاجر التطبيقات بالأسعار المعروضة وقت الشراء، وتُعد عمليات الشراء نهائية بعد إتمامها.',
        'يتولى متجر التطبيقات الذي اشتريت منه معالجة طلبات الاسترداد وفق قواعده، وبما يقتضيه القانون المعمول به.',
        'يجوز لنا تصحيح أرصدة العملات الناتجة عن أخطاء أو احتيال أو استرداد أو اعتراض على الدفع. وقد تُفقد العملات غير المستخدمة إذا أُغلق حسابك بسبب مخالفة هذه الشروط.',
        'تخضع أرباح المرافقين الظاهرة في التطبيق لقواعد المرافقين المعروضة فيه، وقد يُعلّق صرفها أثناء التحقيق في احتيال أو مخالفة.',
      ]] },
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
        'يُقدَّم Le3eb "كما هو" و"حسب توافره". لا نضمن أن يكون متاحاً دائماً أو خالياً من الأخطاء، ولسنا مسؤولين عن سلوك المستخدمين أو المرافقين. وبالقدر الذي يسمح به القانون، لا نتحمل المسؤولية عن الخسائر غير المباشرة أو التبعية، وتقتصر مسؤوليتنا الإجمالية تجاهك على المبلغ الذي دفعته لنا خلال الأشهر الاثني عشر السابقة للمطالبة. ولا يحد أي شيء في هذه الشروط من مسؤولية لا يجوز تقييدها قانوناً أو من حقوقك الإلزامية كمستهلك.',
      ] },
      { heading: 'القانون الواجب التطبيق وحل النزاعات', body: [
        `تخضع هذه الشروط لقوانين المكان الذي تأسست فيه ${O}، دون اعتبار لقواعد تنازع القوانين، مع بقاء قوانين حماية المستهلك الإلزامية في بلد إقامتك سارية. وقبل رفع أي مطالبة رسمية، يُرجى التواصل معنا عبر ${E} لمحاولة حل المسألة ودياً.`,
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
          'Satın almalar ve siparişler: jeton satın alımları, siparişler, jeton bakiyesi ve işlem geçmişi. Kart bilgileri uygulama mağazası tarafından işlenir; bu bilgiler bize ulaşmaz.',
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
        'Hesabınız aktif olduğu sürece bilgilerinizi saklarız. Hesabınızı sildiğinizde kişisel bilgilerinizi makul bir süre içinde siler veya anonim hâle getiririz; yasal, vergisel veya muhasebesel yükümlülükleri yerine getirmek, uyuşmazlıkları çözmek ya da dolandırıcılığı önlemek için saklamamız gereken bilgiler (örneğin işlem kayıtları) bunun dışındadır. Yedek kopyalar, yedeklerin düzenli döngüde süresi doldukça silinir.',
      ] },
      { heading: 'Haklarınız ve seçenekleriniz', body: [[
        'Erişim: Bilgilerinizin çoğunu uygulamada görebilir veya bizden bir kopyasını isteyebilirsiniz.',
        'Düzeltme: Profilinizi uygulamada düzenleyebilir veya bilgilerinizin düzeltilmesini isteyebilirsiniz.',
        `Silme: Kayıtlı e-posta adresinizden ${E} adresine yazarak hesabınızın ve kişisel bilgilerinizin silinmesini isteyebilirsiniz.`,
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
        'Jetonlar uygulama mağazaları üzerinden, satın alma anında gösterilen fiyatlarla satın alınır. Tamamlanan satın almalar kesindir.',
        'İadeler, satın alma yaptığınız uygulama mağazası tarafından kendi iade kurallarına ve yürürlükteki hukuka göre yürütülür.',
        'Hata, dolandırıcılık, iade veya ters ibrazdan kaynaklanan jeton bakiyelerini düzeltebiliriz. Hesabınız bu şartları ihlal ettiğiniz için kapatılırsa kullanılmamış jetonlarınız kaybolabilir.',
        'Uygulamada gösterilen oyun arkadaşı kazançları, uygulamadaki oyun arkadaşı kurallarına tabidir ve dolandırıcılık ya da ihlal incelemesi sürerken bekletilebilir.',
      ]] },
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
        'Le3eb "olduğu gibi" ve "mevcut olduğu şekilde" sunulur. Her zaman erişilebilir veya hatasız olacağını garanti etmeyiz ve kullanıcıların ya da oyun arkadaşlarının davranışlarından sorumlu değiliz. Hukukun izin verdiği ölçüde dolaylı veya sonuç olarak ortaya çıkan zararlardan sorumlu olmayız ve size karşı toplam sorumluluğumuz, talepten önceki 12 ay içinde bize ödediğiniz tutarla sınırlıdır. Bu şartlardaki hiçbir hüküm, kanunen sınırlandırılamayan sorumlulukları veya tüketici olarak emredici haklarınızı sınırlamaz.',
      ] },
      { heading: 'Uygulanacak hukuk ve uyuşmazlıklar', body: [
        `Bu şartlar, kanunlar ihtilafı kuralları dikkate alınmaksızın ${O}'in kurulu olduğu yerin hukukuna tabidir. İkamet ettiğiniz ülkenin emredici tüketici koruma hükümleri saklıdır. Resmî bir talepte bulunmadan önce, sorunu dostane yoldan çözmeyi denemek için lütfen ${E} adresinden bize ulaşın.`,
      ] },
      { heading: 'Şartlardaki değişiklikler', body: [
        'Bu şartları güncelleyebiliriz. Önemli değişikliklerde, yürürlüğe girmeden önce sizi uygulama içinde veya e-postayla bilgilendiririz. Değişiklikler yürürlüğe girdikten sonra Le3eb\'i kullanmaya devam etmeniz güncellenmiş şartları kabul ettiğiniz anlamına gelir.',
      ] },
      { heading: 'Bize ulaşın', body: [`Bu şartlarla ilgili sorularınız için: ${O}, ${E}.`] },
    ],
  },
};
