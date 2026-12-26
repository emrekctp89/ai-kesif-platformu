const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INTERNAL_LOCAL = /^(tool-scrape-bot|ai-factory|noreply|no-reply)(\+|$)/i;

export const APPROVAL_MAIL_BOT_KEY = 'approval_mail_bot';
export const APPROVAL_MAIL_HISTORY_LIMIT = 30;

export function classifyRecipient(email) {
  const value = String(email || '')
    .trim()
    .toLowerCase();
  if (!value || value.length > 254 || !EMAIL_PATTERN.test(value)) {
    return { ok: false, reason: 'invalid_email' };
  }
  const local = value.split('@')[0] || '';
  if (INTERNAL_LOCAL.test(local)) {
    return { ok: false, reason: 'internal_sender' };
  }
  return { ok: true, email: value };
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export const APPROVAL_MAIL_REPLY_TO = 'emrekocatepe740@gmail.com';

function letterHtml(blocks) {
  const body = blocks
    .map((block) => {
      if (block && typeof block === 'object' && block.href) {
        return `<p style="margin:0 0 16px"><a href="${escapeHtml(block.href)}">${escapeHtml(block.label)}</a></p>`;
      }
      return `<p style="margin:0 0 16px">${block}</p>`;
    })
    .join('\n');
  return `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;color:#111">\n${body}\n<p style="margin:0">Best regards,<br>Emre Kocatepe<br>Admin, AI Keşif Platformu</p>\n</div>`;
}

export function buildApprovalMail({ decision, toolName, toolUrl, submitUrl }) {
  const approved = decision === 'approved';
  const safeName = String(toolName || '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const subject = approved
    ? `Your tool recommendation has been approved${safeName ? `: ${safeName}` : ''}`
    : `Your tool recommendation was not published${safeName ? `: ${safeName}` : ''}`;

  if (approved) {
    return {
      subject,
      text: [
        'Hello,',
        '',
        'Great news! Your tool recommendation has been reviewed and approved.',
        '',
        'The tool you submitted has now been published on the AI Keşif Platform and is available in our Tools section for users to discover and explore.',
        '',
        `Your Tool in Ai Keşif: ${toolUrl}`,
        '',
        'Thank you for contributing to our platform and helping us grow our AI tool ecosystem. We truly appreciate your contribution!',
        '',
        'Best regards,',
        'Emre Kocatepe',
        'Admin, AI Keşif Platformu',
      ].join('\n'),
      html: letterHtml([
        'Hello,',
        'Great news! Your tool recommendation has been reviewed and approved.',
        'The tool you submitted has now been published on the AI Keşif Platform and is available in our Tools section for users to discover and explore.',
        { href: toolUrl, label: 'Your Tool in Ai Keşif' },
        'Thank you for contributing to our platform and helping us grow our AI tool ecosystem. We truly appreciate your contribution!',
      ]),
    };
  }

  return {
    subject,
    text: [
      'Hello,',
      '',
      'Thank you for submitting your tool recommendation to the AI Keşif Platform.',
      '',
      'After review, we are not able to publish it in the Tools section at this time. You can update the details and submit it again.',
      '',
      `Submit again: ${submitUrl}`,
      '',
      'Best regards,',
      'Emre Kocatepe',
      'Admin, AI Keşif Platformu',
    ].join('\n'),
    html: letterHtml([
      'Hello,',
      'Thank you for submitting your tool recommendation to the AI Keşif Platform.',
      'After review, we are not able to publish it in the Tools section at this time. You can update the details and submit it again.',
      { href: submitUrl, label: 'Submit again' },
    ]),
  };
}

function normalizeEvent(event) {
  if (!event || typeof event !== 'object') return null;
  const decision = ['approved', 'rejected', 'control'].includes(event.decision)
    ? event.decision
    : 'control';
  const status = ['sent', 'failed', 'skipped', 'paused', 'resumed'].includes(event.status)
    ? event.status
    : 'failed';
  return {
    id: String(event.id || ''),
    at: typeof event.at === 'string' ? event.at : null,
    decision,
    toolId: String(event.toolId || ''),
    toolName: String(event.toolName || '').slice(0, 160),
    toolUrl: String(event.toolUrl || ''),
    to: String(event.to || '').slice(0, 254),
    status,
    reason: event.reason ? String(event.reason).slice(0, 180) : null,
  };
}

export function parseApprovalMailBotState(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const history = Array.isArray(raw.history) ? raw.history : [];
  return {
    paused: Boolean(raw.paused),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    history: history
      .slice(0, APPROVAL_MAIL_HISTORY_LIMIT)
      .map(normalizeEvent)
      .filter((event) => event?.id),
  };
}

export function nextApprovalMailBotState(current, event) {
  const state = parseApprovalMailBotState(current);
  const normalized = normalizeEvent(event);
  return {
    paused: state.paused,
    updatedAt: normalized?.at || new Date().toISOString(),
    history: [normalized, ...state.history]
      .filter((item) => item?.id)
      .slice(0, APPROVAL_MAIL_HISTORY_LIMIT),
  };
}

const CONSUMER_FROM_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'icloud.com',
]);

export function resolveResendFrom(configured) {
  const raw = String(configured || '').trim();
  const wrapped = raw.match(/<([^>]+)>/);
  const email = (wrapped ? wrapped[1] : raw).trim().toLowerCase();
  if (!email.includes('@') || email.startsWith('@') || email.endsWith('@')) {
    return { ok: false, reason: 'resend_from_missing' };
  }
  const domain = email.split('@')[1];
  if (CONSUMER_FROM_DOMAINS.has(domain)) {
    return { ok: false, reason: 'resend_from_unverified' };
  }
  if (domain === 'resend.dev') {
    return { ok: false, reason: 'resend_sandbox' };
  }
  return { ok: true, from: `Emre Kocatepe <${email}>` };
}

export function decisionUserNote(event) {
  if (!event) return '';
  if (event.status === 'sent') return 'Önerene sonuç maili gitti.';
  if (event.status === 'paused') return 'Bot durduğu için mail atılmadı.';
  if (event.reason === 'internal_sender') return 'İç kayıt olduğu için mail atılmadı.';
  if (event.reason === 'invalid_email') return 'Formda geçerli e-posta yok, mail atılmadı.';
  if (event.reason === 'missing_config') return 'Mail servisi ayarlı değil, mail atılmadı.';
  if (event.reason === 'resend_sandbox') {
    return 'Resend test adresi önerene mail atamaz. Doğrulanmış alan adı gerekli.';
  }
  if (event.reason === 'resend_from_unverified' || event.reason === 'resend_from_missing') {
    return 'Resend gönderen adresi uygun değil. Gmail ile gönderilemez.';
  }
  if (event.status === 'failed')
    return 'Sonuç maili gönderilemedi. Panelden yeniden deneyebilirsiniz.';
  return '';
}
