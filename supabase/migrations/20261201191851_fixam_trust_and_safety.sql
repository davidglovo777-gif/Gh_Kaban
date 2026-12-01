CREATE TABLE private.safety_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id)
);
CREATE TABLE private.safety_suspensions (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id),
  suspended_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.safety_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.safety_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ADD COLUMN safety_hold boolean NOT NULL DEFAULT false;
REVOKE INSERT ON public.jobs FROM authenticated;
GRANT INSERT (customer_id,category,title,description,city,budget,region) ON public.jobs TO authenticated;

CREATE TABLE public.safety_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id),
  job_id uuid NOT NULL REFERENCES public.jobs(id),
  offer_id uuid REFERENCES public.offers(id),
  reported_id uuid NOT NULL REFERENCES public.profiles(id),
  kind text NOT NULL CHECK (kind IN ('suspected_fraud','harassment','unsafe_work','other')),
  details text NOT NULL CHECK (char_length(btrim(details)) BETWEEN 1 AND 2000),
  urgent boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX safety_reports_one_open_per_party
  ON public.safety_reports(reporter_id,job_id,reported_id) WHERE status='open';
ALTER TABLE public.safety_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.safety_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.safety_reports TO authenticated;

CREATE TABLE public.safety_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.safety_reports(id),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  action text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX safety_audit_report ON public.safety_audit(report_id,created_at);
ALTER TABLE public.safety_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.safety_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.safety_audit TO authenticated;

CREATE FUNCTION private.is_safety_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT 1 FROM private.safety_admins WHERE user_id=auth.uid());
$$;
CREATE FUNCTION private.is_suspended(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT 1 FROM private.safety_suspensions WHERE user_id=p_user);
$$;
REVOKE ALL ON FUNCTION private.is_safety_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_safety_admin() TO authenticated;
REVOKE ALL ON FUNCTION private.is_suspended(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_suspended(uuid) TO anon, authenticated;

CREATE POLICY safety_report_read ON public.safety_reports FOR SELECT TO authenticated
  USING (reporter_id=(SELECT auth.uid()) OR (SELECT private.is_safety_admin()));
CREATE POLICY safety_audit_read ON public.safety_audit FOR SELECT TO authenticated
  USING ((SELECT private.is_safety_admin()));

CREATE FUNCTION public.safety_access() RETURNS boolean LANGUAGE sql SET search_path='' AS $$
  SELECT private.is_safety_admin();
$$;
REVOKE ALL ON FUNCTION public.safety_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_access() TO authenticated;

CREATE FUNCTION private.report_safety_issue(p_job uuid,p_offer uuid,p_kind text,p_details text,p_urgent boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE caller uuid:=auth.uid(); subject uuid; job public.jobs%ROWTYPE; report uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Sign in to report an issue'; END IF;
  SELECT * INTO job FROM public.jobs WHERE id=p_job;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request unavailable'; END IF;
  IF p_offer IS NOT NULL THEN
    SELECT CASE WHEN caller=job.customer_id THEN worker_id ELSE job.customer_id END INTO subject
    FROM public.offers WHERE id=p_offer AND job_id=p_job AND caller IN (job.customer_id,worker_id);
  ELSIF caller=job.customer_id THEN
    SELECT worker_id INTO subject FROM public.assignments WHERE job_id=p_job;
  ELSE
    SELECT job.customer_id INTO subject FROM public.assignments WHERE job_id=p_job AND worker_id=caller;
    IF subject IS NULL AND (job.status='open' AND NOT job.safety_hold AND NOT private.is_suspended(job.customer_id)
      OR EXISTS (SELECT 1 FROM public.offers WHERE job_id=p_job AND worker_id=caller)) THEN
      subject:=job.customer_id;
    END IF;
  END IF;
  IF subject IS NULL OR subject=caller THEN RAISE EXCEPTION 'Choose a request, quote or booking involving another party'; END IF;
  INSERT INTO public.safety_reports(reporter_id,job_id,offer_id,reported_id,kind,details,urgent)
    VALUES(caller,p_job,p_offer,subject,p_kind,btrim(p_details),coalesce(p_urgent,false))
  ON CONFLICT (reporter_id,job_id,reported_id) WHERE status='open' DO NOTHING RETURNING id INTO report;
  IF report IS NULL THEN RAISE EXCEPTION 'There is already an open report for this request and account'; END IF;
  RETURN report;
END;
$$;
CREATE FUNCTION public.report_safety_issue(p_job uuid,p_offer uuid,p_kind text,p_details text,p_urgent boolean)
RETURNS uuid LANGUAGE sql SET search_path='' AS $$
  SELECT private.report_safety_issue(p_job,p_offer,p_kind,p_details,p_urgent);
$$;

CREATE FUNCTION private.safety_decision(p_report uuid,p_action text,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE report public.safety_reports%ROWTYPE;
BEGIN
  IF NOT private.is_safety_admin() THEN RAISE EXCEPTION 'Safety administrator required'; END IF;
  IF char_length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
  SELECT * INTO report FROM public.safety_reports WHERE id=p_report FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report unavailable'; END IF;
  CASE p_action
    WHEN 'hold' THEN UPDATE public.jobs SET safety_hold=true WHERE id=report.job_id AND NOT safety_hold;
    WHEN 'release' THEN UPDATE public.jobs SET safety_hold=false WHERE id=report.job_id AND safety_hold;
    WHEN 'suspend' THEN
      IF EXISTS (SELECT 1 FROM private.safety_admins WHERE user_id=report.reported_id) THEN
        RAISE EXCEPTION 'Safety administrator accounts require a separate access review';
      END IF;
      PERFORM 1 FROM public.profiles WHERE id=report.reported_id FOR UPDATE;
      INSERT INTO private.safety_suspensions(user_id) VALUES(report.reported_id) ON CONFLICT DO NOTHING;
    WHEN 'restore' THEN
      PERFORM 1 FROM public.profiles WHERE id=report.reported_id FOR UPDATE;
      DELETE FROM private.safety_suspensions WHERE user_id=report.reported_id;
    WHEN 'close' THEN UPDATE public.safety_reports SET status='closed' WHERE id=p_report AND status='open';
    WHEN 'escalation_recorded' THEN PERFORM 1;
    ELSE RAISE EXCEPTION 'Unknown safety action';
  END CASE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That action has already been applied'; END IF;
  INSERT INTO public.safety_audit(report_id,actor_id,action,reason)
    VALUES(p_report,auth.uid(),p_action,btrim(p_reason));
END;
$$;
CREATE FUNCTION public.safety_decision(p_report uuid,p_action text,p_reason text)
RETURNS void LANGUAGE sql SET search_path='' AS $$
  SELECT private.safety_decision(p_report,p_action,p_reason);
$$;
REVOKE ALL ON FUNCTION private.report_safety_issue(uuid,uuid,text,text,boolean), public.report_safety_issue(uuid,uuid,text,text,boolean),
  private.safety_decision(uuid,text,text), public.safety_decision(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.report_safety_issue(uuid,uuid,text,text,boolean), public.report_safety_issue(uuid,uuid,text,text,boolean),
  private.safety_decision(uuid,text,text), public.safety_decision(uuid,text,text) TO authenticated;

ALTER POLICY job_read ON public.jobs USING (
  customer_id=(SELECT auth.uid()) OR (status='open' AND NOT safety_hold AND NOT private.is_suspended(customer_id))
);
ALTER POLICY worker_public ON public.professionals USING (verified AND NOT private.is_suspended(user_id));

-- Lock the affected job and account rows so new marketplace activity is ordered with moderation actions.
CREATE FUNCTION private.check_marketplace_safety() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.jobs%ROWTYPE; worker uuid; held_before boolean:=false;
BEGIN
  IF TG_TABLE_NAME='jobs' THEN
    IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    job:=NEW;
    IF TG_OP='UPDATE' THEN held_before:=OLD.safety_hold; END IF;
  ELSE
    SELECT * INTO job FROM public.jobs WHERE id=NEW.job_id FOR SHARE;
  END IF;
  IF job.safety_hold OR held_before THEN RAISE EXCEPTION 'This request is on hold for review'; END IF;
  IF TG_TABLE_NAME IN ('offers','assignments','reviews') THEN
    worker:=NEW.worker_id;
  ELSIF TG_OP <> 'INSERT' OR TG_TABLE_NAME IN ('messages','call_signals') THEN
    SELECT worker_id INTO worker FROM public.assignments WHERE job_id=job.id;
  END IF;
  PERFORM 1 FROM public.profiles WHERE id IN (job.customer_id,worker) ORDER BY id FOR SHARE;
  IF private.is_suspended(job.customer_id) OR private.is_suspended(worker) THEN
    RAISE EXCEPTION 'Marketplace activity is restricted while an account is suspended';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.check_marketplace_safety() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER safety_gate_jobs BEFORE INSERT OR UPDATE OF status ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION private.check_marketplace_safety();
CREATE TRIGGER safety_gate_offers BEFORE INSERT ON public.offers
  FOR EACH ROW EXECUTE FUNCTION private.check_marketplace_safety();
CREATE TRIGGER safety_gate_assignments BEFORE INSERT ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION private.check_marketplace_safety();
CREATE TRIGGER safety_gate_messages BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION private.check_marketplace_safety();
CREATE TRIGGER safety_gate_call_signals BEFORE INSERT ON public.call_signals
  FOR EACH ROW EXECUTE FUNCTION private.check_marketplace_safety();
CREATE TRIGGER safety_gate_reviews BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION private.check_marketplace_safety();
