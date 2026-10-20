-- Cienega: document store + vector search
-- Run with `supabase db push` or paste into the Supabase SQL editor.

create extension if not exists vector;

-- One row per government report (PDF) that has been ingested.
create table if not exists public.documents (
  id            uuid primary key default gen_random_uuid(),
  slug          text unique not null,
  title         text not null,
  publisher     text not null,
  source_url    text not null,
  published_on  date,
  site_ids      text[] not null default '{}',     -- e.g. {'tiaa','tarp'} — matches data/sites.json
  sha256        text unique not null,             -- re-uploading the same PDF is a no-op
  page_count    int,
  created_at    timestamptz not null default now()
);

-- Searchable slices of each document.
create table if not exists public.document_chunks (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references public.documents(id) on delete cascade,
  chunk_index  int not null,
  page         int,
  content      text not null,
  embedding    vector(1536) not null,             -- text-embedding-3-small
  unique (document_id, chunk_index)
);

create index if not exists document_chunks_embedding_idx
  on public.document_chunks using hnsw (embedding vector_cosine_ops);
create index if not exists documents_site_ids_idx on public.documents using gin (site_ids);

-- Semantic search, optionally limited to documents about specific sites.
create or replace function public.match_document_chunks(
  query_embedding  vector(1536),
  match_count      int default 12,
  match_threshold  float default 0.25,
  filter_site_ids  text[] default null
)
returns table (
  id uuid, document_id uuid, content text, page int, similarity float,
  title text, publisher text, source_url text, published_on date
)
language sql stable
as $$
  select c.id, c.document_id, c.content, c.page,
         1 - (c.embedding <=> query_embedding) as similarity,
         d.title, d.publisher, d.source_url, d.published_on
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where (filter_site_ids is null or d.site_ids && filter_site_ids)
    and 1 - (c.embedding <=> query_embedding) > match_threshold
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Government records are public: anyone may read; only the service role may write.
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;

drop policy if exists "public read documents" on public.documents;
create policy "public read documents" on public.documents for select using (true);

drop policy if exists "public read chunks" on public.document_chunks;
create policy "public read chunks" on public.document_chunks for select using (true);

-- Privacy by design: there is intentionally NO table for users, searches,
-- addresses, or locations. Cienega does not store who looked up what.
