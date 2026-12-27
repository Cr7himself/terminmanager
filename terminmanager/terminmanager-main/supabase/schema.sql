-- TERMINMANAGER
-- Datenbank-Grundstruktur für Supabase

create extension if not exists pgcrypto;

-- =========================================
-- BENUTZERPROFILE
-- =========================================

create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    timezone text not null default 'Europe/Berlin',
    theme text not null default 'dark',
    notifications_enabled boolean not null default true
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
on public.profiles
for select
using (auth.uid() = id);

create policy "Users can update own profile"
on public.profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Users can create own profile"
on public.profiles
for insert
with check (auth.uid() = id);


-- =========================================
-- TERMINE
-- =========================================

create table if not exists public.appointments (
    id uuid primary key default gen_random_uuid(),

    user_id uuid not null references auth.users(id) on delete cascade,

    title text not null,
    location text,
    address text,
    description text,

    category text,

    starts_at timestamptz not null,

    completed boolean not null default false,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists appointments_user_id_idx
on public.appointments(user_id);

create index if not exists appointments_starts_at_idx
on public.appointments(starts_at);

alter table public.appointments enable row level security;

create policy "Users can view own appointments"
on public.appointments
for select
using (auth.uid() = user_id);

create policy "Users can create own appointments"
on public.appointments
for insert
with check (auth.uid() = user_id);

create policy "Users can update own appointments"
on public.appointments
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own appointments"
on public.appointments
for delete
using (auth.uid() = user_id);


-- =========================================
-- ERINNERUNGEN
-- =========================================

create table if not exists public.reminders (
    id uuid primary key default gen_random_uuid(),

    user_id uuid not null references auth.users(id) on delete cascade,

    appointment_id uuid not null
        references public.appointments(id) on delete cascade,

    reminder_type text not null,

    scheduled_at timestamptz not null,

    sent_at timestamptz,

    created_at timestamptz not null default now(),

    constraint valid_reminder_type
    check (
        reminder_type in (
            'one_week',
            'one_day',
            'same_day',
            'custom'
        )
    ),

    constraint unique_appointment_reminder
    unique (appointment_id, reminder_type, scheduled_at)
);

create index if not exists reminders_scheduled_idx
on public.reminders(scheduled_at)
where sent_at is null;

alter table public.reminders enable row level security;

create policy "Users can view own reminders"
on public.reminders
for select
using (auth.uid() = user_id);

create policy "Users can create own reminders"
on public.reminders
for insert
with check (auth.uid() = user_id);

create policy "Users can update own reminders"
on public.reminders
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own reminders"
on public.reminders
for delete
using (auth.uid() = user_id);


-- =========================================
-- PUSH-ABONNEMENTS
-- =========================================

create table if not exists public.push_subscriptions (
    id uuid primary key default gen_random_uuid(),

    user_id uuid not null references auth.users(id) on delete cascade,

    endpoint text not null,
    p256dh text not null,
    auth_key text not null,

    device_name text,
    created_at timestamptz not null default now(),

    constraint unique_push_endpoint unique(endpoint)
);

alter table public.push_subscriptions enable row level security;

create policy "Users can view own devices"
on public.push_subscriptions
for select
using (auth.uid() = user_id);

create policy "Users can delete own devices"
on public.push_subscriptions
for delete
using (auth.uid() = user_id);


-- =========================================
-- AUTOMATISCHE AKTUALISIERUNG
-- =========================================

create or replace function public.update_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists appointments_updated_at
on public.appointments;

create trigger appointments_updated_at
before update on public.appointments
for each row
execute function public.update_updated_at();
