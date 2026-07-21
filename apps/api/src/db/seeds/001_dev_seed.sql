BEGIN;

-- 1. ministries (8 rows: 4 national, 4 county)
INSERT INTO ministries (name, code, type, parent_ministry_id) VALUES
  ('Ministry of Health', 'MOH', 'national', NULL),
  ('Ministry of Education', 'MOE', 'national', NULL),
  ('Ministry of Finance', 'MOF', 'national', NULL),
  ('Ministry of Infrastructure', 'MOI', 'national', NULL);

INSERT INTO ministries (name, code, type, parent_ministry_id) VALUES
  ('Nairobi County Health', 'NCH', 'county', (SELECT id FROM ministries WHERE code = 'MOH')),
  ('Nairobi County Education', 'NCE', 'county', (SELECT id FROM ministries WHERE code = 'MOE')),
  ('Mombasa County Health', 'MCH', 'county', (SELECT id FROM ministries WHERE code = 'MOH')),
  ('Kisumu County Health', 'KCH', 'county', (SELECT id FROM ministries WHERE code = 'MOH'));

-- 2. financial_years (3 rows)
INSERT INTO financial_years (label, start_date, end_date) VALUES
  ('2021/2022', '2021-07-01', '2022-06-30'),
  ('2022/2023', '2022-07-01', '2023-06-30'),
  ('2023/2024', '2023-07-01', '2024-06-30');

-- 3. budget_allocations (12 rows: 4 national * 2 roles + 4 county * 1 role)
-- National allocations
INSERT INTO budget_allocations (ministry_id, financial_year_id, vote_head, allocated_amount) VALUES
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 4500000000000),
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Development', 1200000000000),
  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 5000000000000),
  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Development', 800000000000),
  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 1500000000000),
  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Development', 500000000000),
  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 2500000000000),
  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Development', 2000000000000);

-- County allocations
INSERT INTO budget_allocations (ministry_id, financial_year_id, vote_head, allocated_amount) VALUES
  ((SELECT id FROM ministries WHERE code = 'NCH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 150000000000),
  ((SELECT id FROM ministries WHERE code = 'NCE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 120000000000),
  ((SELECT id FROM ministries WHERE code = 'MCH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 180000000000),
  ((SELECT id FROM ministries WHERE code = 'KCH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Recurrent', 140000000000);

-- 4. disbursements (16 rows: 4 national * 4 quarters)
INSERT INTO disbursements (ministry_id, financial_year_id, quarter, amount_disbursed, cob_approved) VALUES
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q1', 1425000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q2', 1425000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q3', 1000000000000, FALSE),
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q4', 800000000000, FALSE),

  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q1', 1450000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q2', 1450000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q3', 1450000000000, FALSE),
  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q4', 1450000000000, FALSE),

  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q1', 500000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q2', 500000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q3', 500000000000, FALSE),
  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q4', 500000000000, FALSE),

  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q1', 1125000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q2', 1125000000000, TRUE),
  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q3', 0, FALSE),
  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2023/2024'), 'Q4', 0, FALSE);

-- 5. audit_reports (4 rows: 1 per national ministry for '2022/2023')
INSERT INTO audit_reports (ministry_id, financial_year_id, source_url, raw_pdf_path, raw_parsed_json, parsed_at) VALUES
  ((SELECT id FROM ministries WHERE code = 'MOH'), (SELECT id FROM financial_years WHERE label = '2022/2023'), 'https://oagkenya.go.ke/reports/2022_2023/moh.pdf', '/storage/oag/2022_2023_moh.pdf', NULL, '2024-01-15 09:00:00+03'),
  ((SELECT id FROM ministries WHERE code = 'MOE'), (SELECT id FROM financial_years WHERE label = '2022/2023'), 'https://oagkenya.go.ke/reports/2022_2023/moe.pdf', '/storage/oag/2022_2023_moe.pdf', NULL, '2024-01-15 09:00:00+03'),
  ((SELECT id FROM ministries WHERE code = 'MOF'), (SELECT id FROM financial_years WHERE label = '2022/2023'), 'https://oagkenya.go.ke/reports/2022_2023/mof.pdf', '/storage/oag/2022_2023_mof.pdf', NULL, '2024-01-15 09:00:00+03'),
  ((SELECT id FROM ministries WHERE code = 'MOI'), (SELECT id FROM financial_years WHERE label = '2022/2023'), 'https://oagkenya.go.ke/reports/2022_2023/moi.pdf', '/storage/oag/2022_2023_moi.pdf', NULL, '2024-01-15 09:00:00+03');

-- 6. audit_findings (8 rows: 2 per national ministry audit report)
INSERT INTO audit_findings (audit_report_id, finding_type, amount, description, status, repeat_flag) VALUES
  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOH') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Unsupported Expenditure', 5000000000, 'Procurement of medical supplies lacking proper supporting documents', 'unresolved', TRUE),
  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOH') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Under-absorption', NULL, 'Low utilization of donor-funded health project resources', 'resolved', FALSE),

  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOE') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Excessive Spending', 2500000000, 'Boarding school subsidy funds disbursed to non-existent schools', 'unresolved', TRUE),
  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOE') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Asset Mismanagement', NULL, 'Failure to maintain inventory of textbook distribution program', 'unresolved', FALSE),

  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOF') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Irregular Procurement', 1200000000, 'Single-source procurement of financial system upgrade license', 'resolved', FALSE),
  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOF') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Internal Control Failure', NULL, 'Unreconciled bank accounts and manual payroll adjustments', 'unresolved', FALSE),

  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOI') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Project Delay', 40000000000, 'Stalled road construction project despite full mobilization payment', 'unresolved', FALSE),
  ((SELECT id FROM audit_reports WHERE ministry_id = (SELECT id FROM ministries WHERE code = 'MOI') AND financial_year_id = (SELECT id FROM financial_years WHERE label = '2022/2023')), 'Unapproved Variation', NULL, 'Contract price variation exceeding the maximum limit of 15%', 'unresolved', FALSE);

-- 7. procurement_records (6 rows)
INSERT INTO procurement_records (ppra_reference, ministry_id, supplier_name, contract_value, award_date) VALUES
  ('PPRA/2023/MOH/1001', (SELECT id FROM ministries WHERE code = 'MOH'), 'Kenya Medical Supplies Agency (KEMSA)', 300000000, '2023-10-15'),
  ('PPRA/2023/MOE/2045', (SELECT id FROM ministries WHERE code = 'MOE'), 'Oxford University Press East Africa', 1500000000, '2023-11-20'),
  ('PPRA/2023/MOF/3004', (SELECT id FROM ministries WHERE code = 'MOF'), 'Safaricom PLC', 8500000000, '2024-02-10'),
  ('PPRA/2023/MOI/4008', (SELECT id FROM ministries WHERE code = 'MOI'), 'Heri Construction Ltd', 24000000000, '2024-04-05'),
  ('PPRA/2023/MOI/4099', (SELECT id FROM ministries WHERE code = 'MOI'), 'Mombasa Road Builders Ltd', 190000000000, '2024-06-25'),
  ('PPRA/2023/MOH/1089', (SELECT id FROM ministries WHERE code = 'MOH'), 'Nairobi Health Equipment Distributors', 50000000000, '2024-06-28');

-- 8. anomalies (3 rows)
INSERT INTO anomalies (type, severity, ministry_id, financial_year_id, description, sources, status, ai_reasoning) VALUES
  (
    'repeat_offender',
    'high',
    (SELECT id FROM ministries WHERE code = 'MOH'),
    (SELECT id FROM financial_years WHERE label = '2023/2024'),
    'Ministry of Health flagged for unresolved unsupported expenditure findings in successive audit reports.',
    ARRAY['audit_findings'],
    'open',
    'The ministry has repeatedly failed to address procurement documentation gaps highlighted by the OAG.'
  ),
  (
    'low_absorption',
    'critical',
    (SELECT id FROM ministries WHERE code = 'MOI'),
    (SELECT id FROM financial_years WHERE label = '2023/2024'),
    'Ministry of Infrastructure reported 0% disbursement absorption in Q3 and Q4 despite 100% allocation.',
    ARRAY['disbursements'],
    'escalated',
    'Zero utilization of infrastructure development budget in the second half of the fiscal year indicates severe project execution bottlenecks.'
  ),
  (
    'end_of_year_rush',
    'medium',
    (SELECT id FROM ministries WHERE code = 'MOI'),
    (SELECT id FROM financial_years WHERE label = '2023/2024'),
    'Spike in procurement contract awards in June 2024, immediately preceding the fiscal year-end.',
    ARRAY['procurement_records'],
    'open',
    'Awarding contracts within the final month of the financial year suggests potential budget dumping to exhaust remaining allocations.'
  );

-- 9. escalations (1 row)
INSERT INTO escalations (anomaly_id, target, status, content_hash) VALUES
  (
    (SELECT id FROM anomalies WHERE type = 'low_absorption' LIMIT 1),
    'EACC',
    'notified',
    'abc123def456'
  );

COMMIT;
