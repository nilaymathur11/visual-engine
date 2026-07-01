-- ==============================================================================
-- Supabase Migration: Client Profiles & Secure One-Time-View Licensing Schema
-- ==============================================================================

-- 1. Profiles Table (Linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
    company_name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for Profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own profile" 
    ON public.profiles FOR SELECT 
    USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile" 
    ON public.profiles FOR UPDATE 
    USING (auth.uid() = id);


-- 2. Licenses Table (Stores hashed keys; raw key is shown only once upon creation)
CREATE TABLE IF NOT EXISTS public.licenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL DEFAULT 'Production Key',
    
    -- Display parameters (non-sensitive prefix shown in dashboard)
    key_prefix VARCHAR(32) NOT NULL, -- e.g. "ve_pk_live_xxxx...a1b2"
    
    -- Secure cryptographic storage
    api_key_hash TEXT UNIQUE NOT NULL, -- SHA-256 hash of the raw API key
    
    status VARCHAR(32) NOT NULL CHECK (status IN ('active', 'past_due', 'canceled')) DEFAULT 'active',
    stripe_subscription_id TEXT,
    allowed_domains TEXT[] NOT NULL DEFAULT '{}',
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for Licenses
ALTER TABLE public.licenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own licenses" 
    ON public.licenses FOR SELECT 
    USING (auth.uid() = (SELECT profile_id FROM public.licenses WHERE id = licenses.id));

CREATE POLICY "Users can delete their own licenses (revoke)" 
    ON public.licenses FOR DELETE 
    USING (auth.uid() = (SELECT profile_id FROM public.licenses WHERE id = licenses.id));


-- 3. Trigger to auto-update 'updated_at' timestamps
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

CREATE TRIGGER update_licenses_updated_at
    BEFORE UPDATE ON public.licenses
    FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

-- 4. Database RPC function to validate client API keys securely (called by anonymous SDK clients)
CREATE OR REPLACE FUNCTION public.check_license(key_hash TEXT, request_domain TEXT)
RETURNS TABLE (valid BOOLEAN, reason TEXT) 
SECURITY DEFINER
AS $$
DECLARE
    lic RECORD;
    normalized_domain TEXT;
BEGIN
    SELECT status, allowed_domains INTO lic FROM public.licenses WHERE api_key_hash = key_hash;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 'Invalid license key.';
        RETURN;
    END IF;
    
    IF lic.status != 'active' THEN
        RETURN QUERY SELECT FALSE, 'License key is inactive.';
        RETURN;
    END IF;
    
    normalized_domain := split_part(request_domain, ':', 1);
    IF NOT (
        normalized_domain = ANY(lic.allowed_domains) OR
        '*' = ANY(lic.allowed_domains) OR
        normalized_domain = 'localhost' OR
        normalized_domain = '127.0.0.1'
    ) THEN
        RETURN QUERY SELECT FALSE, 'Domain not whitelisted.';
        RETURN;
    END IF;
    
    RETURN QUERY SELECT TRUE, 'Valid license.';
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.check_license(TEXT, TEXT) TO anon;
