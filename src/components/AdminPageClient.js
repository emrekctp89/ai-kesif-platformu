/*
 * ---------------------------------------------------
 * 1. GÜNCELLENMİŞ BİLEŞEN: src/components/AdminPageClient.js
 * Bu, tüm sekmeleri ve interaktif yönetim araçlarını yöneten
 * nihai istemci bileşenidir.
 * ---------------------------------------------------
 */
'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import toast from 'react-hot-toast';
import { useLocale, useTranslations } from 'next-intl';
import {
  CalendarDays,
  Check,
  ExternalLink,
  Mail,
  MousePointerClick,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

import { ApprovalMailBotCard } from '@/components/admin/ApprovalMailBotCard';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  approveTool,
  approveShowcaseItem,
  rejectTool,
  runToolQualityAutomation,
  runToolDiscoveryAdmin,
  runExistingToolEnrichmentAdmin,
  bulkTranslateToolsToEnglish,
  updateToolLinkReportStatus,
  scrapeToolUrlAdmin,
  scrapeToolUrlsAdmin,
  runScrapeSeedQueueAdmin,
  pinKasifSoftLandingWinner,
  setKasifDeepseekSuperpower,
  getKasifOpsDigestHistory,
  runKasifOpsDigestNow,
  reviewKasifGoalCandidate,
} from '@/app/actions';
import { summarizeSeedCatalog } from '@/lib/toolScrape/seedUrls';
import { deleteReportedComment, dismissAlert } from '@/app/actions/moderation';
import { AiToolFactory } from './AiToolFactory';
import { BlogManager } from './BlogManager';
import { ChallengeManager } from './ChallengeManager';
import { ContentReviewQueue } from './ContentReviewQueue';
import { CreatorApplicationsPanel } from './CreatorApplicationsPanel';
import { NewsletterManager } from './NewsletterManager';
import { TagManager } from './TagManager';
import { CategoryManager } from './CategoryManager';
import { FeaturedToggle } from './FeaturedToggle';
import { EditToolDialog } from './EditToolDialog';
import { DeleteToolButton } from './DeleteToolButton';
import {
  getToolQualityIssues,
  isLikelyEnglishDescription,
  normalizeToolLink,
} from '@/lib/toolQuality';
import { getCategoryLabel } from '@/lib/categoryLocalization';
import { buildKasifQualityStats, formatKasifGoalLabel, isKasifIssueInteraction } from '@/lib/kasif';
import { formatPlatform, formatPricing } from '@/utils/formatPricing';

function getQualityPriority(issues, duplicateNameCount, duplicateLinkCount) {
  if (issues.some((issue) => issue.key === 'link-invalid')) return 'high';
  if (duplicateLinkCount > 1) return 'high';
  if (issues.some((issue) => issue.key === 'source')) return 'high';
  if (issues.some((issue) => issue.key === 'english')) return 'high';
  if (issues.some((issue) => issue.key === 'link-review')) return 'medium';
  if (issues.some((issue) => issue.key === 'icon')) return 'medium';
  if (duplicateNameCount > 1) return 'medium';
  if (issues.length >= 2) return 'medium';
  if (issues.length === 1) return 'low';
  return 'clean';
}

function getQualityPriorityMeta(priority, t) {
  const meta = {
    high: {
      label: t('priorityHigh'),
      className: 'bg-red-600 hover:bg-red-600',
    },
    medium: {
      label: t('priorityMedium'),
      className: 'bg-orange-600 hover:bg-orange-600',
    },
    low: {
      label: t('priorityLow'),
      className: 'bg-sky-600 hover:bg-sky-600',
    },
    clean: {
      label: t('priorityClean'),
      className: 'bg-emerald-600 hover:bg-emerald-600',
    },
  };

  return meta[priority] || meta.clean;
}

function getQualityActionHint(issues, duplicateNameCount, duplicateLinkCount) {
  if (issues.some((issue) => issue.key === 'link-invalid')) {
    return 'Link audit bu kaydı kesin kırık işaretlemiş; resmi siteyi tarayıcıda aç, alternatif URL bul veya aracı pasife al.';
  }
  if (issues.some((issue) => issue.key === 'link-review')) {
    return 'Link audit manuel inceleme istiyor; 403/429 çoğu zaman bot korumasıdır, silmeden önce canlı sitede elle kontrol et.';
  }
  if (duplicateLinkCount > 1) {
    return 'Önce aynı bağlantıdaki kayıtları karşılaştır; en dolu kaydı koruyup diğerini sil veya birleştir.';
  }
  if (issues.some((issue) => issue.key === 'english')) {
    return 'Açıklamayı Türkçeleştir ve kullanıcı faydasını ilk cümlede netleştir.';
  }
  if (issues.some((issue) => issue.key === 'source')) {
    return "Bu kayıt dizin/ara toplayıcı siteye gidiyor; resmi ürün URL'sini bulup linki değiştir.";
  }
  if (duplicateNameCount > 1) {
    return 'Aynı adlı kayıtları kontrol et; gerçekten farklı ürün değilse tek kayda indir.';
  }
  if (issues.some((issue) => issue.key === 'metadata')) {
    return 'Fiyat modeli ve platform bilgisini tamamla; filtre sonuçları daha isabetli olur.';
  }
  if (issues.some((issue) => issue.key === 'icon')) {
    return 'Bağlantıyı doğrula; URL geçersizse araç ikonu alınamaz ve kartta fallback görünür.';
  }
  if (issues.some((issue) => issue.key === 'short')) {
    return 'Açıklamayı kullanım amacı, öne çıkan özellik ve hedef kullanıcıyla genişlet.';
  }

  return 'Kayıt iyi görünüyor; istersen öne çıkarma veya kategori doğruluğunu kontrol et.';
}

function getLinkAuditIssue(tool) {
  const status = String(tool.link_check_status || '')
    .trim()
    .toLowerCase();
  if (!status || status === 'valid' || status === 'manual_valid' || status === 'skipped')
    return null;

  const checkedAt = tool.link_checked_at
    ? new Intl.DateTimeFormat('tr-TR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Istanbul',
      }).format(new Date(tool.link_checked_at))
    : null;
  const suffix = checkedAt ? ` · ${checkedAt}` : '';

  if (status === 'invalid') {
    return {
      key: 'link-invalid',
      label: `Kırık link${suffix}`,
    };
  }

  if (status === 'review') {
    return {
      key: 'link-review',
      label: `Link inceleme${suffix}`,
    };
  }

  return {
    key: 'link-review',
    label: `Link durumu: ${status}${suffix}`,
  };
}

const linkReportReasonLabels = {
  broken: 'Site açılmıyor / kırık link',
  redirects_wrong: 'Yanlış siteye yönlendiriyor',
  suspicious: 'Şüpheli veya güvenli görünmüyor',
  outdated: 'Link güncel değil',
  other: 'Diğer',
};

const linkReportStatusLabels = {
  open: 'Açık',
  reviewing: 'İncelemede',
  resolved: 'Çözüldü',
  dismissed: 'Geçersiz',
};

function formatReportDate(value) {
  if (!value) return 'Tarih yok';
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Istanbul',
  }).format(new Date(value));
}

function getReportStatusBadgeClass(status) {
  if (status === 'open') return 'bg-red-600 hover:bg-red-600';
  if (status === 'reviewing') return 'bg-orange-600 hover:bg-orange-600';
  if (status === 'resolved') return 'bg-emerald-600 hover:bg-emerald-600';
  return 'bg-slate-600 hover:bg-slate-600';
}

function getCanonicalScore(tool) {
  const descriptionLength = String(tool.description || '').trim().length;
  let score = Math.min(descriptionLength, 300) / 30;

  if (!isLikelyEnglishDescription(tool.description)) score += 5;
  if (tool.pricing_model) score += 2;
  if (Array.isArray(tool.platforms) && tool.platforms.length > 0) score += 2;
  if (tool.tool_tags?.length > 0) score += 1;
  if (tool.is_featured) score += 2;

  try {
    const hostname = new URL(tool.link).hostname.replace(/^www\./, '');
    if (!hostname.endsWith('topai.tools')) score += 4;
  } catch {
    score -= 5;
  }

  return score;
}

function PendingToolCard({ tool, categories, allTags, hasDuplicateLink }) {
  const t = useTranslations('AdminClient');
  const tSubmit = useTranslations('Submit');
  const tPricing = useTranslations('Pricing');
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const qualityWarnings = [
    !tool.description || tool.description.trim().length < 60 ? t('warnShortDesc') : null,
    !tool.category_id ? t('warnNoCategory') : null,
    !tool.link ? t('warnNoLink') : null,
    !tool.slug ? t('warnNoSlug') : null,
    hasDuplicateLink ? t('warnDupLink') : null,
  ].filter(Boolean);
  const categoryLabel = getCategoryLabel(tool.categories, locale) || t('uncategorized');
  const pricingLabel = formatPricing(tool.pricing_model, tPricing);
  const platformLabels = (Array.isArray(tool.platforms) ? tool.platforms : [])
    .map((platform) => formatPlatform(String(platform || '').trim(), tSubmit('chromeExtension')))
    .filter(Boolean);

  const runAction = (action, successFallback) => {
    const formData = new FormData();
    formData.set('toolId', tool.id);

    startTransition(async () => {
      const result = await action(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result?.success || successFallback);
      if (result?.mailStatus === 'sent') toast.success(t('mailBotToastSent'));
      else if (
        result?.mailStatus === 'failed' &&
        String(result.mailReason || '').startsWith('resend_')
      )
        toast.error(t('mailBotToastResend'));
      else if (result?.mailStatus === 'failed') toast.error(t('mailBotToastFailed'));
      else if (result?.mailStatus === 'paused') toast(t('mailBotToastPaused'));
      else if (result?.mailReason === 'internal_sender') toast(t('mailBotToastInternal'));
      else if (result?.mailReason === 'invalid_email') toast(t('mailBotToastInvalid'));
      router.refresh();
    });
  };

  return (
    <article className="rounded-xl border border-border/50 bg-card p-4 shadow-sm glass-panel sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{tool.name}</h3>
            <Badge variant="outline">{categoryLabel}</Badge>
            {qualityWarnings.length === 0 && (
              <Badge className="bg-emerald-600 hover:bg-emerald-600">{t('readyForReview')}</Badge>
            )}
          </div>

          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
            {tool.description || t('noDescription')}
          </p>

          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            {tool.link ? (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('fieldWebsite')}
                </dt>
                <dd className="mt-1 truncate">
                  <a
                    href={tool.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {tool.link}
                  </a>
                </dd>
              </div>
            ) : null}
            {tool.category_note ? (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('fieldCategoryNote')}
                </dt>
                <dd className="mt-1 whitespace-pre-wrap leading-6">{tool.category_note}</dd>
              </div>
            ) : null}
            {pricingLabel ? (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('fieldPricing')}
                </dt>
                <dd className="mt-1">{pricingLabel}</dd>
              </div>
            ) : null}
            {platformLabels.length > 0 ? (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('fieldPlatforms')}
                </dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {platformLabels.map((platform) => (
                    <Badge key={platform} variant="secondary">
                      {platform}
                    </Badge>
                  ))}
                </dd>
              </div>
            ) : null}
            {tool.demo_url ? (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('fieldDemoUrl')}
                </dt>
                <dd className="mt-1 truncate">
                  <a
                    href={tool.demo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {tool.demo_url}
                  </a>
                </dd>
              </div>
            ) : null}
          </dl>

          {tool.suggestion_note ? (
            <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm leading-6">
              <span className="font-semibold">{t('suggestionNote')}: </span>
              {tool.suggestion_note}
            </p>
          ) : null}

          {tool.screenshot_url ? (
            <a
              href={tool.screenshot_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 block"
            >
              <Image
                src={tool.screenshot_url}
                alt={t('screenshotAlt', { name: tool.name })}
                width={640}
                height={360}
                className="max-h-48 w-full rounded-lg border object-contain bg-muted"
              />
            </a>
          ) : null}

          <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Mail aria-hidden="true" className="h-4 w-4 shrink-0" />
              <dt className="sr-only">{t('fieldSender')}</dt>
              <dd className="truncate">{tool.suggester_email || t('unknownSender')}</dd>
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
              <dt className="sr-only">{t('fieldSubmittedAt')}</dt>
              <dd>
                {tool.created_at
                  ? new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'tr-TR', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Europe/Istanbul',
                    }).format(new Date(tool.created_at))
                  : t('unknownDate')}
              </dd>
            </div>
          </dl>

          {qualityWarnings.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2" aria-label={t('qualityWarningsLabel')}>
              {qualityWarnings.map((warning) => (
                <Badge
                  key={warning}
                  variant="secondary"
                  className="gap-1 text-amber-700 dark:text-amber-300"
                >
                  <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
                  {warning}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 lg:max-w-[260px] lg:justify-end">
          {tool.link && (
            <Button asChild variant="outline" size="sm">
              <a href={tool.link} target="_blank" rel="noopener noreferrer">
                {t('openSite')}
                <ExternalLink aria-hidden="true" className="ml-2 h-4 w-4" />
              </a>
            </Button>
          )}
          {tool.demo_url && (
            <Button asChild variant="outline" size="sm">
              <a href={tool.demo_url} target="_blank" rel="noopener noreferrer">
                {t('openDemo')}
                <ExternalLink aria-hidden="true" className="ml-2 h-4 w-4" />
              </a>
            </Button>
          )}
          <EditToolDialog tool={tool} categories={categories} allTags={allTags} />
          <Button
            size="sm"
            disabled={
              isPending ||
              qualityWarnings.includes(t('warnNoLink')) ||
              qualityWarnings.includes(t('warnNoCategory')) ||
              qualityWarnings.includes(t('warnNoSlug'))
            }
            onClick={() => runAction(approveTool, t('approvedSuccess'))}
          >
            <Check aria-hidden="true" className="mr-2 h-4 w-4" />
            {isPending ? t('processing') : t('approve')}
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" size="sm" disabled={isPending}>
                <Trash2 aria-hidden="true" className="mr-2 h-4 w-4" />
                {t('reject')}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('confirmRejectTitle', { name: tool.name })}</AlertDialogTitle>
                <AlertDialogDescription>{t('confirmRejectBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => runAction(rejectTool, t('rejectedSuccess'))}
                >
                  {t('confirmRejectAction')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </article>
  );
}

// "İçerik Onayı" Sekmesi
function ApprovalQueueTab({
  unapprovedTools,
  unapprovedShowcaseItems,
  approvedTools,
  categories,
  allTags,
  approvalMailBot,
}) {
  const t = useTranslations('AdminClient');
  const router = useRouter();
  const [kasifDiscoverReport, setKasifDiscoverReport] = React.useState(null);
  const [isKasifDiscoverPending, startKasifDiscoverTransition] = React.useTransition();
  const approvedLinks = new Set(approvedTools.map((tool) => normalizeToolLink(tool.link)));

  const runKasifWebDiscovery = (dryRun = true) => {
    startKasifDiscoverTransition(async () => {
      const result = await runToolDiscoveryAdmin({
        dryRun,
        limit: 8,
        candidateCount: 16,
        autoApprove: false,
        scrapePages: true,
      });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setKasifDiscoverReport(result.report);
      const accepted = result.report?.acceptedCount ?? 0;
      const inserted = result.report?.insertedCount ?? 0;
      const skipped = result.report?.skippedCount ?? 0;
      toast.success(
        dryRun
          ? t('kasifDiscoverDryRunOk', { accepted, skipped })
          : t('kasifDiscoverLiveOk', { inserted, skipped })
      );
      if (!dryRun) router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <Card className="glass-panel border-violet-500/30 bg-violet-500/5">
        <CardHeader className="space-y-2">
          <CardTitle className="text-base">{t('kasifDiscoverTitle')}</CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {t('kasifDiscoverDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
            <li>{t('kasifDiscoverStep1')}</li>
            <li>{t('kasifDiscoverStep2')}</li>
            <li>{t('kasifDiscoverStep3')}</li>
            <li>{t('kasifDiscoverStep4')}</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isKasifDiscoverPending}
              onClick={() => runKasifWebDiscovery(true)}
            >
              {isKasifDiscoverPending ? t('kasifDiscoverRunning') : t('kasifDiscoverPreview')}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" size="sm" disabled={isKasifDiscoverPending}>
                  {t('kasifDiscoverToQueue')}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t('kasifDiscoverConfirmTitle')}</AlertDialogTitle>
                  <AlertDialogDescription>{t('kasifDiscoverConfirmBody')}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
                  <AlertDialogAction onClick={() => runKasifWebDiscovery(false)}>
                    {t('kasifDiscoverConfirmCta')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          {kasifDiscoverReport ? (
            <div className="space-y-2 rounded-xl border bg-background/70 p-3 text-xs">
              <p className="font-medium text-foreground">
                {t('kasifDiscoverReportLine', {
                  generated: kasifDiscoverReport.generatedCount ?? 0,
                  accepted: kasifDiscoverReport.acceptedCount ?? 0,
                  inserted: kasifDiscoverReport.insertedCount ?? 0,
                  skipped: kasifDiscoverReport.skippedCount ?? 0,
                  mode: kasifDiscoverReport.dryRun ? 'dry-run' : 'kayıt',
                })}
              </p>
              {kasifDiscoverReport.scrapedOkCount != null ? (
                <p className="text-muted-foreground">
                  {t('kasifDiscoverScrapeLine', {
                    ok: kasifDiscoverReport.scrapedOkCount,
                    fail: kasifDiscoverReport.scrapedFailCount ?? 0,
                  })}
                </p>
              ) : null}
              <ul className="space-y-1 text-muted-foreground">
                {(kasifDiscoverReport.acceptedCandidates || []).slice(0, 8).map((item) => (
                  <li key={item.slug || item.link || item.name} className="truncate">
                    • {item.name}
                    {item.link ? ` — ${item.link}` : ''}
                    {item.scrape?.ok === true
                      ? ' · scrape✓'
                      : item.scrape?.ok === false
                        ? ' · scrape✗'
                        : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-[11px] text-muted-foreground">{t('kasifDiscoverHint')}</p>
        </CardContent>
      </Card>

      <ApprovalMailBotCard bot={approvalMailBot} />
      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle>{t('pendingToolsTitle', { count: unapprovedTools.length })}</CardTitle>
          <CardDescription>{t('pendingToolsHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          {unapprovedTools.length > 0 ? (
            <div className="space-y-4">
              {unapprovedTools.map((tool) => (
                <PendingToolCard
                  key={tool.id}
                  tool={tool}
                  categories={categories}
                  allTags={allTags}
                  hasDuplicateLink={approvedLinks.has(normalizeToolLink(tool.link))}
                />
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-muted-foreground">{t('pendingToolsEmpty')}</p>
          )}
        </CardContent>
      </Card>
      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle>
            {t('pendingShowcaseTitle', { count: unapprovedShowcaseItems.length })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {unapprovedShowcaseItems.length > 0 ? (
            <div className="space-y-4">
              {unapprovedShowcaseItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-4 rounded-xl bg-muted p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-4">
                    <Image
                      src={item.image_url}
                      alt={item.title}
                      width={64}
                      height={64}
                      className="h-16 w-16 flex-shrink-0 rounded-md object-cover"
                    />
                    <div>
                      <h3 className="font-semibold">{item.title}</h3>
                      <p className="text-sm text-muted-foreground">
                        {item.profiles?.email || t('unknownSender')}
                      </p>
                    </div>
                  </div>
                  <form action={approveShowcaseItem}>
                    <input type="hidden" name="itemId" value={item.id} />
                    <Button type="submit" className="w-full sm:w-auto">
                      {t('approve')}
                    </Button>
                  </form>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-muted-foreground">{t('pendingShowcaseEmpty')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// YENİ: "Araç Yönetimi" Sekmesi
function ToolManagementTab({ approvedTools, categories, allTags }) {
  const t = useTranslations('AdminClient');
  const router = useRouter();
  const [searchTerm, setSearchTerm] = React.useState('');
  const [qualityFilter, setQualityFilter] = React.useState('all');
  const [priorityFilter, setPriorityFilter] = React.useState('all');
  const [sortMode, setSortMode] = React.useState('issues');
  const [duplicateView, setDuplicateView] = React.useState('groups');
  const [iconAuditByToolId, setIconAuditByToolId] = React.useState({});
  const [iconAuditMeta, setIconAuditMeta] = React.useState({
    running: false,
    processed: 0,
    total: 0,
  });
  const [isAutomationPending, startAutomationTransition] = React.useTransition();
  const [automationReport, setAutomationReport] = React.useState(null);
  const duplicateNames = React.useMemo(() => {
    const counts = new Map();
    approvedTools.forEach((tool) => {
      const key = String(tool.name || '')
        .trim()
        .toLocaleLowerCase('tr-TR');
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [approvedTools]);
  const duplicateLinks = React.useMemo(() => {
    const counts = new Map();
    approvedTools.forEach((tool) => {
      const key = normalizeToolLink(tool.link);
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [approvedTools]);

  React.useEffect(() => {
    let cancelled = false;
    const auditableTools = approvedTools.filter(
      (tool) => String(tool.link || '').trim().length > 0
    );

    setIconAuditByToolId({});
    setIconAuditMeta({
      running: auditableTools.length > 0,
      processed: 0,
      total: auditableTools.length,
    });

    if (auditableTools.length === 0) return () => {};

    const queue = [...auditableTools];
    const concurrency = 6;

    const runWorker = async () => {
      while (queue.length > 0 && !cancelled) {
        const tool = queue.shift();
        if (!tool) break;

        let status = 'fail';
        try {
          const response = await fetch(`/api/tool-icon?link=${encodeURIComponent(tool.link)}`, {
            cache: 'no-store',
          });
          status = response.ok ? 'ok' : 'fail';
        } catch {
          status = 'fail';
        }

        if (cancelled) return;

        setIconAuditByToolId((prev) => ({
          ...prev,
          [tool.id]: status,
        }));
        setIconAuditMeta((prev) => ({
          ...prev,
          processed: prev.processed + 1,
        }));
      }
    };

    Promise.all(Array.from({ length: concurrency }, runWorker)).then(() => {
      if (cancelled) return;
      setIconAuditMeta((prev) => ({
        ...prev,
        running: false,
      }));
    });

    return () => {
      cancelled = true;
    };
  }, [approvedTools]);

  const auditedTools = React.useMemo(
    () =>
      approvedTools.map((tool) => {
        const hasIconFetchIssue = iconAuditByToolId[tool.id] === 'fail';
        const issues = getToolQualityIssues(tool, duplicateNames, duplicateLinks, {
          iconFetchIssue: hasIconFetchIssue,
        });
        const linkAuditIssue = getLinkAuditIssue(tool);
        if (linkAuditIssue) issues.unshift(linkAuditIssue);
        const duplicateNameCount =
          duplicateNames.get(
            String(tool.name || '')
              .trim()
              .toLocaleLowerCase('tr-TR')
          ) || 0;
        const duplicateLinkCount = duplicateLinks.get(normalizeToolLink(tool.link)) || 0;
        const priority = getQualityPriority(issues, duplicateNameCount, duplicateLinkCount);

        return {
          tool,
          issues,
          duplicateNameCount,
          duplicateLinkCount,
          priority,
          actionHint: getQualityActionHint(issues, duplicateNameCount, duplicateLinkCount),
        };
      }),
    [approvedTools, duplicateLinks, duplicateNames, iconAuditByToolId]
  );
  const qualityCounts = React.useMemo(
    () => ({
      all: auditedTools.length,
      duplicate: auditedTools.filter(({ issues }) =>
        issues.some((issue) => issue.key === 'duplicate')
      ).length,
      english: auditedTools.filter(({ issues }) => issues.some((issue) => issue.key === 'english'))
        .length,
      source: auditedTools.filter(({ issues }) => issues.some((issue) => issue.key === 'source'))
        .length,
      short: auditedTools.filter(({ issues }) => issues.some((issue) => issue.key === 'short'))
        .length,
      metadata: auditedTools.filter(({ issues }) =>
        issues.some((issue) => issue.key === 'metadata')
      ).length,
      icon: auditedTools.filter(({ issues }) => issues.some((issue) => issue.key === 'icon'))
        .length,
      linkReview: auditedTools.filter(({ issues }) =>
        issues.some((issue) => issue.key === 'link-review')
      ).length,
      linkInvalid: auditedTools.filter(({ issues }) =>
        issues.some((issue) => issue.key === 'link-invalid')
      ).length,
      linkAudit: auditedTools.filter(({ issues }) =>
        issues.some((issue) => issue.key === 'link-review' || issue.key === 'link-invalid')
      ).length,
      high: auditedTools.filter(({ priority }) => priority === 'high').length,
      medium: auditedTools.filter(({ priority }) => priority === 'medium').length,
      low: auditedTools.filter(({ priority }) => priority === 'low').length,
      ready: auditedTools.filter(({ issues }) => issues.length === 0).length,
    }),
    [auditedTools]
  );
  const activeIssueCount = qualityCounts.all - qualityCounts.ready;
  const qualityPresets = [
    {
      value: 'duplicate',
      label: 'Tekrarlar',
      count: qualityCounts.duplicate,
      tone: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
    },
    {
      value: 'english',
      label: 'İngilizce açıklama',
      count: qualityCounts.english,
      tone: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    },
    {
      value: 'source',
      label: 'Dizin linki',
      count: qualityCounts.source,
      tone: 'border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-300',
    },
    {
      value: 'link-audit',
      label: 'Link inceleme',
      count: qualityCounts.linkAudit,
      tone: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    },
    {
      value: 'short',
      label: 'Kısa açıklama',
      count: qualityCounts.short,
      tone: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
    },
    {
      value: 'metadata',
      label: 'Eksik metadata',
      count: qualityCounts.metadata,
      tone: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
    },
    {
      value: 'icon',
      label: 'İkon sorunu',
      count: qualityCounts.icon,
      tone: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    },
  ];
  const priorityLabels = {
    all: 'tüm öncelikler',
    high: 'yüksek öncelik',
    medium: 'orta öncelik',
    low: 'düşük öncelik',
    clean: 'temiz kayıtlar',
  };
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase('tr-TR');
  const filteredTools = auditedTools
    .filter(({ tool, issues, priority }) => {
      const matchesSearch =
        !normalizedSearch ||
        [tool.name, tool.description, tool.category_name, tool.link].some((value) =>
          String(value || '')
            .toLocaleLowerCase('tr-TR')
            .includes(normalizedSearch)
        );
      const matchesQuality =
        qualityFilter === 'all' ||
        (qualityFilter === 'link-audit'
          ? issues.some((issue) => issue.key === 'link-review' || issue.key === 'link-invalid')
          : false) ||
        (qualityFilter === 'ready'
          ? issues.length === 0
          : issues.some((issue) => issue.key === qualityFilter));
      const matchesPriority = priorityFilter === 'all' || priority === priorityFilter;

      return matchesSearch && matchesQuality && matchesPriority;
    })
    .sort((a, b) => {
      if (sortMode === 'name') {
        return String(a.tool.name || '').localeCompare(String(b.tool.name || ''), 'tr');
      }
      if (sortMode === 'newest') {
        return new Date(b.tool.created_at || 0) - new Date(a.tool.created_at || 0);
      }
      if (sortMode === 'oldest') {
        return new Date(a.tool.created_at || 0) - new Date(b.tool.created_at || 0);
      }

      const duplicateWeight = (entry) =>
        Math.max(entry.duplicateNameCount, entry.duplicateLinkCount) * 2;
      const priorityWeight = { high: 30, medium: 20, low: 10, clean: 0 };
      return (
        (priorityWeight[b.priority] || 0) +
          b.issues.length +
          duplicateWeight(b) -
          ((priorityWeight[a.priority] || 0) + a.issues.length + duplicateWeight(a)) ||
        String(a.tool.name || '').localeCompare(String(b.tool.name || ''), 'tr')
      );
    });
  const duplicateGroups = React.useMemo(() => {
    const groups = new Map();

    auditedTools.forEach((entry) => {
      if (entry.duplicateNameCount <= 1 && entry.duplicateLinkCount <= 1) {
        return;
      }

      const normalizedLink = normalizeToolLink(entry.tool.link);
      const normalizedName = String(entry.tool.name || '')
        .trim()
        .toLocaleLowerCase('tr-TR');
      const groupKey =
        entry.duplicateLinkCount > 1 ? `link:${normalizedLink}` : `name:${normalizedName}`;

      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(entry);
    });

    return Array.from(groups.entries())
      .map(([key, entries]) => {
        const sortedEntries = [...entries].sort(
          (a, b) =>
            getCanonicalScore(b.tool) - getCanonicalScore(a.tool) ||
            new Date(a.tool.created_at || 0) - new Date(b.tool.created_at || 0)
        );
        return {
          key,
          entries: sortedEntries,
          recommendedId: sortedEntries[0]?.tool.id,
        };
      })
      .filter(({ entries }) => entries.length > 1)
      .sort(
        (a, b) =>
          b.entries.length - a.entries.length ||
          String(a.entries[0]?.tool.name || '').localeCompare(
            String(b.entries[0]?.tool.name || ''),
            'tr'
          )
      );
  }, [auditedTools]);
  const visibleDuplicateGroups = duplicateGroups.filter(({ entries }) =>
    entries.some(
      ({ tool, priority }) =>
        (priorityFilter === 'all' || priority === priorityFilter) &&
        (!normalizedSearch ||
          [tool.name, tool.description, tool.category_name, tool.link].some((value) =>
            String(value || '')
              .toLocaleLowerCase('tr-TR')
              .includes(normalizedSearch)
          ))
    )
  );
  const [discoveryReport, setDiscoveryReport] = React.useState(null);
  const [isDiscoveryPending, startDiscoveryTransition] = React.useTransition();
  const [enrichmentReport, setEnrichmentReport] = React.useState(null);
  const [isEnrichmentPending, startEnrichmentTransition] = React.useTransition();
  const [enBulkReport, setEnBulkReport] = React.useState(null);
  const [isEnBulkPending, startEnBulkTransition] = React.useTransition();
  const [scrapeUrl, setScrapeUrl] = React.useState('');
  const [scrapeProvider, setScrapeProvider] = React.useState('auto');
  const [scrapeCategoryId, setScrapeCategoryId] = React.useState('');
  const [scrapeEnrichGemini, setScrapeEnrichGemini] = React.useState(false);
  const [scrapeBulkText, setScrapeBulkText] = React.useState('');
  const [scrapeReport, setScrapeReport] = React.useState(null);
  const [scrapeBulkReport, setScrapeBulkReport] = React.useState(null);
  const [scrapeSeedSlug, setScrapeSeedSlug] = React.useState('all');
  const [scrapeSeedReport, setScrapeSeedReport] = React.useState(null);
  const [isScrapePending, startScrapeTransition] = React.useTransition();
  const seedCategoryOptions = React.useMemo(() => {
    const summary = summarizeSeedCatalog();
    return [{ slug: 'all', count: summary.reduce((sum, item) => sum + item.count, 0) }, ...summary];
  }, []);

  const runAutomation = () => {
    startAutomationTransition(async () => {
      const result = await runToolQualityAutomation();
      if (result?.error) {
        toast.error(result.error);
        return;
      }

      setAutomationReport(result);
      if (result.updatedCount > 0) {
        toast.success(
          `${result.updatedCount} kayıt güncellendi${
            result.aiDescriptionFixCount > 0
              ? `, ${result.aiDescriptionFixCount} açıklama AI ile iyileştirildi`
              : ''
          }${
            result.fallbackDescriptionFixCount > 0
              ? `, ${result.fallbackDescriptionFixCount} kısa açıklama otomatik genişletildi`
              : ''
          }.`
        );
      } else {
        toast(
          `Güncelleme yapılmadı. Taranan: ${result.scannedCount}, kısa açıklama: ${result.shortDescriptionCount}, İngilizce açıklama: ${result.englishDescriptionCount}${
            result.aiRateLimitHitCount > 0 ? `, AI limit hatası: ${result.aiRateLimitHitCount}` : ''
          }.`
        );
      }
      router.refresh();
    });
  };

  const runDiscovery = (dryRun = true) => {
    startDiscoveryTransition(async () => {
      const result = await runToolDiscoveryAdmin({
        dryRun,
        limit: 8,
        autoApprove: false,
        scrapePages: true,
      });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setDiscoveryReport(result.report);
      const accepted =
        result.report?.acceptedCount ??
        result.report?.acceptedCandidates?.length ??
        result.report?.accepted?.length ??
        result.report?.insertedCount ??
        0;
      const skipped = result.report?.skippedCount ?? result.report?.skipped?.length ?? 0;
      toast.success(
        dryRun
          ? `Keşif dry-run: ${accepted} aday, ${skipped} atlandı (scrape denendi)`
          : `Keşif tamam: ${accepted} eklendi (onay kuyruğu), ${skipped} atlandı`
      );
      if (!dryRun) router.refresh();
    });
  };

  const runUrlScrape = (dryRun = true) => {
    const url = scrapeUrl.trim();
    if (!url) {
      toast.error('Scrape için bir ürün URL’si girin.');
      return;
    }
    startScrapeTransition(async () => {
      const result = await scrapeToolUrlAdmin({
        url,
        provider: scrapeProvider,
        categoryId: scrapeCategoryId || undefined,
        enrichWithGemini: scrapeEnrichGemini,
        dryRun,
      });
      if (result?.error) {
        toast.error(result.error);
        if (result.report) setScrapeReport(result.report);
        return;
      }
      setScrapeReport(result.report);
      const enrichNote =
        result.report?.enrich?.requested && result.report?.enrich?.enriched
          ? ' · Gemini'
          : result.report?.enrich?.requested
            ? ' · Gemini yok'
            : '';
      toast.success(
        dryRun
          ? `Scrape dry-run: ${result.report?.candidate?.name || 'aday'} (${result.report?.provider}${enrichNote})`
          : `Aday onay kuyruğuna eklendi: ${result.report?.inserted?.name || result.report?.candidate?.name}`
      );
      if (!dryRun) router.refresh();
    });
  };

  const runBulkUrlScrape = () => {
    const text = scrapeBulkText.trim();
    if (!text) {
      toast.error('Toplu scrape için en az bir URL girin.');
      return;
    }
    startScrapeTransition(async () => {
      const result = await scrapeToolUrlsAdmin({
        text,
        provider: scrapeProvider,
        categoryId: scrapeCategoryId || undefined,
        enrichWithGemini: scrapeEnrichGemini,
        limit: 5,
      });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setScrapeBulkReport(result.report);
      toast.success(
        `Toplu dry-run: ${result.report?.okCount || 0} ok, ${result.report?.failCount || 0} hata` +
          (result.report?.truncated ? ` (limit ${result.report.limit})` : '')
      );
    });
  };

  const runSeedQueue = (dryRun = true) => {
    startScrapeTransition(async () => {
      const result = await runScrapeSeedQueueAdmin({
        categorySlug: scrapeSeedSlug || 'all',
        provider: scrapeProvider,
        categoryId: scrapeCategoryId || undefined,
        enrichWithGemini: scrapeEnrichGemini,
        limit: 5,
        dryRun,
      });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setScrapeSeedReport(result.report);
      const skipped = result.report?.skippedPrefilter?.length || 0;
      if (dryRun) {
        toast.success(
          `Seed dry-run: ${result.report?.okCount || 0} ok, ${result.report?.failCount || 0} hata, ${skipped} ön-filtre`
        );
      } else {
        toast.success(
          `Seed kuyruk: ${result.report?.insertedCount || 0} eklendi, ${result.report?.failCount || 0} hata`
        );
        router.refresh();
      }
    });
  };

  const runEnrichment = (dryRun = true) => {
    startEnrichmentTransition(async () => {
      const result = await runExistingToolEnrichmentAdmin({ dryRun, limit: 5 });
      if (result?.error) {
        toast.error(result.error);
        return;
      }

      setEnrichmentReport(result.report);
      const candidateCount = result.report?.candidateCount ?? 0;
      const updatedCount = result.report?.updatedCount ?? 0;
      const failedCount = result.report?.failedCount ?? 0;

      toast.success(
        dryRun
          ? `Mevcut araç enrichment dry-run: ${candidateCount} aday, ${failedCount} hata`
          : `Mevcut araç enrichment: ${updatedCount} araç güncellendi, ${failedCount} hata`
      );
      if (!dryRun) router.refresh();
    });
  };

  const runEnBulk = () => {
    startEnBulkTransition(async () => {
      const result = await bulkTranslateToolsToEnglish({ limit: 8 });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setEnBulkReport(result);
      if (result.updatedCount > 0) {
        toast.success(
          `${result.updatedCount} araç EN alanları dolduruldu${
            result.failedCount ? `, ${result.failedCount} hata` : ''
          }.`
        );
      } else {
        toast(result.message || 'Güncellenecek EN eksik araç yok.');
      }
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('manageToolsTitle')}</CardTitle>
        <CardDescription>
          Veri kalitesi sorunlarını filtreleyin; araçları düzenleyin, silin veya öne çıkarın.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1.2fr_2fr]">
          <div className="rounded-xl border bg-muted/30 p-4">
            <p className="text-sm font-semibold">{t('qualityQueue')}</p>
            <p className="mt-1 text-2xl font-bold">{activeIssueCount}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Düzeltme gerektiren kayıt; sorunsuz kayıt sayısı {qualityCounts.ready}.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={runAutomation} disabled={isAutomationPending}>
                {isAutomationPending ? 'Otomasyon çalışıyor...' : 'Akıllı düzeltmeyi çalıştır'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => runDiscovery(true)}
                disabled={isDiscoveryPending}
              >
                {isDiscoveryPending ? 'Keşif çalışıyor...' : 'AI keşif önizleme'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => runEnrichment(true)}
                disabled={isEnrichmentPending}
              >
                {isEnrichmentPending ? 'Zenginleştirme…' : 'Mevcut araç enrichment (dry-run)'}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="secondary" disabled={isEnrichmentPending}>
                    Mevcut araçları güncelle (5)
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Mevcut araç detayları güncellensin mi?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Gemini, eski araçların açıklama, fiyat, platform ve teknik detay alanlarını
                      zenginleştirecek. En fazla 5 onaylı araç güncellenir. Önce dry-run sonucunu
                      kontrol etmeniz önerilir.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                    <AlertDialogAction onClick={() => runEnrichment(false)}>
                      Evet, 5 aracı güncelle
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="secondary" disabled={isDiscoveryPending}>
                    AI keşif → onay kuyruğu
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Kâşif AI web keşfini kaydet?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Gemini aday üretir, ürün sayfalarını scrape eder, is_approved=false ile onay
                      kuyruğuna yazar. Siteye hemen çıkmaz. (Aynı akış Onay kuyruğu sekmesindeki
                      “Kâşif AI · web’den araç çek” kartındadır.)
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                    <AlertDialogAction onClick={() => runDiscovery(false)}>
                      Evet, kaydet
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button size="sm" variant="outline" onClick={runEnBulk} disabled={isEnBulkPending}>
                {isEnBulkPending ? 'EN çeviri…' : 'Toplu EN çevir (8)'}
              </Button>
            </div>
            {automationReport && (
              <p className="mt-2 text-xs text-muted-foreground">
                Son çalışma: {automationReport.updatedCount} güncellendi,{' '}
                {automationReport.inferredPricingCount} fiyat modeli ve{' '}
                {automationReport.defaultedPlatformCount} platform alanı otomatik dolduruldu,{' '}
                {automationReport.aiDescriptionFixCount} açıklama AI ile iyileştirildi,{' '}
                {automationReport.fallbackDescriptionFixCount} kısa açıklama fallback ile düzeltildi
                {automationReport.aiRateLimitHitCount > 0
                  ? `, ${automationReport.aiRateLimitHitCount} kayıt AI limitine takıldı.`
                  : '.'}
              </p>
            )}
            {discoveryReport && (
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                <p>
                  Son keşif: aday{' '}
                  {discoveryReport.acceptedCount ??
                    discoveryReport.acceptedCandidates?.length ??
                    discoveryReport.accepted?.length ??
                    discoveryReport.insertedCount ??
                    0}
                  , atlanan {discoveryReport.skippedCount ?? discoveryReport.skipped?.length ?? 0}
                  {discoveryReport.dryRun ? ' (dry-run)' : ' (kayıtlı)'}.
                </p>
                {(discoveryReport.acceptedCandidates || discoveryReport.accepted || [])
                  .slice(0, 5)
                  .map((item) => (
                    <p key={item.slug || item.name} className="truncate pl-2">
                      • {item.name}
                      {item.link ? ` — ${item.link}` : ''}
                    </p>
                  ))}
              </div>
            )}
            <div className="mt-4 rounded-xl border bg-muted/20 p-3">
              <p className="text-sm font-semibold">URL’den araç adayı (scrape)</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Resmî ürün sayfasını çekip aday alanları üretir. Varsayılan dry-run; kayıt onay
                kuyruğuna düşer. Toplu liste yalnızca dry-run.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={scrapeUrl}
                  onChange={(event) => setScrapeUrl(event.target.value)}
                  placeholder="https://ornek-urun.com"
                  className="sm:flex-1"
                  disabled={isScrapePending}
                />
                <select
                  value={scrapeProvider}
                  onChange={(event) => setScrapeProvider(event.target.value)}
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  disabled={isScrapePending}
                  aria-label="Scrape provider"
                >
                  <option value="auto">auto (native→jina)</option>
                  <option value="native">native</option>
                  <option value="jina">jina</option>
                </select>
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  value={scrapeCategoryId}
                  onChange={(event) => setScrapeCategoryId(event.target.value)}
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm sm:max-w-xs"
                  disabled={isScrapePending}
                  aria-label="Scrape kategori"
                >
                  <option value="">Kategori (otomatik)</option>
                  {(categories || []).map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={scrapeEnrichGemini}
                    onChange={(event) => setScrapeEnrichGemini(event.target.checked)}
                    disabled={isScrapePending}
                    className="h-4 w-4 rounded border"
                  />
                  Gemini ile zenginleştir (opsiyonel)
                </label>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runUrlScrape(true)}
                  disabled={isScrapePending}
                >
                  {isScrapePending ? 'Scrape…' : 'Dry-run scrape'}
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="secondary" disabled={isScrapePending}>
                      Onay kuyruğuna ekle
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Scrape adayını kaydet?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Araç onaylanmamış olarak eklenecek (is_approved=false). Link ve tekrar
                        kontrolleri yapılmış olmalı.
                        {scrapeCategoryId
                          ? ' Seçili kategori kullanılacak.'
                          : ' Kategori otomatik seçilecek.'}
                        {scrapeEnrichGemini ? ' Gemini zenginleştirme açık.' : ''}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                      <AlertDialogAction onClick={() => runUrlScrape(false)}>
                        Evet, ekle
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
              <div className="mt-3 space-y-2">
                <p className="text-xs font-medium text-foreground">Toplu URL (dry-run, max 5)</p>
                <textarea
                  value={scrapeBulkText}
                  onChange={(event) => setScrapeBulkText(event.target.value)}
                  placeholder={'https://urun-a.com\nhttps://urun-b.com'}
                  rows={3}
                  disabled={isScrapePending}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  aria-label="Toplu scrape URL listesi"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={runBulkUrlScrape}
                  disabled={isScrapePending}
                >
                  {isScrapePending ? 'Scrape…' : 'Toplu dry-run'}
                </Button>
              </div>
              <div className="mt-3 space-y-2 rounded-lg border border-dashed bg-background/50 p-3">
                <p className="text-xs font-medium text-foreground">
                  Seed kuyruğu (kategori, host+name dedupe)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Yerleşik ürün URL listesinden katalogda olmayan host’ları seçer (max 5). Önce
                  dry-run.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    value={scrapeSeedSlug}
                    onChange={(event) => setScrapeSeedSlug(event.target.value)}
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm sm:max-w-xs"
                    disabled={isScrapePending}
                    aria-label="Seed kategori"
                  >
                    {seedCategoryOptions.map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.slug} ({item.count})
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => runSeedQueue(true)}
                      disabled={isScrapePending}
                    >
                      {isScrapePending ? 'Scrape…' : 'Seed dry-run'}
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="secondary" disabled={isScrapePending}>
                          Seed → onay kuyruğu
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Seed kuyruğunu kaydet?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Katalogda olmayan seed URL’ler scrape edilip is_approved=false ile
                            eklenecek (max 5). Host/isim tekrarı atlanır. Önce dry-run önerilir.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                          <AlertDialogAction onClick={() => runSeedQueue(false)}>
                            Evet, ekle
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </div>
              {scrapeReport && (
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>
                    Provider: <strong>{scrapeReport.provider}</strong>
                    {scrapeReport.dryRun ? ' · dry-run' : ' · kayıtlı'}
                    {scrapeReport.linkCheck?.status
                      ? ` · link: ${scrapeReport.linkCheck.status}`
                      : ''}
                    {scrapeReport.enrich?.enriched
                      ? ' · Gemini: ok'
                      : scrapeReport.enrich?.requested
                        ? ' · Gemini: atlandı'
                        : ''}
                    {Number.isFinite(scrapeReport.quality?.evidenceScore)
                      ? ` · kanıt: ${scrapeReport.quality.evidenceScore}/100`
                      : ''}
                  </p>
                  <p className="font-medium text-foreground">
                    {scrapeReport.candidate?.name || 'Aday yok'}
                    {scrapeReport.category?.name ? ` · ${scrapeReport.category.name}` : ''}
                  </p>
                  {scrapeReport.categoryMatch ? (
                    <p>
                      Yerel kategori:{' '}
                      {scrapeReport.categoryMatch.suggestedCategory?.name || 'belirsiz'}
                      {' · '}
                      {scrapeReport.categoryMatch.confidence}
                      {' · skor '}
                      {scrapeReport.categoryMatch.score}
                      {scrapeReport.categoryMatch.matched?.length
                        ? ` · sinyal: ${scrapeReport.categoryMatch.matched.join(', ')}`
                        : ''}
                    </p>
                  ) : null}
                  {scrapeReport.candidate?.link ? (
                    <p className="truncate">{scrapeReport.candidate.link}</p>
                  ) : null}
                  {scrapeReport.candidate?.description ? (
                    <p className="line-clamp-3">{scrapeReport.candidate.description}</p>
                  ) : null}
                  {scrapeReport.quality?.inferredFields?.length ? (
                    <p>Manuel doğrulama: {scrapeReport.quality.inferredFields.join(', ')}</p>
                  ) : null}
                  {(scrapeReport.warnings || []).length > 0 ? (
                    <p>Uyarı: {scrapeReport.warnings.join(' · ')}</p>
                  ) : null}
                  {scrapeReport.inserted?.slug ? (
                    <p>Eklendi: /tool/{scrapeReport.inserted.slug}</p>
                  ) : null}
                </div>
              )}
              {scrapeBulkReport && (
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>
                    Toplu: {scrapeBulkReport.okCount}/{scrapeBulkReport.processed} ok
                    {scrapeBulkReport.truncated
                      ? ` · kesildi (${scrapeBulkReport.totalFound} bulundu, limit ${scrapeBulkReport.limit})`
                      : ''}
                    {' · dry-run'}
                  </p>
                  {(scrapeBulkReport.results || []).slice(0, 8).map((item) => (
                    <p key={item.url} className="truncate pl-2">
                      • {item.ok ? item.report?.candidate?.name || 'aday' : 'hata'}: {item.url}
                      {item.error ? ` — ${item.error}` : ''}
                    </p>
                  ))}
                </div>
              )}
              {scrapeSeedReport && (
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>
                    Seed [{scrapeSeedReport.categorySlug}]: kuyruk {scrapeSeedReport.queueCount}/
                    {scrapeSeedReport.seedCount}
                    {', '}
                    {scrapeSeedReport.okCount} ok, {scrapeSeedReport.failCount} hata
                    {scrapeSeedReport.skippedPrefilter?.length
                      ? `, ${scrapeSeedReport.skippedPrefilter.length} ön-filtre`
                      : ''}
                    {scrapeSeedReport.dryRun
                      ? ' · dry-run'
                      : ` · eklendi ${scrapeSeedReport.insertedCount || 0}`}
                  </p>
                  {(scrapeSeedReport.results || []).slice(0, 8).map((item) => (
                    <p key={item.url} className="truncate pl-2">
                      • {item.ok ? item.candidateName || item.seedName || 'aday' : 'hata'}:{' '}
                      {item.url}
                      {item.error ? ` — ${item.error}` : ''}
                      {item.inserted?.slug ? ` → /tool/${item.inserted.slug}` : ''}
                    </p>
                  ))}
                  {(scrapeSeedReport.skippedPrefilter || []).slice(0, 4).map((item) => (
                    <p key={`skip-${item.url}`} className="truncate pl-2 opacity-70">
                      − atlandı ({item.reason}): {item.url}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {enrichmentReport && (
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                <p>
                  Son enrichment: {enrichmentReport.candidateCount} aday,{' '}
                  {enrichmentReport.updatedCount} güncellendi, {enrichmentReport.failedCount} hata
                  {enrichmentReport.dryRun ? ' (dry-run)' : ' (kayıtlı)'}.
                </p>
                {(enrichmentReport.results || []).slice(0, 5).map((item) => (
                  <p key={item.id || item.slug || item.name} className="truncate pl-2">
                    • {item.name}
                    {item.error
                      ? ` — hata: ${item.error}`
                      : ` — alan: ${Object.keys(item.updates || {}).join(', ') || 'değişiklik yok'}`}
                  </p>
                ))}
              </div>
            )}
            {enBulkReport && (
              <p className="mt-1 text-xs text-muted-foreground">
                Son EN toplu çeviri: {enBulkReport.updatedCount}/{enBulkReport.scannedCount}{' '}
                güncellendi
                {enBulkReport.failedCount ? `, ${enBulkReport.failedCount} hata` : ''}.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge className="bg-red-600 hover:bg-red-600">{qualityCounts.high} yüksek</Badge>
              <Badge className="bg-orange-600 hover:bg-orange-600">
                {qualityCounts.medium} orta
              </Badge>
              <Badge className="bg-sky-600 hover:bg-sky-600">{qualityCounts.low} düşük</Badge>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {qualityPresets.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setQualityFilter(preset.value)}
                className={`rounded-xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  qualityFilter === preset.value ? preset.tone : 'bg-background hover:bg-muted/50'
                }`}
                aria-pressed={qualityFilter === preset.value}
              >
                <span className="block text-xs font-medium text-muted-foreground">
                  {preset.label}
                </span>
                <span className="mt-1 block text-xl font-bold">{preset.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_190px_190px]">
          <Input
            placeholder="İsim, açıklama, kategori veya bağlantı ara..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            aria-label="Araçlarda ara"
          />
          <select
            value={qualityFilter}
            onChange={(event) => setQualityFilter(event.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Veri kalitesi filtresi"
          >
            <option value="all">Tüm araçlar ({qualityCounts.all})</option>
            <option value="duplicate">Tekrarlar ({qualityCounts.duplicate})</option>
            <option value="english">İngilizce açıklama ({qualityCounts.english})</option>
            <option value="source">Dizin linki ({qualityCounts.source})</option>
            <option value="link-audit">Link inceleme ({qualityCounts.linkAudit})</option>
            <option value="short">Kısa açıklama ({qualityCounts.short})</option>
            <option value="metadata">Eksik fiyat/platform ({qualityCounts.metadata})</option>
            <option value="icon">İkon sorunu ({qualityCounts.icon})</option>
            <option value="ready">Sorunsuz ({qualityCounts.ready})</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Öncelik filtresi"
          >
            <option value="all">Tüm öncelikler</option>
            <option value="high">Yüksek ({qualityCounts.high})</option>
            <option value="medium">Orta ({qualityCounts.medium})</option>
            <option value="low">Düşük ({qualityCounts.low})</option>
            <option value="clean">Temiz ({qualityCounts.ready})</option>
          </select>
          <select
            value={sortMode}
            onChange={(event) => setSortMode(event.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Araç sıralaması"
          >
            <option value="issues">En çok sorun önce</option>
            <option value="name">İsme göre</option>
            <option value="newest">En yeni kayıtlar</option>
            <option value="oldest">En eski kayıtlar</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Veri kalitesi özeti">
          <Badge variant="secondary">{qualityCounts.duplicate} tekrarlı kayıt</Badge>
          <Badge variant="secondary">{qualityCounts.english} İngilizce açıklama</Badge>
          <Badge variant="secondary">{qualityCounts.source} dizin linki</Badge>
          <Badge variant="secondary">
            {qualityCounts.linkAudit} link inceleme
            {qualityCounts.linkInvalid > 0 ? ` (${qualityCounts.linkInvalid} kırık)` : ''}
          </Badge>
          <Badge variant="secondary">{qualityCounts.short} kısa açıklama</Badge>
          <Badge variant="secondary">{qualityCounts.metadata} eksik metadata</Badge>
          <Badge variant="secondary">{qualityCounts.icon} ikon sorunu</Badge>
        </div>

        <p className="text-xs text-muted-foreground" role="status">
          {iconAuditMeta.running
            ? `İkon denetimi sürüyor: ${iconAuditMeta.processed}/${iconAuditMeta.total}`
            : `İkon denetimi tamamlandı: ${iconAuditMeta.processed}/${iconAuditMeta.total}`}
        </p>

        {qualityFilter === 'duplicate' && (
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">{visibleDuplicateGroups.length} tekrar kümesi</p>
              <p className="text-xs text-muted-foreground">
                Önerilen kayıt, veri doluluğu ve resmî bağlantı olasılığına göre hesaplanır.
              </p>
            </div>
            <select
              value={duplicateView}
              onChange={(event) => setDuplicateView(event.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              aria-label="Tekrar görünümü"
            >
              <option value="groups">Kümeler halinde</option>
              <option value="list">Düz liste</option>
            </select>
          </div>
        )}

        <p className="text-sm text-muted-foreground" role="status">
          {qualityFilter === 'duplicate' && duplicateView === 'groups'
            ? `${visibleDuplicateGroups.length} tekrar kümesi gösteriliyor · ${priorityLabels[priorityFilter]}.`
            : `${filteredTools.length} araç gösteriliyor · ${priorityLabels[priorityFilter]}.`}
        </p>
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {qualityFilter === 'duplicate' && duplicateView === 'groups'
            ? visibleDuplicateGroups.map((group) => (
                <section
                  key={group.key}
                  className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{group.entries[0].tool.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {group.entries.length} kayıt karşılaştırılıyor
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {group.key.startsWith('link:') ? 'Aynı bağlantı' : 'Aynı ad'}
                    </Badge>
                  </div>
                  <div className="grid gap-3 xl:grid-cols-2">
                    {group.entries.map(({ tool, issues }) => (
                      <article key={tool.id} className="rounded-lg border bg-background p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{tool.category_name || 'Kategorisiz'}</Badge>
                          {tool.id === group.recommendedId && (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600">
                              Korunması önerilen
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground">#{tool.id}</span>
                        </div>
                        <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                          {tool.description || 'Açıklama yok.'}
                        </p>
                        <p className="mt-2 truncate text-xs text-muted-foreground">
                          {normalizeToolLink(tool.link)}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {issues.map((issue, index) => (
                            <Badge
                              key={`${issue.key}-${issue.label}-${index}`}
                              variant="secondary"
                              className="text-amber-700 dark:text-amber-300"
                            >
                              {issue.label}
                            </Badge>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button asChild variant="outline" size="sm">
                            <Link
                              href={`/tool/${tool.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Canlı sayfa
                              <ExternalLink aria-hidden="true" className="ml-2 h-4 w-4" />
                            </Link>
                          </Button>
                          <EditToolDialog tool={tool} categories={categories} allTags={allTags} />
                          <DeleteToolButton toolId={tool.id} toolName={tool.name} />
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))
            : filteredTools.map(
                ({
                  tool,
                  issues,
                  duplicateNameCount,
                  duplicateLinkCount,
                  priority,
                  actionHint,
                }) => (
                  <div
                    key={tool.id}
                    className="p-3 rounded-lg border flex flex-wrap justify-between items-start gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{tool.name}</h3>
                        <Badge variant="outline">{tool.category_name || 'Kategorisiz'}</Badge>
                        <Badge className={getQualityPriorityMeta(priority, t).className}>
                          {getQualityPriorityMeta(priority, t).label}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {tool.description || 'Açıklama yok.'}
                      </p>
                      {actionHint && (
                        <p className="mt-2 rounded-md bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground">
                          {actionHint}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {duplicateLinkCount > 1 && (
                          <Badge className="bg-red-600 hover:bg-red-600">
                            Aynı bağlantıda {duplicateLinkCount} kayıt
                          </Badge>
                        )}
                        {duplicateNameCount > 1 && (
                          <Badge className="bg-orange-600 hover:bg-orange-600">
                            Aynı adda {duplicateNameCount} kayıt
                          </Badge>
                        )}
                        {issues.length > 0 ? (
                          issues.map((issue, index) => (
                            <Badge
                              key={`${issue.key}-${issue.label}-${index}`}
                              variant="secondary"
                              className="text-amber-700 dark:text-amber-300"
                            >
                              {issue.label}
                            </Badge>
                          ))
                        ) : (
                          <Badge className="bg-emerald-600 hover:bg-emerald-600">
                            Veri kalitesi iyi
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <FeaturedToggle toolId={tool.id} isFeatured={tool.is_featured} />
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/tool/${tool.slug}`} target="_blank" rel="noopener noreferrer">
                          Canlı sayfa
                          <ExternalLink aria-hidden="true" className="ml-2 h-4 w-4" />
                        </Link>
                      </Button>
                      <EditToolDialog tool={tool} categories={categories} allTags={allTags} />
                      <DeleteToolButton toolId={tool.id} toolName={tool.name} />
                    </div>
                  </div>
                )
              )}
          {((qualityFilter === 'duplicate' &&
            duplicateView === 'groups' &&
            visibleDuplicateGroups.length === 0) ||
            (!(qualityFilter === 'duplicate' && duplicateView === 'groups') &&
              filteredTools.length === 0)) && (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              Bu arama ve kalite filtresiyle eşleşen araç bulunamadı.
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function LinkReportCard({ report }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const tool = report.tools;

  const handleAction = (formData) => {
    startTransition(async () => {
      const result = await updateToolLinkReportStatus(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result?.success || 'Rapor güncellendi.');
      router.refresh();
    });
  };

  return (
    <article className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{tool?.name || `Araç #${report.tool_id}`}</h3>
            <Badge className={getReportStatusBadgeClass(report.status)}>
              {linkReportStatusLabels[report.status] || report.status}
            </Badge>
            <Badge variant="secondary">
              {linkReportReasonLabels[report.reason] || report.reason}
            </Badge>
          </div>

          <dl className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
              <dt className="sr-only">Rapor tarihi</dt>
              <dd>{formatReportDate(report.created_at)}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Mail aria-hidden="true" className="h-4 w-4 shrink-0" />
              <dt className="sr-only">Raporlayan</dt>
              <dd className="truncate">{report.reporter_email || 'E-posta yok'}</dd>
            </div>
          </dl>

          <div className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">
            <p className="font-semibold text-foreground">Raporlanan bağlantı</p>
            <p className="mt-1 break-all">{report.reported_url}</p>
            {tool?.link && tool.link !== report.reported_url && (
              <p className="mt-2 break-all">Güncel araç linki: {tool.link}</p>
            )}
          </div>

          {report.details && (
            <p className="whitespace-pre-wrap rounded-lg border bg-background p-3 text-sm leading-6 text-muted-foreground">
              {report.details}
            </p>
          )}

          {report.admin_note && (
            <p className="rounded-lg bg-primary/5 p-3 text-sm leading-6 text-muted-foreground">
              <span className="font-semibold text-foreground">Admin notu: </span>
              {report.admin_note}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 lg:max-w-[260px] lg:justify-end">
          {tool?.slug && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/tool/${tool.slug}`} target="_blank" rel="noopener noreferrer">
                Canlı sayfa
                <ExternalLink aria-hidden="true" className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          )}
          {report.reported_url && (
            <Button asChild variant="outline" size="sm">
              <a href={report.reported_url} target="_blank" rel="noopener noreferrer">
                Linki aç
                <ExternalLink aria-hidden="true" className="ml-2 h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>

      <form
        action={handleAction}
        className="mt-4 grid gap-3 border-t pt-4 lg:grid-cols-[180px_minmax(0,1fr)_auto]"
      >
        <input type="hidden" name="reportId" value={report.id} />
        <select
          name="status"
          defaultValue={report.status || 'open'}
          disabled={isPending}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          aria-label="Rapor durumu"
        >
          <option value="open">Açık</option>
          <option value="reviewing">İncelemede</option>
          <option value="resolved">Çözüldü</option>
          <option value="dismissed">Geçersiz</option>
        </select>
        <Input
          name="adminNote"
          defaultValue={report.admin_note || ''}
          disabled={isPending}
          maxLength={1000}
          placeholder="Admin notu ekle..."
          aria-label="Admin notu"
        />
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Kaydediliyor…' : 'Güncelle'}
        </Button>
      </form>
    </article>
  );
}

function ReportedLinksTab({ reports }) {
  const t = useTranslations('AdminClient');
  const [statusFilter, setStatusFilter] = React.useState('active');
  const counts = React.useMemo(
    () => ({
      all: reports.length,
      active: reports.filter((report) => report.status === 'open' || report.status === 'reviewing')
        .length,
      open: reports.filter((report) => report.status === 'open').length,
      reviewing: reports.filter((report) => report.status === 'reviewing').length,
      resolved: reports.filter((report) => report.status === 'resolved').length,
      dismissed: reports.filter((report) => report.status === 'dismissed').length,
    }),
    [reports]
  );
  const filteredReports = reports.filter((report) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'active') return report.status === 'open' || report.status === 'reviewing';
    return report.status === statusFilter;
  });

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader>
        <CardTitle>{t('reportedLinksTitle')}</CardTitle>
        <CardDescription>
          Kullanıcıların araç detay sayfalarından gönderdiği hatalı link bildirimlerini inceleyin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['active', 'Aktif', counts.active],
            ['open', 'Açık', counts.open],
            ['reviewing', 'İncelemede', counts.reviewing],
            ['resolved', 'Çözüldü', counts.resolved],
            ['dismissed', 'Geçersiz', counts.dismissed],
            ['all', 'Tümü', counts.all],
          ].map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`rounded-xl border p-3 text-left transition hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                statusFilter === value ? 'bg-primary/10 text-primary' : 'bg-background'
              }`}
              aria-pressed={statusFilter === value}
            >
              <span className="block text-xs font-medium text-muted-foreground">{label}</span>
              <span className="mt-1 block text-xl font-bold">{count}</span>
            </button>
          ))}
        </div>

        <p className="text-sm text-muted-foreground" role="status">
          {filteredReports.length} rapor gösteriliyor.
        </p>

        <div className="space-y-3">
          {filteredReports.length > 0 ? (
            filteredReports.map((report) => <LinkReportCard key={report.id} report={report} />)
          ) : (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              Bu filtrede link raporu bulunmuyor.
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// YENİ: Sistem Uyarıları & Şikayetler Sekmesi
function AdminAlertsTab({ alerts }) {
  const t = useTranslations('AdminClient');
  const [statusFilter, setStatusFilter] = React.useState('Açık');
  const [isPending, startTransition] = React.useTransition();
  const router = useRouter();

  const handleAction = (action, successMsg) => {
    startTransition(async () => {
      const res = await action();
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success(successMsg || res.success);
        router.refresh();
      }
    });
  };

  const filteredAlerts = alerts.filter((alert) => alert.status === statusFilter);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('alertsTitle')}</CardTitle>
        <CardDescription>
          Kullanıcılar tarafından raporlanan yorumları ve diğer sistem uyarılarını yönetin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          {['Açık', 'İnceleniyor', 'Çözüldü', 'Kapatıldı'].map((status) => (
            <Button
              key={status}
              variant={statusFilter === status ? 'default' : 'outline'}
              onClick={() => setStatusFilter(status)}
              size="sm"
            >
              {status}
            </Button>
          ))}
        </div>

        <div className="space-y-3 mt-4">
          {filteredAlerts.length > 0 ? (
            filteredAlerts.map((alert) => (
              <div key={alert.id} className="border p-4 rounded-lg flex flex-col gap-2 bg-card">
                <div className="flex items-center justify-between">
                  <Badge
                    variant={alert.alert_type === 'reported_comment' ? 'destructive' : 'default'}
                  >
                    {alert.alert_type}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {new Date(alert.created_at).toLocaleString('tr-TR')}
                  </span>
                </div>
                <p className="text-sm font-medium whitespace-pre-wrap">{alert.description}</p>
                {alert.metadata?.comment_id && (
                  <p className="text-xs text-muted-foreground mt-2">
                    Yorum ID: {alert.metadata.comment_id}
                  </p>
                )}
                {alert.alert_type === 'kasif_add_tool' && (
                  <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {alert.metadata?.tool_slug ? (
                      <p>
                        Slug: <code className="font-mono">{alert.metadata.tool_slug}</code>
                      </p>
                    ) : null}
                    {alert.metadata?.tool_link ? (
                      <a
                        href={alert.metadata.tool_link}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline break-all"
                      >
                        {alert.metadata.tool_link}
                      </a>
                    ) : null}
                    <Link
                      href="/admin?tab=approval_queue"
                      className="inline-flex font-semibold text-primary hover:underline"
                    >
                      {t('alertsOpenApprovalQueue')}
                    </Link>
                  </div>
                )}
                {statusFilter === 'Açık' || statusFilter === 'İnceleniyor' ? (
                  <div className="flex gap-2 mt-2">
                    {alert.alert_type === 'reported_comment' && alert.metadata?.comment_id && (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={isPending}
                        onClick={() =>
                          handleAction(
                            () => deleteReportedComment(alert.id, alert.metadata.comment_id),
                            'Yorum silindi.'
                          )
                        }
                      >
                        Yorumu Sil
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleAction(() => dismissAlert(alert.id), 'Uyarı kapatıldı.')}
                    >
                      Uyarıyı Kapat (Geçersiz)
                    </Button>
                  </div>
                ) : null}
              </div>
            ))
          ) : (
            <div className="text-center p-8 text-sm text-muted-foreground border border-dashed rounded-lg">
              Bu filtrede uyarı bulunmuyor.
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function formatKasifDate(value) {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Istanbul',
    }).format(new Date(value));
  } catch {
    return '—';
  }
}

function formatGoalLabel(goals, t, locale = 'tr') {
  if (!goals || goals === '(hedef yok)') return t('kasifGoalNone');
  return String(goals)
    .split(',')
    .map((part) => formatKasifGoalLabel(part.trim(), locale) || part.trim())
    .filter(Boolean)
    .join(', ');
}

function formatWowDelta(metric) {
  if (!metric || typeof metric !== 'object') return '—';
  const delta = Number(metric.delta);
  if (!Number.isFinite(delta)) return '—';
  const sign = delta > 0 ? '+' : '';
  const pct =
    metric.pct == null || !Number.isFinite(Number(metric.pct))
      ? ''
      : ` (${sign}${Number(metric.pct)}%)`;
  return `${sign}${delta}${pct}`;
}

function KasifGoalCandidates({ candidates = [] }) {
  const t = useTranslations('AdminClient');
  const router = useRouter();
  const [busyId, setBusyId] = React.useState(null);

  async function review(candidate, status) {
    setBusyId(candidate.id);
    const formData = new FormData();
    formData.set('id', candidate.id);
    formData.set('status', status);
    try {
      const result = await reviewKasifGoalCandidate(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success(result?.success || t('kasifGoalCandidateSaved'));
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader>
        <CardTitle>{t('kasifGoalCandidatesTitle')}</CardTitle>
        <CardDescription>{t('kasifGoalCandidatesDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!candidates.length ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            {t('kasifGoalCandidatesEmpty')}
          </p>
        ) : null}
        {candidates.map((candidate) => (
          <div key={candidate.id} className="rounded-xl border bg-background/60 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{candidate.label}</p>
                  <Badge variant={candidate.status === 'pending' ? 'default' : 'secondary'}>
                    {t(`kasifGoalCandidateStatus_${candidate.status}`)}
                  </Badge>
                  <Badge variant="outline">
                    {t('kasifGoalCandidateCount', { count: candidate.occurrence_count })}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('kasifGoalCandidateSimilarity', {
                    value: Math.round(Number(candidate.average_similarity || 0) * 100),
                  })}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  type="button"
                  disabled={busyId === candidate.id || candidate.status === 'accepted'}
                  onClick={() => review(candidate, 'accepted')}
                >
                  {t('kasifGoalCandidateAccept')}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  disabled={busyId === candidate.id || candidate.status === 'rejected'}
                  onClick={() => review(candidate, 'rejected')}
                >
                  {t('kasifGoalCandidateReject')}
                </Button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(candidate.keywords || []).map((keyword) => (
                <Badge key={keyword} variant="secondary">
                  {keyword}
                </Badge>
              ))}
            </div>
            <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
              {(candidate.sample_questions || []).map((question) => (
                <li key={question}>“{question}”</li>
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function KasifQualityTab({ interactions = [], goalCandidates = [] }) {
  const t = useTranslations('AdminClient');
  const router = useRouter();
  const locale = useLocale();
  const kasifHref = locale === 'en' ? '/en/kasif' : '/kasif';
  const [partnerStatus, setPartnerStatus] = React.useState(null);
  const [deepseekBusy, setDeepseekBusy] = React.useState(false);
  const [softLandingPin, setSoftLandingPin] = React.useState(null);
  const [pinBusy, setPinBusy] = React.useState(false);
  const [opsDigestHistory, setOpsDigestHistory] = React.useState(null);
  const [digestBusy, setDigestBusy] = React.useState(false);
  const stats = React.useMemo(
    () => buildKasifQualityStats(interactions, { windowDays: 30, sampleLimit: 12 }),
    [interactions]
  );
  const feedbackCoverage =
    stats.total > 0 ? Math.round((stats.withFeedback / stats.total) * 100) : null;

  async function updateDeepseekMode(enabled) {
    setDeepseekBusy(true);
    try {
      const result = await setKasifDeepseekSuperpower({ enabled });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result.success);
      setPartnerStatus((current) => ({
        ...(current || {}),
        deepseekMode: {
          ...(current?.deepseekMode || {}),
          enabled,
          requestedEnabled: enabled,
          configured: result.mode?.configured ?? current?.deepseekMode?.configured ?? false,
          updatedAt: result.mode?.updatedAt || new Date().toISOString(),
        },
      }));
      router.refresh();
    } catch (error) {
      toast.error(error?.message || t('kasifDeepseekFailed'));
    } finally {
      setDeepseekBusy(false);
    }
  }

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/kasif/partner/status?locale=${locale === 'en' ? 'en' : 'tr'}`
        );
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled) setPartnerStatus(data);
      } catch {
        /* optional */
      }
    })();
    (async () => {
      try {
        const response = await fetch('/api/kasif/soft-landing-config');
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled) setSoftLandingPin(data);
      } catch {
        /* optional */
      }
    })();
    (async () => {
      try {
        const data = await getKasifOpsDigestHistory();
        if (!cancelled && data?.success) setOpsDigestHistory(data);
      } catch {
        /* optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locale]);

  function exportQualityJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      locale,
      windowDays: stats.windowDays,
      stats,
      sampleInteractions: (interactions || []).slice(0, 100).map((row) => ({
        id: row.id,
        question: row.question,
        confidence: row.confidence,
        feedback: row.feedback,
        goals: row.intent?.goals || [],
        meta: row.intent?.meta || null,
        pricePreference: row.intent?.pricePreference || null,
        sourceCount: Array.isArray(row.source_ids) ? row.source_ids.length : 0,
        funnel: row.funnel || null,
        created_at: row.created_at,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `kasif-quality-${stamp}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <KasifGoalCandidates candidates={goalCandidates} />
      <Card className="glass-panel border-border/50">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>{t('kasifQualityTitle')}</CardTitle>
            <CardDescription>{t('kasifQualityDesc', { days: stats.windowDays })}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm" className="min-h-9">
              <Link href={kasifHref} prefetch={false}>
                {t('kasifOpenLive')}
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9"
              onClick={exportQualityJson}
              disabled={!stats.total}
            >
              {t('kasifExportJson')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-9"
              onClick={() => router.refresh()}
            >
              {t('kasifRefresh')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {stats.total === 0 ? (
            <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">{t('kasifEmptyTitle')}</p>
              <p className="mt-1">{t('kasifEmptyHint')}</p>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatTotal')}</p>
              <p className="mt-1 text-2xl font-bold">{stats.total}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('kasifFeedbackCoverage')}:{' '}
                {feedbackCoverage == null ? '—' : `%${feedbackCoverage}`}
              </p>
            </div>
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatHelpful')}</p>
              <p className="mt-1 text-2xl font-bold">
                {stats.helpfulRate == null ? '—' : `%${stats.helpfulRate}`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                +{stats.positive} / −{stats.negative}
              </p>
            </div>
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatLowConf')}</p>
              <p className="mt-1 text-2xl font-bold">{stats.lowConfidence}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('kasifStatAvgConf')}:{' '}
                {stats.avgConfidence == null ? '—' : `%${Math.round(stats.avgConfidence * 100)}`}
              </p>
            </div>
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatUngrounded')}</p>
              <p className="mt-1 text-2xl font-bold">{stats.ungrounded}</p>
            </div>
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatMeta')}</p>
              <p className="mt-1 text-2xl font-bold">{stats.meta || 0}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t('kasifStatMetaHint')}</p>
            </div>
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatSoftLanding')}</p>
              <p className="mt-1 text-2xl font-bold">{stats.softLanding || 0}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t('kasifStatSoftLandingHint')}</p>
            </div>
            <div className="rounded-xl border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">{t('kasifStatAddTool')}</p>
              <p className="mt-1 text-2xl font-bold">{stats.addTool?.total || 0}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('kasifStatAddToolHint', {
                  queued: stats.addTool?.statusCounts?.queued || 0,
                  dup: stats.addTool?.statusCounts?.duplicate || 0,
                })}
              </p>
            </div>
          </div>

          {partnerStatus?.partner ? (
            <div className="rounded-xl border border-dashed bg-background/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('kasifPartnerTitle')}
                  </p>
                  <p className="mt-1 text-sm font-medium">
                    {partnerStatus.provider?.label || t('kasifPartnerUnknown')}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {partnerStatus.provider?.hint || t('kasifPartnerHint')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant={partnerStatus.partner.configured ? 'default' : 'secondary'}>
                    {partnerStatus.partner.configured
                      ? t('kasifPartnerConfigured')
                      : t('kasifPartnerNotConfigured')}
                  </Badge>
                  {partnerStatus.partner.model ? (
                    <Badge variant="outline">{partnerStatus.partner.model}</Badge>
                  ) : null}
                  {partnerStatus.partner.baseUrlHost ? (
                    <Badge variant="outline">{partnerStatus.partner.baseUrlHost}</Badge>
                  ) : null}
                  <Badge variant="outline">
                    {partnerStatus.partner.hasGeminiFallback
                      ? t('kasifPartnerGeminiOn')
                      : t('kasifPartnerGeminiOff')}
                  </Badge>
                  <Badge variant="outline">
                    {t('kasifPartnerPreferred')}: {partnerStatus.partner.preferredSource}
                  </Badge>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">{t('kasifPartnerEnvHint')}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-sm font-semibold">{t('kasifDeepseekTitle')}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {partnerStatus.deepseekMode?.enabled
                      ? t('kasifDeepseekOnHint')
                      : t('kasifDeepseekOffHint')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={partnerStatus.deepseekMode?.enabled ? 'default' : 'secondary'}>
                    {partnerStatus.deepseekMode?.enabled
                      ? t('kasifDeepseekOn')
                      : t('kasifDeepseekOff')}
                  </Badge>
                  {partnerStatus.deepseekMode?.enabled ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={deepseekBusy}
                      onClick={() => void updateDeepseekMode(false)}
                    >
                      {t('kasifDeepseekDisable')}
                    </Button>
                  ) : (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          size="sm"
                          disabled={deepseekBusy || !partnerStatus.deepseekMode?.configured}
                        >
                          {t('kasifDeepseekEnable')}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t('kasifDeepseekConfirmTitle')}</AlertDialogTitle>
                          <AlertDialogDescription>
                            {t('kasifDeepseekConfirmDescription')}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
                          <AlertDialogAction onClick={() => void updateDeepseekMode(true)}>
                            {t('kasifDeepseekConfirmAction')}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle className="text-base">{t('kasifFunnelTitle')}</CardTitle>
          <CardDescription>{t('kasifFunnelDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(stats.jobFunnel?.withFunnel || 0) === 0 ? (
            <p className="text-sm text-muted-foreground">{t('kasifFunnelEmpty')}</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['job_stated', t('kasifFunnelJobStated')],
                  ['tool_recommended', t('kasifFunnelRecommended')],
                  ['tool_selected', t('kasifFunnelSelected')],
                  ['setup_started', t('kasifFunnelSetup')],
                  ['setup_completed', t('kasifFunnelSetupDone')],
                  ['first_result', t('kasifFunnelFirstResult')],
                  ['job_done', t('kasifFunnelJobDone')],
                ].map(([key, label]) => (
                  <div key={key} className="rounded-xl border bg-background/60 p-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-1 text-xl font-bold">{stats.jobFunnel?.counts?.[key] || 0}</p>
                  </div>
                ))}
                <div className="rounded-xl border bg-background/60 p-3">
                  <p className="text-xs text-muted-foreground">{t('kasifFunnelAvgMinutes')}</p>
                  <p className="mt-1 text-xl font-bold">
                    {stats.jobFunnel?.avgMinutesToFirstResult == null
                      ? '—'
                      : stats.jobFunnel.avgMinutesToFirstResult}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('kasifFunnelSamples', {
                      count: stats.jobFunnel?.firstResultSamples || 0,
                    })}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="secondary">
                  {t('kasifFunnelConvFirstResult')}:{' '}
                  {stats.jobFunnel?.conversion?.firstResultOfStated == null
                    ? '—'
                    : `%${stats.jobFunnel.conversion.firstResultOfStated}`}
                </Badge>
                <Badge variant="secondary">
                  {t('kasifFunnelConvDone')}:{' '}
                  {stats.jobFunnel?.conversion?.doneOfStated == null
                    ? '—'
                    : `%${stats.jobFunnel.conversion.doneOfStated}`}
                </Badge>
                <Badge variant="default">
                  {t('kasifFunnelVerifiedDone')}: {stats.jobFunnel?.verifiedJobDone || 0}
                  {stats.jobFunnel?.conversion?.verifiedDoneOfStated != null
                    ? ` · %${stats.jobFunnel.conversion.verifiedDoneOfStated}`
                    : ''}
                </Badge>
                <Badge variant="outline">
                  {t('kasifFunnelSelfReportedDone')}: {stats.jobFunnel?.selfReportedJobDone || 0}
                </Badge>
                <Badge variant="outline">
                  {t('kasifFunnelConvSelected')}:{' '}
                  {stats.jobFunnel?.conversion?.selectedOfRecommended == null
                    ? '—'
                    : `%${stats.jobFunnel.conversion.selectedOfRecommended}`}
                </Badge>
                <Badge variant="outline">
                  {t('kasifFunnelBridgePaste')}: {stats.jobFunnel?.bridgePasteCount || 0}
                  {stats.jobFunnel?.conversion?.bridgeOfFirstResult != null
                    ? ` · %${stats.jobFunnel.conversion.bridgeOfFirstResult}`
                    : ''}
                </Badge>
                <Badge variant="outline">
                  {t('kasifFunnelRunner')}: {stats.jobFunnel?.runnerCount || 0}
                  {stats.jobFunnel?.conversion?.runnerOfFirstResult != null
                    ? ` · %${stats.jobFunnel.conversion.runnerOfFirstResult}`
                    : ''}
                </Badge>
              </div>
              {(stats.jobFunnel?.runnerSourceMix || []).length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('kasifFunnelRunnerSources')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {stats.jobFunnel.runnerSourceMix.map((item) => (
                      <Badge
                        key={item.source}
                        variant="secondary"
                        className="font-mono font-normal"
                      >
                        {item.source} · {item.count}
                        {item.rate != null ? ` · %${item.rate}` : ''}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
              {(stats.jobFunnel?.proOnboarding?.runnerTotal || 0) > 0 ? (
                <div className="space-y-2 rounded-xl border bg-background/50 p-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('kasifProOnboardingTitle')}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{t('kasifProOnboardingDesc')}</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="secondary">
                      {t('kasifProOnboardingComplete')}:{' '}
                      {stats.jobFunnel.proOnboarding.complete || 0}
                      {stats.jobFunnel.proOnboarding.completeRate != null
                        ? ` · %${stats.jobFunnel.proOnboarding.completeRate}`
                        : ''}
                    </Badge>
                    <Badge variant="outline">
                      {t('kasifProOnboardingDismiss')}: {stats.jobFunnel.proOnboarding.dismiss || 0}
                    </Badge>
                    <Badge variant="outline">
                      {t('kasifProOnboardingNone')}: {stats.jobFunnel.proOnboarding.none || 0}
                    </Badge>
                    <Badge variant="default">
                      {t('kasifProOnboardingFrOfComplete')}:{' '}
                      {stats.jobFunnel.proOnboarding.completeFirstResult || 0}
                      {stats.jobFunnel.proOnboarding.firstResultOfComplete != null
                        ? ` · %${stats.jobFunnel.proOnboarding.firstResultOfComplete}`
                        : ''}
                    </Badge>
                    <Badge variant="outline">
                      {t('kasifProOnboardingCompleteShareFr')}:{' '}
                      {stats.jobFunnel.proOnboarding.completeShareOfFirstResult != null
                        ? `%${stats.jobFunnel.proOnboarding.completeShareOfFirstResult}`
                        : '—'}
                    </Badge>
                  </div>
                </div>
              ) : null}
              {(stats.jobFunnel?.topSelectedTools || []).length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('kasifFunnelTopTools')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {stats.jobFunnel.topSelectedTools.map((tool) => (
                      <Badge key={tool.key} variant="outline" className="font-normal">
                        {tool.label} · {tool.count}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
              {(stats.jobFunnel?.packStats || []).length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('kasifFunnelPackStats')}
                  </p>
                  <div className="space-y-1.5">
                    {stats.jobFunnel.packStats.map((pack) => (
                      <div
                        key={pack.packId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
                      >
                        <code className="font-semibold">{pack.packId}</code>
                        <span className="text-muted-foreground">
                          n={pack.total}
                          {pack.firstResultRate != null ? ` · FR %${pack.firstResultRate}` : ''}
                          {pack.jobDoneRate != null ? ` · Done %${pack.jobDoneRate}` : ''}
                          {pack.verifiedJobDoneRate != null
                            ? ` · Verified %${pack.verifiedJobDoneRate}`
                            : ''}
                          {pack.runner ? ` · runner ${pack.runner}` : ''}
                          {pack.runnerRate != null ? ` · r%${pack.runnerRate}` : ''}
                          {pack.sources && Object.keys(pack.sources).length
                            ? ` · ${Object.entries(pack.sources)
                                .map(([src, n]) => `${src}:${n}`)
                                .join(' ')}`
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {(stats.jobFunnel?.packRoi?.packs || 0) > 0 ? (
                <div className="space-y-2 rounded-xl border bg-background/50 p-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('kasifPackRoiTitle')}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{t('kasifPackRoiDesc')}</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="secondary">
                      {t('kasifPackRoiRuns')}: {stats.jobFunnel.packRoi.runs || 0}
                    </Badge>
                    <Badge variant="outline">
                      {t('kasifPackRoiFr')}: {stats.jobFunnel.packRoi.firstResults || 0}
                      {stats.jobFunnel.packRoi.frPerRun != null
                        ? ` · ${stats.jobFunnel.packRoi.frPerRun}/run`
                        : ''}
                    </Badge>
                    <Badge variant="default">
                      {t('kasifPackRoiDone')}: {stats.jobFunnel.packRoi.jobDones || 0}
                      {stats.jobFunnel.packRoi.donePerRun != null
                        ? ` · ${stats.jobFunnel.packRoi.donePerRun}/run`
                        : ''}
                    </Badge>
                    <Badge variant="default">
                      {t('kasifFunnelVerifiedDone')}:{' '}
                      {stats.jobFunnel.packRoi.verifiedJobDones || 0}
                      {stats.jobFunnel.packRoi.verifiedDoneOfFirstResult != null
                        ? ` · %${stats.jobFunnel.packRoi.verifiedDoneOfFirstResult} / FR`
                        : ''}
                    </Badge>
                    {stats.jobFunnel.packRoi.doneOfFirstResult != null ? (
                      <Badge variant="outline">
                        {t('kasifPackRoiDoneOfFr')}: %{stats.jobFunnel.packRoi.doneOfFirstResult}
                      </Badge>
                    ) : null}
                  </div>
                  {(stats.jobFunnel.packRoi.topByRoi || []).length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-muted-foreground">
                        {t('kasifPackRoiTop')}
                      </p>
                      {stats.jobFunnel.packRoi.topByRoi.map((pack) => (
                        <div
                          key={`roi-${pack.packId}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
                        >
                          <code className="font-semibold">{pack.packId}</code>
                          <span className="text-muted-foreground">
                            ROI {pack.roiScore}
                            {pack.donePerRun != null ? ` · done/run ${pack.donePerRun}` : ''}
                            {pack.frPerRun != null ? ` · fr/run ${pack.frPerRun}` : ''}
                            {pack.runner ? ` · runs ${pack.runner}` : ''}
                            {pack.sources && Object.keys(pack.sources).length
                              ? ` · ${Object.entries(pack.sources)
                                  .map(([src, n]) => `${src}:${n}`)
                                  .join(' ')}`
                              : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
          <div className="space-y-2 rounded-xl border bg-background/50 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('kasifOpsDigestTitle')}
                </p>
                <p className="text-[11px] text-muted-foreground">{t('kasifOpsDigestDesc')}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-8 text-xs"
                  disabled={digestBusy}
                  onClick={async () => {
                    setDigestBusy(true);
                    try {
                      const result = await runKasifOpsDigestNow({
                        windowDays: 7,
                        forceSend: false,
                        dryRun: true,
                      });
                      if (result?.error) {
                        toast.error(result.error);
                        return;
                      }
                      const partnerHint = result?.partner?.preferredSource
                        ? ` · LLM: ${result.partner.preferredSource}`
                        : '';
                      toast.success(
                        `${result?.success || t('kasifOpsDigestDryRunOk')}${partnerHint}`,
                        {
                          description: result?.subject || result?.previewText || undefined,
                          duration: 8000,
                        }
                      );
                    } catch (error) {
                      toast.error(error?.message || t('kasifOpsDigestRunFail'));
                    } finally {
                      setDigestBusy(false);
                    }
                  }}
                >
                  {t('kasifOpsDigestDryRun')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-8 text-xs"
                  disabled={digestBusy}
                  onClick={async () => {
                    setDigestBusy(true);
                    try {
                      const result = await runKasifOpsDigestNow({
                        windowDays: 7,
                        forceSend: false,
                        dryRun: false,
                      });
                      if (result?.error) {
                        toast.error(result.error);
                        return;
                      }
                      toast.success(result?.success || t('kasifOpsDigestRunOk'));
                      const next = await getKasifOpsDigestHistory();
                      if (next?.success) setOpsDigestHistory(next);
                    } catch (error) {
                      toast.error(error?.message || t('kasifOpsDigestRunFail'));
                    } finally {
                      setDigestBusy(false);
                    }
                  }}
                >
                  {digestBusy ? t('kasifOpsDigestRunning') : t('kasifOpsDigestRunNow')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="min-h-8 text-xs"
                  disabled={digestBusy}
                  onClick={async () => {
                    setDigestBusy(true);
                    try {
                      const result = await runKasifOpsDigestNow({
                        windowDays: 7,
                        forceSend: true,
                        dryRun: false,
                      });
                      if (result?.error) {
                        toast.error(result.error);
                        return;
                      }
                      toast.success(result?.success || t('kasifOpsDigestRunOk'));
                      const next = await getKasifOpsDigestHistory();
                      if (next?.success) setOpsDigestHistory(next);
                    } catch (error) {
                      toast.error(error?.message || t('kasifOpsDigestRunFail'));
                    } finally {
                      setDigestBusy(false);
                    }
                  }}
                >
                  {t('kasifOpsDigestRunSend')}
                </Button>
              </div>
            </div>
            {opsDigestHistory?.last ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="secondary">
                    {opsDigestHistory.last.periodLabel || opsDigestHistory.last.savedAt || '—'}
                  </Badge>
                  <Badge variant={opsDigestHistory.last.emailSent ? 'default' : 'outline'}>
                    {opsDigestHistory.last.emailSent
                      ? t('kasifOpsDigestEmailSent')
                      : t('kasifOpsDigestEmailSkipped')}
                  </Badge>
                  {opsDigestHistory.last.funnel ? (
                    <Badge variant="outline">
                      FR {opsDigestHistory.last.funnel.first_result ?? 0} · done{' '}
                      {opsDigestHistory.last.funnel.job_done ?? 0}
                    </Badge>
                  ) : null}
                  {opsDigestHistory.last.packRoi?.runs != null ? (
                    <Badge variant="outline">
                      {t('kasifPackRoiRuns')}: {opsDigestHistory.last.packRoi.runs}
                    </Badge>
                  ) : null}
                  {opsDigestHistory.last.softLanding?.pinEffective ? (
                    <Badge variant="outline">
                      pin: {opsDigestHistory.last.softLanding.pinEffective}
                    </Badge>
                  ) : null}
                </div>
                {opsDigestHistory.last.subject ? (
                  <p className="text-xs text-foreground/90">{opsDigestHistory.last.subject}</p>
                ) : null}
                {opsDigestHistory.weekDelta?.available ? (
                  <div className="space-y-1.5 rounded-lg border border-dashed px-2.5 py-2">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      {t('kasifOpsDigestWowTitle')}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {opsDigestHistory.weekDelta.currentPeriod || '—'} vs{' '}
                      {opsDigestHistory.weekDelta.previousPeriod || '—'}
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge
                        variant={
                          (opsDigestHistory.weekDelta.firstResult?.delta || 0) >= 0
                            ? 'default'
                            : 'destructive'
                        }
                      >
                        {t('kasifOpsDigestWowFr')}:{' '}
                        {formatWowDelta(opsDigestHistory.weekDelta.firstResult)}
                      </Badge>
                      <Badge
                        variant={
                          (opsDigestHistory.weekDelta.jobDone?.delta || 0) >= 0
                            ? 'default'
                            : 'destructive'
                        }
                      >
                        {t('kasifOpsDigestWowDone')}:{' '}
                        {formatWowDelta(opsDigestHistory.weekDelta.jobDone)}
                      </Badge>
                      <Badge variant="outline">
                        {t('kasifOpsDigestWowRuns')}:{' '}
                        {formatWowDelta(opsDigestHistory.weekDelta.runnerRuns)}
                      </Badge>
                      {opsDigestHistory.weekDelta.helpfulRate?.delta != null ? (
                        <Badge variant="outline">
                          {t('kasifOpsDigestWowHelpful')}:{' '}
                          {opsDigestHistory.weekDelta.helpfulRate.delta > 0 ? '+' : ''}
                          {opsDigestHistory.weekDelta.helpfulRate.delta} pp
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                ) : (opsDigestHistory.history || []).length <= 1 ? (
                  <p className="text-[11px] text-muted-foreground">{t('kasifOpsDigestWowEmpty')}</p>
                ) : null}
                {(opsDigestHistory.history || []).length > 1 ? (
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      {t('kasifOpsDigestHistory')}
                    </p>
                    {opsDigestHistory.history.slice(0, 5).map((entry, idx) => (
                      <div
                        key={`ops-hist-${entry.savedAt || idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="text-muted-foreground">
                          {entry.periodLabel || entry.savedAt || '—'}
                        </span>
                        <span>
                          FR {entry.funnel?.first_result ?? 0} · done {entry.funnel?.job_done ?? 0}
                          {entry.packRoi?.runs != null ? ` · runs ${entry.packRoi.runs}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('kasifOpsDigestEmpty')}</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="text-base">{t('kasifGoalsTitle')}</CardTitle>
            <CardDescription>{t('kasifGoalsDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {stats.topGoals.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('kasifEmpty')}</p>
            ) : (
              stats.topGoals.map((bucket) => (
                <div
                  key={bucket.goals}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate font-medium">
                    {formatGoalLabel(bucket.goals, t, locale)}
                  </span>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">{bucket.total}</Badge>
                    {bucket.negative > 0 && <Badge variant="destructive">−{bucket.negative}</Badge>}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="text-base">{t('kasifRulesTitle')}</CardTitle>
            <CardDescription>{t('kasifRulesDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {stats.ruleCandidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('kasifRulesEmpty')}</p>
            ) : (
              stats.ruleCandidates.map((candidate) => (
                <div key={candidate.token} className="rounded-lg border px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-semibold">{candidate.token}</code>
                    <Badge variant="secondary">{candidate.count}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{candidate.suggestion}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="text-base">{t('kasifNegativeTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.recentNegative.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('kasifNegativeEmpty')}</p>
            ) : (
              stats.recentNegative.map((row) => (
                <article key={row.id} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium leading-5">{row.question}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    <span>{formatKasifDate(row.created_at)}</span>
                    <span>·</span>
                    <span>
                      {t('kasifConfidence')}: %{Math.round((row.confidence || 0) * 100)}
                    </span>
                    {row.goals?.length > 0 && (
                      <Badge variant="outline" className="font-normal">
                        {row.goals.map((goal) => formatKasifGoalLabel(goal, locale)).join(', ')}
                      </Badge>
                    )}
                  </div>
                </article>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="text-base">{t('kasifLowConfTitle')}</CardTitle>
            <CardDescription>{t('kasifLowConfDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.recentLowConfidence.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('kasifEmpty')}</p>
            ) : (
              stats.recentLowConfidence.map((row) => (
                <article key={row.id} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium leading-5">{row.question}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    <span>
                      {t('kasifConfidence')}: %{Math.round((row.confidence || 0) * 100)}
                    </span>
                    {row.goals?.length > 0 ? (
                      <Badge variant="outline" className="font-normal">
                        {row.goals.map((goal) => formatKasifGoalLabel(goal, locale)).join(', ')}
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="font-normal">
                        {t('kasifGoalNone')}
                      </Badge>
                    )}
                  </div>
                </article>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle className="text-base">{t('kasifSoftLandingTitle')}</CardTitle>
          <CardDescription>{t('kasifSoftLandingDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(stats.softLanding || 0) > 0 || (stats.softLandingConversion?.followUps || 0) > 0 ? (
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="secondary">
                {t('kasifSoftPriceFree')}: {stats.softLandingPriceBuckets?.free || 0}
              </Badge>
              <Badge variant="secondary">
                {t('kasifSoftPricePaid')}: {stats.softLandingPriceBuckets?.paid || 0}
              </Badge>
              <Badge variant="outline">
                {t('kasifSoftPriceAny')}: {stats.softLandingPriceBuckets?.any || 0}
              </Badge>
              <Badge variant="secondary">
                {t('kasifSoftFollowUps')}: {stats.softLandingConversion?.followUps || 0}
                {stats.softLandingConversion?.followUpRate != null
                  ? ` · %${stats.softLandingConversion.followUpRate}`
                  : ''}
              </Badge>
              <Badge variant="secondary">
                {t('kasifSoftConverted')}: {stats.softLandingConversion?.converted || 0}
                {stats.softLandingConversion?.convertOfShown != null
                  ? ` · %${stats.softLandingConversion.convertOfShown}`
                  : ''}
              </Badge>
              {stats.softLandingConversion?.convertOfFollowUp != null ? (
                <Badge variant="outline">
                  {t('kasifSoftConvertOfFollowUp')}: %
                  {stats.softLandingConversion.convertOfFollowUp}
                </Badge>
              ) : null}
              {(stats.topSoftLandingTokens || []).slice(0, 5).map((item) => (
                <Badge key={item.token} variant="outline" className="font-mono font-normal">
                  {item.token} · {item.count}
                </Badge>
              ))}
            </div>
          ) : null}
          {(stats.softLandingConversion?.variants || []).length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {t('kasifSoftVariantBuckets')}
              </p>
              {stats.softLandingConversion?.winner ? (
                <div className="space-y-2 rounded-xl border border-dashed bg-muted/30 px-3 py-2 text-xs">
                  {stats.softLandingConversion.winner.winner === 'A' ||
                  stats.softLandingConversion.winner.winner === 'B' ? (
                    <p className="font-semibold text-foreground">
                      {t('kasifSoftWinnerLead', {
                        v: stats.softLandingConversion.winner.winner,
                        delta: Math.abs(
                          stats.softLandingConversion.winner.deltaConvertOfFollowUp || 0
                        ),
                      })}
                    </p>
                  ) : stats.softLandingConversion.winner.winner === 'tie' ? (
                    <p className="font-semibold text-foreground">{t('kasifSoftWinnerTie')}</p>
                  ) : stats.softLandingConversion.winner.reason === 'insufficient_sample' ? (
                    <p className="text-muted-foreground">
                      {t('kasifSoftWinnerNeedSample', {
                        min: stats.softLandingConversion.winner.minFollowUps || 20,
                        a: stats.softLandingConversion.winner.a?.followUps || 0,
                        b: stats.softLandingConversion.winner.b?.followUps || 0,
                      })}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">{t('kasifSoftWinnerPending')}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={softLandingPin?.opsPin ? 'default' : 'secondary'}>
                      {softLandingPin?.opsPin
                        ? t('kasifSoftPinActive', { v: softLandingPin.opsPin })
                        : softLandingPin?.force
                          ? t('kasifSoftPinEnvForce', { v: softLandingPin.force })
                          : t('kasifSoftPinInactive')}
                    </Badge>
                    {(stats.softLandingConversion.winner.winner === 'A' ||
                      stats.softLandingConversion.winner.winner === 'B') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        className="h-7 text-xs"
                        disabled={pinBusy}
                        onClick={async () => {
                          const winner = stats.softLandingConversion.winner.winner;
                          setPinBusy(true);
                          try {
                            const result = await pinKasifSoftLandingWinner({
                              variant: winner,
                              note: `admin pin from quality panel winner=${winner}`,
                            });
                            if (result?.error) {
                              toast.error(result.error);
                            } else {
                              toast.success(result.success || t('kasifSoftPinSaved'));
                              setSoftLandingPin((prev) => ({
                                ...(prev || {}),
                                opsPin: winner,
                                effectivePin: winner,
                                mode: `ops_pin_${winner}`,
                              }));
                              router.refresh();
                            }
                          } catch (error) {
                            toast.error(error?.message || t('kasifSoftPinFailed'));
                          } finally {
                            setPinBusy(false);
                          }
                        }}
                      >
                        {t('kasifSoftPinWinnerCta', {
                          v: stats.softLandingConversion.winner.winner,
                        })}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={pinBusy || !softLandingPin?.opsPin}
                      onClick={async () => {
                        setPinBusy(true);
                        try {
                          const result = await pinKasifSoftLandingWinner({ variant: 'clear' });
                          if (result?.error) {
                            toast.error(result.error);
                          } else {
                            toast.success(result.success || t('kasifSoftPinCleared'));
                            setSoftLandingPin((prev) => ({
                              ...(prev || {}),
                              opsPin: null,
                              effectivePin: prev?.force || null,
                              mode: prev?.force ? `force_${prev.force}` : 'ab_split',
                            }));
                            router.refresh();
                          }
                        } catch (error) {
                          toast.error(error?.message || t('kasifSoftPinFailed'));
                        } finally {
                          setPinBusy(false);
                        }
                      }}
                    >
                      {t('kasifSoftPinClearCta')}
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{t('kasifSoftPinHint')}</p>
                </div>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {stats.softLandingConversion.variants.map((bucket) => (
                  <div
                    key={bucket.variant}
                    className={`rounded-xl border bg-background/60 px-3 py-2.5 text-xs ${
                      stats.softLandingConversion?.winner?.winner === bucket.variant
                        ? 'border-emerald-500/40 ring-1 ring-emerald-500/20'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {t('kasifSoftVariantLabel', { v: bucket.variant })}
                        {stats.softLandingConversion?.winner?.winner === bucket.variant
                          ? ` · ${t('kasifSoftWinnerBadge')}`
                          : ''}
                      </span>
                      <Badge variant={bucket.variant === 'B' ? 'default' : 'secondary'}>
                        {bucket.convertOfFollowUp != null ? `%${bucket.convertOfFollowUp}` : '—'}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-muted-foreground">
                      {t('kasifSoftVariantStats', {
                        shown: bucket.shown,
                        followUps: bucket.followUps,
                        converted: bucket.converted,
                      })}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {t('kasifSoftVariantRates', {
                        followUp: bucket.followUpRate != null ? `%${bucket.followUpRate}` : '—',
                        ofShown: bucket.convertOfShown != null ? `%${bucket.convertOfShown}` : '—',
                      })}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {(stats.softLandingConversion?.starters || []).length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {t('kasifSoftStarterBuckets')}
              </p>
              <div className="flex flex-wrap gap-2">
                {stats.softLandingConversion.starters.map((bucket) => (
                  <Badge key={bucket.starter} variant="outline" className="font-normal">
                    {bucket.starter} · {bucket.converted}/{bucket.total}
                    {bucket.convertRate != null ? ` · %${bucket.convertRate}` : ''}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
          {(stats.recentSoftLanding || []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('kasifSoftLandingEmpty')}</p>
          ) : (
            <div className="space-y-3">
              {stats.recentSoftLanding.map((row) => (
                <article key={row.id} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium leading-5">{row.question}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    <span>{formatKasifDate(row.created_at)}</span>
                    <span>·</span>
                    <span>
                      {t('kasifConfidence')}: %{Math.round((row.confidence || 0) * 100)}
                    </span>
                    {row.softLandingVariant ? (
                      <Badge variant="outline" className="font-mono font-normal">
                        {t('kasifSoftVariantLabel', { v: row.softLandingVariant })}
                      </Badge>
                    ) : null}
                    {row.pricePreference && row.pricePreference !== 'any' && (
                      <Badge variant="outline" className="font-normal">
                        {row.pricePreference}
                      </Badge>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle className="text-base">{t('kasifAddToolTitle')}</CardTitle>
          <CardDescription>{t('kasifAddToolDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(stats.addTool?.total || 0) === 0 ? (
            <p className="text-sm text-muted-foreground">{t('kasifAddToolEmpty')}</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="secondary">
                  {t('kasifAddToolQueued')}: {stats.addTool.statusCounts?.queued || 0}
                  {stats.addTool.queueRate != null ? ` · %${stats.addTool.queueRate}` : ''}
                </Badge>
                <Badge variant="outline">
                  {t('kasifAddToolDuplicate')}: {stats.addTool.statusCounts?.duplicate || 0}
                  {stats.addTool.duplicateRate != null ? ` · %${stats.addTool.duplicateRate}` : ''}
                </Badge>
                <Badge variant="outline">
                  {t('kasifAddToolMissingUrl')}: {stats.addTool.statusCounts?.missing_url || 0}
                </Badge>
                <Badge variant="outline">
                  {t('kasifAddToolError')}: {stats.addTool.statusCounts?.error || 0}
                  {stats.addTool.errorRate != null ? ` · %${stats.addTool.errorRate}` : ''}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">{t('kasifAddToolNotifyHint')}</p>
              {(stats.addTool.recent || []).length > 0 ? (
                <div className="space-y-3">
                  {stats.addTool.recent.map((row) => (
                    <article
                      key={row.id || row.url || row.question}
                      className="rounded-lg border p-3 text-sm"
                    >
                      <p className="font-medium leading-5">{row.question}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                        <span>{formatKasifDate(row.created_at)}</span>
                        {row.status ? (
                          <Badge variant="outline" className="font-mono font-normal">
                            {row.status}
                          </Badge>
                        ) : null}
                        {row.name ? (
                          <span className="font-medium text-foreground">{row.name}</span>
                        ) : null}
                        {row.slug ? <code className="text-[11px]">{row.slug}</code> : null}
                        {row.url ? (
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate text-primary hover:underline"
                          >
                            {row.url}
                          </a>
                        ) : null}
                        {row.error ? <span className="text-destructive">{row.error}</span> : null}
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function OutboundClicksTab({ summary = [], clicks = [] }) {
  const t = useTranslations('AdminClient');
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'tr-TR');
  const date = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  const totals = summary.reduce(
    (result, row) => ({
      all: result.all + Number(row.click_count || 0),
      day: result.day + Number(row.clicks_24h || 0),
      week: result.week + Number(row.clicks_7d || 0),
      month: result.month + Number(row.clicks_30d || 0),
    }),
    { all: 0, day: 0, week: 0, month: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [t('clicksAllTime'), totals.all],
          [t('clicks24h'), totals.day],
          [t('clicks7d'), totals.week],
          [t('clicks30d'), totals.month],
        ].map(([label, value]) => (
          <Card key={label} className="glass-panel border-border/50">
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="mt-1 text-2xl font-bold">{number.format(value)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle>{t('clicksByToolTitle')}</CardTitle>
          <CardDescription>{t('clicksByToolDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          {summary.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-2 py-3">{t('clicksTool')}</th>
                    <th className="px-2 py-3">{t('clicksTotal')}</th>
                    <th className="px-2 py-3">24h</th>
                    <th className="px-2 py-3">7d</th>
                    <th className="px-2 py-3">30d</th>
                    <th className="px-2 py-3">{t('clicksLast')}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map((row) => (
                    <tr key={row.tool_id} className="border-b last:border-0">
                      <td className="px-2 py-3 font-medium">{row.tool_name}</td>
                      <td className="px-2 py-3">{number.format(Number(row.click_count || 0))}</td>
                      <td className="px-2 py-3">{number.format(Number(row.clicks_24h || 0))}</td>
                      <td className="px-2 py-3">{number.format(Number(row.clicks_7d || 0))}</td>
                      <td className="px-2 py-3">{number.format(Number(row.clicks_30d || 0))}</td>
                      <td className="px-2 py-3 text-xs text-muted-foreground">
                        {row.last_clicked_at ? date.format(new Date(row.last_clicked_at)) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('clicksEmpty')}</p>
          )}
        </CardContent>
      </Card>

      <Card className="glass-panel border-border/50">
        <CardHeader>
          <CardTitle>{t('clickLogTitle')}</CardTitle>
          <CardDescription>{t('clickLogDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          {clicks.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-2 py-3">{t('clicksTime')}</th>
                    <th className="px-2 py-3">{t('clicksTool')}</th>
                    <th className="px-2 py-3">{t('clicksPlacement')}</th>
                    <th className="px-2 py-3">{t('clicksSourcePage')}</th>
                    <th className="px-2 py-3">{t('clicksLocale')}</th>
                  </tr>
                </thead>
                <tbody>
                  {clicks.map((row) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="whitespace-nowrap px-2 py-3 text-xs">
                        {date.format(new Date(row.created_at))}
                      </td>
                      <td className="px-2 py-3 font-medium">
                        {row.tools?.name || `#${row.tool_id}`}
                      </td>
                      <td className="px-2 py-3">
                        <code>{row.placement}</code>
                      </td>
                      <td className="max-w-64 truncate px-2 py-3 text-muted-foreground">
                        {row.referrer_path || '—'}
                      </td>
                      <td className="px-2 py-3">{row.locale || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('clicksEmpty')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const ADMIN_TAB_VALUES = new Set([
  'approval_queue',
  'tool_management',
  'reported_links',
  'outbound_clicks',
  'kasif_quality',
  'admin_alerts',
  'content_management',
  'platform_settings',
]);

// Ana Admin Paneli Bileşeni
export function AdminPageClient({ data }) {
  const t = useTranslations('AdminClient');
  const [adminTab, setAdminTab] = React.useState(() => {
    if (typeof window === 'undefined') return 'approval_queue';
    const tab = new URLSearchParams(window.location.search).get('tab');
    return ADMIN_TAB_VALUES.has(tab) ? tab : 'approval_queue';
  });

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (ADMIN_TAB_VALUES.has(tab) && tab !== adminTab) setAdminTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    unapprovedTools,
    unapprovedShowcaseItems,
    approvedTools,
    categories,
    allTags,
    allPosts,
    challenges,
    reportedLinks = [],
    outboundClickSummary = [],
    outboundClicks = [],
    adminAlerts = [],
    creatorApplications = [],
    kasifInteractions = [],
    kasifGoalCandidates = [],
    approvalMailBot = { paused: false, history: [] },
  } = data;

  const approvalCount = unapprovedTools.length + unapprovedShowcaseItems.length;
  const activeReportCount = reportedLinks.filter(
    (report) => report.status === 'open' || report.status === 'reviewing'
  ).length;
  const pendingReviewCount = (allPosts || []).filter((post) => post.status === 'İncelemede').length;
  const creatorAppCount = (creatorApplications || []).length;
  const contentBadgeCount = pendingReviewCount + creatorAppCount;
  const kasifIssueCount = (kasifInteractions || []).filter((row) =>
    isKasifIssueInteraction(row)
  ).length;

  function onAdminTabChange(next) {
    setAdminTab(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', next);
      window.history.replaceState({}, '', url.toString());
    } catch {
      /* ignore */
    }
  }

  return (
    <Tabs value={adminTab} onValueChange={onAdminTabChange} className="w-full">
      <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-2xl p-1">
        <TabsTrigger value="approval_queue" className="shrink-0 text-xs sm:text-sm">
          {t('tabApproval')}{' '}
          <Badge variant={approvalCount > 0 ? 'default' : 'secondary'} className="ml-2">
            {approvalCount}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="tool_management">{t('tabTools')}</TabsTrigger>
        <TabsTrigger value="reported_links">
          {t('tabReports')}
          <Badge variant={activeReportCount > 0 ? 'default' : 'secondary'} className="ml-2">
            {activeReportCount}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="outbound_clicks" className="shrink-0 text-xs sm:text-sm">
          <MousePointerClick className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {t('tabClicks')}
          <Badge variant="secondary" className="ml-2">
            {outboundClickSummary.reduce((sum, row) => sum + Number(row.clicks_30d || 0), 0)}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="kasif_quality" className="shrink-0 text-xs sm:text-sm">
          {t('tabKasif')}
          <Badge variant={kasifIssueCount > 0 ? 'destructive' : 'secondary'} className="ml-2">
            {kasifIssueCount}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="admin_alerts">
          {t('tabAlerts')}
          <Badge
            variant={
              adminAlerts.filter((a) => a.status === 'Açık').length > 0
                ? 'destructive'
                : 'secondary'
            }
            className="ml-2"
          >
            {adminAlerts.filter((a) => a.status === 'Açık').length}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="content_management">
          {t('tabContent')}
          <Badge variant={contentBadgeCount > 0 ? 'default' : 'secondary'} className="ml-2">
            {contentBadgeCount}
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="platform_settings">{t('tabSettings')}</TabsTrigger>
      </TabsList>

      <TabsContent value="approval_queue" className="mt-6">
        <ApprovalQueueTab
          unapprovedTools={unapprovedTools}
          unapprovedShowcaseItems={unapprovedShowcaseItems}
          approvedTools={approvedTools}
          categories={categories}
          allTags={allTags}
          approvalMailBot={approvalMailBot}
        />
      </TabsContent>

      <TabsContent value="tool_management" className="mt-6">
        <ToolManagementTab
          approvedTools={approvedTools}
          categories={categories}
          allTags={allTags}
        />
      </TabsContent>

      <TabsContent value="reported_links" className="mt-6">
        <ReportedLinksTab reports={reportedLinks} />
      </TabsContent>

      <TabsContent value="outbound_clicks" className="mt-6">
        <OutboundClicksTab summary={outboundClickSummary} clicks={outboundClicks} />
      </TabsContent>

      <TabsContent value="kasif_quality" className="mt-6">
        <KasifQualityTab interactions={kasifInteractions} goalCandidates={kasifGoalCandidates} />
      </TabsContent>

      <TabsContent value="admin_alerts" className="mt-6">
        <AdminAlertsTab alerts={adminAlerts} />
      </TabsContent>

      <TabsContent value="content_management" className="mt-6 space-y-6">
        <AiToolFactory categories={categories} />
        <ChallengeManager challenges={challenges} />
        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {t('creatorAppsTitle')}
              <Badge variant={creatorAppCount > 0 ? 'default' : 'secondary'}>
                {creatorAppCount}
              </Badge>
            </CardTitle>
            <CardDescription>{t('creatorAppsDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <CreatorApplicationsPanel applications={creatorApplications} />
          </CardContent>
        </Card>
        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {t('contentReviewTitle')}
              <Badge variant={pendingReviewCount > 0 ? 'default' : 'secondary'}>
                {pendingReviewCount}
              </Badge>
            </CardTitle>
            <CardDescription>{t('contentReviewDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ContentReviewQueue
              posts={(allPosts || []).filter((post) => post.status === 'İncelemede')}
            />
          </CardContent>
        </Card>
        <BlogManager posts={allPosts} />
        <Card className="glass-panel border-border/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" aria-hidden="true" />
              {t('newsletterTitle')}
            </CardTitle>
            <CardDescription>{t('newsletterDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <NewsletterManager />
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="platform_settings" className="mt-6 space-y-6">
        <TagManager tags={allTags} />
        <CategoryManager categories={categories} />
      </TabsContent>
    </Tabs>
  );
}
