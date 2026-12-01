CREATE TABLE public.customer_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewer_id uuid REFERENCES auth.users(id),
  decision_note text
);
ALTER TABLE public.customer_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.customer_verifications TO authenticated;
GRANT INSERT (customer_id) ON public.customer_verifications TO authenticated;
CREATE UNIQUE INDEX customer_verifications_active ON public.customer_verifications(customer_id)
  WHERE status IN ('pending','approved');

CREATE POLICY customer_verifications_read ON public.customer_verifications FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
CREATE POLICY customer_verifications_submit ON public.customer_verifications FOR INSERT TO authenticated
  WITH CHECK (customer_id = (SELECT auth.uid()) AND status = 'pending');

CREATE POLICY customer_identity_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'identity-documents' AND EXISTS (
    SELECT 1 FROM public.customer_verifications v
    WHERE v.customer_id = (SELECT auth.uid()) AND v.status = 'pending'
      AND storage.objects.name = v.customer_id::text || '/' || v.id::text || '/customer-identity'
  )
);

CREATE FUNCTION private.review_customer_verification(p_request uuid, p_approve boolean, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE request public.customer_verifications%ROWTYPE;
BEGIN
  IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF p_approve IS NULL OR char_length(btrim(coalesce(p_note,''))) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Decision and reason required';
  END IF;
  SELECT * INTO request FROM public.customer_verifications WHERE id=p_request AND status='pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending request not found'; END IF;
  IF p_approve AND NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id='identity-documents'
      AND name=request.customer_id::text || '/' || request.id::text || '/customer-identity'
  ) THEN RAISE EXCEPTION 'Identity document required before approval'; END IF;
  UPDATE public.customer_verifications SET status=CASE WHEN p_approve THEN 'approved' ELSE 'declined' END,
    reviewed_at=now(), reviewer_id=auth.uid(), decision_note=btrim(p_note) WHERE id=p_request;
END;
$$;
REVOKE ALL ON FUNCTION private.review_customer_verification(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.review_customer_verification(uuid,boolean,text) TO authenticated;

CREATE FUNCTION public.review_customer_verification(p_request uuid, p_approve boolean, p_note text)
RETURNS void LANGUAGE sql SET search_path = '' AS $$
  SELECT private.review_customer_verification(p_request,p_approve,p_note);
$$;
REVOKE ALL ON FUNCTION public.review_customer_verification(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_customer_verification(uuid,boolean,text) TO authenticated;

ALTER TABLE public.assignments ADD COLUMN customer_identity_verified boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION private.accept_offer(p_offer uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.offers%ROWTYPE; j public.jobs%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO o FROM public.offers WHERE id=p_offer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Offer unavailable'; END IF;
  SELECT * INTO j FROM public.jobs WHERE id=o.job_id AND customer_id=auth.uid() FOR UPDATE;
  IF NOT FOUND OR j.status <> 'open' THEN RAISE EXCEPTION 'Job unavailable'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customer_verifications WHERE customer_id=j.customer_id AND status='approved') THEN
    RAISE EXCEPTION 'Complete customer identity verification before accepting a quote';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.professionals WHERE user_id=o.worker_id AND verified) THEN
    RAISE EXCEPTION 'Professional unavailable';
  END IF;
  INSERT INTO public.assignments(job_id,offer_id,customer_id,worker_id,agreed_price,customer_identity_verified)
    VALUES(j.id,o.id,j.customer_id,o.worker_id,o.price,true);
  UPDATE public.jobs SET status='assigned' WHERE id=j.id;
  RETURN j.id;
END;
$$;
