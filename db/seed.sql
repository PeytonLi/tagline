-- Demo company: a fictional electrical subcontractor with a typical contract rate sheet.
insert into companies (id, name, material_markup_pct, overhead_profit_pct)
values ('00000000-0000-0000-0000-000000000001', 'Volt Line Electric', 15, 10)
on conflict (id) do nothing;

insert into projects (id, company_id, name, gc_name, gc_pm_name, gc_pm_email, contract_no, capture_token)
values ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000001',
        'Riverside Medical - Level 2 TI', 'Apex Builders', 'Dana Reyes', 'gc-pm@example.com', 'SC-2026-114', 'demo-riverside')
on conflict (id) do nothing;

insert into rate_items (company_id, kind, code, label, unit, rate_st, rate_ot) values
  ('00000000-0000-0000-0000-000000000001', 'labor', 'FOREMAN', 'Foreman', 'hr', 112, 168),
  ('00000000-0000-0000-0000-000000000001', 'labor', 'JOURNEYMAN', 'Journeyman electrician', 'hr', 98, 147),
  ('00000000-0000-0000-0000-000000000001', 'labor', 'APPRENTICE', 'Apprentice', 'hr', 68, 102),
  ('00000000-0000-0000-0000-000000000001', 'material', 'EMT-075', '3/4" EMT conduit', 'ft', 1.85, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'EMT-050', '1/2" EMT conduit', 'ft', 1.20, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'THHN-12', '#12 THHN wire', 'ft', 0.42, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'MC-122', '12/2 MC cable', 'ft', 1.35, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'BOX-4SQ', '4" square box with mud ring', 'ea', 6.80, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'REC-DUP', 'Duplex receptacle 20A', 'ea', 4.50, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'REC-GFCI', 'GFCI receptacle 20A', 'ea', 24.00, null),
  ('00000000-0000-0000-0000-000000000001', 'material', 'LIGHT-2X4', '2x4 LED troffer', 'ea', 118.00, null),
  ('00000000-0000-0000-0000-000000000001', 'equipment', 'LIFT-SCISSOR', 'Scissor lift', 'hr', 45, null),
  ('00000000-0000-0000-0000-000000000001', 'equipment', 'CORE-DRILL', 'Core drill', 'hr', 38, null)
on conflict (company_id, code) do nothing;
