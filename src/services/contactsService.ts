import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type ContactRow = Database['public']['Tables']['contacts']['Row'];
type ContactType = Database['public']['Enums']['contact_type'];

export interface ContactInput {
  name: string;
  type: ContactType;
  phone: string;
  email: string;
  company: string;
  address: string;
  tax_number: string;
  notes: string;
  opening_balance: number;
  credit_limit: number;
  is_active: boolean;
  account_id?: string | null;
}

export interface StatementInvoice {
  id: string;
  number: string | null;
  date: string;
  total: number;
  paid_amount: number;
  balance: number;
  kind: 'sale' | 'purchase' | 'return';
}

export interface StatementPayment {
  id: string;
  type: string;
  method: string | null;
  amount: number;
  paid_at: string;
  reference: string | null;
}

export interface ContactStatement {
  contact: Pick<ContactRow, 'id' | 'type' | 'name' | 'phone' | 'company' | 'opening_balance' | 'credit_limit' | 'is_blocked'>;
  opening_balance: number;
  invoices: StatementInvoice[];
  payments: StatementPayment[];
  balance: number;
  over_credit_limit: boolean;
}

export async function listContacts(type: ContactType, search = ''): Promise<ContactRow[]> {
  let query = supabase.from('contacts').select('*').eq('business_id', requireBusinessId());
  if (type === 'customer') query = query.in('type', ['customer', 'both']);
  if (type === 'supplier') query = query.in('type', ['supplier', 'both']);
  if (search.trim()) {
    const term = search.trim();
    query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,company.ilike.%${term}%,email.ilike.%${term}%`);
  }
  query = query.order('name');
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createContact(input: ContactInput): Promise<string> {
  const { data, error } = await supabase
    .from('contacts')
    .insert({
      business_id: requireBusinessId(),
      name: input.name,
      type: input.type,
      phone: input.phone || null,
      email: input.email || null,
      company: input.company || null,
      address: input.address || null,
      tax_number: input.tax_number || null,
      notes: input.notes || null,
      opening_balance: input.opening_balance || 0,
      credit_limit: input.credit_limit || 0,
      is_active: input.is_active,
      account_id: input.account_id || null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  await ensureContactAccount(data.id);
  return data.id;
}

export async function updateContact(id: string, input: ContactInput): Promise<void> {
  const { error } = await supabase
    .from('contacts')
    .update({
      name: input.name,
      type: input.type,
      phone: input.phone || null,
      email: input.email || null,
      company: input.company || null,
      address: input.address || null,
      tax_number: input.tax_number || null,
      notes: input.notes || null,
      opening_balance: input.opening_balance || 0,
      credit_limit: input.credit_limit || 0,
      is_active: input.is_active,
      account_id: input.account_id || null,
    })
    .eq('id', id)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);

  await ensureContactAccount(id);
}

export async function ensureContactAccount(contactId: string): Promise<void> {
  const { error } = await supabase.rpc('ensure_contact_account', { p_contact_id: contactId });
  if (error) throw new Error(error.message);
}

export async function toggleContactActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('contacts').update({ is_active: isActive }).eq('id', id).eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
}

export async function setContactBlocked(id: string, blocked: boolean, reason = ''): Promise<void> {
  const { error } = await supabase
    .from('contacts')
    .update({ is_blocked: blocked, blocked_reason: blocked ? reason || null : null })
    .eq('id', id)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
}

export async function getContactStatement(contactId: string): Promise<ContactStatement> {
  const { data, error } = await supabase.rpc('get_contact_statement', { p_contact_id: contactId });
  if (error) throw new Error(error.message);
  return data as unknown as ContactStatement;
}