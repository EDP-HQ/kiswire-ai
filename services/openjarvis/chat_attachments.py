import base64
import io
import os
import shutil
import subprocess
import tempfile
from itertools import islice
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

import xlrd
from docx import Document
from openpyxl import load_workbook
from pypdf import PdfReader

FILE_LIMIT = 4 * 1024 * 1024
TEXT_LIMIT = 8_000
IMAGE_FORMATS = {".png", ".jpg", ".jpeg", ".webp"}


def attachment_name(filename: str) -> str:
    return PurePosixPath(filename.replace("\\", "/")).name[:160]


def bounded_text(chunks) -> str:
    parts = []
    remaining = TEXT_LIMIT
    for chunk in chunks:
        if remaining <= 0:
            break
        parts.append(chunk[:remaining])
        remaining -= len(parts[-1]) + 1
    return "\n".join(parts).strip()


def excel_rows(title, rows):
    yield f"Worksheet: {title}"
    for row in islice(rows, 100):
        yield " | ".join("" if value is None else str(value)[:250] for value in islice(row, 25))


def read_attachment(filename: str, data: bytes) -> tuple[str, str | None]:
    suffix = Path(filename).suffix.lower()
    if suffix in IMAGE_FORMATS:
        if not os.getenv("OLLAMA_VISION_MODEL", "").strip():
            raise ValueError("Image and camera analysis requires an Ollama vision model on this server.")
        if not (data.startswith(b"\x89PNG\r\n\x1a\n") or data.startswith(b"\xff\xd8\xff") or
                (data.startswith(b"RIFF") and data[8:12] == b"WEBP")):
            raise ValueError("The attachment is not a supported PNG, JPEG or WebP image.")
        return "", base64.b64encode(data).decode("ascii")

    if suffix in {".docx", ".xlsx"}:
        with ZipFile(io.BytesIO(data)) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > 32 * 1024 * 1024:
                raise ValueError("The document expands beyond the attachment limit.")

    if suffix == ".pdf":
        pdf = PdfReader(io.BytesIO(data))
        if pdf.is_encrypted:
            raise ValueError("Password-protected PDFs are unavailable to the agent.")
        return bounded_text(page.extract_text() for page in islice(pdf.pages, 20)), None
    if suffix == ".docx":
        document = Document(io.BytesIO(data))

        def document_text():
            yield from (paragraph.text for paragraph in document.paragraphs)
            for table in document.tables:
                yield from (" | ".join(cell.text for cell in row.cells) for row in table.rows)

        return bounded_text(document_text()), None
    if suffix == ".doc":
        antiword = shutil.which("antiword")
        if antiword is None:
            raise ValueError("Legacy .doc extraction is unavailable. Save the document as .docx or PDF.")
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "attachment.doc"
            source.write_bytes(data)
            output = subprocess.run([antiword, str(source)], capture_output=True, check=True, timeout=10)
            return output.stdout.decode("utf-8", errors="replace")[:TEXT_LIMIT].strip(), None
    if suffix == ".xlsx":
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
        try:
            return bounded_text(line for sheet in book.worksheets[:5]
                                for line in excel_rows(sheet.title, sheet.iter_rows(max_col=25, values_only=True))), None
        finally:
            book.close()
    if suffix == ".xls":
        book = xlrd.open_workbook(file_contents=data, on_demand=True)
        try:
            return bounded_text(line for index in range(min(5, book.nsheets))
                                for sheet in [book.sheet_by_index(index)]
                                for line in excel_rows(sheet.name, (sheet.row_values(row) for row in range(sheet.nrows)))), None
        finally:
            book.release_resources()
    if suffix in {".txt", ".csv", ".tsv", ".md", ".json", ".log"}:
        return data.decode("utf-8-sig")[:TEXT_LIMIT].strip(), None
    raise ValueError("This attachment format is unavailable to the agent.")
