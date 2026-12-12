-- Tambahkan kolom IMEI 1 & IMEI 2 pada tabel ms_barang untuk produk handphone
ALTER TABLE public.ms_barang
  ADD COLUMN IF NOT EXISTS imei1 character varying(100),
  ADD COLUMN IF NOT EXISTS imei2 character varying(100);

CREATE INDEX IF NOT EXISTS idx_ms_barang_imei1
  ON public.ms_barang (imei1)
  WHERE imei1 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ms_barang_imei2
  ON public.ms_barang (imei2)
  WHERE imei2 IS NOT NULL;
