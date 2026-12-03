-- Paper attachments (owner, 3 Dec 2026): a submitted paper can carry a file, PDF or Word, up to 4 MB.
-- The file itself is kept in the private "applications" storage bucket under papers/ (beside the CVs),
-- or in data/papers/ when running locally; the paper row records where, plus its name, type and size.
-- Applied through the Supabase connection with the owner's go-ahead. Additive only: nothing existing changes.
alter table public.papers
  add column if not exists file_path text,      -- stored name, e.g. 3f9c…e1.pdf (never the original name)
  add column if not exists file_name text,      -- the submitter's original file name, for the download
  add column if not exists file_type text,      -- pdf | doc | docx
  add column if not exists file_size integer;   -- bytes
