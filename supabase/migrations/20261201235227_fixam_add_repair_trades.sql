INSERT INTO public.categories (slug, name) VALUES
  ('phone-repair', 'Phone repair'),
  ('shoe-repair', 'Shoe repair')
ON CONFLICT (slug) DO NOTHING;
