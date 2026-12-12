-- Indeks untuk mempercepat pencarian dan filter pada query berpaginasi
CREATE INDEX IF NOT EXISTS idx_ms_barang_kategori_create_time
  ON public.ms_barang (kategori, create_time DESC);

CREATE INDEX IF NOT EXISTS idx_ms_barang_barcode
  ON public.ms_barang (barcode);

CREATE INDEX IF NOT EXISTS idx_ms_barang_qty_nama
  ON public.ms_barang (qty, nama)
  WHERE qty > 0;

CREATE INDEX IF NOT EXISTS idx_trs_penjualan_hdr_tanggal
  ON public.trs_penjualan_hdr (tanggal_penjualan DESC);

CREATE INDEX IF NOT EXISTS idx_trs_penjualan_dtl_idhdr
  ON public.trs_penjualan_dtl (idhdr);

CREATE INDEX IF NOT EXISTS idx_log_aktivitas_waktu
  ON public.log_aktivitas (waktu DESC);

CREATE INDEX IF NOT EXISTS idx_garansi_create_time
  ON public.garansi (create_time DESC);
