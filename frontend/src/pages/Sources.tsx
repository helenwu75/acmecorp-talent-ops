import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { ApiError, download } from '../api'
import { Button, DataTable, Dot, ErrorNote, PageHeader, Panel, QueryState, Section, Stats, type Column } from '../components/ui'
import { dateTime, num } from '../format'
import { useReset, useUpload } from '../mutations'
import type { SourceFile, UploadError } from '../types'
import { useApi, useViewer } from '../hooks'

const ERROR_COLUMNS: Column<UploadError & { i: number }>[] = [
  { key: 'row', header: 'Row', align: 'right', render: (e) => e.row ?? '—' },
  { key: 'column', header: 'Column', render: (e) => <span className="font-mono text-[12px]">{e.column ?? '—'}</span> },
  { key: 'message', header: 'Problem', render: (e) => e.message },
]

function IssueLinks({ ids, linked = true }: { ids: string[]; linked?: boolean }) {
  if (ids.length === 0) return <p className="text-muted">None</p>
  return (
    <ul className="space-y-1">
      {ids.slice(0, 12).map((id) => (
        <li key={id}>
          {linked ? (
            <Link to={`/reconciliation/${encodeURIComponent(id)}?status=all`} className="font-mono text-[12px] text-accent underline-offset-4 hover:underline">
              {id}
            </Link>
          ) : (
            <span className="font-mono text-[12px] text-ink-2">{id}</span>
          )}
        </li>
      ))}
      {ids.length > 12 && <li className="text-muted">+{ids.length - 12} more</li>}
    </ul>
  )
}

export default function SourcesPage() {
  const query = useApi<{ files: SourceFile[] }>('/sources')
  const viewer = useViewer()
  const canUpload = viewer.role === 'people_ops' || viewer.role === 'recruiting'
  const upload = useUpload()
  const reset = useReset()
  const input = useRef<HTMLInputElement>(null)
  const [target, setTarget] = useState<string | null>(null)

  const errors = upload.error instanceof ApiError && upload.error.status === 422 ? ((upload.error.body as { errors?: UploadError[] } | null)?.errors ?? []) : []

  const columns: Column<SourceFile>[] = [
    { key: 'file', header: 'File', render: (f) => <span className="font-mono text-[12px]">{f.file}</span>, sortValue: (f) => f.file },
    { key: 'rows', header: 'Rows', align: 'right', render: (f) => (f.kind === 'csv' ? num(f.rows) : '—'), sortValue: (f) => f.rows },
    { key: 'sha', header: 'SHA-256', render: (f) => <span className="font-mono text-[12px] text-muted">{f.sha256.slice(0, 12)}</span> },
    { key: 'loaded', header: 'Loaded', render: (f) => dateTime(f.uploaded_at ?? f.loaded_at), className: 'whitespace-nowrap' },
    {
      key: 'origin',
      header: 'Version',
      render: (f) => (f.origin === 'uploaded' ? <Dot tone="accent">Uploaded</Dot> : <Dot tone="muted">Original</Dot>),
      sortValue: (f) => f.origin,
    },
    { key: 'issues', header: 'Open issues', align: 'right', render: (f) => num(f.open_issues), sortValue: (f) => f.open_issues },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (f) =>
        canUpload && (
          <span className="flex justify-end gap-1">
            <Button variant="ghost" onClick={() => void download(`/sources/${f.file}`, viewer, f.file.split('/').pop() ?? f.file)}>
              Download
            </Button>
            <Button
              variant="ghost"
              disabled={upload.isPending}
              onClick={() => {
                setTarget(f.file)
                upload.reset()
                input.current?.click()
              }}
            >
              Replace
            </Button>
          </span>
        ),
      className: 'py-0.5 align-middle',
    },
  ]

  return (
    <div className="space-y-8">
      <PageHeader
        title="Sources"
        meta={query.data && <Stats items={[[num(query.data.files.length), 'files'], [num(query.data.files.filter((f) => f.origin === 'uploaded').length), 'replaced']]} />}
        actions={
          viewer.role === 'people_ops' && (
            <Button
              disabled={reset.isPending}
              onClick={() => {
                if (window.confirm('Restore the original files and clear all decisions?')) {
                  upload.reset()
                  reset.mutate(true)
                }
              }}
            >
              Restore originals
            </Button>
          )
        }
      />
      <input
        ref={input}
        type="file"
        accept=".csv,.txt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f && target) upload.mutate({ file: target, upload: f })
          e.target.value = ''
        }}
      />

      {upload.isPending && <p className="text-muted">Checking {target}…</p>}
      {upload.isSuccess && (
        <Section title={`Replaced ${upload.data.file}`} aside={`${num(upload.data.open_total)} open issues now`}>
          <Panel className="grid gap-6 px-4 py-4 sm:grid-cols-2">
            <div>
              <div className="mb-2 font-medium">
                New <span className="font-mono text-[12px] text-muted">{upload.data.added.length}</span>
              </div>
              <IssueLinks ids={upload.data.added} />
            </div>
            <div>
              <div className="mb-2 font-medium">
                Cleared <span className="font-mono text-[12px] text-muted">{upload.data.cleared.length}</span>
              </div>
              <IssueLinks ids={upload.data.cleared} linked={false} />
            </div>
          </Panel>
        </Section>
      )}
      {upload.isError && (
        <Section title={`Rejected ${target ?? ''}`} aside="Nothing changed">
          {errors.length > 0 ? (
            <Panel>
              <DataTable columns={ERROR_COLUMNS} rows={errors.map((e, i) => ({ ...e, i }))} rowKey={(e) => String(e.i)} />
            </Panel>
          ) : (
            <ErrorNote>{upload.error.message}</ErrorNote>
          )}
        </Section>
      )}

      <Panel>
        <QueryState query={query}>{(d) => <DataTable columns={columns} rows={d.files} rowKey={(f) => f.file} />}</QueryState>
      </Panel>
    </div>
  )
}
