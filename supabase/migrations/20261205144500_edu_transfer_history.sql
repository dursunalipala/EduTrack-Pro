begin;
create schema edu_transfer_ops;
revoke all on schema edu_transfer_ops from public, anon, authenticated;
grant usage on schema edu_transfer_ops to authenticated;
create table edu_transfer_ops.batches (
 id uuid primary key,
 workspace_id uuid not null,
 source_year_id uuid not null,
 target_year_id uuid not null,
 source_label text not null,
 target_label text not null,
 requested_by uuid not null,
 payload_hash text not null,
 created_at timestamptz not null default now(),
 item_count integer not null check (item_count between 1 and 250)
);
create index edu_transfer_batches_workspace_recent on edu_transfer_ops.batches(workspace_id, created_at desc, id desc);
create table edu_transfer_ops.items (
 enrollment_id uuid primary key,
 batch_id uuid not null references edu_transfer_ops.batches(id),
 changed_at timestamptz,
 undone_at timestamptz,
 undone_by uuid
);
create index edu_transfer_items_batch on edu_transfer_ops.items(batch_id);
alter table edu_transfer_ops.batches enable row level security;
alter table edu_transfer_ops.items enable row level security;
revoke all on edu_transfer_ops.batches, edu_transfer_ops.items from public, anon, authenticated;
create function edu_transfer_ops.mark_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 update edu_transfer_ops.items set changed_at=now() where enrollment_id=old.id and changed_at is null and undone_at is null;
 return new;
end $$;
revoke all on function edu_transfer_ops.mark_edit() from public, anon, authenticated;
create trigger edu_transfer_tracking_after_update after update on public.edu_enrollments for each row when (old is distinct from new) execute function edu_transfer_ops.mark_edit();

create function edu_transfer_ops.commit_batch(w uuid, src uuid, dst uuid, bid uuid, picks jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.edu_years%rowtype; d public.edu_years%rowtype; old_batch edu_transfer_ops.batches%rowtype; prev public.edu_enrollments%rowtype;
 p record; enrolled uuid; digest text; n integer; student_state text;
begin
 if not private.has_workspace_role(w, array['owner']) then raise exception 'Yetkiniz yok.' using errcode='42501'; end if;
 if src is null or dst is null or bid is null or src=dst or jsonb_typeof(picks) is distinct from 'array' then raise exception 'Aktarım seçimi geçersiz.'; end if;
 n:=jsonb_array_length(picks);
 if n not between 1 and 250 or octet_length(picks::text)>150000 then raise exception 'Bir işlemde 1–250 kayıt seçin.'; end if;
 digest:=md5(picks::text);
 perform pg_advisory_xact_lock(hashtextextended(w::text, 514602));
 select * into old_batch from edu_transfer_ops.batches where id=bid and workspace_id=w;
 if found then
  if old_batch.source_year_id<>src or old_batch.target_year_id<>dst or old_batch.payload_hash<>digest then raise exception 'İşlem kimliği farklı bir seçime ait.'; end if;
  return jsonb_build_object('id',bid,'created',old_batch.item_count,'replayed',true);
 end if;
 select * into s from public.edu_years where id=src and workspace_id=w for share;
 select * into d from public.edu_years where id=dst and workspace_id=w for share;
 if s.start_date is null or d.start_date is null or d.start_date<=s.start_date then raise exception 'Eğitim yıllarını yeniden kontrol edin.'; end if;
 insert into edu_transfer_ops.batches(id,workspace_id,source_year_id,target_year_id,source_label,target_label,requested_by,payload_hash,item_count)
 values(bid,w,src,dst,s.name,d.name,auth.uid(),digest,n);
 for p in select * from jsonb_to_recordset(picks) as a(source_id uuid,target_class_id uuid,new_group text,previous_class_id uuid,previous_number text,previous_group text) order by source_id loop
  select * into prev from public.edu_enrollments where id=p.source_id and workspace_id=w and year_id=src and status='active' for share;
  if not found or prev.class_id is distinct from p.previous_class_id or prev.student_number is distinct from p.previous_number or prev.group_name is distinct from p.previous_group then raise exception 'Eski dönem kaydı değişti. Yeniden önizleyin.'; end if;
  select profile_status into student_state from public.edu_students where id=prev.student_id and workspace_id=w for update;
  if student_state is distinct from 'active' then raise exception 'Öğrenci profili artık aktif değil. Yeniden önizleyin.'; end if;
  perform 1 from public.hr_organizations where id=prev.organization_id and workspace_id=w;
  if not found then raise exception 'Kurum seçimi geçersiz.'; end if;
  perform 1 from public.edu_classes where id=p.target_class_id and workspace_id=w and year_id=dst and organization_id=prev.organization_id for share;
  if not found then raise exception 'Sınıf artık hedef kurum ve yıla ait değil. Yeniden önizleyin.'; end if;
  if exists(select 1 from public.edu_enrollments x where x.workspace_id=w and x.student_id=prev.student_id and x.organization_id=prev.organization_id and ((x.year_id=dst and x.status<>'cancelled') or (x.year_id=src and x.status='active' and x.id<>prev.id))) then
   raise exception 'Öğrencinin yeni kaydı var veya eski kayıt mükerrer. Yeniden önizleyin.';
  end if;
  insert into public.edu_enrollments(workspace_id,student_id,organization_id,year_id,class_id,student_number,group_name,status)
  values(w,prev.student_id,prev.organization_id,dst,p.target_class_id,prev.student_number,nullif(btrim(p.new_group),''),'draft') returning id into enrolled;
  insert into edu_transfer_ops.items(enrollment_id,batch_id) values(enrolled,bid);
 end loop;
 return jsonb_build_object('id',bid,'created',n,'replayed',false);
end $$;
create function edu_transfer_ops.read_batches(w uuid, page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
 if not private.has_workspace_role(w, array['owner']) then raise exception 'Yetkiniz yok.' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc)
  from (select b.id,b.created_at,b.source_label,b.target_label,b.item_count,(select count(*) from edu_transfer_ops.items i where i.batch_id=b.id and i.undone_at is not null) undone_count
   from edu_transfer_ops.batches b where b.workspace_id=w order by b.created_at desc,b.id desc limit 25 offset greatest(0,least(page_offset,100000))) x
 ),'[]'::jsonb);
end $$;
create function edu_transfer_ops.undo_batch(w uuid, bid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare i record; current_status text; touched timestamptz; documents integer:=0; finance integer:=0;
 finalized integer:=0; edited integer:=0; removed integer:=0; undone integer:=0; previous integer:=0;
begin
 if not private.has_workspace_role(w, array['owner']) then raise exception 'Yetkiniz yok.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(w::text,514602));
 perform 1 from edu_transfer_ops.batches where id=bid and workspace_id=w;
 if not found then raise exception 'Aktarım bulunamadı.'; end if;
 -- With NOWAIT, an in-flight payment/document write is never interrupted or mistaken for an absent link.
 -- Hold these guard locks only for this bounded operation; no storage rows are modified.
 lock table public.fin_contracts in share mode nowait;
 lock table storage.objects in share mode nowait;
 for i in select a.enrollment_id,a.undone_at from edu_transfer_ops.items a where a.batch_id=bid order by a.enrollment_id loop
  if i.undone_at is not null then previous:=previous+1; continue; end if;
  select status into current_status from public.edu_enrollments where id=i.enrollment_id and workspace_id=w for update nowait;
  if not found then removed:=removed+1; continue; end if;
  if exists(select 1 from public.fin_contracts where enrollment_id=i.enrollment_id) then finance:=finance+1; continue; end if;
  if exists(select 1 from storage.objects where bucket_id='edu-student-documents' and name like w::text||'/'||i.enrollment_id::text||'/%') then documents:=documents+1; continue; end if;
  if current_status<>'draft' then finalized:=finalized+1; continue; end if;
  select changed_at into touched from edu_transfer_ops.items where enrollment_id=i.enrollment_id;
  if touched is not null then edited:=edited+1; continue; end if;
  -- Soft cancellation preserves the record ID and audit trail. No student, document or contract is deleted.
  update edu_transfer_ops.items set undone_at=now(),undone_by=auth.uid() where enrollment_id=i.enrollment_id;
  update public.edu_enrollments set status='cancelled' where id=i.enrollment_id and workspace_id=w;
  undone:=undone+1;
 end loop;
 return jsonb_build_object('undone',undone,'previous',previous,'documents',documents,'finance',finance,'finalized',finalized,'edited',edited,'missing',removed);
exception when lock_not_available then
 raise exception 'Bir kayıt, belge veya muhasebe işlemi sürüyor. Geri alma yapılmadı; yeniden deneyin.' using errcode='55P03';
end $$;
create function public.edu_transfer_commit_v1(p_workspace uuid,p_source uuid,p_target uuid,p_batch uuid,p_rows jsonb)
returns jsonb language sql security invoker set search_path = '' as $$select edu_transfer_ops.commit_batch(p_workspace,p_source,p_target,p_batch,p_rows)$$;
create function public.edu_transfer_history_v1(p_workspace uuid,p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$select edu_transfer_ops.read_batches(p_workspace,p_offset)$$;
create function public.edu_transfer_undo_v1(p_workspace uuid,p_batch uuid)
returns jsonb language sql security invoker set search_path = '' as $$select edu_transfer_ops.undo_batch(p_workspace,p_batch)$$;
revoke all on function edu_transfer_ops.commit_batch(uuid,uuid,uuid,uuid,jsonb),edu_transfer_ops.read_batches(uuid,integer),edu_transfer_ops.undo_batch(uuid,uuid),
 public.edu_transfer_commit_v1(uuid,uuid,uuid,uuid,jsonb),public.edu_transfer_history_v1(uuid,integer),public.edu_transfer_undo_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function edu_transfer_ops.commit_batch(uuid,uuid,uuid,uuid,jsonb),edu_transfer_ops.read_batches(uuid,integer),edu_transfer_ops.undo_batch(uuid,uuid),
 public.edu_transfer_commit_v1(uuid,uuid,uuid,uuid,jsonb),public.edu_transfer_history_v1(uuid,integer),public.edu_transfer_undo_v1(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
