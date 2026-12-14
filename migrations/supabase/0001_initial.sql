# KeySystem reference schema for Supabase (PostgreSQL 14+).
#
# Apply once to a *fresh* Supabase database. The schema uses PostgreSQL enum
# types, partial unique indexes, and gen_random_uuid(), all of which are
# available in Supabase's stock Postgres. Do not run this against a database
# that already contains application data.
#
# Supabase SQL editor: paste and run, or apply with:
#   psql "$DATABASE_URL" -f migrations/supabase/0001_initial.sql

--
-- PostgreSQL database dump
--

-- Dumped from database version 16.2
-- Dumped by pg_dump version 16.2

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: device_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.device_status AS ENUM (
    'active',
    'revoked'
);


--
-- Name: key_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.key_status AS ENUM (
    'pending',
    'active',
    'expired',
    'revoked'
);


--
-- Name: platform; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.platform AS ENUM (
    'android',
    'ios'
);


--
-- Name: verification_result; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.verification_result AS ENUM (
    'valid',
    'invalid'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_id uuid NOT NULL,
    token_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone
);


--
-- Name: admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    username character varying(80) NOT NULL,
    password_hash character varying(255) NOT NULL,
    display_name character varying(120),
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_login_at timestamp with time zone
);


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: api_clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_id character varying(64) NOT NULL,
    secret_hash character varying(255) NOT NULL,
    app_id uuid,
    scopes text[] DEFAULT ARRAY[]::text[] NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone
);


--
-- Name: apps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.apps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(120) NOT NULL,
    slug character varying(80) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_type character varying(80) NOT NULL,
    actor_type character varying(32) NOT NULL,
    actor_id character varying(128),
    device_id uuid,
    key_id uuid,
    app_id uuid,
    ip character varying(64),
    user_agent character varying(512),
    request_id character varying(64),
    metadata jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: device_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    credential_id uuid NOT NULL,
    challenge_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: device_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_credentials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    public_key jsonb NOT NULL,
    algorithm character varying(40) DEFAULT 'ES256'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone
);


--
-- Name: device_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    credential_id uuid NOT NULL,
    token_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.devices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    app_id uuid NOT NULL,
    hwid_hash character varying(64) NOT NULL,
    platform public.platform NOT NULL,
    status public.device_status DEFAULT 'active'::public.device_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone,
    revoked_at timestamp with time zone
);


--
-- Name: key_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.key_verifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key_id uuid NOT NULL,
    device_id uuid NOT NULL,
    result public.verification_result NOT NULL,
    reason character varying(80),
    ip character varying(64),
    user_agent character varying(512),
    request_id character varying(64),
    verified_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.keys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    key_hash character varying(64) NOT NULL,
    key_prefix character varying(16) NOT NULL,
    key_format character varying(32) NOT NULL,
    status public.key_status DEFAULT 'pending'::public.key_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    activated_at timestamp with time zone,
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone,
    revoked_reason character varying(120),
    last_verified_at timestamp with time zone,
    verify_count integer DEFAULT 0 NOT NULL,
    replaced_by_key_id uuid,
    CONSTRAINT ck_keys_verify_count_nonnegative CHECK ((verify_count >= 0))
);


--
-- Name: rate_limit_buckets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rate_limit_buckets (
    scope character varying(40) NOT NULL,
    bucket_key character varying(128) NOT NULL,
    window_start timestamp with time zone NOT NULL,
    request_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT ck_rate_limit_count_nonnegative CHECK ((request_count >= 0))
);


--
-- Name: request_nonces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.request_nonces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    nonce character varying(128) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: admin_tokens admin_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_tokens
    ADD CONSTRAINT admin_tokens_pkey PRIMARY KEY (id);


--
-- Name: admin_tokens admin_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_tokens
    ADD CONSTRAINT admin_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: admins admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_pkey PRIMARY KEY (id);


--
-- Name: admins admins_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_username_key UNIQUE (username);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: api_clients api_clients_client_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_clients
    ADD CONSTRAINT api_clients_client_id_key UNIQUE (client_id);


--
-- Name: api_clients api_clients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_clients
    ADD CONSTRAINT api_clients_pkey PRIMARY KEY (id);


--
-- Name: apps apps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.apps
    ADD CONSTRAINT apps_pkey PRIMARY KEY (id);


--
-- Name: apps apps_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.apps
    ADD CONSTRAINT apps_slug_key UNIQUE (slug);


--
-- Name: audit_events audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);


--
-- Name: device_challenges device_challenges_challenge_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_challenges
    ADD CONSTRAINT device_challenges_challenge_hash_key UNIQUE (challenge_hash);


--
-- Name: device_challenges device_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_challenges
    ADD CONSTRAINT device_challenges_pkey PRIMARY KEY (id);


--
-- Name: device_credentials device_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_credentials
    ADD CONSTRAINT device_credentials_pkey PRIMARY KEY (id);


--
-- Name: device_tokens device_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_tokens
    ADD CONSTRAINT device_tokens_pkey PRIMARY KEY (id);


--
-- Name: device_tokens device_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_tokens
    ADD CONSTRAINT device_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: devices devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.devices
    ADD CONSTRAINT devices_pkey PRIMARY KEY (id);


--
-- Name: key_verifications key_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_verifications
    ADD CONSTRAINT key_verifications_pkey PRIMARY KEY (id);


--
-- Name: keys keys_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.keys
    ADD CONSTRAINT keys_key_hash_key UNIQUE (key_hash);


--
-- Name: keys keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.keys
    ADD CONSTRAINT keys_pkey PRIMARY KEY (id);


--
-- Name: rate_limit_buckets rate_limit_buckets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_limit_buckets
    ADD CONSTRAINT rate_limit_buckets_pkey PRIMARY KEY (scope, bucket_key, window_start);


--
-- Name: request_nonces request_nonces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.request_nonces
    ADD CONSTRAINT request_nonces_pkey PRIMARY KEY (id);


--
-- Name: devices ux_devices_app_hwid; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.devices
    ADD CONSTRAINT ux_devices_app_hwid UNIQUE (app_id, hwid_hash);


--
-- Name: request_nonces ux_request_nonces_device_nonce; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.request_nonces
    ADD CONSTRAINT ux_request_nonces_device_nonce UNIQUE (device_id, nonce);


--
-- Name: ix_admin_tokens_admin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_admin_tokens_admin ON public.admin_tokens USING btree (admin_id);


--
-- Name: ix_api_clients_app; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_api_clients_app ON public.api_clients USING btree (app_id);


--
-- Name: ix_audit_events_device_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_events_device_time ON public.audit_events USING btree (device_id, created_at);


--
-- Name: ix_audit_events_key_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_events_key_time ON public.audit_events USING btree (key_id, created_at);


--
-- Name: ix_audit_events_type_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_events_type_time ON public.audit_events USING btree (event_type, created_at);


--
-- Name: ix_device_challenges_device; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_device_challenges_device ON public.device_challenges USING btree (device_id);


--
-- Name: ix_device_challenges_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_device_challenges_expires ON public.device_challenges USING btree (expires_at);


--
-- Name: ix_device_tokens_device; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_device_tokens_device ON public.device_tokens USING btree (device_id);


--
-- Name: ix_devices_app_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_devices_app_status ON public.devices USING btree (app_id, status);


--
-- Name: ix_devices_hwid_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_devices_hwid_hash ON public.devices USING btree (hwid_hash);


--
-- Name: ix_key_verifications_device_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_key_verifications_device_time ON public.key_verifications USING btree (device_id, verified_at);


--
-- Name: ix_key_verifications_key_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_key_verifications_key_time ON public.key_verifications USING btree (key_id, verified_at);


--
-- Name: ix_keys_device_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_keys_device_status ON public.keys USING btree (device_id, status);


--
-- Name: ix_keys_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_keys_expires_at ON public.keys USING btree (expires_at);


--
-- Name: ix_rate_limit_window; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_rate_limit_window ON public.rate_limit_buckets USING btree (window_start);


--
-- Name: ix_request_nonces_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_request_nonces_expires ON public.request_nonces USING btree (expires_at);


--
-- Name: ux_device_credentials_one_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_device_credentials_one_active ON public.device_credentials USING btree (device_id) WHERE (revoked_at IS NULL);


--
-- Name: ux_keys_one_active_per_device; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_keys_one_active_per_device ON public.keys USING btree (device_id) WHERE (status = 'active'::public.key_status);


--
-- Name: ux_keys_one_pending_per_device; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_keys_one_pending_per_device ON public.keys USING btree (device_id) WHERE (status = 'pending'::public.key_status);


--
-- Name: admin_tokens admin_tokens_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_tokens
    ADD CONSTRAINT admin_tokens_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admins(id) ON DELETE CASCADE;


--
-- Name: api_clients api_clients_app_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_clients
    ADD CONSTRAINT api_clients_app_id_fkey FOREIGN KEY (app_id) REFERENCES public.apps(id) ON DELETE SET NULL;


--
-- Name: device_challenges device_challenges_credential_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_challenges
    ADD CONSTRAINT device_challenges_credential_id_fkey FOREIGN KEY (credential_id) REFERENCES public.device_credentials(id) ON DELETE CASCADE;


--
-- Name: device_challenges device_challenges_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_challenges
    ADD CONSTRAINT device_challenges_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE;


--
-- Name: device_credentials device_credentials_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_credentials
    ADD CONSTRAINT device_credentials_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE;


--
-- Name: device_tokens device_tokens_credential_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_tokens
    ADD CONSTRAINT device_tokens_credential_id_fkey FOREIGN KEY (credential_id) REFERENCES public.device_credentials(id) ON DELETE CASCADE;


--
-- Name: device_tokens device_tokens_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_tokens
    ADD CONSTRAINT device_tokens_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE;


--
-- Name: devices devices_app_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.devices
    ADD CONSTRAINT devices_app_id_fkey FOREIGN KEY (app_id) REFERENCES public.apps(id) ON DELETE CASCADE;


--
-- Name: key_verifications key_verifications_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_verifications
    ADD CONSTRAINT key_verifications_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE;


--
-- Name: key_verifications key_verifications_key_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_verifications
    ADD CONSTRAINT key_verifications_key_id_fkey FOREIGN KEY (key_id) REFERENCES public.keys(id) ON DELETE CASCADE;


--
-- Name: keys keys_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.keys
    ADD CONSTRAINT keys_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE;


--
-- Name: keys keys_replaced_by_key_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.keys
    ADD CONSTRAINT keys_replaced_by_key_id_fkey FOREIGN KEY (replaced_by_key_id) REFERENCES public.keys(id) ON DELETE SET NULL;


--
-- Name: request_nonces request_nonces_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.request_nonces
    ADD CONSTRAINT request_nonces_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



-- Seed the default application used by device registration when app_id is omitted.
INSERT INTO public.apps (id, name, slug, active)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Default application',
  'default',
  true
)
ON CONFLICT (slug) DO NOTHING;
