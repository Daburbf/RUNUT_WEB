import hmac
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pdf2docx import Converter

app = FastAPI(title="Runut Document Converter", version="1.0.0")

MAX_FILE_BYTES = int(os.environ.get("MAX_FILE_BYTES", str(10 * 1024 * 1024)))
CONVERT_TIMEOUT_SEC = int(os.environ.get("CONVERT_TIMEOUT_SEC", "120"))


def _get_secret() -> str:
    return (os.environ.get("CONVERTER_SERVICE_SECRET") or "").strip()


def _verify_auth(x_converter_secret: Optional[str]) -> None:
    expected = _get_secret()
    if not expected:
        if os.environ.get("ALLOW_UNAUTHENTICATED_LOCAL", "").lower() == "true":
            return
        raise HTTPException(
            status_code=503,
            detail="CONVERTER_SERVICE_SECRET belum dikonfigurasi di server konverter.",
        )
    provided = (x_converter_secret or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Unauthorized converter request.")


async def _read_upload(file: UploadFile) -> bytes:
    data = await file.read(MAX_FILE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="File kosong.")
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Ukuran file melebihi batas maksimum {MAX_FILE_BYTES // (1024 * 1024)} MB.",
        )
    return data


def _run_libreoffice(input_path: Path, out_dir: Path, convert_to: str) -> Path:
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise HTTPException(status_code=503, detail="LibreOffice tidak tersedia di container.")

    profile_dir = out_dir / "lo-profile"
    profile_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        soffice,
        "--headless",
        "--nologo",
        "--nodefault",
        "--nofirststartwizard",
        "--norestore",
        f"-env:UserInstallation=file://{profile_dir}",
        "--convert-to",
        convert_to,
        "--outdir",
        str(out_dir),
        str(input_path),
    ]
    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=CONVERT_TIMEOUT_SEC,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(status_code=504, detail="Konversi LibreOffice melewati batas waktu.") from exc

    expected = out_dir / f"{input_path.stem}.{convert_to}"
    if proc.returncode != 0 or not expected.exists() or expected.stat().st_size == 0:
        err_msg = (proc.stderr or proc.stdout or b"").decode("utf-8", errors="ignore").strip()[:300]
        raise HTTPException(status_code=502, detail=f"Konversi LibreOffice gagal: {err_msg or 'output kosong'}")
    return expected


@app.get("/health")
def health():
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    return {
        "ok": True,
        "engines": {
            "pdf2docx": True,
            "libreoffice": bool(soffice),
        },
        "auth_configured": bool(_get_secret()),
    }


@app.post("/convert/pdf-to-docx")
async def pdf_to_docx(
    file: UploadFile = File(...),
    x_converter_secret: Optional[str] = Header(default=None),
):
    _verify_auth(x_converter_secret)
    data = await _read_upload(file)
    if not data.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="File bukan PDF yang valid.")

    with tempfile.TemporaryDirectory(prefix="runut-pdf2docx-") as tmp:
        tmp_dir = Path(tmp)
        pdf_path = tmp_dir / "input.pdf"
        docx_path = tmp_dir / "output.docx"
        pdf_path.write_bytes(data)

        cv = None
        try:
            cv = Converter(str(pdf_path))
            cv.convert(str(docx_path), start=0, end=None)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Konversi pdf2docx gagal: {str(exc)[:250]}") from exc
        finally:
            if cv is not None:
                try:
                    cv.close()
                except Exception:
                    pass

        if not docx_path.exists() or docx_path.stat().st_size == 0:
            raise HTTPException(status_code=502, detail="Output DOCX kosong.")

        out_bytes = docx_path.read_bytes()
        return Response(
            content=out_bytes,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"X-Converter-Engine": "pdf2docx"},
        )


@app.post("/convert/docx-to-pdf")
async def docx_to_pdf(
    file: UploadFile = File(...),
    x_converter_secret: Optional[str] = Header(default=None),
):
    _verify_auth(x_converter_secret)
    data = await _read_upload(file)
    if len(data) < 4 or data[:2] != b"PK":
        raise HTTPException(status_code=415, detail="File bukan DOCX yang valid.")

    with tempfile.TemporaryDirectory(prefix="runut-docx2pdf-") as tmp:
        tmp_dir = Path(tmp)
        docx_path = tmp_dir / "input.docx"
        docx_path.write_bytes(data)
        pdf_path = _run_libreoffice(docx_path, tmp_dir, "pdf")
        return Response(
            content=pdf_path.read_bytes(),
            media_type="application/pdf",
            headers={"X-Converter-Engine": "libreoffice"},
        )


@app.post("/convert/doc-to-docx")
async def doc_to_docx(
    file: UploadFile = File(...),
    x_converter_secret: Optional[str] = Header(default=None),
):
    _verify_auth(x_converter_secret)
    data = await _read_upload(file)
    if len(data) < 8 or data[:4] != b"\xd0\xcf\x11\xe0":
        raise HTTPException(status_code=415, detail="File bukan Word .DOC (OLE2) yang valid.")

    with tempfile.TemporaryDirectory(prefix="runut-doc2docx-") as tmp:
        tmp_dir = Path(tmp)
        doc_path = tmp_dir / "input.doc"
        doc_path.write_bytes(data)
        docx_path = _run_libreoffice(doc_path, tmp_dir, "docx")
        return Response(
            content=docx_path.read_bytes(),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"X-Converter-Engine": "libreoffice"},
        )
