CREATE FUNCTION private.fixam_region_valid(region text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT region IN ('Greater Accra','Ashanti','Central','Eastern','Western','Western North',
    'Volta','Oti','Northern','Savannah','North East','Upper East','Upper West','Bono','Bono East','Ahafo');
$$;

ALTER TABLE public.jobs ADD COLUMN region text CHECK (private.fixam_region_valid(region));

ALTER TABLE public.professionals
  ADD COLUMN provider_type text NOT NULL DEFAULT 'individual' CHECK (provider_type IN ('individual','company')),
  ADD COLUMN business_name text CHECK (char_length(btrim(business_name)) BETWEEN 1 AND 120),
  ADD COLUMN service_region text CHECK (private.fixam_region_valid(service_region)),
  ADD COLUMN service_towns text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(service_towns) <= 15 AND array_position(service_towns, NULL) IS NULL
      AND char_length(array_to_string(service_towns, ',')) <= 1150),
  ADD CONSTRAINT professional_individual_business_name CHECK (provider_type = 'company' OR business_name IS NULL);

-- Keep ownership and verified status under the existing review workflow.
REVOKE UPDATE ON public.professionals FROM authenticated;
REVOKE UPDATE (user_id, verified) ON public.professionals FROM authenticated;
GRANT UPDATE (category, bio, provider_type, business_name, service_region, service_towns)
  ON public.professionals TO authenticated;
GRANT INSERT (provider_type, business_name, service_region, service_towns)
  ON public.professionals TO authenticated;

CREATE UNIQUE INDEX fixam_one_pending_verification
  ON public.verification_requests(worker_id) WHERE status = 'pending';

REVOKE INSERT ON public.verification_requests FROM authenticated;
REVOKE INSERT (id, status, submitted_at, reviewed_at, reviewer_id, decision_note)
  ON public.verification_requests FROM authenticated;
GRANT INSERT (worker_id) ON public.verification_requests TO authenticated;

CREATE FUNCTION private.fixam_check_verification_submission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE profile public.professionals%ROWTYPE;
BEGIN
  IF NEW.worker_id IS DISTINCT FROM auth.uid() OR NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'You can only request verification for your own professional profile';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = NEW.worker_id AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Confirm your email before requesting professional review';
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

CREATE TRIGGER fixam_check_verification_submission BEFORE INSERT ON public.verification_requests
  FOR EACH ROW EXECUTE FUNCTION private.fixam_check_verification_submission();

CREATE FUNCTION private.fixam_lock_review_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.provider_type, OLD.business_name, OLD.category)
      IS DISTINCT FROM (NEW.provider_type, NEW.business_name, NEW.category)
      AND (OLD.verified OR EXISTS (SELECT 1 FROM public.verification_requests
           WHERE worker_id = OLD.user_id AND status = 'pending')) THEN
    RAISE EXCEPTION 'Profile type, company name and category are locked during and after review';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER fixam_lock_review_identity BEFORE UPDATE ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION private.fixam_lock_review_identity();

CREATE POLICY fixam_professional_admin_read ON public.professionals
  FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

CREATE OR REPLACE FUNCTION private.review_verification(p_request uuid, p_approve boolean, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE request public.verification_requests%ROWTYPE;
DECLARE profile public.professionals%ROWTYPE;
DECLARE folder text;
BEGIN
  IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF p_approve IS NULL OR char_length(btrim(coalesce(p_note, ''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Decision and reason required';
  END IF;

  -- Take the same lock order as profile updates and new review submissions.
  SELECT * INTO request FROM public.verification_requests WHERE id = p_request;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending request not found'; END IF;
  SELECT * INTO profile FROM public.professionals WHERE user_id = request.worker_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Professional profile not found'; END IF;
  SELECT * INTO request FROM public.verification_requests WHERE id = p_request AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending request not found'; END IF;

  IF p_approve THEN
    folder := request.worker_id::text || '/' || request.id::text || '/';
    IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'identity-documents' AND name = folder || 'identity')
        OR (profile.provider_type = 'company' AND NOT EXISTS (
          SELECT 1 FROM storage.objects WHERE bucket_id = 'identity-documents' AND name = folder || 'registration'
        )) THEN
      RAISE EXCEPTION 'Required evidence files must be uploaded before approval';
    END IF;
  END IF;

  UPDATE public.verification_requests
    SET status = CASE WHEN p_approve THEN 'approved' ELSE 'declined' END,
      reviewed_at = now(), reviewer_id = auth.uid(), decision_note = p_note
    WHERE id = p_request;
  UPDATE public.professionals SET verified = p_approve WHERE user_id = request.worker_id;
  RETURN request.worker_id;
END;
$$;
