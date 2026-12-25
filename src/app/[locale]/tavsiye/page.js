'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import {
  ArrowRight,
  CheckCircle2,
  GitCompareArrows,
  LoaderCircle,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';

import { getAiRecommendation } from '@/app/actions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { trackEvent } from '@/utils/analytics';

export default function RecommendationPage() {
  const locale = useLocale();
  const t = useTranslations('Recommendation');
  const examplePrompts = [t('examples.social'), t('examples.code'), t('examples.meetings')];
  const [prompt, setPrompt] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [submittedPrompt, setSubmittedPrompt] = useState('');
  const [isPending, startTransition] = useTransition();
  const resultsRef = useRef(null);

  const handleFormSubmit = (formData) => {
    const userPrompt = String(formData.get('prompt') || '').trim();

    if (userPrompt.length < 10) {
      toast.error(t('validation'));
      return;
    }

    trackEvent('recommendation_started', {
      prompt_length: userPrompt.length,
    });

    startTransition(async () => {
      try {
        const result = await getAiRecommendation(userPrompt, locale);

        if (!result.success) {
          toast.error(result.error || t('requestError'));
          setRecommendations([]);
          return;
        }

        setSubmittedPrompt(userPrompt);
        setRecommendations(result.data);
        trackEvent('recommendation_completed', {
          result_count: result.data.length,
        });
        requestAnimationFrame(() => {
          resultsRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        });
      } catch {
        toast.error(t('systemError'));
        setRecommendations([]);
      }
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-1 py-8 sm:space-y-10 sm:px-4 sm:py-12">
      <header className="brand-surface relative mx-auto max-w-3xl overflow-hidden rounded-3xl p-6 text-center shadow-xl glass-panel sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative z-10">
          <div className="brand-chip mx-auto mb-4 flex w-fit items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold">
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            {t('eyebrow')}
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl">
            {t('title')}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
            {t('description')}
          </p>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="glass-panel border-border/50 shadow-sm">
          <CardContent className="p-5 sm:p-7">
            <form action={handleFormSubmit} className="space-y-5">
              <div className="grid w-full gap-2">
                <div className="flex items-end justify-between gap-3">
                  <Label htmlFor="prompt-input" className="text-base font-semibold sm:text-lg">
                    {t('promptLabel')}
                  </Label>
                  <span className="text-xs text-muted-foreground">{prompt.length}/800</span>
                </div>
                <Textarea
                  id="prompt-input"
                  name="prompt"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  maxLength={800}
                  minLength={10}
                  required
                  placeholder={t('promptPlaceholder')}
                  className="min-h-[150px] resize-y text-base leading-7"
                  disabled={isPending}
                  aria-describedby="prompt-help"
                />
                <p id="prompt-help" className="text-xs text-muted-foreground">
                  {t('promptHelp')}
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('examplesLabel')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {examplePrompts.map((example, index) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setPrompt(example)}
                      disabled={isPending}
                      className="min-h-10 rounded-full border bg-background px-3 py-2 text-left text-xs font-medium transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-50"
                    >
                      {t('exampleButton', { number: index + 1 })}
                    </button>
                  ))}
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                className="ai-tavsiye-gradient min-h-12 w-full shadow-md"
                disabled={isPending || prompt.trim().length < 10}
              >
                {isPending ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="mr-2 h-5 w-5 animate-spin" />
                    {t('loading')}
                  </>
                ) : (
                  <>
                    <Search aria-hidden="true" className="mr-2 h-5 w-5" />
                    {t('submit')}
                  </>
                )}
              </Button>
              <p className="text-center text-xs text-muted-foreground" aria-live="polite">
                {isPending ? t('loadingHint') : t('readyHint')}
              </p>
            </form>
          </CardContent>
        </Card>

        <aside className="rounded-2xl border border-border/50 bg-muted/30 p-5 glass-panel">
          <h2 className="font-bold">{t('howTitle')}</h2>
          <ol className="mt-4 space-y-4 text-sm text-muted-foreground">
            {[t('steps.describe'), t('steps.match'), t('steps.review')].map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {index + 1}
                </span>
                <span className="leading-6">{step}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
            {t('disclaimer')}
          </p>
        </aside>
      </div>

      <section
        ref={resultsRef}
        aria-labelledby="recommendation-results-heading"
        aria-live="polite"
        className="scroll-mt-24"
      >
        {recommendations.length > 0 && (
          <div className="mt-12">
            <div className="mb-5">
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                {t('completed')}
              </p>
              <h2 id="recommendation-results-heading" className="mt-2 text-2xl font-bold">
                {t('resultsTitle')}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t('resultsDescription', { prompt: submittedPrompt })}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {recommendations.map((tool, index) => (
                <Card
                  key={tool.slug}
                  className="glass-panel flex h-full flex-col border-border/50 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                >
                  <CardHeader>
                    <p className="text-xs font-bold uppercase tracking-wide text-primary">
                      {t('resultPosition', { number: index + 1 })}
                    </p>
                    <CardTitle className="text-xl">{tool.name}</CardTitle>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {tool.category ? (
                        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                          {tool.category}
                        </span>
                      ) : null}
                      {tool.pricingLabel ? (
                        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                          {tool.pricingLabel}
                        </span>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col">
                    {tool.averageRating ? (
                      <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-foreground">
                        <Star
                          aria-hidden="true"
                          className="h-4 w-4 fill-amber-400 text-amber-500"
                        />
                        <span>{t('rating', { rating: tool.averageRating })}</span>
                        {tool.totalRatings ? (
                          <span className="font-normal text-muted-foreground">
                            · {t('ratingCount', { count: tool.totalRatings })}
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                    <p className="text-sm leading-6 text-muted-foreground">{tool.reason}</p>
                    {Array.isArray(tool.platforms) && tool.platforms.length > 0 ? (
                      <p className="mt-3 text-xs text-muted-foreground">
                        <span className="font-semibold">{t('platformsLabel')}: </span>
                        {tool.platforms.join(', ')}
                      </p>
                    ) : null}
                    <Button asChild className="mt-6 w-full">
                      <Link
                        href={`/${locale}/tool/${tool.slug}`}
                        prefetch={false}
                        onClick={() =>
                          trackEvent('recommendation_result_click', {
                            tool_slug: tool.slug,
                            result_position: index + 1,
                          })
                        }
                      >
                        {t('viewDetails')}
                        <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>

            {recommendations.length > 1 ? (
              <div className="mt-5 text-center">
                <Button asChild variant="secondary">
                  <Link
                    href={`/${locale}/karsilastir?tools=${recommendations
                      .map((tool) => encodeURIComponent(tool.slug))
                      .join(',')}`}
                    prefetch={false}
                    onClick={() =>
                      trackEvent('recommendation_compare_click', {
                        result_count: recommendations.length,
                      })
                    }
                  >
                    <GitCompareArrows aria-hidden="true" className="mr-2 h-4 w-4" />
                    {t('compare')}
                  </Link>
                </Button>
              </div>
            ) : null}

            <div className="mt-6 text-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRecommendations([]);
                  setSubmittedPrompt('');
                  setPrompt('');
                  document.getElementById('prompt-input')?.focus();
                }}
              >
                {t('reset')}
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
