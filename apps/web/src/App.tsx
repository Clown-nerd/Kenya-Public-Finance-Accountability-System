import { useEffect, useState } from 'react';

interface ApiList<T> {
  data: T[];
  pagination: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
}

interface Ministry {
  id: number;
  name: string;
}

interface FinancialYear {
  id: number;
  label: string;
}

interface Allocation {
  ministry_id: number;
  allocated_amount: string;
}

interface Disbursement {
  ministry_id: number;
  amount_disbursed: string;
}

interface AuditReport {
  ministry_id: number | null;
}

interface Anomaly {
  id: number;
  rule_id: string;
  severity: string;
  ministry_id: number;
  ministry_name: string;
  financial_year_id: number;
  financial_year: string;
  description: string;
  status: string;
}

interface AnomalyDetail extends Anomaly {
  sources: string[];
  evidence_json: {
    references?: Array<{
      table: string;
      record_id: number;
      source_url: string | null;
      amount_kes: string | null;
    }>;
  };
}

interface OverviewData {
  ministries: Ministry[];
  years: FinancialYear[];
  allocations: Allocation[];
  disbursements: Disbursement[];
  reports: AuditReport[];
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}): ${url}`);
  }
  return (await response.json()) as T;
}

function formatKes(value: bigint): string {
  return `KES ${new Intl.NumberFormat('en-KE').format(value)}`;
}

function App() {
  const [tab, setTab] = useState<'overview' | 'anomalies'>('overview');
  const [overview, setOverview] = useState<OverviewData>();
  const [selectedYear, setSelectedYear] = useState('');
  const [demoMode, setDemoMode] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void Promise.all([
      getJson<ApiList<Ministry>>('/api/ministries?perPage=100'),
      getJson<ApiList<FinancialYear>>('/api/financial-years?perPage=100'),
      getJson<{ demo_mode: boolean }>('/api/meta'),
    ])
      .then(([ministries, years, metadata]) => {
        setDemoMode(metadata.demo_mode);
        const year = years.data[0]?.id.toString() ?? '';
        setSelectedYear(year);
        setOverview({
          ministries: ministries.data,
          years: years.data,
          allocations: [],
          disbursements: [],
          reports: [],
        });
      })
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : 'Unable to load data.',
        );
      });
  }, []);

  useEffect(() => {
    if (!selectedYear) return;
    void Promise.all([
      getJson<ApiList<Allocation>>(
        `/api/budget-allocations?yearId=${selectedYear}&perPage=100`,
      ),
      getJson<ApiList<Disbursement>>(
        `/api/disbursements?yearId=${selectedYear}&perPage=100`,
      ),
      getJson<ApiList<AuditReport>>(
        `/api/audit-reports?yearId=${selectedYear}&perPage=100`,
      ),
    ])
      .then(([allocations, disbursements, reports]) => {
        setOverview((current) =>
          current
            ? {
                ...current,
                allocations: allocations.data,
                disbursements: disbursements.data,
                reports: reports.data,
              }
            : current,
        );
      })
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : 'Unable to load data.',
        );
      });
  }, [selectedYear]);

  return (
    <main className="shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="KPFAS home">
          <span className="brand-mark">K</span>
          <span>
            <strong>KPFAS</strong>
            <small>Public finance explorer</small>
          </span>
        </a>
        <span className="header-note">Source-led. Built for human review.</span>
      </header>

      {demoMode && (
        <aside className="demo-banner" role="status">
          <strong>DEMO DATA</strong>
          <span>
            Synthetic example records are being shown. They are not real public
            finance data or findings.
          </span>
        </aside>
      )}

      <section className="intro">
        <p className="eyebrow">Kenya Public Finance Accountability System</p>
        <h1>Explore public-finance records</h1>
        <p>
          Browse source records and explainable indicators. Anomalies are
          signals for human review, not conclusions of wrongdoing.
        </p>
      </section>

      <nav className="tabs" aria-label="Main views">
        <button
          className={tab === 'overview' ? 'active' : ''}
          onClick={() => setTab('overview')}
        >
          Ministry overview
        </button>
        <button
          className={tab === 'anomalies' ? 'active' : ''}
          onClick={() => setTab('anomalies')}
        >
          Anomaly review
        </button>
      </nav>

      {error && <p className="error-message">{error}</p>}
      {!overview && !error && (
        <p className="loading">Loading source records…</p>
      )}
      {overview &&
        (tab === 'overview' ? (
          <Overview
            data={overview}
            selectedYear={selectedYear}
            onYearChange={setSelectedYear}
          />
        ) : (
          <AnomalyExplorer
            ministries={overview.ministries}
            years={overview.years}
          />
        ))}

      <footer>
        Indicators support review. Verify source records and context before
        drawing conclusions.
      </footer>
    </main>
  );
}

function Overview({
  data,
  selectedYear,
  onYearChange,
}: {
  data: OverviewData;
  selectedYear: string;
  onYearChange: (year: string) => void;
}) {
  const selectedLabel =
    data.years.find((year) => year.id.toString() === selectedYear)?.label ?? '';
  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">Ministry snapshot</p>
          <h2>Budget, disbursement and audit coverage</h2>
        </div>
        <label className="select-label">
          Financial year
          <select
            value={selectedYear}
            onChange={(event) => onYearChange(event.target.value)}
          >
            {data.years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {data.ministries.length === 0 ? (
        <div className="empty-state">
          No ministry source records are available.
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Ministry</th>
                <th scope="col">Budget allocation</th>
                <th scope="col">Disbursed</th>
                <th scope="col">Audit reports</th>
              </tr>
            </thead>
            <tbody>
              {data.ministries.map((ministry) => {
                const allocated = data.allocations
                  .filter((row) => row.ministry_id === ministry.id)
                  .reduce((sum, row) => sum + BigInt(row.allocated_amount), 0n);
                const disbursed = data.disbursements
                  .filter((row) => row.ministry_id === ministry.id)
                  .reduce((sum, row) => sum + BigInt(row.amount_disbursed), 0n);
                const reports = data.reports.filter(
                  (row) => row.ministry_id === ministry.id,
                ).length;
                return (
                  <tr key={ministry.id}>
                    <th scope="row">{ministry.name}</th>
                    <td>{formatKes(allocated)}</td>
                    <td>{formatKes(disbursed)}</td>
                    <td>{reports}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="table-note">
        {selectedLabel
          ? `Amounts are whole Kenyan shillings. Source records for ${selectedLabel}.`
          : 'Select a financial year to view available records.'}
      </p>
    </section>
  );
}

function AnomalyExplorer({
  ministries,
  years,
}: {
  ministries: Ministry[];
  years: FinancialYear[];
}) {
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [ministryId, setMinistryId] = useState('');
  const [yearId, setYearId] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<ApiList<Anomaly>>();
  const [selected, setSelected] = useState<AnomalyDetail>();
  const [error, setError] = useState('');
  const query = new URLSearchParams({ page: page.toString(), perPage: '25' });
  if (severity) query.set('severity', severity);
  if (status) query.set('status', status);
  if (ministryId) query.set('ministryId', ministryId);
  if (yearId) query.set('yearId', yearId);

  useEffect(() => {
    setSelected(undefined);
    setError('');
    void getJson<ApiList<Anomaly>>(`/api/anomalies?${query.toString()}`)
      .then(setResult)
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : 'Unable to load anomalies.',
        );
      });
  }, [page, severity, status, ministryId, yearId]);

  function showDetail(id: number) {
    setError('');
    void getJson<AnomalyDetail>(`/api/anomalies/${id}`)
      .then(setSelected)
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : 'Unable to load evidence.',
        );
      });
  }

  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">Explainable indicators</p>
          <h2>Anomaly review</h2>
        </div>
        {result && (
          <span className="result-count">
            {result.pagination.total} records
          </span>
        )}
      </div>
      <div className="filters" aria-label="Filter anomalies">
        <label>
          Severity
          <select
            value={severity}
            onChange={(event) => {
              setSeverity(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All severities</option>
            {['low', 'medium', 'high', 'critical'].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {['open', 'reviewed', 'escalated'].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ministry
          <select
            value={ministryId}
            onChange={(event) => {
              setMinistryId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All ministries</option>
            {ministries.map((ministry) => (
              <option key={ministry.id} value={ministry.id}>
                {ministry.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Financial year
          <select
            value={yearId}
            onChange={(event) => {
              setYearId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All years</option>
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="error-message">{error}</p>}
      <div className="review-layout">
        <div className="anomaly-list">
          {!result ? (
            <p className="loading">Loading indicators…</p>
          ) : result.data.length === 0 ? (
            <div className="empty-state">
              No indicators match these filters.
            </div>
          ) : (
            result.data.map((anomaly) => (
              <button
                className="anomaly-card"
                key={anomaly.id}
                onClick={() => showDetail(anomaly.id)}
              >
                <span className={`severity severity-${anomaly.severity}`}>
                  {anomaly.severity}
                </span>
                <strong>{anomaly.ministry_name}</strong>
                <span>
                  {anomaly.financial_year} · {anomaly.rule_id}
                </span>
                <span>{anomaly.description}</span>
              </button>
            ))
          )}
          {result && result.pagination.totalPages > 1 && (
            <div className="pagination">
              <button
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {result.pagination.totalPages}
              </span>
              <button
                disabled={page >= result.pagination.totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>

        <aside className="evidence-panel" aria-live="polite">
          {selected ? (
            <AnomalyEvidence anomaly={selected} />
          ) : (
            <>
              <p className="eyebrow">Evidence</p>
              <h3>Select an indicator</h3>
              <p>Structured source references and amounts will appear here.</p>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

function AnomalyEvidence({ anomaly }: { anomaly: AnomalyDetail }) {
  return (
    <div>
      <p className="eyebrow">Indicator evidence</p>
      <h3>{anomaly.ministry_name}</h3>
      <p>{anomaly.description}</p>
      <dl className="detail-list">
        <div>
          <dt>Rule</dt>
          <dd>{anomaly.rule_id}</dd>
        </div>
        <div>
          <dt>Financial year</dt>
          <dd>{anomaly.financial_year}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{anomaly.status}</dd>
        </div>
      </dl>
      <h4>Source records</h4>
      {anomaly.evidence_json.references?.length ? (
        <ul className="source-list">
          {anomaly.evidence_json.references.map((reference) => (
            <li key={`${reference.table}-${reference.record_id}`}>
              <span>
                {reference.table} #{reference.record_id}
                {reference.amount_kes
                  ? ` · ${formatKes(BigInt(reference.amount_kes))}`
                  : ''}
              </span>
              {reference.source_url && (
                <a href={reference.source_url} target="_blank" rel="noreferrer">
                  View source
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>No structured source references were attached.</p>
      )}
      {anomaly.sources.length > 0 && (
        <>
          <h4>Source links</h4>
          <ul className="source-list">
            {anomaly.sources.map((source) => (
              <li key={source}>
                <a href={source} target="_blank" rel="noreferrer">
                  {source}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default App;
