INSERT INTO public.categories (slug, name) VALUES
  ('tiling', 'Tiling'),
  ('makeup', 'Makeup artistry')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.professionals ADD COLUMN additional_trades text[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(additional_trades) <= 4 AND array_position(additional_trades, NULL) IS NULL);

GRANT INSERT (additional_trades), UPDATE (additional_trades)
  ON public.professionals TO authenticated;

CREATE FUNCTION private.fixam_validate_additional_trades()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.additional_trades) AS trades(slug)
    LEFT JOIN public.categories AS categories USING (slug)
    GROUP BY trades.slug, categories.slug
    HAVING categories.slug IS NULL OR trades.slug = NEW.category OR count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Choose distinct additional trades from the catalogue';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER fixam_validate_additional_trades BEFORE INSERT OR UPDATE OF category, additional_trades
  ON public.professionals FOR EACH ROW EXECUTE FUNCTION private.fixam_validate_additional_trades();

CREATE OR REPLACE FUNCTION private.fixam_lock_review_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.provider_type, OLD.business_name, OLD.category, OLD.additional_trades)
      IS DISTINCT FROM (NEW.provider_type, NEW.business_name, NEW.category, NEW.additional_trades)
      AND (OLD.verified OR EXISTS (SELECT 1 FROM public.verification_requests
           WHERE worker_id = OLD.user_id AND status = 'pending')) THEN
    RAISE EXCEPTION 'Profile type, company name and trades are locked during and after review';
  END IF;
  RETURN NEW;
END;
$$;
