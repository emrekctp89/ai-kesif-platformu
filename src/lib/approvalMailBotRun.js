import logger from '@/utils/logger';
import { createAdminClient } from '@/utils/supabase/admin';
import { getSiteOrigin } from '@/utils/siteUrl';
import {
  APPROVAL_MAIL_BOT_KEY,
  APPROVAL_MAIL_REPLY_TO,
  buildApprovalMail,
  classifyRecipient,
  nextApprovalMailBotState,
  parseApprovalMailBotState,
} from '@/lib/approvalMailBot';

function eventId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function mailFromAddress() {
  const configured =
    process.env.ADMIN_NOTIF_EMAIL_FROM ||
    process.env.RESEND_FROM_EMAIL ||
    process.env.EMAIL_FROM ||
    'onboarding@resend.dev';
  const match = String(configured).match(/<([^>]+)>/);
  const email = (match ? match[1] : String(configured)).trim();
  const mailbox = email.includes('@') ? email : 'onboarding@resend.dev';
  return `Emre Kocatepe <${mailbox}>`;
}

async function readState(admin) {
  const { data, error } = await admin
    .from('app_settings')
    .select('value')
    .eq('key', APPROVAL_MAIL_BOT_KEY)
    .maybeSingle();
  if (error) {
    logger.warn('[approval-mail-bot] read failed:', error.message || error);
    return parseApprovalMailBotState(null);
  }
  return parseApprovalMailBotState(data?.value);
}

async function writeState(admin, state) {
  const savedAt = new Date().toISOString();
  const { error } = await admin.from('app_settings').upsert(
    {
      key: APPROVAL_MAIL_BOT_KEY,
      value: state,
      updated_at: savedAt,
      updated_by: null,
    },
    { onConflict: 'key' }
  );
  if (error) logger.warn('[approval-mail-bot] save failed:', error.message || error);
}

async function sendMail({ to, subject, html, text }) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return { sent: false, reason: 'missing_config' };
  try {
    const { Resend } = await import('resend');
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: mailFromAddress(),
      to: [to],
      subject,
      html,
      text,
      replyTo: APPROVAL_MAIL_REPLY_TO,
    });
    if (error) return { sent: false, reason: error.message || 'send_failed' };
    return { sent: true };
  } catch (error) {
    logger.error('[approval-mail-bot] send failed', error);
    return { sent: false, reason: error?.message || 'send_failed' };
  }
}

async function alertFailure(admin, event) {
  const { error } = await admin.from('admin_alerts').insert({
    alert_type: 'approval_mail_failed',
    description: `${event.toolName || 'Araç'} için sonuç maili gitmedi (${event.to || 'adres yok'}).`,
    status: 'Açık',
    link: '/admin?tab=approval_queue',
    metadata: {
      event_id: event.id,
      tool_id: event.toolId,
      decision: event.decision,
      reason: event.reason,
    },
  });
  if (error) logger.warn('[approval-mail-bot] alert failed:', error.message || error);
}

function urlsFor(tool) {
  const origin = getSiteOrigin();
  const slug = String(tool?.slug || '').trim();
  return {
    toolUrl: slug ? `${origin}/tool/${slug}` : origin,
    submitUrl: `${origin}/submit`,
  };
}

export async function getApprovalMailBotState() {
  try {
    return await readState(createAdminClient());
  } catch (error) {
    logger.warn('[approval-mail-bot] state unavailable:', error?.message || error);
    return parseApprovalMailBotState(null);
  }
}

export async function notifySuggesterOfDecision({ decision, tool }) {
  const admin = createAdminClient();
  const state = await readState(admin);
  const recipient = classifyRecipient(tool?.suggester_email);
  const { toolUrl, submitUrl } = urlsFor(tool);
  const base = {
    id: eventId(),
    at: new Date().toISOString(),
    decision,
    toolId: String(tool?.id || ''),
    toolName: String(tool?.name || '').slice(0, 160),
    toolUrl,
    to: recipient.email || String(tool?.suggester_email || '').slice(0, 254),
  };

  let event;
  if (state.paused) {
    event = { ...base, status: 'paused', reason: 'paused' };
  } else if (!recipient.ok) {
    event = { ...base, status: 'skipped', reason: recipient.reason };
  } else {
    const mail = buildApprovalMail({
      decision,
      toolName: base.toolName,
      toolUrl,
      submitUrl,
    });
    const sent = await sendMail({ to: recipient.email, ...mail });
    event = sent.sent
      ? { ...base, status: 'sent', reason: null }
      : { ...base, status: 'failed', reason: sent.reason || 'send_failed' };
  }

  const next = nextApprovalMailBotState(state, event);
  next.paused = state.paused;
  await writeState(admin, next);
  if (event.status === 'failed') await alertFailure(admin, event);
  return event;
}

export async function setApprovalMailBotPaused(paused) {
  const admin = createAdminClient();
  const state = await readState(admin);
  const event = {
    id: eventId(),
    at: new Date().toISOString(),
    decision: 'control',
    toolId: '',
    toolName: 'Onay mail botu',
    toolUrl: '',
    to: '',
    status: paused ? 'paused' : 'resumed',
    reason: paused ? 'manager_paused' : 'manager_resumed',
  };
  const next = nextApprovalMailBotState({ ...state, paused }, event);
  next.paused = paused;
  await writeState(admin, next);
  return next;
}

export async function retryApprovalMailEvent(eventIdToRetry) {
  const admin = createAdminClient();
  const state = await readState(admin);
  const source = state.history.find((event) => event.id === eventIdToRetry);
  if (!source) return { error: 'Mail kaydı bulunamadı.' };
  if (source.status === 'sent') return { error: 'Bu mail zaten gönderilmiş.' };
  if (source.decision !== 'approved' && source.decision !== 'rejected') {
    return { error: 'Bu kayıt yeniden gönderilemez.' };
  }
  const recipient = classifyRecipient(source.to);
  if (!recipient.ok) return { error: 'Bu adrese mail gönderilemez.' };

  const mail = buildApprovalMail({
    decision: source.decision,
    toolName: source.toolName,
    toolUrl: source.toolUrl,
    submitUrl: `${getSiteOrigin()}/submit`,
  });
  const sent = await sendMail({ to: recipient.email, ...mail });
  const event = {
    id: eventId(),
    at: new Date().toISOString(),
    decision: source.decision,
    toolId: source.toolId,
    toolName: source.toolName,
    toolUrl: source.toolUrl,
    to: recipient.email,
    status: sent.sent ? 'sent' : 'failed',
    reason: sent.sent ? null : sent.reason || 'send_failed',
  };
  const next = nextApprovalMailBotState(state, event);
  next.paused = state.paused;
  await writeState(admin, next);
  if (event.status === 'failed') await alertFailure(admin, event);
  return event.status === 'sent'
    ? { success: 'Mail yeniden gönderildi.' }
    : { error: 'Mail yine gönderilemedi.' };
}
