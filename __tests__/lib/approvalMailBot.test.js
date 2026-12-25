import {
  buildApprovalMail,
  classifyRecipient,
  decisionUserNote,
  nextApprovalMailBotState,
  parseApprovalMailBotState,
} from '../../src/lib/approvalMailBot';

describe('approval mail bot', () => {
  test('sends only to real suggester addresses', () => {
    expect(classifyRecipient('editor@example.com')).toEqual({
      ok: true,
      email: 'editor@example.com',
    });
    expect(classifyRecipient('tool-scrape-bot@aikesif.com').reason).toBe('internal_sender');
    expect(classifyRecipient('ai-factory@gorsel.com').reason).toBe('internal_sender');
    expect(classifyRecipient('not-an-email').reason).toBe('invalid_email');
  });

  test('writes a bilingual decision mail', () => {
    const approved = buildApprovalMail({
      decision: 'approved',
      toolName: 'SeaArt <AI>',
      toolUrl: 'https://example.com/tool/seaart',
      submitUrl: 'https://example.com/submit',
    });
    expect(approved.subject).toContain('SeaArt <AI>');
    expect(approved.html).toContain('SeaArt <AI>');
    expect(approved.html).toContain('https://example.com/tool/seaart');
    expect(approved.html).toContain('is now live');

    const rejected = buildApprovalMail({
      decision: 'rejected',
      toolName: 'Demo',
      toolUrl: 'https://example.com/tool/demo',
      submitUrl: 'https://example.com/submit',
    });
    expect(rejected.html).toContain('https://example.com/submit');
    expect(rejected.html).not.toContain('is now live');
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
