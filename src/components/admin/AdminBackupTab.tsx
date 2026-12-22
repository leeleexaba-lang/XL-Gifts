import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react';

interface AdminBackupTabProps {
  adminToken: string;
  onRestored?: () => Promise<void> | void;
}

interface BackupSummary {
  valid: boolean;
  dryRun: boolean;
  totalDocuments: number;
  existingDocuments: number;
  newDocuments: number;
  restoredDocuments?: number;
  collections: Record<string, number>;
  exportedAtIso: string | null;
}

interface BackupArchiveStatus {
  id: string;
  kind: 'manual' | 'scheduled';
  status: 'running' | 'completed' | 'failed' | 'incomplete' | string;
  createdAtIso: string;
  updatedAtIso: string;
  completedAtIso?: string;
  runId: string;
  chunkCount?: number;
  integritySha256?: string;
  documentCount?: number;
  counts?: Record<string, number>;
  exportedAtIso?: string;
  sizeBytes?: number;
  envelopeCreatedAtIso?: string;
  errorCategory?: string;
  actorHash?: string;
}

interface BackupRunRecord {
  id: string;
  kind: 'manual' | 'scheduled';
  status: 'running' | 'completed' | 'failed' | 'incomplete';
  startedAtIso: string;
  completedAtIso?: string;
  archiveId?: string;
  documentCount?: number;
  chunkCount?: number;
  sizeBytes?: number;
  errorCategory?: string;
}

interface BackupStatusData {
  schedule: {
    enabled: boolean;
    intervalHours: number;
    retentionCount: number;
    passphraseConfigured: boolean;
  };
  storeKind: 'firestore' | 'local' | string;
  lastCompletedAtIso: string | null;
  latestRun: BackupRunRecord | null;
  runs: BackupRunRecord[];
  archives: BackupArchiveStatus[];
  retentionPolicy: string;
}

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof file.text === 'function') {
      file.text().then(resolve).catch(reject);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Unable to read the selected backup file.'));
    reader.readAsText(file);
  });
}

function formatBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Never';
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleString('en-ZA');
}

function downloadJsonFile(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AdminBackupTab({ adminToken, onRestored }: AdminBackupTabProps) {
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMsg, setExportMsg] = useState('');
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [validation, setValidation] = useState<BackupSummary | null>(null);
  const [validatedFileSignature, setValidatedFileSignature] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState('');
  const [restoreSummary, setRestoreSummary] = useState<BackupSummary | null>(null);
  const [error, setError] = useState('');

  const [backupStatus, setBackupStatus] = useState<BackupStatusData | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [archivePassphrase, setArchivePassphrase] = useState('');
  const [archiveConfirmation, setArchiveConfirmation] = useState('');
  const [archiveBusy, setArchiveBusy] = useState('');
  const [archiveMsg, setArchiveMsg] = useState('');
  const [archiveError, setArchiveError] = useState('');

  const loadStatus = useCallback(async () => {
    setStatusBusy(true);
    try {
      const res = await fetch('/api/admin/backup/status', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as BackupStatusData & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load backup archive status.');
      }
      setBackupStatus(data);
      setArchiveError('');
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Unable to load backup status.');
    } finally {
      setStatusBusy(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const currentFileSignature = backupFile
    ? `${backupFile.name}:${backupFile.size}:${backupFile.lastModified}`
    : '';

  const request = async (endpoint: string, body: Record<string, unknown>) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      summary?: BackupSummary;
      fileName?: string;
      envelope?: unknown;
      archive?: BackupArchiveStatus;
      integrityVerified?: boolean;
    };
    if (!res.ok) {
      throw new Error(data.error || 'The backup request could not be completed.');
    }
    return data;
  };

  const handleExport = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setExportMsg('');
    if (exportPassphrase.length < 12) {
      setError('Choose a backup passphrase of at least 12 characters. It is never stored by XL Media.');
      return;
    }
    setExportBusy(true);
    try {
      const data = await request('/api/admin/backup/export', {
        passphrase: exportPassphrase,
      });
      if (!data.envelope || !data.fileName) throw new Error('Backup export returned no file.');
      downloadJsonFile(data.envelope, data.fileName);
      setExportPassphrase('');
      setExportMsg(
        `Encrypted backup downloaded and stored privately (${data.summary?.totalDocuments ?? 0} document(s)). Store the file and passphrase separately and privately — the file contains customer, order, proof and settings data.`,
      );
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export backup.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleCreateArchive = async (e: FormEvent) => {
    e.preventDefault();
    setArchiveError('');
    setArchiveMsg('');
    if (archivePassphrase.length < 12) {
      setArchiveError(
        'Choose a backup passphrase of at least 12 characters for the stored archive. It is never stored or logged.',
      );
      return;
    }
    setArchiveBusy('create');
    try {
      const data = await request('/api/admin/backup/archives', {
        passphrase: archivePassphrase,
      });
      setArchivePassphrase('');
      setArchiveMsg(
        `Private backup archive stored (${data.archive?.documentCount ?? data.summary?.totalDocuments ?? 0} document(s)). Keep the passphrase safe — it is required to verify or restore this archive.`,
      );
      await loadStatus();
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Unable to create stored archive.');
    } finally {
      setArchiveBusy('');
    }
  };

  const handleArchiveExport = async (archive: BackupArchiveStatus) => {
    setArchiveError('');
    setArchiveMsg('');
    setArchiveBusy(`${archive.id}:export`);
    try {
      const data = await request(
        `/api/admin/backup/archives/${encodeURIComponent(archive.id)}/export`,
        {},
      );
      if (!data.envelope || !data.fileName) {
        throw new Error('Stored archive export returned no file.');
      }
      downloadJsonFile(data.envelope, data.fileName);
      setArchiveMsg(
        `Encrypted archive ${archive.id} downloaded (${data.summary?.totalDocuments ?? 0} document(s)).`,
      );
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Unable to download stored archive.');
    } finally {
      setArchiveBusy('');
    }
  };

  const handleArchiveVerify = async (archive: BackupArchiveStatus) => {
    setArchiveError('');
    setArchiveMsg('');
    if (archivePassphrase.length < 12) {
      setArchiveError(
        'Enter the archive passphrase (minimum 12 characters) before verifying a stored archive.',
      );
      return;
    }
    setArchiveBusy(`${archive.id}:verify`);
    try {
      const data = await request(
        `/api/admin/backup/archives/${encodeURIComponent(archive.id)}/verify`,
        { passphrase: archivePassphrase },
      );
      setArchiveMsg(
        `Archive ${archive.id} integrity verified and dry-run passed: ${data.summary?.totalDocuments ?? 0} document(s). No live data was changed.`,
      );
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Unable to verify stored archive.');
    } finally {
      setArchiveBusy('');
    }
  };

  const handleArchiveRestore = async (archive: BackupArchiveStatus) => {
    setArchiveError('');
    setArchiveMsg('');
    if (archivePassphrase.length < 12) {
      setArchiveError('Enter the archive passphrase before restoring a stored archive.');
      return;
    }
    if (archiveConfirmation !== 'RESTORE XL MEDIA') {
      setArchiveError('Type "RESTORE XL MEDIA" exactly to confirm the stored archive restore.');
      return;
    }
    setArchiveBusy(`${archive.id}:restore`);
    try {
      const data = await request(
        `/api/admin/backup/archives/${encodeURIComponent(archive.id)}/restore`,
        { passphrase: archivePassphrase, confirmation: archiveConfirmation },
      );
      setArchiveMsg(
        `Stored archive ${archive.id} restored: ${data.summary?.restoredDocuments ?? data.summary?.totalDocuments ?? 0} document(s) written. No live documents were bulk-deleted.`,
      );
      setArchiveConfirmation('');
      setArchivePassphrase('');
      await loadStatus();
      if (onRestored) await onRestored();
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Unable to restore stored archive.');
    } finally {
      setArchiveBusy('');
    }
  };

  const handleArchiveDelete = async (archive: BackupArchiveStatus) => {
    const confirmed =
      typeof window !== 'undefined' &&
      window.confirm(
        `Delete stored backup archive ${archive.id}? Its encrypted chunks will be removed permanently.`,
      );
    if (!confirmed) return;
    setArchiveError('');
    setArchiveMsg('');
    setArchiveBusy(`${archive.id}:delete`);
    try {
      const res = await fetch(
        `/api/admin/backup/archives/${encodeURIComponent(archive.id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        deletedChunks?: number;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to delete stored archive.');
      }
      setArchiveMsg(
        `Archive ${archive.id} deleted (${data.deletedChunks ?? 0} chunk(s) removed).`,
      );
      await loadStatus();
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Unable to delete stored archive.');
    } finally {
      setArchiveBusy('');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setBackupFile(file);
    setValidation(null);
    setValidatedFileSignature('');
    setConfirmation('');
    setRestoreMsg('');
    setRestoreSummary(null);
    setError('');
  };

  const handleValidate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setRestoreMsg('');
    setRestoreSummary(null);
    if (!backupFile) {
      setError('Select an encrypted XL Media backup JSON file first.');
      return;
    }
    if (!restorePassphrase) {
      setError('Enter the backup passphrase used when the file was exported.');
      return;
    }
    setRestoreBusy(true);
    try {
      const fileText = await readFileText(backupFile);
      const data = await request('/api/admin/backup/validate', {
        file: fileText,
        passphrase: restorePassphrase,
      });
      if (!data.summary) throw new Error('Validation returned no summary.');
      setValidation(data.summary);
      setValidatedFileSignature(currentFileSignature);
      setRestoreMsg(
        'Dry-run validation passed. No live data was changed. Review the summary and then type the confirmation phrase to restore.',
      );
    } catch (err) {
      setValidation(null);
      setValidatedFileSignature('');
      setError(err instanceof Error ? err.message : 'Backup validation failed.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleRestore = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setRestoreMsg('');
    if (!backupFile || !validation || validatedFileSignature !== currentFileSignature) {
      setError('Validate the selected backup file first.');
      return;
    }
    if (confirmation !== 'RESTORE XL MEDIA') {
      setError('Type "RESTORE XL MEDIA" exactly to confirm the restore.');
      return;
    }
    setRestoreBusy(true);
    try {
      const fileText = await readFileText(backupFile);
      const data = await request('/api/admin/backup/restore', {
        file: fileText,
        passphrase: restorePassphrase,
        confirmation,
      });
      if (!data.summary) throw new Error('Restore returned no summary.');
      setRestoreSummary(data.summary);
      setRestoreMsg(
        `Restore complete: ${data.summary.restoredDocuments ?? data.summary.totalDocuments} backup document(s) written. Backup documents replaced matching live records; newer live documents were not deleted automatically.`,
      );
      setConfirmation('');
      if (onRestored) await onRestored();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore backup.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const schedule = backupStatus?.schedule;

  return (
    <div className="space-y-6 max-w-4xl text-[13px]">
      <div className="bg-[#F7F3EA] border border-[#C6AB74] p-4 leading-relaxed text-[#17233C]">
        <strong className="font-semibold">Private administrator backups.</strong> Exports are
        encrypted with AES-256-GCM from a passphrase you enter. The passphrase is never stored or
        recoverable. Keep the backup file and passphrase private and separate. Stored archives live
        in private Firestore collections that are never readable by browsers, and are excluded from
        backup payloads so backups never recursively contain other backups. Restore requires an
        integrity check, decryption and the exact confirmation phrase, and never bulk-deletes live
        documents.
      </div>

      {error && (
        <p role="alert" className="bg-red-50 border border-red-200 px-4 py-3 text-red-800">
          {error}
        </p>
      )}

      {/* Stored private archives */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
              Stored private archives &amp; backup schedule
            </h3>
            <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
              Completed backups are also stored as encrypted chunks in private server-managed
              collections. Scheduled backups only run while the server instance is awake (free-tier
              Render services sleep when idle).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={statusBusy}
            className="inline-flex items-center gap-2 px-3 min-h-[36px] border border-[#17233C] text-[#17233C] text-[12px] font-medium disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{statusBusy ? 'Refreshing…' : 'Refresh status'}</span>
          </button>
        </div>

        {archiveError && (
          <p role="alert" className="bg-red-50 border border-red-200 px-3 py-2 text-red-800">
            {archiveError}
          </p>
        )}
        {archiveMsg && (
          <p role="status" className="bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 leading-relaxed">
            {archiveMsg}
          </p>
        )}

        {backupStatus && (
          <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 space-y-1 text-[12px]">
            <p className="font-semibold text-[#17233C]">Schedule &amp; status</p>
            <p className="text-slate-700">
              Automatic schedule:{' '}
              <strong>{schedule?.enabled ? 'Enabled' : 'Disabled'}</strong> · Interval:{' '}
              {schedule?.intervalHours ?? 24}h · Retain newest {schedule?.retentionCount ?? 7}{' '}
              archive(s) · Scheduler passphrase:{' '}
              {schedule?.passphraseConfigured ? 'configured' : 'not configured'}
            </p>
            <p className="text-slate-700">
              Store: <span className="font-mono">{backupStatus.storeKind}</span> · Last completed
              backup: {formatDateTime(backupStatus.lastCompletedAtIso)}
            </p>
            {backupStatus.latestRun && (
              <p className="text-slate-700">
                Latest run: <span className="font-mono">{backupStatus.latestRun.kind}</span> ·{' '}
                {backupStatus.latestRun.status} · started{' '}
                {formatDateTime(backupStatus.latestRun.startedAtIso)}
                {backupStatus.latestRun.errorCategory
                  ? ` · reason: ${backupStatus.latestRun.errorCategory}`
                  : ''}
              </p>
            )}
            <p className="text-slate-500">{backupStatus.retentionPolicy}</p>
          </div>
        )}

        <form
          onSubmit={handleCreateArchive}
          className="border border-[#E5E7EB] p-4 space-y-3"
        >
          <p className="font-semibold text-[#17233C] text-[13px]">
            Create a stored private archive now
          </p>
          <div>
            <label htmlFor="archive-pass" className="block text-[12px] font-medium mb-1">
              Archive passphrase (minimum 12 characters; not stored)
            </label>
            <input
              id="archive-pass"
              type="password"
              autoComplete="new-password"
              value={archivePassphrase}
              onChange={(e) => {
                setArchivePassphrase(e.target.value);
                setArchiveConfirmation('');
              }}
              className="w-full border border-[#D1D5DB] px-3 py-2"
            />
          </div>
          <button
            type="submit"
            disabled={archiveBusy === 'create'}
            className="inline-flex items-center gap-2 px-4 min-h-[40px] bg-[#17233C] text-white text-[12px] font-medium disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{archiveBusy === 'create' ? 'Creating archive…' : 'Create stored archive'}</span>
          </button>
        </form>

        {backupStatus && (
          <div className="space-y-3">
            <p className="text-[12px] font-semibold text-[#17233C]">
              Stored archives ({backupStatus.archives.length})
            </p>
            {backupStatus.archives.length === 0 ? (
              <p className="text-[12px] text-slate-600">
                No stored archives yet. Create one above or use the encrypted export below.
              </p>
            ) : (
              <>
                <div className="border border-[#E5E7EB] p-3 space-y-2 bg-[#F6F7F8]">
                  <p className="text-[12px] font-medium text-[#17233C]">
                    Verify / restore controls for stored archives
                  </p>
                  <p className="text-[11px] text-slate-600">
                    The passphrase above is used for verifying and restoring stored archives.
                    Restoring overwrites matching live documents with the archive contents and
                    requires the exact phrase below. Test restores in a separate environment first.
                  </p>
                  <div>
                    <label
                      htmlFor="archive-confirm"
                      className="block text-[12px] font-medium mb-1"
                    >
                      Type <span className="font-mono">RESTORE XL MEDIA</span> to enable restore
                    </label>
                    <input
                      id="archive-confirm"
                      type="text"
                      value={archiveConfirmation}
                      onChange={(e) => setArchiveConfirmation(e.target.value)}
                      className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
                    />
                  </div>
                </div>
                <div className="space-y-3">
                  {backupStatus.archives.map((archive) => {
                    const isCompleted = archive.status === 'completed';
                    const isRunning = archive.status === 'running';
                    const busyPrefix = `${archive.id}:`;
                    const rowBusy = archiveBusy.startsWith(busyPrefix);
                    return (
                      <div
                        key={archive.id}
                        className="border border-[#E5E7EB] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-mono text-[12px] font-medium text-[#17233C] break-all">
                            {archive.id}
                          </p>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 border ${
                              archive.status === 'completed'
                                ? 'border-[#5E7866] text-[#3F5A47] bg-[#EFF3F0]'
                                : archive.status === 'running'
                                  ? 'border-[#C6AB74] text-[#7A5C1E] bg-[#F7F3EA]'
                                  : 'border-red-300 text-red-800 bg-red-50'
                            }`}
                          >
                            {archive.status}
                          </span>
                        </div>
                        <p className="text-[12px] text-slate-700">
                          {archive.kind} · Created {formatDateTime(archive.createdAtIso)} ·{' '}
                          {archive.documentCount ?? 0} document(s) · {archive.chunkCount ?? 0}{' '}
                          chunk(s) · {formatBytes(archive.sizeBytes)}
                        </p>
                        {archive.integritySha256 && (
                          <p className="text-[10px] font-mono text-slate-500 break-all">
                            SHA-256: {archive.integritySha256}
                          </p>
                        )}
                        {archive.errorCategory && (
                          <p className="text-[12px] text-red-700">
                            Failure reason: {archive.errorCategory}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            disabled={!isCompleted || rowBusy}
                            onClick={() => void handleArchiveExport(archive)}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] border border-[#17233C] text-[#17233C] text-[12px] font-medium disabled:opacity-40 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {archiveBusy === `${archive.id}:export`
                                ? 'Downloading…'
                                : 'Download encrypted file'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={!isCompleted || rowBusy}
                            onClick={() => void handleArchiveVerify(archive)}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] border border-[#17233C] text-[#17233C] text-[12px] font-medium disabled:opacity-40 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {archiveBusy === `${archive.id}:verify` ? 'Verifying…' : 'Verify'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={
                              !isCompleted ||
                              rowBusy ||
                              archivePassphrase.length < 12 ||
                              archiveConfirmation !== 'RESTORE XL MEDIA'
                            }
                            onClick={() => void handleArchiveRestore(archive)}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] bg-[#17233C] text-white text-[12px] font-medium disabled:opacity-40 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {archiveBusy === `${archive.id}:restore`
                                ? 'Restoring…'
                                : 'Restore'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isRunning || rowBusy}
                            onClick={() => void handleArchiveDelete(archive)}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] border border-red-300 text-red-800 text-[12px] font-medium disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {archiveBusy === `${archive.id}:delete` ? 'Deleting…' : 'Delete'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <form onSubmit={handleExport} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            1. Export encrypted backup
          </h3>
          <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
            Includes products, departments, settings, legal pages, orders with proofs/payments/audit
            logs, suppliers, costs, lookups, customer records, newsletter records and Firestore
            proof/product image blobs. The encrypted archive is also stored privately for retention
            and restore testing.
          </p>
        </div>
        <div>
          <label htmlFor="backup-export-pass" className="block text-[12px] font-medium mb-1">
            Backup passphrase (minimum 12 characters)
          </label>
          <input
            id="backup-export-pass"
            type="password"
            autoComplete="new-password"
            value={exportPassphrase}
            onChange={(e) => setExportPassphrase(e.target.value)}
            className="w-full border border-[#D1D5DB] px-3 py-2"
          />
        </div>
        {exportMsg && (
          <p role="status" className="bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 leading-relaxed">
            {exportMsg}
          </p>
        )}
        <button
          type="submit"
          disabled={exportBusy}
          className="inline-flex items-center gap-2 px-5 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium disabled:opacity-60 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{exportBusy ? 'Encrypting & preparing…' : 'Download encrypted backup'}</span>
        </button>
      </form>

      <form onSubmit={handleValidate} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            2. Validate a backup file (dry run)
          </h3>
          <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
            Decrypts the file in memory, checks every document path against the restore allowlist
            and reports what would be written. No live data changes during validation.
          </p>
        </div>
        <div>
          <label htmlFor="backup-file" className="block text-[12px] font-medium mb-1">
            Encrypted backup JSON file
          </label>
          <input
            id="backup-file"
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="w-full bg-white border border-[#D1D5DB] p-2 text-[12px]"
          />
        </div>
        <div>
          <label htmlFor="backup-restore-pass" className="block text-[12px] font-medium mb-1">
            Backup passphrase
          </label>
          <input
            id="backup-restore-pass"
            type="password"
            autoComplete="off"
            value={restorePassphrase}
            onChange={(e) => {
              setRestorePassphrase(e.target.value);
              setValidation(null);
              setValidatedFileSignature('');
            }}
            className="w-full border border-[#D1D5DB] px-3 py-2"
          />
        </div>
        {restoreMsg && !restoreSummary && (
          <p role="status" className="bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 leading-relaxed">
            {restoreMsg}
          </p>
        )}
        <button
          type="submit"
          disabled={restoreBusy || !backupFile}
          className="inline-flex items-center gap-2 px-5 min-h-[44px] border border-[#17233C] text-[#17233C] text-[13px] font-medium disabled:opacity-50 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>{restoreBusy ? 'Validating…' : 'Validate backup (dry run)'}</span>
        </button>

        {validation && (
          <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 space-y-2 text-[12px]">
            <p className="font-semibold text-[#17233C]">
              Dry run passed · {validation.totalDocuments} document(s)
            </p>
            <p>
              Existing matching documents: {validation.existingDocuments} · New documents proposed:{' '}
              {validation.newDocuments}
            </p>
            {validation.exportedAtIso && (
              <p>Backup exported: {formatDateTime(validation.exportedAtIso)}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 max-h-48 overflow-y-auto">
              {Object.entries(validation.collections).map(([key, count]) => (
                <p key={key} className="text-slate-600">
                  <span className="font-mono">{key}</span>: {count}
                </p>
              ))}
            </div>
          </div>
        )}
      </form>

      <form onSubmit={handleRestore} className="bg-white border border-[#17233C] p-6 space-y-4">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            3. Restore validated backup file
          </h3>
          <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
            Writes only documents contained in the validated backup. Matching documents are
            overwritten with backup values; newer live documents not in the backup are left in
            place. For a safe trial, test restore against an isolated copy/test environment first.
          </p>
        </div>
        <div>
          <label htmlFor="backup-confirm" className="block text-[12px] font-medium mb-1">
            Type <span className="font-mono">RESTORE XL MEDIA</span> to confirm
          </label>
          <input
            id="backup-confirm"
            type="text"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
          />
        </div>
        <button
          type="submit"
          disabled={
            restoreBusy ||
            !validation ||
            validatedFileSignature !== currentFileSignature ||
            confirmation !== 'RESTORE XL MEDIA'
          }
          className="inline-flex items-center gap-2 px-5 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium disabled:opacity-40 cursor-pointer"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>{restoreBusy ? 'Restoring…' : 'Restore validated backup'}</span>
        </button>
        {restoreSummary && (
          <div className="bg-[#EFF3F0] border border-[#5E7866]/40 p-4 space-y-1 text-[12px]">
            <p role="status" className="font-semibold text-[#17233C]">
              Restore complete · {restoreSummary.restoredDocuments ?? restoreSummary.totalDocuments}{' '}
              document(s) written
            </p>
            <p className="text-slate-600">
              Refresh the administrator workspace and check settings, products and orders before
              accepting new orders.
            </p>
          </div>
        )}
      </form>
    </div>
  );
}
