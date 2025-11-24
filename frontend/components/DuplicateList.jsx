export default function DuplicateList({ groups = [], selected = [], setSelected }) {
  const toggle = (id) => {
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id))
    else setSelected([...selected, id])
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
                <div className="sd-file-name">{f.name || '(unnamed file)'}</div>
                <div className="sd-file-meta">{f.size || 'n/a'} bytes</div>
              </div>
              <div>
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
