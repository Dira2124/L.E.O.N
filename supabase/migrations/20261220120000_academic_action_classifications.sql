begin;

-- Give user-defined calendar categories a stable top-level classification.
alter table public.calendar_categories
  add column domain text not null default 'personal',
  add constraint calendar_categories_domain_check
    check (domain in ('personal', 'academic', 'work', 'social', 'health', 'other'));

-- Preserve existing category names while assigning conservative defaults.
update public.calendar_categories
set domain = case
  when lower(name) ~ '(study|class|lecture|exam|quiz|assignment|academic|school|university)' then 'academic'
  when lower(name) ~ '(work|job|shift|meeting)' then 'work'
  when lower(name) ~ '(social|friend|family|event|party)' then 'social'
  when lower(name) ~ '(health|medical|doctor|exercise|fitness|gym)' then 'health'
  when lower(name) ~ '(personal|home|errand|appointment)' then 'personal'
  else 'other'
end;

-- Assessments remain assignment records, with a distinct assessment classification.
alter table public.assignments
  add column assessment_type text not null default 'other',
  add constraint assignments_assessment_type_check
    check (assessment_type in (
      'exam', 'quiz', 'lab', 'report', 'essay',
      'project', 'presentation', 'homework', 'reading', 'other'
    ));

commit;
