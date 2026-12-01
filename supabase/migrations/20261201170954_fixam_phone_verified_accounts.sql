CREATE OR REPLACE FUNCTION private.fixam_check_verification_submission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE profile public.professionals%ROWTYPE;
BEGIN
  IF NEW.worker_id IS DISTINCT FROM auth.uid() OR NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'You can only request verification for your own professional profile';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = NEW.worker_id AND (phone_confirmed_at IS NOT NULL OR email_confirmed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Confirm your phone number or email before requesting professional review';
  END IF;
  SELECT * INTO profile FROM public.professionals WHERE user_id = NEW.worker_id FOR UPDATE;
  IF NOT FOUND OR profile.category IS NULL OR btrim(profile.bio) = '' OR profile.service_region IS NULL
     OR (profile.provider_type = 'company' AND profile.business_name IS NULL) THEN
    RAISE EXCEPTION 'Complete your professional profile and service coverage first';
  END IF;
  IF profile.verified THEN
    RAISE EXCEPTION 'This professional profile is already approved';
  END IF;
  RETURN NEW;
END;
$$;
