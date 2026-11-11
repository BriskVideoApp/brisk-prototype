\set ON_ERROR_STOP on

-- Mirror the extension location observed in the isolated Supabase test project.
-- This file is a disposable-container fixture, never a hosted migration.
create schema extensions;
create extension pgcrypto with schema extensions;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text not null unique,
  email_confirmed_at timestamptz default clock_timestamp(),
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
