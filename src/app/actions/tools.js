'use server';

import { createClient } from '@/utils/supabase/actions';
import { createAdminClient } from '@/utils/supabase/admin';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { slugify } from '@/utils/slugify';
import { Resend } from 'resend';
import { getEmbedding } from './ai';
import { NewToolSuggestionEmail } from '@/components/emails/NewToolSuggestionEmail';
import { notifySuggesterOfDecision } from '@/lib/approvalMailBotRun';
import { cookies } from 'next/headers';
import { logServerError } from '@/utils/serverLogger';
import logger from '@/utils/logger';
import { enforceRateLimit, validateHumanForm } from '@/utils/antiAbuse';
import {
  inferPlatformsFromLink,
  inferPricingModel,
  isLikelyEnglishDescription,
  normalizeTextField,
  normalizeToolLink,
  normalizeToolUrl,
} from '@/lib/toolQuality';
import { getBlockedToolHost } from '@/lib/toolLinkPolicy';
import {
  inspectScreenshotFile,
  normalizeDemoUrl,
  normalizeSuggestionNote,
  readScreenshotMagic,
} from '@/lib/toolSubmissionAssets';
import { deleteFromGCS, uploadToGCS } from '@/utils/gcs';

const ITEMS_PER_PAGE = 12;
const GEMINI_RETRY_BASE_DELAY_MS = 2500;
const GEMINI_MAX_RETRY_PER_MODEL = 2;
const GEMINI_MODELS = [
  process.env.GEMINI_TEXT_MODEL,
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
].filter(Boolean);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildFallbackToolDescription({ name, description, link }) {
  const normalizedName = normalizeTextField(name);
  const baseDescription = normalizeTextField(description);
  if (!normalizedName || !baseDescription) return null;

  const normalizedLink = normalizeToolUrl(link);
  let hostPart = 'web üzerinde';
  if (normalizedLink) {
    try {
      hostPart = new URL(normalizedLink).hostname.replace(/^www\./, '');
    } catch {
      hostPart = 'web üzerinde';
    }
  }

  const seedText = baseDescription.replace(/[.!?]+$/g, '').replace(/\s+/g, ' ');

  const fallback = normalizeTextField(
    `${normalizedName}, ${hostPart} üzerinden erişilebilen bir yapay zeka aracıdır. ${seedText}. Günlük iş akışlarında daha hızlı ve verimli sonuç üretmeye yardımcı olur.`
  );

  if (fallback.length < 90) return null;
  if (fallback.length <= 220) return fallback;
  return `${fallback.slice(0, 217).trimEnd()}...`;
}

// Araçları çeken yardımcı (getSimilarTools için)
async function getOtherToolsForAI(currentToolId) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tools')
    .select('name, slug, description')
    .eq('is_approved', true)
    .neq('id', currentToolId);

  if (error) {
    logger.error('AI için diğer araçlar çekilirken hata:', error);
    return [];
  }
  return data;
}

async function rewriteToolDescriptionWithGemini({ name, description, link, apiKey }) {
  const prompt = `
Bir yapay zeka araç kataloğu için Türkçe ürün açıklaması editörüsün.

Araç adı: "${name || ''}"
Mevcut açıklama: "${description || ''}"
Araç bağlantısı: "${link || ''}"

Görev:
1) Açıklamayı Türkçe, anlaşılır ve kullanıcı odaklı hale getir.
2) 90-220 karakter aralığında yaz.
3) Sadece ürünün amacı ve temel faydasını anlat.
4) Abartılı/yanıltıcı ifade kullanma.
5) Sadece düz metin döndür, JSON/markdown kullanma.
`;

  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 220,
    },
  };

  let rateLimited = false;

  for (const modelName of GEMINI_MODELS) {
    let retryDelay = GEMINI_RETRY_BASE_DELAY_MS;

    for (let attempt = 0; attempt <= GEMINI_MAX_RETRY_PER_MODEL; attempt += 1) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        if (response.status === 429) {
          rateLimited = true;
          if (attempt < GEMINI_MAX_RETRY_PER_MODEL) {
            await sleep(retryDelay);
            retryDelay *= 2;
            continue;
          }
          break;
        }

        return { text: null, rateLimited };
      }

      const result = await response.json();
      const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return { text: null, rateLimited };

      const normalized = normalizeTextField(text);
      if (normalized.length < 60 || normalized.length > 1200) {
        return { text: null, rateLimited };
      }

      return { text: normalized, rateLimited };
    }
  }

  return { text: null, rateLimited };
}

export async function submitTool(formData) {
  'use server';

  const locale = String(formData.get('locale') || '') === 'en' ? 'en' : 'tr';
  const submitPath = locale === 'en' ? '/en/submit' : '/submit';
  const messages =
    locale === 'en'
      ? {
          human: 'The submission could not be verified. Refresh the page and try again.',
          rateLimit: (minutes) =>
            `You have sent too many suggestions. Please try again in about ${minutes} minutes.`,
          invalidFields: 'Complete all fields according to the stated requirements.',
          invalidPricing: 'The selected pricing model is invalid.',
          invalidPlatform: 'The selected platform is invalid.',
          categoryNoteLong: 'The category note can be up to 200 characters.',
          invalidWebsite: 'Enter a valid official website address.',
          blockedWebsite:
            "Directory and aggregator links aren't accepted. Enter the tool's official website.",
          invalidEmail: 'Enter a valid email address.',
          invalidCategory: 'Select a valid category.',
          otherCategory: 'You selected “Other”. Briefly describe what kind of tool this is.',
          invalidScreenshot: 'Upload a PNG, JPG, or WEBP screenshot up to 3 MB.',
          invalidScreenshotContent: 'The screenshot file is not a valid image.',
          screenshotUpload: 'The screenshot could not be uploaded. Try again in a moment.',
          invalidDemo: 'Enter a valid http(s) demo link, or leave it empty.',
          blockedDemo:
            'Directory links are not accepted as a demo. Use a video or product walkthrough.',
          suggestionNoteShort:
            'The note to editors should be at least 8 characters, or leave it empty.',
          suggestionNoteLong: 'The note to editors can be up to 280 characters.',
          generic: 'Something went wrong. Please try again.',
          duplicate: 'This tool has already been suggested or this name is already in use.',
        }
      : {
          human: 'Gönderim doğrulanamadı. Sayfayı yenileyip tekrar deneyin.',
          rateLimit: (minutes) =>
            `Çok fazla öneri gönderdiniz. Yaklaşık ${minutes} dakika sonra tekrar deneyin.`,
          invalidFields: 'Lütfen tüm alanları belirtilen kurallara uygun doldurun.',
          invalidPricing: 'Geçersiz fiyatlandırma modeli seçildi.',
          invalidPlatform: 'Geçersiz platform seçimi.',
          categoryNoteLong: 'Kategori notu en fazla 200 karakter olabilir.',
          invalidWebsite: 'Geçerli bir resmî web sitesi adresi girin.',
          blockedWebsite:
            'Dizin/aggregator bağlantıları kabul edilmiyor. Lütfen aracın resmî web sitesini girin.',
          invalidEmail: 'Geçerli bir e-posta adresi girin.',
          invalidCategory: 'Lütfen geçerli bir kategori seçin.',
          otherCategory:
            '“Diğer” kategorisini seçtiniz. Lütfen aracın ne tür bir araç olduğunu kısaca belirtin.',
          invalidScreenshot: 'Ekran görüntüsü PNG, JPG veya WEBP olmalı ve 3 MB’ı geçmemeli.',
          invalidScreenshotContent: 'Yüklenen dosya geçerli bir görsel değil.',
          screenshotUpload: 'Ekran görüntüsü yüklenemedi. Biraz sonra tekrar deneyin.',
          invalidDemo: 'Geçerli bir http(s) demo bağlantısı girin veya alanı boş bırakın.',
          blockedDemo:
            'Dizin bağlantıları demo olarak kabul edilmiyor. Video veya ürün turu ekleyin.',
          suggestionNoteShort: 'Editör notu en az 8 karakter olmalı; istemezseniz boş bırakın.',
          suggestionNoteLong: 'Editör notu en fazla 280 karakter olabilir.',
          generic: 'Bir hata oluştu, lütfen tekrar deneyin.',
          duplicate: 'Bu araç zaten önerilmiş veya bu isim kullanılıyor.',
        };
  const redirectWithMessage = (message) =>
    redirect(`${submitPath}?message=${encodeURIComponent(message)}`);

  const humanCheck = validateHumanForm(formData);
  if (!humanCheck.valid) {
    return redirectWithMessage(locale === 'en' ? messages.human : humanCheck.error);
  }

  const rateLimit = await enforceRateLimit('tool-submission', {
    limit: 3,
    windowMs: 60 * 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return redirectWithMessage(messages.rateLimit(Math.ceil(rateLimit.retryAfterSeconds / 60)));
  }

  const supabase = await createClient(await cookies());
  const resend = new Resend(process.env.RESEND_API_KEY);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const name = String(formData.get('name') || '').trim();
  const rawLink = String(formData.get('link') || '').trim();
  const description = String(formData.get('description') || '').trim();
  const category_id = String(formData.get('category_id') || '').trim();
  const category_note = String(formData.get('category_note') || '').trim();
  const pricing_model = String(formData.get('pricing_model') || '').trim();
  const platforms = formData.getAll('platforms').map((platform) => String(platform));
  const suggester_email_from_form = String(formData.get('suggester_email') || '').trim();

  const final_suggester_email = user ? user.email : suggester_email_from_form;

  if (
    name.length < 2 ||
    name.length > 80 ||
    description.length < 20 ||
    description.length > 600 ||
    !category_id ||
    !final_suggester_email
  ) {
    return redirectWithMessage(messages.invalidFields);
  }

  const allowedPricingModels = ['Ücretsiz', 'Freemium', 'Abonelik', 'Tek Seferlik Ödeme'];
  if (pricing_model && !allowedPricingModels.includes(pricing_model)) {
    return redirectWithMessage(messages.invalidPricing);
  }

  const allowedPlatforms = [
    'Web',
    'iOS',
    'Android',
    'Windows',
    'macOS',
    'Linux',
    'Chrome Uzantısı',
  ];
  if (platforms.some((platform) => !allowedPlatforms.includes(platform))) {
    return redirectWithMessage(messages.invalidPlatform);
  }

  if (category_note.length > 200) {
    return redirectWithMessage(messages.categoryNoteLong);
  }

  let normalizedLink;
  try {
    const parsedLink = new URL(rawLink);
    if (!['http:', 'https:'].includes(parsedLink.protocol)) {
      throw new Error('Invalid protocol');
    }
    normalizedLink = parsedLink.toString();
  } catch {
    return redirectWithMessage(messages.invalidWebsite);
  }

  if (getBlockedToolHost(normalizedLink)) {
    return redirectWithMessage(messages.blockedWebsite);
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(final_suggester_email) || final_suggester_email.length > 254) {
    return redirectWithMessage(messages.invalidEmail);
  }

  const { data: category } = await supabase
    .from('categories')
    .select('id, slug')
    .eq('id', category_id)
    .maybeSingle();

  if (!category) {
    return redirectWithMessage(messages.invalidCategory);
  }

  if (category.slug === 'diger' && category_note.length < 3) {
    return redirectWithMessage(messages.otherCategory);
  }

  const screenshot = inspectScreenshotFile(formData.get('screenshot'));
  if (screenshot.error === 'type' || screenshot.error === 'size' || screenshot.error === 'name') {
    return redirectWithMessage(messages.invalidScreenshot);
  }
  if (screenshot.present) {
    const looksLikeImage = await readScreenshotMagic(formData.get('screenshot'), screenshot.mime);
    if (!looksLikeImage) {
      return redirectWithMessage(messages.invalidScreenshotContent);
    }
  }

  const demo = normalizeDemoUrl(formData.get('demo_url'));
  if (demo.error) {
    return redirectWithMessage(messages.invalidDemo);
  }
  if (demo.url && getBlockedToolHost(demo.url)) {
    return redirectWithMessage(messages.blockedDemo);
  }

  const suggestion = normalizeSuggestionNote(formData.get('suggestion_note'));
  if (suggestion.error === 'short') return redirectWithMessage(messages.suggestionNoteShort);
  if (suggestion.error === 'long') return redirectWithMessage(messages.suggestionNoteLong);

  const slug = slugify(name);
  let screenshotUrl = null;
  if (screenshot.present) {
    const objectPath = `tool-screenshots/${slug}-${Date.now()}.${screenshot.ext}`;
    try {
      screenshotUrl = await uploadToGCS(objectPath, formData.get('screenshot'), screenshot.mime);
    } catch (uploadError) {
      logger.error('Araç ekran görüntüsü yüklenemedi:', uploadError);
      return redirectWithMessage(messages.screenshotUpload);
    }
  }

  const toolData = {
    name,
    slug,
    link: normalizedLink,
    description,
    category_id,
    category_note: category_note || null,
    pricing_model: pricing_model || null,
    platforms: platforms.length ? platforms : null,
    screenshot_url: screenshotUrl,
    demo_url: demo.url,
    suggestion_note: suggestion.note,
    user_id: user?.id,
    suggester_email: final_suggester_email,
    is_approved: false,
  };

  try {
    const textToEmbed = `${name}. ${description}.`;
    const embedding = await getEmbedding(textToEmbed);
    toolData.embedding = `[${embedding.join(',')}]`;
  } catch (err) {
    logger.error('Embedding generation error on submit:', err);
  }

  const { error } = await supabase.from('tools').insert([toolData]);

  if (error) {
    if (screenshotUrl) {
      await deleteFromGCS(screenshotUrl);
    }
    logger.error('Araç önerisi kaydedilemedi:', error);
    let errorMessage = messages.generic;
    if (error.code === '23505') {
      errorMessage = messages.duplicate;
    }
    return redirectWithMessage(errorMessage);
  }

  try {
    await resend.emails.send({
      from: process.env.ADMIN_NOTIF_EMAIL_FROM,
      to: process.env.ADMIN_NOTIF_EMAIL_TO,
      subject: `Yeni Araç Önerisi: ${name}`,
      react: NewToolSuggestionEmail({
        toolName: name,
        toolLink: normalizedLink,
        toolDescription: description,
        suggesterEmail: final_suggester_email,
        isLoggedInUser: !!user,
        categoryNote: category_note || null,
        pricingModel: pricing_model || null,
        platforms: platforms.length ? platforms : null,
        screenshotUrl,
        demoUrl: demo.url,
        suggestionNote: suggestion.note,
      }),
    });
  } catch (emailError) {
    logger.error('E-posta gönderme hatası:', emailError);
  }

  return redirect(`${submitPath}?status=success`);
}

export async function approveTool(formData) {
  'use server';
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const supabaseAdmin = createAdminClient();
  const toolId = String(formData.get('toolId') || '').trim();

  if (!toolId) {
    return { error: "Araç ID'si bulunamadı." };
  }

  const { data: pendingTool, error: pendingToolError } = await supabaseAdmin
    .from('tools')
    .select('id, name, slug, link, category_id, suggester_email')
    .eq('id', toolId)
    .eq('is_approved', false)
    .maybeSingle();

  if (pendingToolError) {
    logger.error('Onay bekleyen araç okunamadı:', pendingToolError);
    return { error: 'Araç bilgileri doğrulanamadı.' };
  }

  if (!pendingTool) {
    return { error: 'Araç bulunamadı veya daha önce işleme alınmış.' };
  }

  if (!pendingTool.name?.trim() || !pendingTool.category_id || !pendingTool.slug?.trim()) {
    return {
      error: 'Araç onaylanmadan önce isim, kategori ve slug bilgileri tamamlanmalı.',
    };
  }

  try {
    const parsedLink = new URL(pendingTool.link);
    if (!['http:', 'https:'].includes(parsedLink.protocol)) {
      throw new Error('Invalid protocol');
    }
  } catch {
    return { error: 'Araç onaylanmadan önce geçerli bir site bağlantısı girilmeli.' };
  }

  if (getBlockedToolHost(pendingTool.link)) {
    return {
      error:
        'Bu kayıt dizin bağlantısına yönleniyor. Onaylamadan önce aracın resmî web sitesi ile güncelleyin.',
    };
  }

  const { data: approvedTool, error } = await supabaseAdmin
    .from('tools')
    .update({ is_approved: true })
    .eq('id', toolId)
    .eq('is_approved', false)
    .select('slug')
    .maybeSingle();

  if (error) {
    logger.error('Araç onaylama hatası:', error);
    return { error: 'Araç onaylanırken bir hata oluştu.' };
  }

  if (!approvedTool) return { error: 'Araç daha önce işleme alınmış.' };

  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath(`/tool/${approvedTool.slug}`);
  try {
    const mail = await notifySuggesterOfDecision({
      decision: 'approved',
      tool: pendingTool,
    });
    return { mailStatus: mail.status, mailReason: mail.reason };
  } catch (mailError) {
    logger.error('Onay mail botu çalışmadı:', mailError);
    return { mailStatus: 'failed', mailReason: 'send_failed' };
  }
}

export async function rejectTool(formData) {
  'use server';
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const toolId = String(formData.get('toolId') || '').trim();
  if (!toolId) {
    return { error: "Araç ID'si bulunamadı." };
  }

  const supabaseAdmin = createAdminClient();
  const { data: pending } = await supabaseAdmin
    .from('tools')
    .select('id, name, slug, suggester_email, screenshot_url')
    .eq('id', toolId)
    .eq('is_approved', false)
    .maybeSingle();

  const { data: rejectedTool, error } = await supabaseAdmin
    .from('tools')
    .delete()
    .eq('id', toolId)
    .eq('is_approved', false)
    .select('id')
    .maybeSingle();

  if (error) {
    logger.error('Araç reddetme hatası:', error);
    return { error: 'Araç reddedilirken bir hata oluştu.' };
  }

  if (!rejectedTool) {
    return { error: 'Araç bulunamadı veya daha önce işleme alınmış.' };
  }

  if (pending?.screenshot_url) {
    await deleteFromGCS(pending.screenshot_url);
  }

  revalidatePath('/admin');
  try {
    const mail = await notifySuggesterOfDecision({
      decision: 'rejected',
      tool: pending,
    });
    return { mailStatus: mail.status, mailReason: mail.reason };
  } catch (mailError) {
    logger.error('Red mail botu çalışmadı:', mailError);
    return { mailStatus: 'failed', mailReason: 'send_failed' };
  }
}

export async function rateTool(formData) {
  'use server';
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: 'Puan vermek için giriş yapmalısınız.' };

  const toolId = formData.get('toolId');
  const rating = formData.get('rating');

  const { error } = await supabase.rpc('upsert_rating_and_award_points', {
    p_tool_id: toolId,
    p_user_id: user.id,
    p_rating: rating,
  });

  if (error) {
    logger.error('Puanlama ve puan verme hatası:', error);
    return { error: 'İşlem sırasında bir hata oluştu.' };
  }

  try {
    const { bumpQuestProgress } = await import('@/lib/questProgress');
    await bumpQuestProgress(supabase, user.id, 'rating');
  } catch (questError) {
    logger.error('Puanlama sonrası quest progress hatası:', questError);
  }

  revalidatePath(`/tool/${formData.get('toolSlug')}`);
  revalidatePath('/profile');
  revalidatePath('/icerik');
  return { success: 'Oyunuz kaydedildi.' };
}

export async function toggleFavorite(toolId, toolSlug, isFavorited) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'Bu işlem için giriş yapmalısınız.' };
  }

  if (isFavorited) {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', user.id)
      .eq('tool_id', toolId);

    if (error) {
      logger.error('Favori silme hatası:', error);
      return { error: 'Araç favorilerden çıkarılırken bir hata oluştu.' };
    }

    revalidatePath(`/tool/${toolSlug}`);
    revalidatePath('/profile');

    return { success: 'removed' };
  } else {
    const { error } = await supabase.from('favorites').insert({
      user_id: user.id,
      tool_id: toolId,
    });

    if (error) {
      logger.error('Favori ekleme hatası:', error);
      return { error: 'Araç favorilere eklenirken bir hata oluştu.' };
    }

    try {
      const { bumpQuestProgress } = await import('@/lib/questProgress');
      await bumpQuestProgress(supabase, user.id, 'favorite');
    } catch (questError) {
      logger.error('Favori sonrası quest progress hatası:', questError);
    }

    revalidatePath(`/tool/${toolSlug}`);
    revalidatePath('/profile');
    revalidatePath('/icerik');

    return { success: 'added' };
  }
}

export async function toggleFeatured(formData) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const toolId = formData.get('toolId');
  const newStatus = formData.get('isFeatured') === 'true';

  if (!toolId) {
    return { error: "Araç ID'si bulunamadı." };
  }

  const { error } = await supabase
    .from('tools')
    .update({ is_featured: newStatus })
    .eq('id', toolId);

  if (error) {
    logger.error('Öne çıkan durumu güncelleme hatası:', error);
    return { error: 'Durum güncellenirken bir hata oluştu.' };
  }

  revalidatePath('/admin');
  revalidatePath('/');

  return {
    success: `Durum ${newStatus ? 'öne çıkan' : 'normal'} olarak güncellendi.`,
  };
}

export async function updateTool(formData) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const toolId = String(formData.get('toolId') || '').trim();
  const name = String(formData.get('name') || '').trim();
  const rawLink = String(formData.get('link') || '').trim();
  const description = String(formData.get('description') || '').trim();
  const name_en = String(formData.get('name_en') || '').trim();
  const description_en = String(formData.get('description_en') || '').trim();
  const category_id = String(formData.get('category_id') || '').trim();
  const category_note = String(formData.get('category_note') || '').trim();
  const pricing_model = String(formData.get('pricing_model') || '').trim();
  const platforms = formData.getAll('platforms').map((platform) => String(platform));
  const tier = String(formData.get('tier') || '').trim();
  const allowedPricingModels = ['Ücretsiz', 'Freemium', 'Abonelik', 'Tek Seferlik Ödeme'];
  const allowedPlatforms = [
    'Web',
    'iOS',
    'Android',
    'Windows',
    'macOS',
    'Linux',
    'Chrome Uzantısı',
  ];
  const allowedTiers = ['Normal', 'Pro', 'Sponsorlu'];

  if (!toolId || !name || !rawLink || !category_id) {
    return { error: 'Tüm zorunlu alanlar doldurulmalıdır.' };
  }

  if (name.length < 2 || name.length > 100) {
    return { error: 'Araç adı 2 ile 100 karakter arasında olmalıdır.' };
  }

  if (description.length > 1200) {
    return { error: 'Açıklama en fazla 1200 karakter olabilir.' };
  }

  if (name_en && (name_en.length < 2 || name_en.length > 100)) {
    return { error: 'İngilizce araç adı 2 ile 100 karakter arasında olmalıdır.' };
  }

  if (description_en.length > 1200) {
    return { error: 'İngilizce açıklama en fazla 1200 karakter olabilir.' };
  }

  let normalizedLink;
  try {
    const parsedLink = new URL(rawLink);
    if (!['http:', 'https:'].includes(parsedLink.protocol)) {
      throw new Error('Invalid protocol');
    }
    normalizedLink = parsedLink.toString();
  } catch {
    return { error: 'Geçerli bir HTTP veya HTTPS bağlantısı girin.' };
  }

  if (getBlockedToolHost(normalizedLink)) {
    return {
      error:
        'Dizin/aggregator bağlantısı kaydedilemez. Lütfen aracın resmî web sitesi bağlantısını kullanın.',
    };
  }

  if (pricing_model && !allowedPricingModels.includes(pricing_model)) {
    return { error: 'Geçersiz fiyatlandırma modeli.' };
  }

  if (platforms.some((platform) => !allowedPlatforms.includes(platform))) {
    return { error: 'Geçersiz platform seçimi.' };
  }

  if (!allowedTiers.includes(tier)) {
    return { error: 'Geçersiz araç seviyesi.' };
  }

  const { data: category } = await supabase
    .from('categories')
    .select('id')
    .eq('id', category_id)
    .maybeSingle();

  if (!category) {
    return { error: 'Geçerli bir kategori seçin.' };
  }

  const { data: existingTool, error: existingToolError } = await supabase
    .from('tools')
    .select('id, name, slug, link, link_check_status')
    .eq('id', toolId)
    .maybeSingle();

  if (existingToolError || !existingTool) {
    return { error: 'Güncellenecek araç bulunamadı.' };
  }

  const updatedData = {
    name,
    link: normalizedLink,
    description,
    name_en: name_en || null,
    description_en: description_en || null,
    category_id,
    category_note: category_note || null,
    pricing_model: pricing_model || null,
    platforms,
    tier,
    updated_at: new Date().toISOString(),
  };

  try {
    const textToEmbed = `${name}. ${description}.`;
    const embedding = await getEmbedding(textToEmbed);
    updatedData.embedding = `[${embedding.join(',')}]`;
  } catch (err) {
    logger.error('Embedding generation error on update:', err);
  }

  // Admin kaydında link değiştiyse veya önceki audit kırık/inceleme ise canlı kontrol et.
  // Aksi halde eski link_check_status kalır ve admin paneli hâlâ "kırık" gösterir.
  const previousStatus = String(existingTool.link_check_status || '')
    .trim()
    .toLowerCase();
  const linkChanged = String(existingTool.link || '').trim() !== normalizedLink;
  const linkDecision = String(formData.get('linkDecision') || 'keep');
  if (!['keep', 'manual_valid', 'automatic'].includes(linkDecision)) {
    return { error: 'Geçersiz link yönetimi seçimi.' };
  }
  const shouldRecheckLink =
    linkDecision === 'automatic' ||
    (linkDecision !== 'manual_valid' &&
      (linkChanged ||
        !previousStatus ||
        previousStatus === 'invalid' ||
        previousStatus === 'review'));

  let linkCheck = null;
  if (linkDecision === 'manual_valid') {
    const { buildLinkCheckUpdatePayload } = await import('@/lib/linkAuditCron');
    linkCheck = { status: 'manual_valid', errorDetail: null, httpStatus: null };
    Object.assign(updatedData, buildLinkCheckUpdatePayload(linkCheck));
  }
  if (shouldRecheckLink) {
    try {
      const { checkToolLink, buildLinkCheckUpdatePayload } = await import('@/lib/linkAuditCron');
      linkCheck = await checkToolLink(normalizedLink, {
        toolId,
        name,
        slug: existingTool.slug,
        previousStatus: existingTool.link_check_status,
      });
      Object.assign(updatedData, buildLinkCheckUpdatePayload(linkCheck));
    } catch (linkCheckError) {
      logger.error('Admin araç güncellemesinde link kontrolü başarısız:', linkCheckError);
      // Kontrol başarısız olsa bile kaydı yap; stale durumdan çıkarmak için inceleme işaretle.
      updatedData.link_check_status = 'review';
      updatedData.link_check_error = 'Kayıt sırasında link kontrolü tamamlanamadı.';
      updatedData.link_check_http_status = null;
      updatedData.link_checked_at = new Date().toISOString();
      linkCheck = {
        status: 'review',
        errorDetail: updatedData.link_check_error,
        httpStatus: null,
      };
    }
  }

  const { error } = await supabase.from('tools').update(updatedData).eq('id', toolId);

  if (error) {
    logger.error('Araç güncelleme hatası:', error);
    return { error: 'Araç güncellenirken bir hata oluştu.' };
  }

  // Link geçerliyse açık kullanıcı raporlarını otomatik çöz.
  if (['valid', 'manual_valid'].includes(linkCheck?.status)) {
    try {
      const supabaseAdmin = createAdminClient();
      await supabaseAdmin
        .from('tool_link_reports')
        .update({
          status: 'resolved',
          admin_note: 'Admin araç kaydı sırasında link doğrulandı.',
          resolved_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('tool_id', toolId)
        .in('status', ['open', 'reviewing']);
    } catch (reportError) {
      logger.error('Link raporları otomatik çözülürken hata:', reportError);
    }
  }

  revalidatePath('/admin');
  revalidatePath('/');

  const toolSlug = existingTool.slug;
  if (toolSlug) {
    revalidatePath(`/tool/${toolSlug}`);
    revalidatePath(`/en/tool/${toolSlug}`);
  }

  const linkCheckMessages = {
    manual_valid:
      'Link admin tarafından manuel onaylandı. Otomatik taramalar bu kararı değiştirmeyecek.',
    valid: 'Link doğrulandı (geçerli).',
    invalid: 'Link hâlâ kırık görünüyor; alternatif URL deneyin.',
    review: 'Link manuel inceleme gerektiriyor (ör. bot koruması).',
    skipped: 'Link otomatik kontrolden atlandı.',
  };

  const linkCheckMessage = linkCheck
    ? linkCheckMessages[linkCheck.status] || `Link durumu: ${linkCheck.status}.`
    : null;

  return {
    success: linkCheckMessage
      ? `Araç başarıyla güncellendi. ${linkCheckMessage}`
      : 'Araç başarıyla güncellendi.',
    linkCheck: linkCheck
      ? {
          status: linkCheck.status,
          error: linkCheck.errorDetail || null,
          httpStatus: linkCheck.httpStatus ?? null,
        }
      : null,
  };
}

/**
 * Admin-triggered Kâşif AI discovery:
 * Gemini invents candidates → link check → optional real-page scrape → is_approved=false queue.
 * Prefer dryRun=true from the UI; live insert is opt-in (never auto-publishes by default).
 */
export async function runToolDiscoveryAdmin(options = {}) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  try {
    const { runScheduledToolDiscovery } = await import('@/lib/toolDiscoveryCron');
    const report = await runScheduledToolDiscovery({
      dryRun: options.dryRun !== false,
      limit: options.limit || 8,
      candidateCount: options.candidateCount || 16,
      // A manual admin run is always a queue operation. Publishing remains a
      // separate, explicit approval action even if an auto-approve env is set.
      queueOnly: true,
      autoApprove: false,
      // Default ON: official product pages are scraped before queue insert.
      scrapePages: options.scrapePages !== false,
    });
    if (!report.dryRun && report.insertedCount > 0) revalidatePath('/admin');
    return { success: true, report };
  } catch (error) {
    logger.error('Admin tool discovery failed:', error);
    return {
      error: error instanceof Error ? error.message : 'Keşif çalıştırılamadı.',
    };
  }
}

/**
 * Admin: tek URL scrape → aday önizleme (dry-run varsayılan).
 * dryRun=false ve kalite uygunsa onay kuyruğuna (is_approved=false) ekler.
 * options.enrichWithGemini=true ise adayı Gemini ile zenginleştirir (opsiyonel).
 */
export async function scrapeToolUrlAdmin(options = {}) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const url = String(options.url || '').trim();
  const provider = String(options.provider || 'auto')
    .trim()
    .toLowerCase();
  const dryRun = options.dryRun !== false;
  const categoryId = String(options.categoryId || '').trim();
  const enrichWithGemini = Boolean(options.enrichWithGemini);

  if (!url) return { error: 'URL gerekli.' };

  try {
    const { scrapeToolPage, enrichScrapeCandidate } = await import('@/lib/toolScrape');
    const scrape = await scrapeToolPage(url, { provider });
    if (!scrape.ok) {
      return { error: scrape.error || 'Scrape başarısız.', report: scrape };
    }

    let candidate = scrape.candidate;
    const supabaseAdmin = createAdminClient();

    // Explicit admin choice wins; otherwise use explainable local taxonomy matching.
    let category = null;
    let categoryMatch = null;
    if (categoryId) {
      const { data } = await supabaseAdmin
        .from('categories')
        .select('id, name, slug')
        .eq('id', categoryId)
        .maybeSingle();
      category = data || null;
    }
    if (!category) {
      const { data: categories } = await supabaseAdmin
        .from('categories')
        .select('id, name, slug')
        .order('name')
        .limit(50);
      const { suggestScrapeCategory } = await import('@/lib/toolScrape');
      categoryMatch = suggestScrapeCategory(candidate, categories || []);
      category = categoryMatch.category;
    }

    let enrichMeta = { requested: enrichWithGemini, enriched: false, error: null };
    if (enrichWithGemini) {
      const enrichResult = await enrichScrapeCandidate(candidate, {
        categoryName: category?.name || '',
      });
      candidate = enrichResult.candidate;
      enrichMeta = {
        requested: true,
        enriched: Boolean(enrichResult.enriched),
        error: enrichResult.error || null,
      };
    }

    // Dedupe: name + exact link + host (aynı ürün domain'i)
    const { extractHostKey, findCatalogDuplicates, buildCatalogDedupeIndex } =
      await import('@/lib/toolScrape');
    const hostKey = extractHostKey(candidate.link);

    const { data: existingByName } = await supabaseAdmin
      .from('tools')
      .select('id, name, slug, link, is_approved')
      .ilike('name', candidate.name)
      .limit(5);

    const { data: existingByLink } = await supabaseAdmin
      .from('tools')
      .select('id, name, slug, link, is_approved')
      .eq('link', candidate.link)
      .limit(5);

    let existingByHost = [];
    if (hostKey) {
      const { data: hostRows } = await supabaseAdmin
        .from('tools')
        .select('id, name, slug, link, is_approved')
        .ilike('link', `%${hostKey}%`)
        .limit(20);
      existingByHost = (hostRows || []).filter((row) => extractHostKey(row.link) === hostKey);
    }

    const catalogIndex = buildCatalogDedupeIndex([
      ...(existingByName || []),
      ...(existingByLink || []),
      ...existingByHost,
    ]);
    const hostNameDup = findCatalogDuplicates(candidate, catalogIndex);

    const duplicates = {
      byName: existingByName || [],
      byLink: existingByLink || [],
      byHost: existingByHost,
      reasons: hostNameDup.reasons,
    };
    const isDuplicate =
      hostNameDup.isDuplicate ||
      (existingByName || []).length > 0 ||
      (existingByLink || []).length > 0 ||
      existingByHost.length > 0;

    // Link audit
    let linkCheck = null;
    try {
      const { checkToolLink } = await import('@/lib/linkAuditCron');
      linkCheck = await checkToolLink(candidate.link, {
        name: candidate.name,
        previousStatus: null,
      });
    } catch (linkError) {
      logger.warn('Scrape aday link kontrolü atlandı:', linkError?.message || linkError);
      linkCheck = {
        status: 'review',
        errorDetail: 'Link kontrolü tamamlanamadı.',
        httpStatus: null,
      };
    }

    const qualityWarnings = [];
    if (candidate.description.length < 80) qualityWarnings.push('Açıklama kısa.');
    if ((scrape.quality?.evidenceScore || 0) < 50) {
      qualityWarnings.push(
        `Yerel kanıt skoru düşük (${scrape.quality?.evidenceScore || 0}/100); alanları manuel doğrulayın.`
      );
    }
    if (scrape.quality?.inferredFields?.length) {
      qualityWarnings.push(
        `Sayfadan doğrulanamayan alanlar: ${scrape.quality.inferredFields.join(', ')}.`
      );
    }
    if (linkCheck?.status === 'invalid') qualityWarnings.push('Link invalid.');
    if (isDuplicate) {
      qualityWarnings.push(
        `Muhtemel tekrar kayıt${
          duplicates.reasons?.length ? ` (${duplicates.reasons.join('+')})` : ''
        }.`
      );
    }
    if (!category) qualityWarnings.push('Kategori bulunamadı.');
    if (categoryMatch?.requiresReview) {
      qualityWarnings.push(
        `Kategori sinyali zayıf (${categoryMatch.slug}, skor ${categoryMatch.score}); admin kategori seçmeli.`
      );
    }
    if (enrichMeta.requested && !enrichMeta.enriched) {
      qualityWarnings.push(`Gemini enrich atlandı: ${enrichMeta.error || 'bilinmiyor'}`);
    }

    const report = {
      dryRun,
      provider: scrape.provider,
      finalUrl: scrape.finalUrl,
      scrapedAt: scrape.scrapedAt,
      candidate,
      meta: scrape.meta,
      quality: {
        ...scrape.quality,
        descriptionLength: candidate.description?.length || 0,
        featureCount: (candidate.features || []).length,
      },
      enrich: enrichMeta,
      warnings: [...(scrape.warnings || []), ...qualityWarnings],
      attempts: scrape.attempts,
      linkCheck: linkCheck
        ? {
            status: linkCheck.status,
            httpStatus: linkCheck.httpStatus,
            error: linkCheck.errorDetail || linkCheck.error || null,
          }
        : null,
      duplicates,
      category,
      categoryMatch,
      inserted: null,
    };

    if (dryRun) {
      return { success: true, report };
    }

    if (isDuplicate) {
      return {
        error: `Bu araç zaten katalogda görünüyor (${
          duplicates.reasons?.join('+') || 'isim/link/host'
        }).`,
        report,
      };
    }
    if (linkCheck?.status === 'invalid') {
      return { error: 'Link geçersiz; kayıt yapılmadı.', report };
    }
    if (!category) {
      return { error: 'Kategori seçilemedi; kayıt yapılmadı.', report };
    }

    const baseSlug = slugify(candidate.name) || `tool-${Date.now()}`;
    let slug = baseSlug;
    const { data: slugClash } = await supabaseAdmin
      .from('tools')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    if (slugClash) slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    const insertPayload = {
      name: candidate.name,
      slug,
      description: candidate.description,
      link: candidate.link,
      category_id: category.id,
      pricing_model: candidate.pricing_model || 'Freemium',
      platforms: candidate.platforms || ['Web'],
      tier: candidate.tier || 'Normal',
      is_approved: false,
      suggester_email: 'tool-scrape-bot@aikesif.com',
      technical_details: [
        '## Özellikler',
        ...(candidate.features || []).map((item) => `- ${item}`),
        '',
        '## Kullanım alanları',
        ...(candidate.use_cases || []).map((item) => `- ${item}`),
        '',
        candidate.target_users?.length
          ? `## Kimler için\n${candidate.target_users.map((item) => `- ${item}`).join('\n')}\n`
          : '',
        candidate.limitations?.length
          ? `## Dikkat\n${candidate.limitations.map((item) => `- ${item}`).join('\n')}\n`
          : '',
        `> Kaynak: ${candidate.source_reason || 'URL scrape'}`,
      ]
        .filter(Boolean)
        .join('\n'),
      link_check_status: linkCheck?.status || null,
      link_check_error: linkCheck?.errorDetail || linkCheck?.error || null,
      link_check_http_status: linkCheck?.httpStatus ?? null,
      link_checked_at: new Date().toISOString(),
    };

    try {
      const textToEmbed = `${candidate.name}. ${candidate.description}.`;
      const embedding = await getEmbedding(textToEmbed);
      insertPayload.embedding = `[${embedding.join(',')}]`;
    } catch (embedError) {
      logger.warn('Scrape aday embedding atlandı:', embedError?.message || embedError);
    }

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('tools')
      .insert(insertPayload)
      .select('id, name, slug, link, is_approved')
      .single();

    if (insertError) {
      logger.error('Scrape aday insert hatası:', insertError);
      return { error: 'Aday kaydedilemedi.', report };
    }

    report.inserted = inserted;
    revalidatePath('/admin');
    return { success: true, report };
  } catch (error) {
    logger.error('scrapeToolUrlAdmin failed:', error);
    return {
      error: error instanceof Error ? error.message : 'Scrape çalıştırılamadı.',
    };
  }
}

/**
 * Admin: toplu URL scrape — yalnızca dry-run listesi (varsayılan ve önerilen).
 * Canlı insert için tekil scrapeToolUrlAdmin kullanılmalı.
 */
export async function scrapeToolUrlsAdmin(options = {}) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  try {
    const { parseBulkUrls, clampBulkLimit } = await import('@/lib/toolScrape');
    const limit = clampBulkLimit(options.limit);
    const parsed = parseBulkUrls(options.urls || options.text || '', { limit });

    if (parsed.urls.length === 0) {
      return { error: 'En az bir URL girin (satır veya virgülle ayırın).' };
    }

    // Toplu akış her zaman dry-run; canlı insert tekil yoldan.
    const dryRun = true;
    const provider = String(options.provider || 'auto')
      .trim()
      .toLowerCase();
    const categoryId = String(options.categoryId || '').trim();
    const enrichWithGemini = Boolean(options.enrichWithGemini);

    const results = [];
    for (const url of parsed.urls) {
      try {
        const single = await scrapeToolUrlAdmin({
          url,
          provider,
          categoryId,
          enrichWithGemini,
          dryRun: true,
        });
        results.push({
          url,
          ok: !single.error,
          error: single.error || null,
          report: single.report || null,
        });
      } catch (itemError) {
        results.push({
          url,
          ok: false,
          error: itemError instanceof Error ? itemError.message : String(itemError),
          report: null,
        });
      }
    }

    const okCount = results.filter((item) => item.ok).length;
    const failCount = results.length - okCount;

    return {
      success: true,
      report: {
        dryRun,
        limit,
        totalFound: parsed.totalFound,
        truncated: parsed.truncated,
        processed: results.length,
        okCount,
        failCount,
        enrichWithGemini,
        results,
      },
    };
  } catch (error) {
    logger.error('scrapeToolUrlsAdmin failed:', error);
    return {
      error: error instanceof Error ? error.message : 'Toplu scrape çalıştırılamadı.',
    };
  }
}

/**
 * Admin: seed URL kuyruğu (kategori bazlı) — host+name dedupe sonrası scrape.
 * dryRun varsayılan true; live insert yalnızca kuyruk adaylarında tek tek onay kuyruğuna yazar.
 */
export async function runScrapeSeedQueueAdmin(options = {}) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  try {
    const { buildScrapeQueue, clampQueueLimit, listSeedCategorySlugs, summarizeSeedCatalog } =
      await import('@/lib/toolScrape');

    const dryRun = options.dryRun !== false;
    const limit = clampQueueLimit(options.limit);
    const categorySlug = String(options.categorySlug || 'all')
      .trim()
      .toLowerCase();
    const provider = String(options.provider || 'auto')
      .trim()
      .toLowerCase();
    const enrichWithGemini = Boolean(options.enrichWithGemini);
    const categoryIdOverride = String(options.categoryId || '').trim();

    const supabaseAdmin = createAdminClient();

    // Katalog indeksi (host+name prefilter)
    const { data: catalogTools, error: catalogError } = await supabaseAdmin
      .from('tools')
      .select('id, name, slug, link, is_approved')
      .limit(4000);

    if (catalogError) {
      logger.warn('Seed kuyruk katalog okunamadı:', catalogError.message);
    }

    // Kategori slug → id (seed categorySlug eşlemesi)
    const { data: categories } = await supabaseAdmin
      .from('categories')
      .select('id, name, slug')
      .order('name')
      .limit(100);

    const categoryBySlug = new Map(
      (categories || []).map((item) => [String(item.slug || '').toLowerCase(), item])
    );

    const built = buildScrapeQueue({
      categorySlug,
      catalogTools: catalogTools || [],
      limit,
      includeGeneral: true,
    });

    if (built.queue.length === 0) {
      return {
        success: true,
        report: {
          dryRun,
          categorySlug,
          limit,
          seedCount: built.seedCount,
          queueCount: 0,
          skippedPrefilter: built.skipped,
          okCount: 0,
          failCount: 0,
          insertedCount: 0,
          results: [],
          availableCategories: listSeedCategorySlugs(),
          summary: summarizeSeedCatalog(),
          message: 'Kuyruk boş: seed yok veya hepsi katalogda (host/isim).',
        },
      };
    }

    const results = [];
    let insertedCount = 0;

    for (const job of built.queue) {
      const resolvedCategory =
        categoryIdOverride ||
        categoryBySlug.get(String(job.categorySlug || '').toLowerCase())?.id ||
        '';

      try {
        const single = await scrapeToolUrlAdmin({
          url: job.url,
          provider,
          categoryId: resolvedCategory || undefined,
          enrichWithGemini,
          dryRun,
        });

        const inserted = single.report?.inserted || null;
        if (inserted) insertedCount += 1;

        results.push({
          url: job.url,
          seedName: job.name,
          host: job.host,
          categorySlug: job.categorySlug,
          ok: !single.error,
          error: single.error || null,
          duplicate: Boolean(single.report?.duplicates?.reasons?.length),
          candidateName: single.report?.candidate?.name || null,
          inserted,
          warnings: single.report?.warnings || [],
        });
      } catch (itemError) {
        results.push({
          url: job.url,
          seedName: job.name,
          host: job.host,
          categorySlug: job.categorySlug,
          ok: false,
          error: itemError instanceof Error ? itemError.message : String(itemError),
          duplicate: false,
          candidateName: null,
          inserted: null,
          warnings: [],
        });
      }
    }

    const okCount = results.filter((item) => item.ok).length;
    const failCount = results.length - okCount;

    if (!dryRun && insertedCount > 0) {
      revalidatePath('/admin');
    }

    return {
      success: true,
      report: {
        dryRun,
        categorySlug,
        limit,
        seedCount: built.seedCount,
        queueCount: built.queue.length,
        skippedPrefilter: built.skipped,
        processed: results.length,
        okCount,
        failCount,
        insertedCount,
        enrichWithGemini,
        results,
        availableCategories: listSeedCategorySlugs(),
        summary: summarizeSeedCatalog(),
      },
    };
  } catch (error) {
    logger.error('runScrapeSeedQueueAdmin failed:', error);
    return {
      error: error instanceof Error ? error.message : 'Seed kuyruğu çalıştırılamadı.',
    };
  }
}

/**
 * Existing tool enrichment.
 * Brings older approved tools closer to the rich metadata produced by AI discovery.
 * Dry-run is the default; live updates must pass dryRun=false explicitly.
 */
export async function runExistingToolEnrichmentAdmin(options = {}) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  try {
    const { enrichExistingTools } = await import('@/lib/existingToolEnrichment');
    const report = await enrichExistingTools({
      dryRun: options.dryRun !== false,
      limit: options.limit || 5,
      includeGoodQuality: Boolean(options.includeGoodQuality),
    });

    if (!report.dryRun && report.updatedCount > 0) {
      revalidatePath('/admin');
      revalidatePath('/');
      for (const slug of report.touchedSlugs || []) {
        revalidatePath(`/tool/${slug}`);
        revalidatePath(`/en/tool/${slug}`);
      }
    }

    return { success: true, report };
  } catch (error) {
    logger.error('Existing tool enrichment failed:', error);
    return {
      error: error instanceof Error ? error.message : 'Mevcut araçlar zenginleştirilemedi.',
    };
  }
}

/**
 * Bulk-fill English name/description for approved tools missing EN fields.
 * Uses Cloud Translation API (admin-only, rate-limited batch).
 */
export async function bulkTranslateToolsToEnglish(options = {}) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const limit = Math.min(Math.max(Number(options.limit) || 8, 1), 25);
  const supabaseAdmin = createAdminClient();

  const { data: tools, error: toolsError } = await supabaseAdmin
    .from('tools')
    .select('id, name, description, name_en, description_en, slug')
    .eq('is_approved', true)
    .or('name_en.is.null,name_en.eq.,description_en.is.null,description_en.eq.')
    .order('updated_at', { ascending: true })
    .limit(limit);

  if (toolsError) {
    logger.error('bulkTranslateToolsToEnglish load error:', toolsError);
    return { error: 'Araçlar okunamadı.' };
  }

  if (!tools?.length) {
    return {
      success: true,
      scannedCount: 0,
      updatedCount: 0,
      failedCount: 0,
      message: 'EN alanı eksik onaylı araç bulunamadı.',
    };
  }

  const { translateText } = await import('@/utils/translate');
  let updatedCount = 0;
  let failedCount = 0;
  const updatedSlugs = [];

  for (const tool of tools) {
    try {
      const updates = {};
      if (!String(tool.name_en || '').trim() && tool.name) {
        updates.name_en = await translateText(tool.name, 'en');
      }
      if (!String(tool.description_en || '').trim() && tool.description) {
        updates.description_en = await translateText(tool.description, 'en');
      }

      if (Object.keys(updates).length === 0) continue;

      updates.updated_at = new Date().toISOString();
      const { error: updateError } = await supabaseAdmin
        .from('tools')
        .update(updates)
        .eq('id', tool.id);

      if (updateError) {
        failedCount += 1;
        logger.error('bulk EN update failed', tool.id, updateError);
        continue;
      }

      updatedCount += 1;
      if (tool.slug) {
        updatedSlugs.push(tool.slug);
        revalidatePath(`/tool/${tool.slug}`);
        revalidatePath(`/en/tool/${tool.slug}`);
      }
    } catch (error) {
      failedCount += 1;
      logger.error('bulk EN translate failed', tool.id, error);
    }
  }

  revalidatePath('/admin');
  revalidatePath('/');

  return {
    success: true,
    scannedCount: tools.length,
    updatedCount,
    failedCount,
    updatedSlugs,
  };
}

/**
 * Tool quality automation.
 * - Admin UI: no options (requires logged-in ADMIN_EMAIL)
 * - Cron: pass { cronSecret: process.env.CRON_SECRET } from trusted server routes only
 */
export async function runToolQualityAutomation(options = {}) {
  'use server';

  const cronSecret = process.env.CRON_SECRET;
  const isTrustedCron =
    Boolean(cronSecret) &&
    typeof options?.cronSecret === 'string' &&
    options.cronSecret === cronSecret;

  if (!isTrustedCron) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || user.email !== process.env.ADMIN_EMAIL) {
      return { error: 'Yetkiniz yok.' };
    }
  }

  const supabaseAdmin = createAdminClient();
  const geminiApiKey = process.env.GEMINI_API_KEY;
  const maxAiFixCount = 30;
  const { data: tools, error: toolsError } = await supabaseAdmin
    .from('tools')
    .select('id, name, slug, link, description, pricing_model, platforms, is_approved, updated_at')
    .eq('is_approved', true);

  if (toolsError) {
    logger.error('Kalite otomasyonu için araçlar okunamadı:', toolsError);
    return { error: 'Araçlar okunamadı. Lütfen tekrar deneyin.' };
  }

  if (!tools || tools.length === 0) {
    return {
      success: true,
      scannedCount: 0,
      updatedCount: 0,
      failedCount: 0,
      inferredPricingCount: 0,
      defaultedPlatformCount: 0,
      duplicateNameCount: 0,
      duplicateLinkCount: 0,
    };
  }

  const duplicateNames = new Map();
  const duplicateLinks = new Map();

  for (const tool of tools) {
    const normalizedName = String(tool.name || '')
      .trim()
      .toLocaleLowerCase('tr-TR');
    if (normalizedName) {
      duplicateNames.set(normalizedName, (duplicateNames.get(normalizedName) || 0) + 1);
    }

    const normalizedLink = normalizeToolLink(tool.link);
    if (normalizedLink) {
      duplicateLinks.set(normalizedLink, (duplicateLinks.get(normalizedLink) || 0) + 1);
    }
  }

  const duplicateNameCount = tools.filter((tool) => {
    const normalizedName = String(tool.name || '')
      .trim()
      .toLocaleLowerCase('tr-TR');
    return normalizedName && (duplicateNames.get(normalizedName) || 0) > 1;
  }).length;

  const duplicateLinkCount = tools.filter((tool) => {
    const normalizedLink = normalizeToolLink(tool.link);
    return normalizedLink && (duplicateLinks.get(normalizedLink) || 0) > 1;
  }).length;

  let updatedCount = 0;
  let failedCount = 0;
  let inferredPricingCount = 0;
  let defaultedPlatformCount = 0;
  let aiDescriptionFixCount = 0;
  let fallbackDescriptionFixCount = 0;
  let aiAttemptedCount = 0;
  let aiSkippedDueToLimitCount = 0;
  let aiRateLimitHitCount = 0;
  let aiSkippedDueToMissingKeyCount = 0;
  let shortDescriptionCount = 0;
  let englishDescriptionCount = 0;
  const touchedSlugs = new Set();

  for (const tool of tools) {
    const updates = {};
    const normalizedName = normalizeTextField(tool.name);
    const normalizedDescription = normalizeTextField(tool.description, {
      preserveNewLines: true,
    });
    const normalizedLink = normalizeToolUrl(tool.link);

    if (normalizedName && normalizedName !== String(tool.name || '').trim()) {
      updates.name = normalizedName;
      if (!String(tool.slug || '').trim()) {
        updates.slug = slugify(normalizedName);
      }
    }

    const isShortDescription =
      normalizedDescription.length > 0 && normalizedDescription.length < 80;
    const isEnglishDescription = isLikelyEnglishDescription(normalizedDescription);
    if (isShortDescription) shortDescriptionCount += 1;
    if (isEnglishDescription) englishDescriptionCount += 1;

    if (normalizedDescription && normalizedDescription !== String(tool.description || '').trim()) {
      updates.description = normalizedDescription;
    }

    if (normalizedLink && normalizedLink !== String(tool.link || '').trim()) {
      updates.link = normalizedLink;
    }

    if (
      geminiApiKey &&
      aiAttemptedCount < maxAiFixCount &&
      (isShortDescription || isEnglishDescription)
    ) {
      aiAttemptedCount += 1;
      const aiResult = await rewriteToolDescriptionWithGemini({
        name: normalizedName || tool.name,
        description: normalizedDescription || tool.description,
        link: normalizedLink || tool.link,
        apiKey: geminiApiKey,
      });

      if (aiResult.rateLimited) {
        aiRateLimitHitCount += 1;
      }

      if (aiResult.text && aiResult.text !== (updates.description || normalizedDescription || '')) {
        updates.description = aiResult.text;
        aiDescriptionFixCount += 1;
      }
    } else if (!geminiApiKey && (isShortDescription || isEnglishDescription)) {
      aiSkippedDueToMissingKeyCount += 1;
    } else if (
      geminiApiKey &&
      aiAttemptedCount >= maxAiFixCount &&
      (isShortDescription || isEnglishDescription)
    ) {
      aiSkippedDueToLimitCount += 1;
    }

    if (!updates.description && isShortDescription) {
      const fallbackDescription = buildFallbackToolDescription({
        name: normalizedName || tool.name,
        description: normalizedDescription || tool.description,
        link: normalizedLink || tool.link,
      });

      if (
        fallbackDescription &&
        fallbackDescription !== (normalizedDescription || String(tool.description || '').trim())
      ) {
        updates.description = fallbackDescription;
        fallbackDescriptionFixCount += 1;
      }
    }

    const hasPlatforms = Array.isArray(tool.platforms) && tool.platforms.filter(Boolean).length > 0;
    if (!hasPlatforms) {
      const inferredPlatforms = inferPlatformsFromLink(
        normalizedLink || String(tool.link || '').trim()
      );
      if (inferredPlatforms) {
        updates.platforms = inferredPlatforms;
        defaultedPlatformCount += 1;
      }
    }

    if (!tool.pricing_model) {
      const inferredPricing = inferPricingModel(
        normalizedDescription || tool.description,
        normalizedLink || tool.link
      );
      if (inferredPricing) {
        updates.pricing_model = inferredPricing;
        inferredPricingCount += 1;
      }
    }

    if (Object.keys(updates).length === 0) continue;

    updates.updated_at = new Date().toISOString();
    const { error: updateError } = await supabaseAdmin
      .from('tools')
      .update(updates)
      .eq('id', tool.id);

    if (updateError) {
      failedCount += 1;
      logger.error(`Kalite otomasyonu güncelleme hatası (tool:${tool.id}):`, updateError);
      if (updates.pricing_model) inferredPricingCount -= 1;
      if (updates.platforms) defaultedPlatformCount -= 1;
      continue;
    }

    updatedCount += 1;
    if (tool.slug) touchedSlugs.add(tool.slug);
    if (updates.slug) touchedSlugs.add(updates.slug);
  }

  revalidatePath('/admin');
  revalidatePath('/');
  for (const slug of touchedSlugs) {
    revalidatePath(`/tool/${slug}`);
  }

  return {
    success: true,
    scannedCount: tools.length,
    updatedCount,
    failedCount,
    inferredPricingCount,
    defaultedPlatformCount,
    duplicateNameCount,
    duplicateLinkCount,
    shortDescriptionCount,
    englishDescriptionCount,
    aiDescriptionFixCount,
    fallbackDescriptionFixCount,
    aiAttemptedCount,
    aiSkippedDueToLimitCount,
    aiRateLimitHitCount,
    aiSkippedDueToMissingKeyCount,
    aiEnabled: Boolean(geminiApiKey),
    ranAt: new Date().toISOString(),
  };
}

export async function deleteTool(formData) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const toolId = formData.get('toolId');

  if (!toolId) {
    return { error: "Araç ID'si bulunamadı." };
  }

  const { error } = await supabase.from('tools').delete().eq('id', toolId);

  if (error) {
    logger.error('Araç silme hatası:', error);
    return { error: 'Araç silinirken bir hata oluştu.' };
  }

  revalidatePath('/admin');
  revalidatePath('/');

  return { success: 'Araç başarıyla silindi.' };
}

export async function getSimilarTools(currentTool) {
  'use server';

  if (!currentTool) {
    return { success: false, error: 'Mevcut araç bilgisi eksik.' };
  }

  try {
    const otherTools = await getOtherToolsForAI(currentTool.id);
    if (otherTools.length === 0) {
      return {
        success: false,
        error: 'Karşılaştırılacak başka araç bulunamadı.',
      };
    }

    const formattedTools = otherTools
      .map((t) => `- ${t.name} (${t.slug}): ${t.description}`)
      .join('\n');
    const prompt = `
      Bir "AI Araçları Keşif Platformu" için tavsiye motorusun. Sana verilen bir araca en çok benzeyen veya onu tamamlayan 3 aracı, aşağıdaki listeden seçmelisin.

      Referans Araç: 
      - Adı: "${currentTool.name}"
      - Açıklaması: "${currentTool.description}"

      Karşılaştırılacak Diğer Araçların Listesi:
      ${formattedTools}

      Görevin: Referans araca en çok benzeyen veya onu tamamlayan en iyi 3 aracı seçmek ve her biri için neden benzer/tamamlayıcı olduğunu TEK bir cümle ile açıklamaktır. Cevabını SADECE aşağıdaki JSON formatında ver. Başka hiçbir metin veya açıklama ekleme.
    `;

    const chatHistory = [{ role: 'user', parts: [{ text: prompt }] }];
    const payload = {
      contents: chatHistory,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            similar_tools: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  slug: { type: 'STRING' },
                  reason: { type: 'STRING' },
                },
                required: ['name', 'slug', 'reason'],
              },
            },
          },
        },
      },
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return { success: false, error: 'Gemini API anahtarı bulunamadı.' };
    }

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      logger.error('Gemini API Hatası (Benzer Araçlar):', errorBody);
      return { success: false, error: 'Yapay zeka modelinden hata alındı.' };
    }

    const result = await response.json();

    if (
      result.candidates &&
      result.candidates[0].content &&
      result.candidates[0].content.parts[0].text
    ) {
      const textResponse = result.candidates[0].content.parts[0].text;
      const parsedJson = JSON.parse(textResponse);
      return { success: true, data: parsedJson.similar_tools || [] };
    } else {
      return {
        success: false,
        error: 'Yapay zeka modelinden beklenen formatta bir cevap alınamadı.',
      };
    }
  } catch (e) {
    logger.error('Benzer araçlar fonksiyonunda genel hata:', e);
    return {
      success: false,
      error: 'Tavsiye alınırken beklenmedik bir hata oluştu.',
    };
  }
}

export async function getRandomTool() {
  'use server';

  const supabase = await createClient();

  const { data, error } = await supabase
    .from('tools')
    .select('slug')
    .eq('is_approved', true)
    .order('random()')
    .limit(1)
    .single();

  if (error || !data) {
    logger.error('Rastgele araç çekilirken hata:', error);
    return redirect('/');
  }

  return redirect(`/tool/${data.slug}`);
}

export async function fetchMoreTools({ page = 0, searchParams, locale = 'tr' }) {
  'use server';

  const supabase = await createClient(await cookies());

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from('profiles').select('stripe_price_id').eq('id', user.id).single()
    : { data: null };

  const isProUser = !!profile?.stripe_price_id || (user && user.email === process.env.ADMIN_EMAIL);

  const searchText = searchParams.search || null;
  const categorySlug = searchParams.category || null;
  const sortBy = searchParams.sort || 'popularity';
  const tags = searchParams.tags ? searchParams.tags.split(',').map(Number) : [];
  const pricingModel = searchParams.pricing || null;
  const platforms = searchParams.platforms ? searchParams.platforms.split(',') : [];
  const tier = searchParams.tier || null;

  const { data: tools, error } = await supabase.rpc('get_public_tools', {
    p_page: page,
    p_page_size: ITEMS_PER_PAGE,
    p_search_text: searchText,
    p_category_slug: categorySlug,
    p_sort_by: sortBy,
    p_tags: tags,
    p_pricing_model: pricingModel,
    p_platforms: platforms,
    p_tier: tier,
    p_is_pro_user: isProUser,
  });

  if (error) {
    logger.error('Araç çekerken hata:', error.message);
    return [];
  }

  let localizedById = new Map();
  if (locale === 'en' && tools.length > 0) {
    const { data: localizedRows, error: localizedError } = await supabase
      .from('tools')
      .select('id, name_en, description_en')
      .in(
        'id',
        tools.map((tool) => tool.id)
      );
    if (localizedError) {
      logger.warn('Homepage English tool fields could not be loaded:', localizedError);
    } else {
      localizedById = new Map((localizedRows || []).map((row) => [String(row.id), row]));
    }
  }

  const mappedTools = tools.map((tool) => ({
    ...tool,
    ...(locale === 'en'
      ? {
          name: localizedById.get(String(tool.id))?.name_en || tool.name,
          description: localizedById.get(String(tool.id))?.description_en || tool.description,
        }
      : {}),
    popularity_score: Number(tool.popularity_score) || 0,
  }));

  // Sponsorlu araçları üstte göstermek için sayfa içi sıralama (eğer varsa)
  return mappedTools.sort((a, b) => {
    if (a.is_promoted && !b.is_promoted) return -1;
    if (!a.is_promoted && b.is_promoted) return 1;
    return 0;
  });
}

export async function recordVariantImpression(variantId) {
  'use server';
  if (!variantId) return;
  const supabase = await createClient();
  await supabase.rpc('increment_variant_impression', { p_variant_id: variantId });
}

export async function recordVariantClick(variantId) {
  'use server';
  if (!variantId) return;
  const supabase = await createClient();
  await supabase.rpc('increment_variant_click', { p_variant_id: variantId });
}

export async function generateToolVariants(toolId) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Bu özelliği kullanmak için yetkiniz yok.' };
  }

  if (!toolId) {
    return { error: "Analiz edilecek araç ID'si bulunamadı." };
  }

  try {
    const { data: tool, error: toolError } = await supabase
      .from('tools')
      .select('name, description')
      .eq('id', toolId)
      .single();

    if (toolError) throw new Error('Araç bilgileri alınamadı.');

    const prompt = `
      Sen, teknoloji ürünleri için pazarlama metinleri yazma konusunda uzman bir metin yazarı (copywriter)'sın. Görevin, sana verilen bir yapay zeka aracının orijinal başlığına ve açıklamasına bakarak, kullanıcıların tıklama oranını (CTR) artıracak, daha dikkat çekici ve fayda odaklı 3 adet alternatif başlık ve açıklama çifti üretmektir.

      ORİJİNAL İÇERİK:
      - Başlık: "${tool.name}"
      - Açıklama: "${tool.description}"

      Cevabını SADECE aşağıdaki JSON formatında ver. Başka hiçbir metin veya açıklama ekleme.
    `;

    const chatHistory = [{ role: 'user', parts: [{ text: prompt }] }];
    const payload = {
      contents: chatHistory,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            variants: {
              type: 'ARRAY',
              description: '3 adet başlık ve açıklama çifti içeren bir dizi.',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  description: { type: 'STRING' },
                },
                required: ['title', 'description'],
              },
            },
          },
        },
      },
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return { error: 'Gemini API anahtarı bulunamadı.' };

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.json();
      return {
        error: `Yapay zeka modelinden hata alındı: ${errorBody.error?.message}`,
      };
    }

    const result = await response.json();
    if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
      const parsedResult = JSON.parse(result.candidates[0].content.parts[0].text);
      return { success: true, data: parsedResult.variants };
    } else {
      return {
        error: 'Yapay zeka modelinden beklenen formatta bir cevap alınamadı.',
      };
    }
  } catch (e) {
    logger.error('AI Varyant Üretme fonksiyonunda hata:', e.message);
    return {
      error: `Analiz oluşturulurken beklenmedik bir hata oluştu: ${e.message}`,
    };
  }
}

export async function updateToolVariants(formData) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const toolId = formData.get('toolId');
  const variants = JSON.parse(formData.get('variants') || '[]');

  if (!toolId) {
    return { error: "Araç ID'si bulunamadı." };
  }

  const supabaseAdmin = createAdminClient();

  const { error: deleteError } = await supabaseAdmin
    .from('tool_variants')
    .delete()
    .eq('tool_id', toolId)
    .eq('is_original', false);

  if (deleteError) {
    logger.error('Eski varyantları silme hatası:', deleteError);
    return { error: 'Varyantlar güncellenirken bir hata oluştu.' };
  }

  if (variants.length > 0) {
    const variantsToInsert = variants.map((v) => ({
      tool_id: toolId,
      title: v.title,
      description: v.description,
      is_active: v.is_active,
      is_original: false,
    }));

    const { error: insertError } = await supabaseAdmin
      .from('tool_variants')
      .insert(variantsToInsert);

    if (insertError) {
      logger.error('Yeni varyantları ekleme hatası:', insertError);
      return { error: 'Varyantlar güncellenirken bir hata oluştu.' };
    }
  }

  revalidatePath('/admin');
  return { success: 'Araç varyantları başarıyla güncellendi.' };
}

export async function applyWinningVariant(formData) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return { error: 'Yetkiniz yok.' };
  }

  const toolId = formData.get('toolId');
  const newTitle = formData.get('newTitle');
  const newDescription = formData.get('newDescription');

  if (!toolId || !newTitle || !newDescription) {
    return { error: 'Gerekli bilgiler eksik.' };
  }

  const supabaseAdmin = createAdminClient();

  const { error: updateError } = await supabaseAdmin
    .from('tools')
    .update({ name: newTitle, description: newDescription })
    .eq('id', toolId);

  if (updateError) {
    logger.error('Kazanan varyant uygulanırken hata:', updateError);
    return { error: 'Araç güncellenirken bir hata oluştu.' };
  }

  await supabaseAdmin.from('tool_variants').delete().eq('tool_id', toolId).eq('is_original', false);

  revalidatePath('/admin');
  return {
    success: 'Kazanan varyant başarıyla uygulandı ve test sonlandırıldı.',
  };
}

export async function getToolPreviewData(toolSlug) {
  'use server';

  if (!toolSlug) {
    return { error: 'Araç kimliği bulunamadı.' };
  }

  const supabase = await createClient();
  const { data: tool, error } = await supabase
    .from('tools_with_ratings')
    .select(
      'id, name, description, slug, average_rating, total_ratings, category_name, pricing_model, link'
    )
    .eq('slug', toolSlug)
    .single();

  if (error || !tool) {
    logger.error('Önizleme verisi çekilirken hata:', error);
    return { error: 'Araç detayları alınamadı.' };
  }

  return { success: true, data: tool };
}

export async function recordToolVisit(toolId) {
  'use server';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return;
  }

  const { error } = await supabase.rpc('update_quest_progress', {
    p_user_id: user.id,
    p_action_type: 'visit_tool',
  });

  if (error) {
    logger.error('Araç ziyareti görevi güncellenirken hata:', error);
  }
}

export async function getToolDetailsForPreview(toolId) {
  'use server';

  if (!toolId) {
    return { error: "Araç ID'si bulunamadı." };
  }

  try {
    const supabase = await createClient();

    const { data: tool, error: toolError } = await supabase
      .from('tools_with_ratings')
      .select('*')
      .eq('id', toolId)
      .single();

    if (toolError || !tool) {
      throw new Error('Araç detayları veritabanında bulunamadı.');
    }

    const [{ data: comments }, { data: prompts }] = await Promise.all([
      supabase
        .from('comments')
        .select('content, profiles(username, avatar_url)')
        .eq('tool_id', toolId)
        .limit(2),
      supabase
        .from('prompts')
        .select('title')
        .eq('tool_id', toolId)
        .order('vote_count', { ascending: false })
        .limit(2),
    ]);

    return {
      success: true,
      data: {
        tool,
        comments: comments || [],
        prompts: prompts || [],
      },
    };
  } catch (e) {
    logger.error('Araç önizleme verisi çekilirken hata:', e.message);
    return { error: `Veri alınırken bir hata oluştu: ${e.message}` };
  }
}

export async function upsertRating(formData) {
  'use server';
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'Puan vermek için giriş yapmalısınız.' };
  }

  const toolId = formData.get('toolId');
  const rating = formData.get('rating');
  const toolSlug = formData.get('toolSlug');

  if (!toolId || !rating) {
    return { error: 'Araç veya puan bilgisi eksik.' };
  }

  const { error } = await supabase.from('ratings').upsert({
    tool_id: toolId,
    user_id: user.id,
    rating: rating,
  });

  if (error) {
    logger.error('Puanlama hatası:', error);
    return { error: 'Puanınız kaydedilirken bir hata oluştu.' };
  }

  revalidatePath(`/tool/${toolSlug}`);
  return { success: 'Puanınız başarıyla kaydedildi.' };
}

export async function getSearchSuggestions(query, locale = 'tr') {
  'use server';
  if (!query || query.length < 2) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tools')
    .select('id, name, name_en, slug, link, tier, categories(name, slug)')
    .eq('is_approved', true)
    .ilike('name', `%${query}%`)
    .limit(5);
  if (error) {
    logger.error('Arama önerileri hatası:', error);
    return [];
  }
  return (data || []).map((tool) => ({
    ...tool,
    name: locale === 'en' && tool.name_en ? tool.name_en : tool.name,
    category_name: tool.categories?.name || null,
    category_slug: tool.categories?.slug || null,
    categories: undefined,
  }));
}
