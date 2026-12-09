---
title: Runut Document Converter
emoji: 📄
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
---

# Runut Document Converter Microservice

Microservice Docker gratis untuk konversi dokumen Runut (siap deploy di **Hugging Face Spaces** atau VPS/Docker mana pun):

- `POST /convert/pdf-to-docx` — Konversi PDF → DOCX menggunakan **pdf2docx (PyMuPDF)** agar paragraf, margin, font, gambar, dan tabel tetap rapi.
- `POST /convert/docx-to-pdf` — Konversi DOCX → PDF menggunakan **LibreOffice headless**.
- `POST /convert/doc-to-docx` — Konversi Word lama `.doc` → `.docx` menggunakan **LibreOffice headless**.
- `GET /health` — Cek kesiapan `pdf2docx` dan `LibreOffice`.

## Deploy Gratis ke Hugging Face Spaces (3 Menit)

1. Buka [huggingface.co/new-space](https://huggingface.co/new-space).
2. Isi nama Space, pilih SDK **Docker** (template **Blank**), hardware **CPU basic (Free - 16 GB RAM)**.
3. Upload seluruh isi folder `converter-service/` ini ke Space (`Dockerfile`, `app.py`, `requirements.txt`, `README.md`).
4. Masuk ke tab **Settings → Variables and secrets → New secret**:
   - Name: `CONVERTER_SERVICE_SECRET`
   - Value: string acak panjang (misal hasil `openssl rand -hex 32`).
5. Setelah status Space **Running**, salin URL publik Space-nya (format `https://<username>-<space-name>.hf.space`) ke Environment Variables di **Vercel** (dan `server/.env` lokal jika perlu):
   - `CONVERTER_SERVICE_URL=https://<username>-<space-name>.hf.space`
   - `CONVERTER_SERVICE_SECRET=<secret yang sama>`

## Jalankan Lokal dengan Docker

```bash
docker build -t runut-converter ./converter-service
docker run -p 7860:7860 -e CONVERTER_SERVICE_SECRET=rahasia-lokal runut-converter
```
