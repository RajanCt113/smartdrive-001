import useSWR from 'swr';
const fetcher = (url) => fetch(url).then((r) => r.json());

export default function Deleted() {
  const { data, error } = useSWR('/api/deleted?limit=200', fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });

  const items = Array.isArray(data?.items) ? data.items : [];

  return (
    <div className="sd-root">
      <div className="sd-card">
        <div className="sd-header">
          <div>
            <h1 className="sd-title">Deleted Items</h1>
            <p className="sd-subtitle">Recently deleted file IDs from cleanup jobs.</p>
          </div>
          <div className="sd-actions">
            <a className="sd-primary-btn" href="/">Back to Home</a>
          </div>
        </div>

        {!data && !error ? (
          <div className="sd-loading">Loading deleted items...</div>
        ) : items.length === 0 ? (
          <div className="sd-empty-state">No deletions recorded yet.</div>
        ) : (
          <div style={{ marginTop: 12 }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: '2fr 1fr 1fr',
              gap: 8,
              padding: '8px 0',
              color: '#9aa3bf',
              borderBottom: '1px solid #1f2937'
            }}>
              <div>File ID</div>
              <div>Deleted At</div>
              <div>Open</div>
            </div>

            {items.map((it) => (
              <div key={it.id} style={{
                display: 'grid',
                gridTemplateColumns: '2fr 1fr 1fr',
                gap: 8,
                padding: '10px 0',
                borderBottom: '1px dashed #1f2937'
              }}>
                <div style={{ wordBreak: 'break-all', color: '#e5e7eb' }}>{it.id}</div>
                <div style={{ color: '#b0b8d8' }}>
                  {it.time ? new Date(it.time * 1000).toLocaleString() : 'Unknown'}
                </div>
                <div>
                  <a
                    className="sd-primary-btn"
                    href={`https://drive.google.com/file/d/${it.id}/view`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
