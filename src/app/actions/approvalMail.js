'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/utils/supabase/actions';
import {
  retryApprovalMailEvent,
  setApprovalMailBotPaused as savePaused,
} from '@/lib/approvalMailBotRun';

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.email !== process.env.ADMIN_EMAIL) return null;
  return user;
}

export async function setApprovalMailBotPaused(formData) {
  const user = await requireAdmin();
  if (!user) return { error: 'Yetkiniz yok.' };
  const paused = String(formData.get('paused') || '') === 'true';
  await savePaused(paused);
  revalidatePath('/admin');
  return { success: paused ? 'Onay mail botu durduruldu.' : 'Onay mail botu göreve alındı.' };
}

export async function retryApprovalMail(formData) {
  const user = await requireAdmin();
  if (!user) return { error: 'Yetkiniz yok.' };
  const eventId = String(formData.get('eventId') || '').trim();
  if (!eventId) return { error: 'Mail kaydı bulunamadı.' };
  const result = await retryApprovalMailEvent(eventId);
  revalidatePath('/admin');
  return result;
}
