import { ChangeEvent, FormEvent, useState } from 'react';
import { Download, ShieldCheck, Upload } from 'lucide-react';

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
      const blob = new Blob([JSON.stringify(data.envelope, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportPassphrase('');
      setExportMsg(
        `Encrypted backup downloaded (${data.summary?.totalDocuments ?? 0} document(s)). Store the file and passphrase separately and privately — the file contains customer, order, proof and settings data.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export backup.');
    } finally {
      setExportBusy(false);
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

  return (
    <div className="space-y-6 max-w-4xl text-[13px]">
      <div className="bg-[#F7F3EA] border border-[#C6AB74] p-4 leading-relaxed text-[#17233C]">
        <strong className="font-semibold">Private administrator backups.</strong> Exports are
        encrypted with AES-256-GCM from a passphrase you enter. The passphrase is never stored or
        recoverable. Keep the backup file and passphrase private and separate. Restore first runs a
        dry-run validation, requires the exact confirmation phrase, and never bulk-deletes live
        documents.
      </div>

      {error && (
        <p role="alert" className="bg-red-50 border border-red-200 px-4 py-3 text-red-800">
          {error}
        </p>
      )}

      <form onSubmit={handleExport} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            1. Export encrypted backup
          </h3>
          <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
            Includes products, departments, settings, legal pages, orders with proofs/payments/audit
            logs, suppliers, costs, lookups, customer records, newsletter records and Firestore
            proof/product image blobs.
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
              <p>Backup exported: {new Date(validation.exportedAtIso).toLocaleString('en-ZA')}</p>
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
            3. Restore validated backup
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
