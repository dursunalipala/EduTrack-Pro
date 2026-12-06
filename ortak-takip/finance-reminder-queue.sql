-- Draft deployment SQL; no scheduler or provider is enabled.
begin;
create schema if not exists finance_reminders;
revoke all on schema finance_reminders from public, anon, authenticated;
create table if not exists finance_reminders.settings (
 organization_id uuid primary key,
 enabled boolean not null default false,
 before_due boolean not null default true,
 after_due boolean not null default true,
 send_at time not null default '10:00',
 channels text[] not null default '{}',
 check (channels <@ array['email','sms','whatsapp']::text[])
);
create table if not exists finance_reminders.opt_out (
 organization_id uuid not null,
 student_id uuid not null,
 primary key (organization_id,student_id)
);
create table if not exists finance_reminders.queue (
 id bigint generated always as identity primary key,
 organization_id uuid not null,
 contract_id uuid not null,
 installment_id uuid not null,
 due_date date not null,
 kind text not null check(kind in ('before','after')),
 channel text not null check(channel in ('email','sms','whatsapp')),
 status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled','uncertain')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 provider_message_id text,
 unique(organization_id,contract_id,installment_id,due_date,kind,channel)
);
create index if not exists reminder_queue_pending_idx on finance_reminders.queue(created_at) where status='pending';
alter table finance_reminders.settings enable row level security;
alter table finance_reminders.opt_out enable row level security;
alter table finance_reminders.queue enable row level security;
revoke all on all tables in schema finance_reminders from public, anon, authenticated;
revoke all on all sequences in schema finance_reminders from public, anon, authenticated;
-- No browser grants. A future authorized server worker must revalidate debt,
-- recipient and settings before dispatch. Uncertain delivery must not auto-retry.
commit;
