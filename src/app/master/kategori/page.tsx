'use client';

import { useState, useEffect, useMemo } from 'react';
import DataTable from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { useBulkSelection, BulkDeleteAction } from '@/components/ui/BulkDeleteControls';
import {
  getKategoris,
  createKategori,
  updateKategori,
  deleteKategori,
  deleteKategorisBulk,
  seedContohKategori,
  DEFAULT_KATEGORI_PRESETS,
} from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import type { MsKategori, JenisToko } from '@/lib/types';

const SATUAN_OPTIONS = [
  'Pcs',
  'Unit',
  'Jasa',
  'Kg',
  'Gram',
  'Dus',
  'Pack',
  'Bungkus',
  'Lusin',
  'Kodi',
  'Meter',
  'Set',
  'Botol',
  'Kaleng',
  'Tabung',
  'Lainnya',
];

const JENIS_TOKO_META: Record<JenisToko, { label: string; icon: string; badgeClass: string; desc: string }> = {
  handphone: {
    label: 'Toko Handphone',
    icon: '📱',
    badgeClass: 'badge-info',
    desc: 'HP baru/second, aksesoris, sparepart, kuota & jasa servis',
  },
  kelontong: {
    label: 'Toko Sembako',
    icon: '🏪',
    badgeClass: 'badge-success',
    desc: 'Sembako, snack, minuman, bumbu, kebersihan, rokok & gas',
  },
  baju: {
    label: 'Toko Baju',
    icon: '👕',
    badgeClass: 'badge-purple',
    desc: 'Kaos, kemeja, celana, gamis, pakaian anak, jaket & aksesoris',
  },
  bengkel: {
    label: 'Bengkel',
    icon: '🔧',
    badgeClass: 'badge-warning',
    desc: 'Oli, ban, sparepart mesin, aki, baut & jasa servis',
  },
  furniture: {
    label: 'Furniture',
    icon: '🛋️',
    badgeClass: 'badge-teal',
    desc: 'Sofa, meja, lemari, kasur, furniture dapur & dekorasi',
  },
  umum: {
    label: 'Umum',
    icon: '📦',
    badgeClass: 'badge-gray',
    desc: 'Kategori umum lintas jenis usaha',
  },
};

export default function KategoriStockPage() {
  const user = getCurrentUser();
  const [data, setData] = useState<MsKategori[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterJenis, setFilterJenis] = useState<'semua' | JenisToko>('semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MsKategori | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<'semua' | JenisToko>('handphone');
  const [seeding, setSeeding] = useState(false);

  // Form State
  const [form, setForm] = useState({
    kode: '',
    nama: '',
    jenis_toko: 'kelontong' as JenisToko,
    satuan_default: 'Pcs',
    keterangan: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const items = await getKategoris();
      setData(items);
    } catch {
      setError('Gagal memuat data kategori stock');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      kode: '',
      nama: '',
      jenis_toko: filterJenis !== 'semua' ? filterJenis : 'kelontong',
      satuan_default: filterJenis === 'kelontong' ? 'Pcs' : filterJenis === 'baju' ? 'Pcs' : 'Pcs',
      keterangan: '',
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (row: MsKategori) => {
    setEditing(row);
    setForm({
      kode: row.kode,
      nama: row.nama,
      jenis_toko: row.jenis_toko || 'kelontong',
      satuan_default: row.satuan_default || 'Pcs',
      keterangan: row.keterangan || '',
    });
    setError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    setError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama.trim()) {
      setError('Nama kategori tidak boleh kosong');
      return;
    }
    const cleanKode = form.kode.trim().toUpperCase() || form.nama.trim().slice(0, 4).toUpperCase();

    setSaving(true);
    setError('');
    try {
      if (editing) {
        await updateKategori(editing.id, {
          kode: cleanKode,
          nama: form.nama.trim(),
          jenis_toko: form.jenis_toko,
          satuan_default: form.satuan_default,
          keterangan: form.keterangan.trim(),
          update_by: user?.username,
        });
      } else {
        await createKategori({
          kode: cleanKode,
          nama: form.nama.trim(),
          jenis_toko: form.jenis_toko,
          satuan_default: form.satuan_default,
          keterangan: form.keterangan.trim(),
          create_by: user?.username,
        });
      }
      await load();
      closeModal();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kategori_updated'));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan kategori');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Yakin ingin menghapus kategori stock ini?')) return;
    setDeleting(id);
    try {
      await deleteKategori(id);
      setData(prev => prev.filter(d => d.id !== id));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kategori_updated'));
      }
    } catch {
      alert('Gagal menghapus kategori');
    } finally {
      setDeleting(null);
    }
  };

  const handleSeedPresets = async () => {
    setSeeding(true);
    try {
      const { items, addedCount } = await seedContohKategori(selectedPreset, data);
      setData(items);
      setTemplateModalOpen(false);
      if (addedCount === 0) {
        alert('Semua kategori dari template tersebut sudah ada.');
      }
    } catch {
      alert('Gagal memuat template kategori');
    } finally {
      setSeeding(false);
    }
  };

  // Filter Data by Jenis Toko
  const filteredData = useMemo(() => {
    if (filterJenis === 'semua') return data;
    return data.filter(d => d.jenis_toko === filterJenis);
  }, [data, filterJenis]);

  const { selectedIds, clearSelection, selectColumn } = useBulkSelection(filteredData);

  const handleBulkDelete = async (ids: number[]) => {
    await deleteKategorisBulk(ids);
    const deletedSet = new Set(ids);
    setData(prev => prev.filter(d => !deletedSet.has(d.id)));
    clearSelection();
  };

  // Counts
  const counts = useMemo(() => {
    const map: Record<JenisToko, number> = {
      handphone: 0,
      kelontong: 0,
      baju: 0,
      bengkel: 0,
      furniture: 0,
      umum: 0,
    };
    for (const d of data) {
      if (d.jenis_toko && map[d.jenis_toko] !== undefined) {
        map[d.jenis_toko]++;
      } else {
        map.umum++;
      }
    }
    return { total: data.length, ...map };
  }, [data]);

  const templatePreview = useMemo(() => {
    const existingNames = new Set(data.map(c => c.nama.toLowerCase()));
    const list = DEFAULT_KATEGORI_PRESETS.filter(
      p => selectedPreset === 'semua' || p.jenis_toko === selectedPreset
    );
    return list.map(item => ({
      ...item,
      exists: existingNames.has(item.nama.toLowerCase()),
    }));
  }, [data, selectedPreset]);

  const newTemplateCount = useMemo(
    () => templatePreview.filter(item => !item.exists).length,
    [templatePreview]
  );

  const columns = [
    selectColumn,
    {
      key: 'kode',
      label: 'Kode',
      width: '100px',
      render: (row: MsKategori) => (
        <span className="badge badge-gray font-mono font-bold">
          {row.kode}
        </span>
      ),
    },
    {
      key: 'nama',
      label: 'Nama Kategori',
      render: (row: MsKategori) => (
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{row.nama}</div>
          {row.keterangan && (
            <div style={{ fontSize: 12, color: 'var(--text-muted, #71717a)', marginTop: 2 }}>
              {row.keterangan}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'jenis_toko',
      label: 'Jenis Usaha / Toko',
      width: '180px',
      render: (row: MsKategori) => {
        const meta = JENIS_TOKO_META[row.jenis_toko] || JENIS_TOKO_META.umum;
        return (
          <span className={`badge ${meta.badgeClass}`}>
            {meta.icon} {meta.label}
          </span>
        );
      },
    },
    {
      key: 'satuan_default',
      label: 'Satuan Standar',
      width: '130px',
      render: (row: MsKategori) => (
        <span className="badge badge-gray" style={{ fontWeight: 500 }}>
          {row.satuan_default || 'Pcs'}
        </span>
      ),
    },
    {
      key: 'create_time',
      label: 'Dibuat',
      width: '140px',
      render: (row: MsKategori) => (
        <span style={{ fontSize: 13, color: 'var(--text-muted, #71717a)' }}>
          {formatDate(row.create_time)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Aksi',
      width: '110px',
      render: (row: MsKategori) => (
        <div className="table-actions">
          <button
            className="btn btn-outline btn-sm"
            onClick={() => openEdit(row)}
            title="Edit Kategori"
            id={`btn-edit-kategori-${row.id}`}
          >
            ✏️
          </button>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => handleDelete(row.id)}
            title="Hapus Kategori"
            disabled={deleting === row.id}
            id={`btn-del-kategori-${row.id}`}
          >
            {deleting === row.id ? (
              <div className="spinner" style={{ width: 12, height: 12 }} />
            ) : (
              '🗑️'
            )}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">Master Kategori Stock</h1>
          <p className="page-subtitle">
            Kelola kategori produk dan stok untuk Toko Kelontong, Toko Baju, dan kategori umum
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 16,
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${filterJenis === 'semua' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setFilterJenis('semua')}
          >
            Semua ({counts.total})
          </button>
          {(['handphone', 'kelontong', 'baju', 'bengkel', 'furniture', 'umum'] as JenisToko[]).map(jenis => {
            const meta = JENIS_TOKO_META[jenis];
            return (
              <button
                key={jenis}
                type="button"
                className={`btn btn-sm ${filterJenis === jenis ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setFilterJenis(jenis)}
              >
                {meta.icon} {meta.label} ({counts[jenis]})
              </button>
            );
          })}
        </div>

        <div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setTemplateModalOpen(true)}
            title="Pilih dan muat template kategori berdasarkan jenis usaha"
            id="btn-open-template-kategori"
          >
            💡 Muat Template Kategori
          </button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={filteredData}
        loading={loading}
        onAdd={openAdd}
        addLabel="+ Tambah Kategori"
        extraActions={
          <BulkDeleteAction
            selectedIds={selectedIds}
            itemLabel="kategori"
            onClear={clearSelection}
            onConfirmDelete={handleBulkDelete}
          />
        }
      />

      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        title={editing ? 'Edit Kategori Stock' : 'Tambah Kategori Stock'}
        footer={
          <>
            <button className="btn btn-secondary" onClick={closeModal} type="button">
              Batal
            </button>
            <button
              className="btn btn-primary"
              onClick={handleSave}
              disabled={saving}
              id="btn-save-kategori"
              type="button"
            >
              {saving ? <div className="spinner" style={{ width: 14, height: 14 }} /> : null}
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </>
        }
      >
        {error && <div className="alert alert-error mb-16">{error}</div>}
        <form onSubmit={handleSave}>
          <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="form-group">
              <label className="form-label">Jenis Usaha / Toko *</label>
              <select
                className="form-control"
                value={form.jenis_toko}
                onChange={e =>
                  setForm(f => ({ ...f, jenis_toko: e.target.value as JenisToko }))
                }
                id="input-jenis-toko"
                required
              >
                <option value="handphone">📱 Toko Handphone (HP, Aksesoris, Sparepart, Kuota, Service)</option>
                <option value="kelontong">🏪 Toko Sembako / Kelontong (Sembako, Makanan, Minuman, dll)</option>
                <option value="baju">👕 Toko Baju & Fashion (Kaos, Kemeja, Celana, Gamis, dll)</option>
                <option value="bengkel">🔧 Bengkel (Oli, Ban, Sparepart Mesin, Aki, Servis)</option>
                <option value="furniture">🛋️ Furniture (Sofa, Meja, Lemari, Kasur, Dekorasi)</option>
                <option value="umum">📦 Umum / Lainnya</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Kode Kategori</label>
                <input
                  type="text"
                  className="form-control uppercase"
                  placeholder="Contoh: SMBK"
                  value={form.kode}
                  onChange={e => setForm(f => ({ ...f, kode: e.target.value.toUpperCase() }))}
                  maxLength={10}
                  id="input-kode-kategori"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Nama Kategori *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Contoh: Sembako, Kemeja Pria..."
                  value={form.nama}
                  onChange={e => setForm(f => ({ ...f, nama: e.target.value }))}
                  autoFocus
                  required
                  id="input-nama-kategori"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Satuan Standar (Default Unit)</label>
              <select
                className="form-control"
                value={form.satuan_default}
                onChange={e => setForm(f => ({ ...f, satuan_default: e.target.value }))}
                id="input-satuan-default"
              >
                {SATUAN_OPTIONS.map(opt => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <small style={{ color: 'var(--text-muted, #71717a)', marginTop: 4, display: 'block' }}>
                Misal: Kg untuk beras/gula, Pcs untuk pakaian/snack, Dus untuk minyak goreng kartonan.
              </small>
            </div>

            <div className="form-group">
              <label className="form-label">Keterangan / Contoh Produk</label>
              <textarea
                className="form-control"
                rows={3}
                placeholder="Contoh: Beras Rojo Lele, Minyak Bimoli, Gula Gulaku..."
                value={form.keterangan}
                onChange={e => setForm(f => ({ ...f, keterangan: e.target.value }))}
                id="input-keterangan-kategori"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Template Kategori Modal */}
      <Modal
        isOpen={templateModalOpen}
        onClose={() => !seeding && setTemplateModalOpen(false)}
        size="lg"
        title="💡 Muat Template Kategori Usaha"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setTemplateModalOpen(false)}
              disabled={seeding}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSeedPresets}
              disabled={seeding || newTemplateCount === 0}
              id="btn-confirm-template-kategori"
            >
              {seeding ? <div className="spinner" style={{ width: 14, height: 14 }} /> : null}
              {seeding
                ? 'Memuat Template...'
                : newTemplateCount === 0
                ? 'Semua Sudah Tersedia'
                : `Muat ${newTemplateCount} Kategori Baru`}
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Pilih referensi jenis usaha untuk menambahkan kategori siap pakai ke database. Kategori yang sudah ada tidak akan diduplikasi.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
            {(['handphone', 'kelontong', 'baju', 'bengkel', 'furniture'] as JenisToko[]).map(jenis => {
              const meta = JENIS_TOKO_META[jenis];
              const isSelected = selectedPreset === jenis;
              return (
                <button
                  key={jenis}
                  type="button"
                  onClick={() => setSelectedPreset(jenis)}
                  className={`btn ${isSelected ? 'btn-primary' : 'btn-outline'}`}
                  style={{
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    padding: '10px 12px',
                    height: 'auto',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 4,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    {meta.icon} {meta.label}
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.85, fontWeight: 400, whiteSpace: 'normal', lineHeight: 1.3 }}>
                    {meta.desc}
                  </div>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedPreset('semua')}
              className={`btn ${selectedPreset === 'semua' ? 'btn-primary' : 'btn-outline'}`}
              style={{
                justifyContent: 'flex-start',
                textAlign: 'left',
                padding: '10px 12px',
                height: 'auto',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 4,
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13 }}>✨ Semua Jenis Usaha</div>
              <div style={{ fontSize: 11, opacity: 0.85, fontWeight: 400, whiteSpace: 'normal', lineHeight: 1.3 }}>
                Gabungan seluruh template ({DEFAULT_KATEGORI_PRESETS.length} kategori)
              </div>
            </button>
          </div>

          <div
            style={{
              border: '1px solid var(--border-light, #27272a)',
              borderRadius: 8,
              maxHeight: 260,
              overflowY: 'auto',
              padding: 10,
              background: 'var(--bg-main)',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: 'var(--text-secondary)' }}>
              Preview Template ({newTemplateCount} baru dari {templatePreview.length} kategori):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {templatePreview.map(item => (
                <div
                  key={`${item.jenis_toko}-${item.kode}-${item.nama}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: 'var(--bg-card)',
                    opacity: item.exists ? 0.55 : 1,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="badge badge-gray font-mono" style={{ fontSize: 11 }}>{item.kode}</span>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{item.nama}</span>
                      <span className="badge badge-info" style={{ fontSize: 11 }}>{item.satuan_default}</span>
                    </div>
                    {item.keterangan && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted, #71717a)', marginTop: 2 }}>
                        {item.keterangan}
                      </div>
                    )}
                  </div>
                  <span
                    className={`badge ${item.exists ? 'badge-gray' : 'badge-success'}`}
                    style={{ flexShrink: 0, fontSize: 11 }}
                  >
                    {item.exists ? 'Sudah ada' : '+ Baru'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

