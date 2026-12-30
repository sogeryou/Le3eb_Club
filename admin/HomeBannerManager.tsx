import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { bannerCategories, bannerImageTypes, bannerMaxBytes, type AdminBanner, type BannerSettings, type BannerTarget } from '@shared/homeBanners';
import { GAME_CATALOG } from '@shared/games';
import { useAdminLocale } from './adminLocale';
import { businessApi, type PublicCompanion } from '../client/services/businessApi';
import { adminApi } from './services/adminApi';

const labels = {
  en: {
    add: 'New banner', edit: 'Edit', save: 'Save banner', cancel: 'Cancel', load: 'Loading banners…', none: 'No banners yet.',
    publish: 'Publish', unpublish: 'Unpublish', draft: 'Draft', live: 'Live', scheduled: 'Scheduled', expired: 'Expired',
    title: 'Image description', order: 'Display order', target: 'Click destination', start: 'Start time', end: 'End time',
    preview: 'Mobile preview', image: 'Banner image', imageHint: 'JPEG, PNG or WebP up to 5 MB. Keep important content near the center.',
    select: 'Select a destination', retry: 'Retry', error: 'Could not update banners. Try again.',
    change: 'This banner changed. Reload it before saving.', dates: 'End time must be later than start time.',
    invalid: 'Check the banner settings and destination.', badImage: 'Choose a valid JPEG, PNG or WebP image up to 5 MB.',
    targets: { none: 'Display only', game: 'Game details', companion: 'Companion profile', category: 'Service category' },
    categories: ['Favorite', 'Games', 'Chilling'],
  },
  zh: {
    add: '新建 Banner', edit: '编辑', save: '保存 Banner', cancel: '取消', load: '正在加载 Banner…', none: '暂无 Banner。',
    publish: '上架', unpublish: '下架', draft: '未上架', live: '展示中', scheduled: '待展示', expired: '展示已结束',
    title: '图片描述', order: '展示顺序', target: '点击跳转', start: '开始时间', end: '结束时间',
    preview: '手机预览', image: 'Banner 图片', imageHint: 'JPEG、PNG 或 WebP，最多 5 MB。重要内容放在图片中央。',
    select: '请选择跳转目标', retry: '重试', error: '无法更新 Banner，请重试。',
    change: '这张 Banner 已被修改，请重新加载后保存。', dates: '结束时间须晚于开始时间。',
    invalid: '请检查 Banner 设置和跳转目标。', badImage: '请选择 5 MB 以内的有效 JPEG、PNG 或 WebP 图片。',
    targets: { none: '仅展示', game: '游戏详情', companion: '陪玩主页', category: '服务分类' },
    categories: ['收藏', '游戏', '休闲'],
  },
  ar: {
    add: 'بانر جديد', edit: 'تعديل', save: 'حفظ البانر', cancel: 'إلغاء', load: 'جارٍ تحميل البانرات…', none: 'لا توجد بانرات.',
    publish: 'نشر', unpublish: 'إلغاء النشر', draft: 'مسودة', live: 'معروض', scheduled: 'مجدول', expired: 'انتهى العرض',
    title: 'وصف الصورة', order: 'ترتيب العرض', target: 'وجهة النقر', start: 'وقت البدء', end: 'وقت الانتهاء',
    preview: 'معاينة الهاتف', image: 'صورة البانر', imageHint: 'JPEG أو PNG أو WebP حتى 5 ميغابايت. ضع المحتوى المهم في الوسط.',
    select: 'اختر وجهة', retry: 'إعادة المحاولة', error: 'تعذر تحديث البانرات. حاول مجددًا.',
    change: 'تغير البانر. أعد تحميله قبل الحفظ.', dates: 'يجب أن يأتي وقت الانتهاء بعد وقت البدء.',
    invalid: 'تحقق من الإعدادات والوجهة.', badImage: 'اختر صورة JPEG أو PNG أو WebP صالحة حتى 5 ميغابايت.',
    targets: { none: 'عرض فقط', game: 'تفاصيل اللعبة', companion: 'ملف الرفيق', category: 'فئة الخدمة' },
    categories: ['المفضلة', 'الألعاب', 'الترفيه'],
  },
  tr: {
    add: 'Yeni banner', edit: 'Düzenle', save: 'Bannerı kaydet', cancel: 'İptal', load: 'Bannerlar yükleniyor…', none: 'Henüz banner yok.',
    publish: 'Yayınla', unpublish: 'Yayından kaldır', draft: 'Taslak', live: 'Yayında', scheduled: 'Planlandı', expired: 'Gösterim bitti',
    title: 'Görsel açıklaması', order: 'Gösterim sırası', target: 'Tıklama hedefi', start: 'Başlangıç zamanı', end: 'Bitiş zamanı',
    preview: 'Mobil önizleme', image: 'Banner görseli', imageHint: 'JPEG, PNG veya WebP, en fazla 5 MB. Önemli içeriği ortaya yakın tutun.',
    select: 'Bir hedef seçin', retry: 'Tekrar dene', error: 'Bannerlar güncellenemedi. Tekrar deneyin.',
    change: 'Bu banner değişti. Kaydetmeden önce yeniden yükleyin.', dates: 'Bitiş zamanı başlangıçtan sonra olmalı.',
    invalid: 'Banner ayarlarını ve hedefi kontrol edin.', badImage: '5 MB’a kadar geçerli bir JPEG, PNG veya WebP görseli seçin.',
    targets: { none: 'Yalnızca gösterim', game: 'Oyun ayrıntıları', companion: 'Oyun arkadaşı profili', category: 'Hizmet kategorisi' },
    categories: ['Favoriler', 'Oyunlar', 'Sohbet'],
  },
};

const button = 'rounded-lg border border-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-50';
const primary = `${button} bg-purple-600 hover:bg-purple-500`;
const input = 'mt-1 block w-full rounded-lg border border-white/15 bg-[#1a1028] px-3 py-2 text-sm text-white [color-scheme:dark]';
const panel = 'rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5';
const empty = { region: 'ar' as 'ar' | 'tr' | 'en', title: '', order: 0, targetType: 'none' as BannerTarget['type'], targetId: '', starts: '', ends: '' };

function dateInput(timestamp: number | null) {
  if (timestamp === null) return '';
  const date = new Date(timestamp);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function HomeBannerManager({ token }: { token: string }) {
  const { locale } = useAdminLocale();
  const copy = labels[locale];
  const [rows, setRows] = useState<AdminBanner[] | null>(null);
  const [reload, setReload] = useState(0);
  const [failure, setFailure] = useState('');
  const [companions, setCompanions] = useState<PublicCompanion[]>([]);
  const [edit, setEdit] = useState<AdminBanner | 'new' | null>(null);
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState(false);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    let active = true;
    setFailure('');
    void adminApi.listHomeBanners(token).then(data => {
      if (active) setRows(data);
    }).catch(() => { if (active) setFailure('LOAD'); });
    return () => { active = false; };
  }, [token, reload]);

  useEffect(() => {
    if (form.targetType !== 'companion') return;
    let active = true;
    void businessApi.discoverCompanions().then(data => {
      if (active) setCompanions(data);
    }).catch(() => { if (active) setCompanions([]); });
    return () => { active = false; };
  }, [form.targetType]);

  useEffect(() => {
    setPreview('');
    const controller = new AbortController();
    let url: string | undefined;
    const show = (image: Blob) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(image);
      setPreview(url);
    };
    if (file) show(file);
    else if (edit && edit !== 'new') void adminApi.getHomeBannerImage(token, edit.id, controller.signal).then(show).catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, edit, token]);

  function open(row: AdminBanner | 'new' | null) {
    setEdit(row);
    setFile(null);
    setFileError(false);
    setFailure('');
    setForm(row && row !== 'new' ? {
      region: row.region ?? 'ar', title: row.title, order: row.order, targetType: row.target.type, targetId: row.target.type === 'none' ? '' : row.target.id,
      starts: dateInput(row.startsAt), ends: dateInput(row.endsAt),
    } : empty);
  }

  async function change(action: () => Promise<AdminBanner>, after?: (row: AdminBanner) => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailure('');
    try {
      const row = await action();
      setRows(current => [...(current ?? []).filter(item => item.id !== row.id), row]
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)));
      after?.(row);
    } catch (error) { setFailure((error as Error).message); }
    finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (fileError || (edit === 'new' && !file)) return;
    const startsAt = form.starts ? new Date(form.starts).getTime() : null;
    const endsAt = form.ends ? new Date(form.ends).getTime() : null;
    if (startsAt !== null && endsAt !== null && startsAt >= endsAt) {
      setFailure('DATES');
      return;
    }
    const target = (form.targetType === 'none' ? { type: 'none' } : { type: form.targetType, id: form.targetId }) as BannerTarget;
    const settings: BannerSettings = { region: form.region, title: form.title, order: form.order, startsAt, endsAt, target };
    void change(() => adminApi.saveHomeBanner(token, settings, file, edit && edit !== 'new' ? edit : undefined), () => open(null));
  }

  const destination = form.targetType === 'game' ? GAME_CATALOG.map(row => [row.id, row.name])
    : form.targetType === 'companion' ? companions.map(row => [row.id, row.displayName])
      : bannerCategories.map((id, i) => [id, copy.categories[i]]);
  const error = {
    BANNER_CHANGED: copy.change, DATES: copy.dates, BANNER_SETTINGS_INVALID: copy.invalid, BANNER_IMAGE_INVALID: copy.badImage,
  }[failure] ?? copy.error;
  const now = Date.now();

  return (
    <div className="space-y-4">
      {failure && <div role="alert" className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-200">
        {error}{(failure === 'LOAD' || failure === 'BANNER_CHANGED') && <button type="button" className="ms-2 underline"
          onClick={() => { open(null); setReload(value => value + 1); }}>{copy.retry}</button>}
      </div>}
      {edit && <form className={`${panel} space-y-4`} onSubmit={submit}>
        <fieldset disabled={busy} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid content-start gap-3 sm:grid-cols-2">
            <label className="text-sm">{locale === 'ar' ? 'المنطقة' : locale === 'tr' ? 'Bölge' : locale === 'zh' ? '区域' : 'Region'}<select className={input} value={form.region} onChange={event => setForm({ ...form, region: event.target.value as 'ar' | 'tr' | 'en' })}>{['ar', 'tr', 'en'].map(r => <option key={r}>{r}</option>)}</select></label>
            <label className="text-sm sm:col-span-2">{copy.title}
              <input className={input} required maxLength={120} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} />
            </label>
            <label className="text-sm">{copy.target}
              <select className={input} value={form.targetType} onChange={event => setForm({ ...form, targetType: event.target.value as BannerTarget['type'], targetId: '' })}>
                {(Object.entries(copy.targets)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {form.targetType !== 'none' && <label className="text-sm">{copy.select}
              <select className={input} required value={form.targetId} onChange={event => setForm({ ...form, targetId: event.target.value })}>
                <option value="">{copy.select}</option>
                {destination.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>}
            <label className="text-sm">{copy.order}
              <input className={input} type="number" min={0} max={10000} step={1} value={form.order} required onChange={event => setForm({ ...form, order: event.target.valueAsNumber })} />
            </label>
            <p className="self-end pb-2 text-xs text-gray-400">{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
            <label className="text-sm">{copy.start}
              <input className={input} type="datetime-local" value={form.starts} onChange={event => setForm({ ...form, starts: event.target.value })} />
            </label>
            <label className="text-sm">{copy.end}
              <input className={input} type="datetime-local" value={form.ends} onChange={event => setForm({ ...form, ends: event.target.value })} />
            </label>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-semibold">{copy.preview}</p>
            <label className="relative grid aspect-[5/2] w-full max-w-[430px] cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed border-purple-400/45 bg-purple-500/10 text-center focus-within:ring-2 focus-within:ring-purple-400">
              {preview ? <img src={preview} alt={form.title || copy.preview} className="size-full object-cover" onError={() => {
                setPreview('');
                if (file) setFileError(true);
              }} /> : <span className="grid justify-items-center gap-2 text-sm"><ImagePlus className="size-6 text-purple-300" />{copy.image}</span>}
              <input aria-label={copy.image} className="absolute inset-0 size-full cursor-pointer opacity-0" type="file"
                accept={bannerImageTypes.join(',')} onChange={event => {
                  const selection = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!selection) return;
                  const valid = bannerImageTypes.some(type => type === selection.type) && selection.size > 0 && selection.size <= bannerMaxBytes;
                  setFile(valid ? selection : null);
                  setFileError(!valid);
                }} />
            </label>
            <p className="text-xs text-gray-400">{copy.imageHint}</p>
            {fileError && <p role="alert" className="text-xs text-rose-300">{copy.badImage}</p>}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => open(null)}>{copy.cancel}</button>
          <button type="submit" className={primary} disabled={busy || fileError || (edit === 'new' && !file)}>{copy.save}</button>
        </div>
      </form>}
      <section className={panel}>
        <button type="button" className={primary} disabled={busy || !rows} onClick={() => open('new')}>{copy.add}</button>
        {!rows && !failure && <p role="status" className="mt-3 text-sm text-gray-400">{copy.load}</p>}
        {rows?.length === 0 && <p className="mt-3 text-sm text-gray-400">{copy.none}</p>}
        {rows && rows.length > 0 && <ul className="mt-3 divide-y divide-white/10">
          {rows.map(row => {
            const status = !row.published ? copy.draft : row.endsAt !== null && row.endsAt <= now ? copy.expired
              : row.startsAt !== null && row.startsAt > now ? copy.scheduled : copy.live;
            return (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold" dir="auto">{row.title}</p>
                  <p className="text-xs text-gray-400">{status} · {copy.order} {row.order} · {copy.targets[row.target.type]}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className={button} disabled={busy} onClick={() => open(row)}>{copy.edit}</button>
                  <button type="button" className={row.published ? button : primary} disabled={busy || !!edit}
                    onClick={() => void change(() => adminApi.setHomeBannerPublication(token, row.id, !row.published))}>
                    {row.published ? copy.unpublish : copy.publish}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>}
      </section>
    </div>
  );
}
