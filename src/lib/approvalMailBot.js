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
    .replaceAll('&', '&')
    .replaceAll('<', '<')
    .replaceAll('>', '>')
    .replaceAll('"', '"');
}

export function buildApprovalMail({ decision, toolName, toolUrl, submitUrl }) {
  const name = escapeHtml(toolName || 'AI aracı');
  const approved = decision === 'approved';
  const actionUrl = approved ? toolUrl : submitUrl;
  const subject = approved
    ? `Aracınız yayında: ${toolName}`
    : `Araç öneriniz yayınlanmadı: ${toolName}`;
  const title = approved ? 'Öneriniz onaylandı' : 'Öneriniz bu turda yayınlanmadı';
  const tr = approved
    ? `<strong>${name}</strong> katalogda yayında. İncelemek için bağlantıyı açabilirsiniz.`
    : `<strong>${name}</strong> bu turda kataloga alınmadı. Bilgileri güncelleyip yeniden önerebilirsiniz.`;
  const en = approved
    ? `<strong>${name}</strong> is now live in the catalog.`
    : `<strong>${name}</strong> was not published this round. You can update the details and submit it again.`;
  const cta = approved ? 'Aracı aç · Open the tool' : 'Yeniden öner · Submit again';

  const html = `
    <div style="font-family:sans-serif;padding:20px;max-width:560px;margin:0 auto;color:#111">
      <p style="font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#4f46e5;margin:0 0 8px">AI Keşif</p>
      <h1 style="font-size:20px;margin:0 0 12px">${title}</h1>
      <p style="line-height:1.55;color:#333">${tr}</p>
      <p style="line-height:1.55;color:#555">${en}</p>
      <p style="margin:24px 0">
        <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 20px;background:#4f46e5;color:#fff;text-decoration:none;border-radius:10px;font-weight:600">${cta}</a>
      </p>
      <p style="font-size:12px;color:#777">Bu mesajı onay görevlisi bot gönderdi. Yanıtınız editöre iletilir.</p>
    </div>
  `.trim();

  return { subject, html };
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

export function decisionUserNote(event) {
  if (!event) return '';
  if (event.status === 'sent') return 'Önerene sonuç maili gitti.';
  if (event.status === 'paused') return 'Bot durduğu için mail atılmadı.';
  if (event.reason === 'internal_sender') return 'İç kayıt olduğu için mail atılmadı.';
  if (event.reason === 'invalid_email') return 'Formda geçerli e-posta yok, mail atılmadı.';
  if (event.reason === 'missing_config') return 'Mail servisi ayarlı değil, mail atılmadı.';
  if (event.status === 'failed') return 'Sonuç maili gönderilemedi. Panelden yeniden deneyebilirsiniz.';
  return '';
}
