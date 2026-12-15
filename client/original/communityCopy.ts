import { useI18n } from '../i18n/I18nProvider';

export const communityCopy = {
  English: {
    newPost: 'New post', allGames: 'All games', selectGame: 'Select a game', searchGames: 'Search games', noGames: 'No games found', close: 'Close', back: 'Back',
    feed: 'Sort posts', following: 'Following', chooseCategory: 'Game category',
    empty: 'No posts yet', gameEmpty: (game: string) => `No posts in ${game} yet`,
    emptyHint: 'Start a discussion, share a highlight, or ask for help.',
    startPost: 'Start a post',
    followingEmpty: 'Nothing from people you follow yet',
    followingHint: 'Explore recent posts to find players and conversations.',
    explore: 'Explore latest posts', general: 'General', game: 'Game', body: 'Post text',
    placeholder: 'Share a highlight or start a discussion…',
    addImages: 'Add images',
    removeImage: (index: number) => `Remove image ${index}`,
    imageError: 'Use JPEG, PNG or WebP. Add up to 9 images, 5 MB each and 30 MB total.',
    publish: 'Publish', publishing: 'Publishing…', publishError: 'Could not publish. Try again.',
    addComment: 'Write a comment…', loading: 'Loading…', loadError: 'Could not load posts.', commentsLoadError: 'Could not load comments.', retry: 'Retry', likeError: 'Could not update like. Try again.',
    post: 'Post', comments: 'Comments', noComments: 'No comments yet',
    reply: 'Reply', replyTo: (author: string) => `Reply to ${author}`, send: 'Send',
    replyError: 'Could not send reply. Try again.',
    sortByLikes: 'Most liked', sortByTime: 'Newest', sortBy: (current: string) => `Sort comments: ${current}`,
    commentLikes: (author: string) => `Likes on comment by ${author}`,
    likes: 'Likes', viewPost: (author: string) => `View post by ${author}`,
  },
  Arabic: {
    newPost: 'منشور جديد', allGames: 'كل الألعاب', selectGame: 'اختر لعبة', searchGames: 'ابحث عن لعبة', noGames: 'لا توجد ألعاب مطابقة', close: 'إغلاق', back: 'رجوع',
    feed: 'ترتيب المنشورات', following: 'المتابعة', chooseCategory: 'قسم اللعبة',
    empty: 'لا توجد منشورات بعد', gameEmpty: (game: string) => `لا توجد منشورات في ${game} بعد`,
    emptyHint: 'ابدأ نقاشًا أو شارك لقطة مميزة أو اطلب المساعدة.',
    startPost: 'ابدأ منشورًا',
    followingEmpty: 'لا توجد منشورات جديدة ممن تتابعهم',
    followingHint: 'تصفّح أحدث المنشورات لاكتشاف اللاعبين والنقاشات.',
    explore: 'تصفّح أحدث المنشورات', general: 'عام', game: 'اللعبة', body: 'نص المنشور',
    placeholder: 'شارك لقطة مميزة أو ابدأ نقاشًا…',
    addImages: 'أضف صورًا',
    removeImage: (index: number) => `إزالة الصورة ${index}`,
    imageError: 'استخدم JPEG أو PNG أو WebP. الحد ٩ صور، ٥ ميغابايت للصورة و٣٠ ميغابايت إجمالًا.',
    publish: 'نشر', publishing: 'جارٍ النشر…', publishError: 'تعذّر النشر. حاول مجددًا.',
    addComment: 'اكتب تعليقًا…', loading: 'جارٍ التحميل…', loadError: 'تعذّر تحميل المنشورات.', commentsLoadError: 'تعذّر تحميل التعليقات.', retry: 'إعادة المحاولة', likeError: 'تعذّر تحديث الإعجاب. حاول مجددًا.',
    post: 'المنشور', comments: 'التعليقات', noComments: 'لا توجد تعليقات بعد',
    reply: 'رد', replyTo: (author: string) => `الرد على ${author}`, send: 'إرسال',
    replyError: 'تعذّر إرسال الرد. حاول مرة أخرى.',
    sortByLikes: 'الأكثر إعجابًا', sortByTime: 'الأحدث', sortBy: (current: string) => `ترتيب التعليقات: ${current}`,
    commentLikes: (author: string) => `الإعجابات على تعليق ${author}`,
    likes: 'الإعجابات', viewPost: (author: string) => `عرض منشور ${author}`,
  },
};

export type CommunityLanguage = keyof typeof communityCopy;

const turkish: typeof communityCopy.English = {
  newPost: 'Yeni gönderi', allGames: 'Tüm oyunlar', selectGame: 'Oyun seç', searchGames: 'Oyun ara', noGames: 'Oyun bulunamadı', close: 'Kapat', back: 'Geri',
  feed: 'Gönderileri sırala', following: 'Takip', chooseCategory: 'Oyun kategorisi', empty: 'Henüz gönderi yok', gameEmpty: game => `${game} için henüz gönderi yok`,
  emptyHint: 'Bir tartışma başlat, önemli bir anı paylaş veya yardım iste.', startPost: 'Gönderi oluştur',
  followingEmpty: 'Takip ettiklerinden henüz gönderi yok', followingHint: 'Oyuncuları ve sohbetleri keşfetmek için son gönderilere göz at.',
  explore: 'Son gönderileri keşfet', general: 'Genel', game: 'Oyun', body: 'Gönderi metni', placeholder: 'Önemli bir anı paylaş veya bir tartışma başlat…',
  addImages: 'Görsel ekle', removeImage: index => `${index}. görseli kaldır`,
  imageError: 'JPEG, PNG veya WebP kullanın. En fazla 9 görsel, görsel başına 5 MB ve toplam 30 MB.',
  publish: 'Yayımla', publishing: 'Yayımlanıyor…', publishError: 'Yayımlanamadı. Tekrar deneyin.',
  addComment: 'Yorum yaz…', loading: 'Yükleniyor…', loadError: 'Gönderiler yüklenemedi.', commentsLoadError: 'Yorumlar yüklenemedi.', retry: 'Tekrar dene', likeError: 'Beğeni güncellenemedi. Tekrar deneyin.',
  post: 'Gönderi', comments: 'Yorumlar', noComments: 'Henüz yorum yok', reply: 'Yanıtla', replyTo: author => `${author} kişisine yanıtla`, send: 'Gönder',
  replyError: 'Yanıt gönderilemedi. Tekrar deneyin.', sortByLikes: 'En çok beğenilen', sortByTime: 'En yeni', sortBy: current => `Yorum sıralaması: ${current}`,
  commentLikes: author => `${author} yorumunun beğenileri`, likes: 'Beğeniler', viewPost: author => `${author} gönderisini gör`,
};

export function useCommunityCopy(language: CommunityLanguage) {
  return useI18n().locale === 'tr' ? turkish : communityCopy[language];
}
