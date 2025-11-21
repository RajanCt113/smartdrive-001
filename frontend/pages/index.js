import useSWR from 'swr'
import { useState } from 'react'
import DuplicateList from '../components/DuplicateList'

const fetcher = (url) => fetch(url).then((r) => r.json())

export default function Home() {
  const { data, mutate } = useSWR('/api/scan', fetcher)
  const [selected, setSelected] = useState([])
  const [email, setEmail] = useState('')

  const scan = async () => {
    const res = await fetch('http://localhost:8000/scan')
    const json = await res.json()
    mutate(json, false)
  }

  const deleteSelected = async () => {
    if (!selected.length) {
      alert('Select at least one file to delete')
      return
    }

    await fetch('http://localhost:8000/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_ids: selected, notify_email: email || null }),
    })
    alert('Delete request sent')
    setSelected([])
    scan()
  }

  const groups = data ? Object.values(data.duplicate_groups || {}) : []

  return (
    <div className="sd-root">
      <div className="sd-card">
        <div className="sd-header">
          <div>
            <div className="sd-title">SmartDrive Duplicate Cleaner</div>
            <div className="sd-subtitle">
              Scan your Google Drive for exact duplicate files and clean them up safely.
            </div>
          </div>
          <button className="sd-primary-btn" onClick={scan}>
            Scan Drive
          </button>
        </div>

        <div className="sd-groups">
          {groups.length ? (
            <DuplicateList groups={groups} selected={selected} setSelected={setSelected} />
          ) : (
            <div className="sd-empty-state">
              No duplicate groups yet. Click <strong>Scan Drive</strong> to analyze your files.
            </div>
          )}
        </div>

        <div className="sd-controls">
          <input
            className="sd-input"
            placeholder="Notification email (optional)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="sd-danger-btn" onClick={deleteSelected}>
            Delete Selected
          </button>
        </div>
      </div>
    </div>
  )
}
