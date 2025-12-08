export default function DuplicateList({ groups = [], selected = [], setSelected }) {
  const toggle = (id) => {
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id))
    else setSelected([...selected, id])
  }

  const fileIcon = (mime) => {
    if (!mime) return '📄'
    if (mime.startsWith('image/')) return '🖼️'
    if (mime.startsWith('video/')) return '🎬'
    if (mime.startsWith('audio/')) return '🎵'
    if (mime === 'application/pdf') return '📕'
    if (mime.includes('sheet') || mime.includes('spreadsheet')) return '📊'
    if (mime.includes('presentation') || mime.includes('powerpoint')) return '📽️'
    if (mime.includes('zip') || mime.includes('compressed') || mime.includes('rar')) return '🗜️'
    return '📄'
  }

  return (
    <div>
      {groups.map((group, i) => (
        <div key={i} className="sd-group-card">
          <div className="sd-group-header">
            <div className="sd-group-title">Group {i + 1}</div>
            <div className="sd-file-meta">{group.length} file(s)</div>
          </div>
          {group.map((f) => (
            <div key={f.id} className="sd-file-row">
              <div>
                <div className="sd-file-name"><span style={{marginRight: 8}}>{fileIcon(f.mimeType)}</span>{f.name || '(unnamed file)'}</div>
                <div className="sd-file-meta">{f.size || 'n/a'} bytes{f.mimeType ? ` · ${f.mimeType}` : ''}</div>
              </div>
              <div className="sd-file-actions">
                <a
                  href={`https://drive.google.com/file/d/${f.id}/preview`}
                  className="sd-primary-btn"
                  style={{ marginRight: 8 }}
                  title="Preview in Google Drive"
                  aria-label="Preview in Google Drive"
                >
                  Preview
                </a>
                <input
                  type="checkbox"
                  checked={selected.includes(f.id)}
                  onChange={() => toggle(f.id)}
                />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
