CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  topic text NOT NULL CHECK (topic IN ('account','verification','booking','other')),
  details text NOT NULL CHECK (char_length(btrim(details)) BETWEEN 1 AND 2000),
  job_id uuid REFERENCES public.jobs(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_owner ON public.support_tickets(user_id,created_at DESC);
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (topic,details,job_id), UPDATE (status) ON public.support_tickets TO authenticated;

CREATE POLICY support_ticket_read ON public.support_tickets FOR SELECT TO authenticated
  USING (user_id=(SELECT auth.uid()) OR (SELECT private.is_admin()));
CREATE POLICY support_ticket_create ON public.support_tickets FOR INSERT TO authenticated
  WITH CHECK (user_id=(SELECT auth.uid()) AND status='open' AND (job_id IS NULL OR EXISTS (
    SELECT 1 FROM public.jobs j WHERE j.id=support_tickets.job_id AND j.customer_id=(SELECT auth.uid())
  ) OR EXISTS (
    SELECT 1 FROM public.assignments a WHERE a.job_id=support_tickets.job_id AND a.worker_id=(SELECT auth.uid())
  )));
CREATE POLICY support_ticket_status ON public.support_tickets FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));

CREATE TABLE public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id),
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_messages_thread ON public.support_messages(ticket_id,created_at);
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (ticket_id,body) ON public.support_messages TO authenticated;

CREATE POLICY support_message_read ON public.support_messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id=support_messages.ticket_id));
CREATE POLICY support_message_add ON public.support_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id=(SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.support_tickets t WHERE t.id=support_messages.ticket_id AND t.status='open'
  ));
