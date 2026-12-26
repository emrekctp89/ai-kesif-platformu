import {
  buildApprovalMail,
  classifyRecipient,
  decisionUserNote,
  nextApprovalMailBotState,
  parseApprovalMailBotState,
  resolveResendFrom,
} from '../../src/lib/approvalMailBot';

describe('approval mail bot', () => {
  test('uses a verified Resend domain and refuses Gmail or the sandbox sender', () => {
    expect(resolveResendFrom('AI Keşif <noreply@aikesif.com>')).toEqual({
      ok: true,
      from: 'Emre Kocatepe <noreply@aikesif.com>',
    });
    expect(resolveResendFrom('emrekocatepe740@gmail.com').reason).toBe('resend_from_unverified');
    expect(resolveResendFrom('onboarding@resend.dev').reason).toBe('resend_sandbox');
    expect(resolveResendFrom('').reason).toBe('resend_from_missing');
  });

  test('sends only to real suggester addresses', () => {
    expect(classifyRecipient('editor@example.com')).toEqual({
      ok: true,
      email: 'editor@example.com',
    });
    expect(classifyRecipient('tool-scrape-bot@aikesif.com').reason).toBe('internal_sender');
    expect(classifyRecipient('ai-factory@gorsel.com').reason).toBe('internal_sender');
    expect(classifyRecipient('not-an-email').reason).toBe('invalid_email');
  });

  test('writes the approval letter Emre sends by hand', () => {
    const approved = buildApprovalMail({
      decision: 'approved',
      toolName: 'SeaArt <AI>',
      toolUrl: 'https://example.com/tool/seaart?a=1&b=2',
      submitUrl: 'https://example.com/submit',
    });
    expect(approved.subject).toBe('Your tool recommendation has been approved: SeaArt <AI>');
    expect(approved.text).toContain(
      'Great news! Your tool recommendation has been reviewed and approved.'
    );
    expect(approved.text).toContain(
      'Your Tool in Ai Keşif: https://example.com/tool/seaart?a=1&b=2'
    );
    expect(approved.text).toContain('Best regards,\nEmre Kocatepe\nAdmin, AI Keşif Platformu');
    expect(approved.html).toContain(
      '<a href="https://example.com/tool/seaart?a=1&' + 'amp;b=2">Your Tool in Ai Keşif</a>'
    );
    expect(approved.html).not.toContain('görevlisi bot');

    const rejected = buildApprovalMail({
      decision: 'rejected',
      toolName: 'Demo',
      toolUrl: 'https://example.com/tool/demo',
      submitUrl: 'https://example.com/submit',
    });
    expect(rejected.html).toContain('https://example.com/submit');
    expect(rejected.html).not.toContain('reviewed and approved');
    expect(rejected.text).toContain('Emre Kocatepe');
  });

  test('keeps the latest decisions and the manager pause flag', () => {
    const next = nextApprovalMailBotState(
      { paused: true, history: [] },
      {
        id: 'evt-1',
        at: '2026-12-25T12:00:00.000Z',
        decision: 'approved',
        toolName: 'SeaArt',
        to: 'editor@example.com',
        status: 'paused',
        reason: 'paused',
      }
    );
    expect(next.history).toHaveLength(1);
    expect(parseApprovalMailBotState(next).history[0].status).toBe('paused');
    expect(decisionUserNote(next.history[0])).toMatch(/durduğu için/);
  });
});
