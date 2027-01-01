/**
 * Everyday words used by scripts/check-content-wordlist.ts. A wordlist term that matches one of these
 * in a language other than its own would block ordinary sentences, because the three lists apply together.
 * Short words dominate on purpose: they are where one language's term is most often another's plain word.
 */
export const COMMON_WORDS = {
  en: `a an the i me my we us our you your he him his she her it its they them their this that these those
    am is are was were be been being do does did done have has had will would can could shall should may might must
    and or but if so as at by for from in into of off on onto out over to up with about after again all also any
    back because before both down each even every few first get go going gone good got great here how just keep know
    last let like little long look made make many more most much need never new next no not now old one only other
    own play said same say see some still such take than then there thing think time too two under use very want
    way well what when where which while who why work yes yet day night man men boy girl kid mom dad son sun sea sky
    air ice hot cold big small red blue green black white pink gold top low high fast slow hard soft easy fun win won
    lose lost team game match rank map gun run ran hit kit bit fit sit set bet pet net wet jet pot lot dot cut put
    but bus bag bad bed bid bat cat dog cow pig hen egg tea pie jam ham oil tip tap tan ten tin ton toy try van vet
    war was wax web wit yak zip zoo add age ago aid aim arm art ask ate bar bay bee bin bow box bug buy cab can cap
    car cop cup dam den dip dry due ear eat end era eye fan far fee fig fix fly fog fox gap gas gem gym hat hay hen
    hip hop hug hut ink inn jar jaw job joy key lab lap law lay leg lid lip log mad mat mix mud mug nap nod nut oak
    odd owl pad pan paw pay pen pin pit pop pub rat raw ray rib rid rim rip rob rod row rub rug sad sat saw shy sip
    six ski spy sum tab tag tie toe tub two use via vow wag win yam yes`,
  tr: `bir bu şu o ben sen biz siz onlar ve veya ile ama fakat çünkü için gibi kadar daha en çok az da de ki mi mı mu mü
    ne kim nasıl neden nerede hangi her hiç bazı tüm bütün evet hayır var yok değil ol olan olarak oldu olur et etti
    yap yaptı gel geldi git gitti al aldı ver verdi bak baktı gör gördü de dedi iste istiyorum bil biliyorum sev
    seviyorum oyna oynuyorum kazan kaybet başla bitir gün gece sabah akşam bugün yarın dün şimdi sonra önce zaman
    saat yıl ay hafta ev iş okul yol su ekmek çay kahve yemek anne baba kardeş abi abla arkadaş dost insan adam
    kadın çocuk kız oğul el göz baş yüz kol dil diş kan can ad at ak al an as aş av ay az bal ban bas baş bel ben
    bez bin bit biz boş boy bol bul buz cam cep cin çam çan çay çek çil çok dal dam dar dil din diz don dua dur
    düz ek el em er eş et ev fal fen fil göl göç göz gül güç gün güz hal han hap har hat hav hem hep her hız hoş
    iç iki il ilk in ip iş it iyi iz kal kap kar kas kat kaş kaz kek kel kes kıl kır kış kız koç kol kor koş koy
    köy kul kum kur kuş kül lal mal mat mor muz nal nar ne net not nur ok on ot oy öl ön öz pas pay pek pil pul
    raf ray renk saç saf sağ sal san sap sar sat saz sel sen ses sık sıra sis sol son sor söz su suç sur süt şal
    şan şef şey şen tam tas tat tek tel ten tez tık tip toz tuz tül tüm tür uç un us uz üç ün üst üz var ver yan
    yap yar yas yaş yat yay yaz yedi yel yem yer yıl yok yol yön yük yüz zam zar zil zor oyun takım maç güzel
    büyük küçük yeni eski iyi kötü kolay hızlı yavaş sıcak soğuk mavi yeşil sarı siyah beyaz selam merhaba lütfen
    teşekkür tamam hadi haydi`,
  ar: `في من الى على عن مع هذا هذه ذلك تلك هو هي هم هن انا انت انتم نحن ما ماذا لماذا كيف متى اين من هل لا نعم
    لم لن ان اذا او ثم بل لكن حتى كل بعض غير بين عند قبل بعد فوق تحت امام خلف مثل قد كان كانت يكون ليس كما
    هنا هناك الان اليوم امس غدا يوم ليل نهار صباح مساء ساعة سنة شهر وقت مرة بيت باب دار ماء نار نور هواء ارض
    سماء بحر نهر جبل شمس قمر نجم ام اب اخ اخت ابن بنت ولد رجل امراة طفل صديق ناس اهل يد عين راس قلب وجه فم
    اسم رقم عمر عمل لعب لعبة فريق فوز دور حظ حب خير شر حق حل حر حي جو جد جار جاء ذهب قال قام نام اكل شرب
    كتب قرا سمع راى عرف فهم اخذ وضع فتح دخل خرج وصل رجع بدا لعب فاز خسر جيد سيئ كبير صغير جديد قديم سهل
    صعب سريع بطيء حار بارد احمر ازرق اخضر اسود ابيض مرحبا شكرا عفوا تمام هيا يلا اهلا سلام جدا فقط ايضا
    دائما ابدا كثير قليل اول اخر واحد اثنان ثلاثة مال حال بال خال عال قال سال زال طال نال كم لي له لها لك بك
    بي به بها فيه فيها منه منها عنه اليه عليه معه معي عندي لدي`,
} as const;
