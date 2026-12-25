'use client';

import { useLocale } from 'next-intl';
import { getCategoryLabel } from '@/lib/categoryLocalization';

import { useState } from 'react';
import Image from 'next/image';
import { useFormStatus } from 'react-dom';
import { useTranslations } from 'next-intl';
import { CheckCircle2, ImagePlus, LoaderCircle, Send, ShieldCheck } from 'lucide-react';

import { submitTool } from '@/app/actions';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Checkbox } from './ui/checkbox';

const PRICING_MODELS = [
  { value: 'Ücretsiz', key: 'pricingFree' },
  { value: 'Freemium', key: 'pricingFreemium' },
  { value: 'Abonelik', key: 'pricingSubscription' },
  { value: 'Tek Seferlik Ödeme', key: 'pricingOneTime' },
];
const PLATFORM_OPTIONS = [
  { value: 'Web', label: 'Web' },
  { value: 'iOS', label: 'iOS' },
  { value: 'Android', label: 'Android' },
  { value: 'Windows', label: 'Windows' },
  { value: 'macOS', label: 'macOS' },
  { value: 'Linux', label: 'Linux' },
  { value: 'Chrome Uzantısı', key: 'chromeExtension' },
];
const OTHER_CATEGORY_SLUG = 'diger';

function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations('Submit');

  return (
    <Button type="submit" size="lg" className="min-h-12 w-full" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle aria-hidden="true" className="mr-2 h-5 w-5 animate-spin" />
          {t('submitting')}
        </>
      ) : (
        <>
          <Send aria-hidden="true" className="mr-2 h-5 w-5" />
          {t('submit')}
        </>
      )}
    </Button>
  );
}

export default function SubmitForm({ categories, user }) {
  const t = useTranslations('Submit');
  const locale = useLocale();
  const [descriptionLength, setDescriptionLength] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const [categoryId, setCategoryId] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState(new Set());
  const [screenshotPreview, setScreenshotPreview] = useState('');
  const [noteLength, setNoteLength] = useState(0);

  const selectedCategory = categories.find((category) => category.id === categoryId);
  const isOtherCategory = selectedCategory?.slug === OTHER_CATEGORY_SLUG;

  const onScreenshotChange = (event) => {
    const file = event.target.files?.[0];
    setScreenshotPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : '';
    });
  };

  return (
    <form action={submitTool} className="space-y-6 rounded-xl border bg-card p-5 shadow-sm sm:p-7">
      <input type="hidden" name="started_at" value={startedAt} />
      <input type="hidden" name="locale" value={locale} />
      <div
        className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
        aria-hidden="true"
      >
        <Label htmlFor="company_website">{t('companyWebsite')}</Label>
        <Input
          id="company_website"
          name="company_website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">{t('nameLabel')}</Label>
          <Input
            id="name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            placeholder={t('namePlaceholder')}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="link">{t('linkLabel')}</Label>
          <Input
            id="link"
            name="link"
            type="url"
            required
            maxLength={500}
            inputMode="url"
            autoComplete="url"
            placeholder={t('linkPlaceholder')}
            aria-describedby="link-help"
          />
          <p id="link-help" className="text-xs text-muted-foreground">
            {t('linkHelp')}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="description">{t('descriptionLabel')}</Label>
          <span className="text-xs text-muted-foreground">
            {t('descriptionCount', { count: descriptionLength })}
          </span>
        </div>
        <Textarea
          id="description"
          name="description"
          required
          minLength={20}
          maxLength={600}
          onChange={(event) => setDescriptionLength(event.target.value.length)}
          placeholder={t('descriptionPlaceholder')}
          className="min-h-[130px] resize-y"
          aria-describedby="description-help"
        />
        <p id="description-help" className="text-xs text-muted-foreground">
          {t('descriptionHelp')}
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="category_id">{t('categoryLabel')}</Label>
        <select
          name="category_id"
          id="category_id"
          required
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          className="block min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="" disabled>
            {t('categoryPlaceholder')}
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {getCategoryLabel(category, locale)}
            </option>
          ))}
        </select>
        {isOtherCategory && (
          <div className="space-y-1 pt-1">
            <Label htmlFor="category_note">{t('categoryNoteLabel')}</Label>
            <Input
              id="category_note"
              name="category_note"
              required
              minLength={3}
              maxLength={200}
              placeholder={t('categoryNotePlaceholder')}
            />
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border border-dashed p-4">
        <p className="text-sm font-semibold">{t('extraDetailsTitle')}</p>
        <p className="text-xs text-muted-foreground">{t('extraDetailsSubtitle')}</p>

        <div className="space-y-2">
          <Label htmlFor="pricing_model">{t('pricingLabel')}</Label>
          <select
            name="pricing_model"
            id="pricing_model"
            defaultValue=""
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">{t('pricingPlaceholder')}</option>
            {PRICING_MODELS.map((model) => (
              <option key={model.value} value={model.value}>
                {t(model.key)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label>{t('platformsLabel')}</Label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PLATFORM_OPTIONS.map((platform) => (
              <div key={platform.value} className="flex items-center space-x-2">
                <Checkbox
                  id={`platform-${platform.value}`}
                  name="platforms"
                  value={platform.value}
                  checked={selectedPlatforms.has(platform.value)}
                  onCheckedChange={(checked) =>
                    setSelectedPlatforms((current) => {
                      const next = new Set(current);
                      if (checked) next.add(platform.value);
                      else next.delete(platform.value);
                      return next;
                    })
                  }
                />
                <Label htmlFor={`platform-${platform.value}`} className="text-sm font-normal">
                  {platform.key ? t(platform.key) : platform.label}
                </Label>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="screenshot">{t('screenshotLabel')}</Label>
          <Input
            id="screenshot"
            name="screenshot"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={onScreenshotChange}
            aria-describedby="screenshot-help"
          />
          <p id="screenshot-help" className="text-xs text-muted-foreground">
            {t('screenshotHelp')}
          </p>
          {screenshotPreview ? (
            <Image
              src={screenshotPreview}
              alt={t('screenshotPreviewAlt')}
              width={960}
              height={540}
              unoptimized
              className="mt-2 max-h-48 w-full rounded-lg border bg-muted object-contain"
            />
          ) : (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <ImagePlus aria-hidden="true" className="h-4 w-4" />
              {t('screenshotEmpty')}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="demo_url">{t('demoLabel')}</Label>
          <Input
            id="demo_url"
            name="demo_url"
            type="url"
            maxLength={500}
            inputMode="url"
            placeholder={t('demoPlaceholder')}
            aria-describedby="demo-help"
          />
          <p id="demo-help" className="text-xs text-muted-foreground">
            {t('demoHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="suggestion_note">{t('noteLabel')}</Label>
            <span className="text-xs text-muted-foreground">{noteLength}/280</span>
          </div>
          <Textarea
            id="suggestion_note"
            name="suggestion_note"
            maxLength={280}
            onChange={(event) => setNoteLength(event.target.value.length)}
            placeholder={t('notePlaceholder')}
            className="min-h-[90px] resize-y"
            aria-describedby="note-help"
          />
          <p id="note-help" className="text-xs text-muted-foreground">
            {t('noteHelp')}
          </p>
        </div>
      </div>

      {!user && (
        <div className="space-y-2 rounded-lg border bg-secondary/50 p-4">
          <Label htmlFor="suggester_email">{t('emailLabel')}</Label>
          <Input
            type="email"
            name="suggester_email"
            id="suggester_email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder={t('emailPlaceholder')}
            aria-describedby="email-help"
          />
          <p
            id="email-help"
            className="flex items-start gap-2 pt-1 text-xs leading-5 text-muted-foreground"
          >
            <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            {t('emailHelp')}
          </p>
        </div>
      )}

      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-600" />
          {t('beforeSubmitTitle')}
        </p>
        <ul className="mt-2 space-y-1 text-xs leading-5 text-muted-foreground">
          <li>• {t('checklistWorking')}</li>
          <li>• {t('checklistUnique')}</li>
          <li>• {t('checklistReview')}</li>
        </ul>
      </div>

      <SubmitButton />
      <p className="text-center text-xs text-muted-foreground">{t('footerNote')}</p>
    </form>
  );
}
