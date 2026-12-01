UPDATE public.categories
SET name = 'Beauty & makeup'
WHERE slug = 'beauty' AND name = 'Beauty';

INSERT INTO public.categories (slug, name) VALUES
  ('fashion', 'Fashion design'),
  ('events', 'Event planning & decor'),
  ('movers', 'Movers'),
  ('handyman', 'Handyman services')
ON CONFLICT (slug) DO NOTHING;
