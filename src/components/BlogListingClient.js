'use client';

import { useId, useMemo, useState } from 'react';
import Image from 'next/image';
import { ArrowRight, BookOpen, Search, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { authorDisplayName } from '@/lib/contentAuthors';

function normalizeSearchText(value) {
  return value
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDate(value, locale) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'tr-TR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

function PostCard({ post, locale, t, featured = false }) {
  const [failedImageUrl, setFailedImageUrl] = useState(null);
  const dateLabel = formatDate(post.published_at, locale);
  const isGuide = post.type === 'Rehber';
  const authorName = authorDisplayName(post, t('defaultAuthor'));
  const authorHref = post.author?.username ? `/u/${post.author.username}` : null;

  return (
    <Link
      href={`/blog/${post.slug}`}
      className={`group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
        featured ? 'md:col-span-2' : ''
      }`}
      prefetch={false}
    >
      <Card
        className={`glass-panel h-full overflow-hidden border-border/50 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg ${
          featured ? 'md:grid md:grid-cols-2 md:items-stretch' : ''
        }`}
      >
        <div
          className={`relative overflow-hidden bg-muted ${
            featured ? 'aspect-[16/10] md:aspect-auto md:min-h-[280px]' : 'aspect-video'
          }`}
        >
          {post.featured_image_url && post.featured_image_url !== failedImageUrl ? (
            <Image
              src={post.featured_image_url}
              alt={post.title}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-105"
              sizes={featured ? '(max-width: 768px) 100vw, 50vw' : '(max-width: 768px) 100vw, 33vw'}
              priority={featured}
              onError={() => setFailedImageUrl(post.featured_image_url)}
            />
          ) : (
            <div className="flex h-full min-h-[180px] items-center justify-center bg-gradient-to-br from-indigo-950/15 via-muted to-purple-800/15">
              <BookOpen className="h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="flex flex-col">
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {featured ? <Badge className="font-semibold">{t('featuredBadge')}</Badge> : null}
              <Badge variant={isGuide ? 'default' : 'outline'} className="font-semibold">
                {post.paperNote ? t('paperNoteBadge') : isGuide ? t('guideBadge') : t('postBadge')}
              </Badge>
              {dateLabel ? (
                <span className="text-xs text-muted-foreground">{dateLabel}</span>
              ) : null}
            </div>
            <CardTitle
              className={`leading-snug transition-colors group-hover:text-primary ${
                featured ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
              }`}
            >
              {post.title}
            </CardTitle>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {t('byAuthor')}{' '}
                {authorHref ? (
                  <span className="font-medium text-foreground/80 group-hover:text-primary">
                    {authorName}
                  </span>
                ) : (
                  <span className="font-medium text-foreground/80">{authorName}</span>
                )}
              </span>
            </p>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col pt-0">
            <p
              className={`text-sm text-muted-foreground ${featured ? 'line-clamp-4' : 'line-clamp-3'}`}
            >
              {post.description || ''}
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">
              {t('readMore')}
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          </CardContent>
        </div>
      </Card>
    </Link>
  );
}

/**
 * @param {{
 *   posts: Array,
 *   locale: string,
 *   categories?: Array<{id:number,name:string,slug?:string}>,
 *   tags?: Array<{id:number|string,name:string}>,
 * }} props
 */
export function BlogListingClient({ posts, locale, categories = [], tags = [] }) {
  const filterPanelId = useId();
  const t = useTranslations('Blog');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all'); // all | guide | post
  const [categoryId, setCategoryId] = useState('all');
  const [tagId, setTagId] = useState('all');
  const hasActiveFilters =
    query !== '' || filter !== 'all' || categoryId !== 'all' || tagId !== 'all';
  const clearFilters = () => {
    setQuery('');
    setFilter('all');
    setCategoryId('all');
    setTagId('all');
  };

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    const searchTerms = q.split(' ').filter(Boolean);
    return (posts || []).filter((post) => {
      const isGuide = post.type === 'Rehber';
      if (filter === 'guide' && !isGuide) return false;
      if (filter === 'post' && isGuide) return false;
      if (categoryId !== 'all' && String(post.category_id || '') !== String(categoryId)) {
        return false;
      }
      if (tagId !== 'all') {
        const postTags = Array.isArray(post.tags) ? post.tags : [];
        const hasTag = postTags.some((tag) => String(tag.id) === String(tagId));
        if (!hasTag) return false;
      }
      if (!q) return true;
      const hay = normalizeSearchText(
        `${post.title || ''} ${post.description || ''} ${authorDisplayName(post, '')}`
      );
      return searchTerms.every((term) => hay.includes(term));
    });
  }, [posts, query, filter, categoryId, tagId]);

  const featured = filtered.find((post) => !post.paperNote) || null;
  const rest = featured ? filtered.filter((post) => post !== featured) : filtered;

  const filters = [
    { id: 'all', label: t('filterAll') },
    { id: 'guide', label: t('filterGuides') },
    { id: 'post', label: t('filterPosts') },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="inline-flex flex-wrap gap-1 rounded-full border border-border/60 bg-background/70 p-1"
          role="tablist"
          aria-label={t('filterAria')}
        >
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={active ? 'default' : 'ghost'}
                className="min-h-9 rounded-full px-3.5"
                role="tab"
                id={`${filterPanelId}-${item.id}`}
                aria-controls={filterPanelId}
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                onKeyDown={(event) => {
                  const index = filters.findIndex((entry) => entry.id === item.id);
                  const nextIndex = {
                    ArrowRight: (index + 1) % filters.length,
                    ArrowLeft: (index + filters.length - 1) % filters.length,
                    Home: 0,
                    End: filters.length - 1,
                  }[event.key];
                  if (nextIndex === undefined) return;
                  event.preventDefault();
                  setFilter(filters[nextIndex].id);
                  event.currentTarget.parentElement
                    .querySelectorAll('[role="tab"]')
                    [nextIndex]?.focus();
                }}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </Button>
            );
          })}
        </div>

        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:w-auto">
          {categories.length > 0 ? (
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger
                className="min-h-10 w-full sm:w-[180px]"
                aria-label={t('filterCategory')}
              >
                <SelectValue placeholder={t('filterCategory')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filterCategoryAll')}</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {tags.length > 0 ? (
            <Select value={tagId} onValueChange={setTagId}>
              <SelectTrigger className="min-h-10 w-full sm:w-[180px]" aria-label={t('filterTag')}>
                <SelectValue placeholder={t('filterTag')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filterTagAll')}</SelectItem>
                {tags.map((tag) => (
                  <SelectItem key={tag.id} value={String(tag.id)}>
                    {tag.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault();
                  setQuery('');
                }
              }}
              placeholder={t('searchPlaceholder')}
              className="min-h-10 pl-9"
              aria-label={t('searchPlaceholder')}
            />
          </div>
        </div>
      </div>

      <div
        role="tabpanel"
        id={filterPanelId}
        aria-labelledby={`${filterPanelId}-${filter}`}
        className="space-y-8"
      >
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            {t('resultsCount', { count: filtered.length })}
          </p>
          {hasActiveFilters && filtered.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              {t('clearFilters')}
            </Button>
          )}
        </div>

        {filtered.length === 0 ? (
          <section className="rounded-3xl border border-dashed bg-muted/20 px-6 py-14 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-bold tracking-tight">
              {t(hasActiveFilters ? 'noResultsTitle' : 'emptyTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              {t(hasActiveFilters ? 'noResultsBody' : 'emptyBody')}
            </p>
            {hasActiveFilters ? (
              <Button type="button" variant="outline" className="mt-5" onClick={clearFilters}>
                {t('clearFilters')}
              </Button>
            ) : (
              <Button asChild variant="outline" className="mt-5">
                <Link href="/ogren">{t('ctaLearn')}</Link>
              </Button>
            )}
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 sm:gap-8">
            {featured ? <PostCard post={featured} locale={locale} t={t} featured /> : null}
            {rest.map((post) => (
              <PostCard key={post.slug} post={post} locale={locale} t={t} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
