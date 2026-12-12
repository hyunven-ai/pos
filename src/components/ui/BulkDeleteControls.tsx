'use client';

import { useState, useMemo, useCallback } from 'react';
import Modal from './Modal';

export function useBulkSelection<T extends { id: number }>(visibleRows: T[]) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const visibleIdSet = useMemo(() => new Set(visibleRows.map(r => r.id)), [visibleRows]);
  const visibleSelectedCount = useMemo(
    () => selectedIds.filter(id => visibleIdSet.has(id)).length,
    [selectedIds, visibleIdSet]
  );
  const allSelected = visibleRows.length > 0 && visibleSelectedCount === visibleRows.length;

  const toggleRow = useCallback((id: number) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  }, []);

  const toggleAll = useCallback(() => {
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !visibleIdSet.has(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...visibleRows.map(r => r.id)])));
    }
  }, [allSelected, visibleIdSet, visibleRows]);

  const clearSelection = useCallback(() => setSelectedIds([]), []);

  const removeFromSelection = useCallback((id: number) => {
    setSelectedIds(prev => prev.filter(x => x !== id));
  }, []);

  const selectColumn = useMemo(
    () => ({
      key: 'select',
      label: (
        <input
          type="checkbox"
          checked={allSelected}
          onChange={toggleAll}
          aria-label="Pilih semua data yang tampil"
          title="Pilih semua data yang tampil"
          style={{ width: 16, height: 16, cursor: 'pointer', accentColor: '#e53935' }}
        />
      ),
      width: '44px',
      render: (row: T) => (
        <input
          type="checkbox"
          checked={selectedIds.includes(row.id)}
          onChange={() => toggleRow(row.id)}
          aria-label={`Pilih baris ${row.id}`}
          style={{ width: 16, height: 16, cursor: 'pointer', accentColor: '#e53935' }}
        />
      ),
    }),
    [allSelected, toggleAll, selectedIds, toggleRow]
  );

  return {
    selectedIds,
    setSelectedIds,
    clearSelection,
    removeFromSelection,
    selectColumn,
  };
}

interface BulkDeleteActionProps {
  selectedIds: number[];
  itemLabel: string;
  onClear: () => void;
  onConfirmDelete: (ids: number[]) => Promise<void>;
}

export function BulkDeleteAction({
  selectedIds,
  itemLabel,
  onClear,
  onConfirmDelete,
}: BulkDeleteActionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (selectedIds.length === 0) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirmDelete(selectedIds);
      setModalOpen(false);
    } catch {
      alert(`Gagal menghapus ${itemLabel} secara masal`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={onClear}
          title="Batalkan pilihan"
        >
          ✕ Batal ({selectedIds.length})
        </button>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
          onClick={() => setModalOpen(true)}
        >
          <span>🗑️</span>
          <span>Hapus Masal ({selectedIds.length})</span>
        </button>
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => !deleting && setModalOpen(false)}
        size="sm"
        title={`Konfirmasi Hapus Masal ${itemLabel}`}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={deleting}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleConfirm}
              disabled={deleting}
            >
              {deleting ? <div className="spinner" style={{ width: 14, height: 14 }} /> : null}
              {deleting ? 'Menghapus...' : `Ya, Hapus ${selectedIds.length} ${itemLabel}`}
            </button>
          </>
        }
      >
        <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--text-primary)' }}>
          Anda akan menghapus <strong>{selectedIds.length} {itemLabel}</strong> terpilih secara permanen.
          <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Tindakan ini tidak dapat dibatalkan dan akan dicatat pada log aktivitas.
          </div>
        </div>
      </Modal>
    </>
  );
}
