import { useEffect, useState } from 'react';
import { BellRing, CircleAlert, Info, Megaphone, Plus, Trash, TriangleAlert } from 'lucide-react';
import { adminAnnouncementsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import ConfirmDialog from '../components/ConfirmDialog';
import { BlockSkeleton, EmptyState, ErrorState } from '../components/DataStates';
import StatusPill from '../components/StatusPill';
import { shortDateTime } from '../consoleUtils';
import { useConsole } from '../ConsoleContext';

const BLANK = { message: '', messageHi: '', severity: 'info', link: '', startsAt: '', endsAt: '', active: true };
const SEVERITY_ICON = { info: Info, warning: TriangleAlert, critical: CircleAlert };

const toLocalInput = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
const toIso = (local) => (local ? new Date(local).toISOString() : null);

// What the passenger sees, rendered from the same fields the form edits.
function StripPreview({ draft }) {
  const Icon = SEVERITY_ICON[draft.severity] ?? Info;
  return (
    <div className="cx-preview">
      <p className="eyebrow">Passenger preview</p>
      <div className={`cx-strip cx-strip-${draft.severity}`}>
        <Icon size={16} aria-hidden="true" />
        <div className="cx-strip-text">
          <span>{draft.message || 'Your message appears here, in the strip above the search form.'}</span>
          {draft.messageHi && (
            <span lang="hi" className="devanagari cx-strip-hi">
              {draft.messageHi}
            </span>
          )}
        </div>
        {draft.link && <span className="cx-strip-link">Details →</span>}
      </div>
      {!draft.active && <p className="small muted cx-preview-note">Inactive — passengers will not see this until you activate it.</p>}
    </div>
  );
}

export default function AnnouncementsPage() {
  const { toast } = useConsole();
  const { data, loading, error, reload } = useApi((signal) => adminAnnouncementsApi.list(signal), []);
  const [draft, setDraft] = useState(BLANK);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const items = data?.items ?? (Array.isArray(data) ? data : []);

  useEffect(() => {
    if (editingId && !items.some((item) => item.id === editingId)) {
      setEditingId(null);
      setDraft(BLANK);
    }
  }, [items, editingId]);

  const edit = (item) => {
    setEditingId(item.id);
    setDraft({
      message: item.message ?? '',
      messageHi: item.messageHi ?? '',
      severity: item.severity ?? 'info',
      link: item.link ?? '',
      startsAt: toLocalInput(item.startsAt),
      endsAt: toLocalInput(item.endsAt),
      active: Boolean(item.active),
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (draft.message.trim().length < 8) {
      toast.error('The message needs at least 8 characters.');
      return;
    }
    setBusy(true);
    const payload = {
      ...draft,
      message: draft.message.trim(),
      messageHi: draft.messageHi.trim(),
      startsAt: toIso(draft.startsAt),
      endsAt: toIso(draft.endsAt),
    };
    try {
      if (editingId) await adminAnnouncementsApi.update(editingId, payload);
      else await adminAnnouncementsApi.create(payload);
      toast.success(editingId ? 'Announcement updated' : 'Announcement published');
      setDraft(BLANK);
      setEditingId(null);
      reload();
    } catch (err) {
      toast.error(err.message ?? 'Could not save the announcement');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (item) => {
    try {
      await adminAnnouncementsApi.update(item.id, { active: !item.active });
      toast.success(`${item.active ? 'Hidden from' : 'Shown to'} passengers`);
      reload();
    } catch (err) {
      toast.error(err.message ?? 'Could not change visibility');
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await adminAnnouncementsApi.remove(deleteTarget.id);
      toast.success('Announcement deleted');
      setDeleteTarget(null);
      reload();
    } catch (err) {
      toast.error(err.message ?? 'Could not delete');
    } finally {
      setBusy(false);
    }
  };

  const set = (key) => (event) =>
    setDraft((current) => ({ ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));

  return (
    <div className="cx-page cx-grid cx-grid-2-1 cx-announce-grid">
      <section className="cx-table-card">
        <header className="cx-section-head">
          <h2 className="card-title">
            <Megaphone size={16} aria-hidden="true" /> Live and scheduled
          </h2>
          <div className="spacer" />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setEditingId(null);
              setDraft(BLANK);
            }}
          >
            <Plus size={15} aria-hidden="true" /> New announcement
          </button>
        </header>
        {loading && !data && <BlockSkeleton height={240} label="Loading announcements" />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load announcements" />}
        {!error && data && !items.length && (
          <EmptyState icon={BellRing} title="No announcements yet" hint="Publish one to show a strip above the passenger search form." />
        )}
        {!error && items.length > 0 && (
          <ul className="cx-announce-list">
            {items.map((item) => (
              <li key={item.id} className={`cx-announce${editingId === item.id ? ' is-editing' : ''}${item.active ? '' : ' is-inactive'}`}>
                <div className="cx-announce-head">
                  <StatusPill value={item.severity} kind="severity" />
                  <span className={`badge ${item.active ? 'badge-success' : 'badge-neutral'}`}>{item.active ? 'Active' : 'Inactive'}</span>
                  <div className="spacer" />
                  <span className="small muted nowrap">
                    {item.startsAt ? shortDateTime(item.startsAt) : 'always'} → {item.endsAt ? shortDateTime(item.endsAt) : 'no end'}
                  </span>
                </div>
                <p className="cx-announce-message">{item.message}</p>
                {item.messageHi && (
                  <p lang="hi" className="devanagari cx-announce-hi">
                    {item.messageHi}
                  </p>
                )}
                <div className="cx-announce-foot">
                  <span className="small muted">
                    by <span className="mono">{item.createdBy ?? 'staff'}</span> · updated {shortDateTime(item.updatedAt)}
                  </span>
                  <div className="spacer" />
                  <button type="button" className="btn btn-link small" onClick={() => toggleActive(item)}>
                    {item.active ? 'Hide' : 'Activate'}
                  </button>
                  <button type="button" className="btn btn-link small" onClick={() => edit(item)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-link small cx-danger-link" onClick={() => setDeleteTarget(item)}>
                    <Trash size={13} aria-hidden="true" /> Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card cx-card cx-form-card">
        <header className="card-header">
          <h2 className="card-title">{editingId ? 'Edit announcement' : 'New announcement'}</h2>
          {editingId && (
            <button
              type="button"
              className="btn btn-link small"
              onClick={() => {
                setEditingId(null);
                setDraft(BLANK);
              }}
            >
              Cancel edit
            </button>
          )}
        </header>
        <form className="card-body stack" onSubmit={submit}>
          <StripPreview draft={draft} />

          <label className="field">
            <span className="field-label">
              Message <span className="required">*</span>
            </span>
            <textarea className="textarea" rows={3} value={draft.message} onChange={set('message')} maxLength={220} required />
            <span className="field-hint">{220 - draft.message.length} characters left. Keep it to one sentence.</span>
          </label>

          <label className="field">
            <span className="field-label">Message (Hindi)</span>
            <textarea className="textarea devanagari" lang="hi" rows={2} value={draft.messageHi} onChange={set('messageHi')} maxLength={260} />
          </label>

          <div className="form-grid">
            <label className="field">
              <span className="field-label">Severity</span>
              <select className="select" value={draft.severity} onChange={set('severity')}>
                <option value="info">Info — neutral notice</option>
                <option value="warning">Warning — disruption likely</option>
                <option value="critical">Critical — service affected now</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Link (optional)</span>
              <input className="input" value={draft.link} onChange={set('link')} placeholder="/train-list" />
            </label>
            <label className="field">
              <span className="field-label">Shows from</span>
              <input className="input" type="datetime-local" value={draft.startsAt} onChange={set('startsAt')} />
            </label>
            <label className="field">
              <span className="field-label">Shows until</span>
              <input className="input" type="datetime-local" value={draft.endsAt} onChange={set('endsAt')} />
            </label>
          </div>

          <label className="check">
            <input type="checkbox" checked={draft.active} onChange={set('active')} />
            Active — passengers see this inside the window above
          </label>

          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : editingId ? 'Save changes' : 'Publish announcement'}
          </button>
        </form>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this announcement?"
        intro={deleteTarget?.message}
        confirmLabel="Delete"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      >
        <ul className="cx-consequence">
          <li>
            <span>Passengers</span>
            <strong>{deleteTarget?.active ? 'stop seeing this strip immediately' : 'are not seeing it now'}</strong>
          </li>
          <li className="cx-consequence-total">
            <span>Recovery</span>
            <strong>none — it is removed, not archived</strong>
          </li>
        </ul>
      </ConfirmDialog>
    </div>
  );
}
