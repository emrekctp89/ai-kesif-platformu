'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { useLocale, useTranslations } from 'next-intl';
import { Mail } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { retryApprovalMail, setApprovalMailBotPaused } from '@/app/actions/approvalMail';

function statusKey(event) {
  if (event.decision === 'control' && event.status === 'resumed') return 'mailBotResumed';
  if (event.status === 'sent') return 'mailBotSent';
  if (event.status === 'failed') return 'mailBotFailed';
  if (event.status === 'paused') return 'mailBotPausedStatus';
  return 'mailBotSkipped';
}

function reasonKey(reason) {
  if (reason === 'invalid_email') return 'mailBotReasonInvalid';
  if (reason === 'internal_sender') return 'mailBotReasonInternal';
  if (reason === 'paused' || reason === 'manager_paused') return 'mailBotReasonPaused';
  if (reason === 'manager_resumed') return 'mailBotResumed';
  if (reason === 'missing_config') return 'mailBotReasonConfig';
  if (reason === 'resend_sandbox') return 'mailBotReasonSandbox';
  if (reason === 'resend_from_unverified' || reason === 'resend_from_missing') {
    return 'mailBotReasonFrom';
  }
  if (reason) return null;
  return null;
}

export function ApprovalMailBotCard({ bot }) {
  const t = useTranslations('AdminClient');
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const history = Array.isArray(bot?.history) ? bot.history : [];
  const paused = Boolean(bot?.paused);

  const formatWhen = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'tr-TR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  const run = (action, formData) => {
    startTransition(async () => {
      const result = await action(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (result?.success) toast.success(result.success);
      router.refresh();
    });
  };

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" aria-hidden="true" />
            {t('mailBotTitle')}
          </CardTitle>
          <CardDescription className="mt-1 max-w-2xl">{t('mailBotRole')}</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={paused ? 'secondary' : 'default'}>
            {paused ? t('mailBotPaused') : t('mailBotOnDuty')}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant={paused ? 'default' : 'outline'}
            disabled={isPending}
            onClick={() => {
              const formData = new FormData();
              formData.set('paused', paused ? 'false' : 'true');
              run(setApprovalMailBotPaused, formData);
            }}
          >
            {paused ? t('mailBotResume') : t('mailBotPause')}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('mailBotEmpty')}</p>
        ) : (
          <ul className="space-y-3">
            {history.map((event) => {
              const reason = reasonKey(event.reason);
              const canRetry =
                event.status !== 'sent' &&
                (event.decision === 'approved' || event.decision === 'rejected');
              return (
                <li
                  key={event.id}
                  className="flex flex-col gap-2 rounded-xl border border-border/60 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{t(statusKey(event))}</Badge>
                      <span className="truncate text-sm font-medium">
                        {event.toolName || t('mailBotControl')}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {event.decision === 'approved'
                        ? t('mailBotApproved')
                        : event.decision === 'rejected'
                          ? t('mailBotRejected')
                          : t('mailBotControl')}
                      {event.to ? ` · ${event.to}` : ''}
                      {event.at ? ` · ${formatWhen(event.at)}` : ''}
                    </p>
                    {reason ? (
                      <p className="mt-1 text-xs text-muted-foreground">{t(reason)}</p>
                    ) : event.reason ? (
                      <p className="mt-1 text-xs text-muted-foreground">{event.reason}</p>
                    ) : null}
                  </div>
                  {canRetry ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => {
                        const formData = new FormData();
                        formData.set('eventId', event.id);
                        run(retryApprovalMail, formData);
                      }}
                    >
                      {t('mailBotRetry')}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
