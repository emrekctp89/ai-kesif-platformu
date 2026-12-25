-- Optional assets collected on the public "suggest a tool" form.
alter table public.tools
  add column if not exists screenshot_url text,
  add column if not exists demo_url text,
  add column if not exists suggestion_note text;

comment on column public.tools.screenshot_url is 'Public screenshot uploaded with a tool suggestion.';
comment on column public.tools.demo_url is 'Optional demo or walkthrough URL supplied by the suggester.';
comment on column public.tools.suggestion_note is 'Private-to-review note from the suggester; not shown on the public tool page.';
