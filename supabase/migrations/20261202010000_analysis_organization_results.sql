alter table public.ai_analyses
  add column if not exists detected_items_snapshot jsonb,
  add column if not exists result_photo_path text,
  add column if not exists result_score smallint,
  add column if not exists result_feedback text,
  add column if not exists result_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ai_analyses'::regclass
      and conname = 'ai_analyses_detected_items_snapshot_array'
  ) then
    alter table public.ai_analyses
      add constraint ai_analyses_detected_items_snapshot_array
        check (detected_items_snapshot is null or jsonb_typeof(detected_items_snapshot) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ai_analyses'::regclass
      and conname = 'ai_analyses_result_complete'
  ) then
    alter table public.ai_analyses
      add constraint ai_analyses_result_complete
        check (
          num_nonnulls(result_photo_path, result_score, result_feedback, result_at) = 0
          or (
            num_nonnulls(result_photo_path, result_score, result_feedback, result_at) = 4
            and result_photo_path like (user_id::text || '/organization-results/%')
            and result_score between 0 and 100
            and char_length(btrim(result_feedback)) between 1 and 500
          )
        );
  end if;
end
$$;

notify pgrst, 'reload schema';
