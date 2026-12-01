INSERT INTO public.categories (slug, name) VALUES
  ('carpentry', 'Carpentry'),
  ('masonry', 'Masonry')
ON CONFLICT (slug) DO NOTHING;
