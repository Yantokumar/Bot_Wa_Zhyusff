import json
import os
import sys

import fitz  # PyMuPDF


def _parse_page_spec(spec: str, total_pages: int) -> list[int]:
    """Mengubah string seperti '1-3,5,7' menjadi daftar indeks halaman 0-based."""
    if not spec or spec.strip().lower() in ('all', 'semua'):
        return list(range(total_pages))

    pages = []
    seen = set()
    for part in spec.split(','):
        part = part.strip()
        if not part:
            continue
        if '-' in part:
            bounds = part.split('-', 1)
            if len(bounds) != 2 or not bounds[0].isdigit() or not bounds[1].isdigit():
                raise ValueError(f'Format rentang halaman tidak valid: {part}')
            start, end = int(bounds[0]), int(bounds[1])
            if start < 1 or end < start or end > total_pages:
                raise ValueError(f'Halaman {part} di luar batas (1-{total_pages}).')
            for p in range(start - 1, end):
                if p not in seen:
                    seen.add(p)
                    pages.append(p)
        elif part.isdigit():
            p = int(part) - 1
            if p < 0 or p >= total_pages:
                raise ValueError(f'Halaman {part} di luar batas (1-{total_pages}).')
            if p not in seen:
                seen.add(p)
                pages.append(p)
        else:
            raise ValueError(f'Format halaman tidak valid: {part}')

    if not pages:
        raise ValueError('Tidak ada halaman valid yang dipilih.')
    return pages


def cmd_merge(output_pdf: str, input_pdfs: list[str]):
    if len(input_pdfs) < 2:
        return {'ok': False, 'error': 'Minimal 2 file PDF untuk digabungkan.'}

    merged = fitz.open()
    for path in input_pdfs:
        with fitz.open(path) as doc:
            merged.insert_pdf(doc)

    total = len(merged)
    merged.save(output_pdf, garbage=3, deflate=True)
    merged.close()
    return {'ok': True, 'path': output_pdf, 'pages': total}


def cmd_split(input_pdf: str, output_pdf: str, page_spec: str):
    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            return {'ok': False, 'error': 'PDF terkunci password. Buka dulu dengan .unlockpdf.'}
        indices = _parse_page_spec(page_spec, len(doc))
        out = fitz.open()
        for idx in indices:
            out.insert_pdf(doc, from_page=idx, to_page=idx)
        out.save(output_pdf, garbage=3, deflate=True)
        out.close()
        return {'ok': True, 'path': output_pdf, 'pages': len(indices)}


def cmd_compress(input_pdf: str, output_pdf: str, level: str = 'sedang'):
    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            return {'ok': False, 'error': 'PDF terkunci password. Buka dulu dengan .unlockpdf.'}

        lvl = level.lower()
        if lvl == 'kuat':
            dpi_thresh, dpi_target, quality = 120, 96, 50
        elif lvl == 'ringan':
            dpi_thresh, dpi_target, quality = 200, 150, 80
        else:
            dpi_thresh, dpi_target, quality = 150, 120, 65

        try:
            doc.rewrite_images(dpi_threshold=dpi_thresh, dpi_target=dpi_target, quality=quality)
        except Exception:
            pass

        doc.save(output_pdf, garbage=4, deflate=True, clean=True)
        return {'ok': True, 'path': output_pdf, 'pages': len(doc)}


def cmd_pdf2img(input_pdf: str, output_dir: str, page_spec: str = 'all'):
    os.makedirs(output_dir, exist_ok=True)
    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            return {'ok': False, 'error': 'PDF terkunci password. Buka dulu dengan .unlockpdf.'}
        indices = _parse_page_spec(page_spec, len(doc))[:10]
        paths = []
        for idx in indices:
            pix = doc[idx].get_pixmap(dpi=150)
            out_path = os.path.join(output_dir, f'page-{idx + 1}.png')
            pix.save(out_path)
            paths.append(out_path)
        return {'ok': True, 'paths': paths, 'total_pages': len(doc)}


def cmd_rotate(input_pdf: str, output_pdf: str, angle_str: str, page_spec: str = 'all'):
    if not angle_str.lstrip('-').isdigit():
        return {'ok': False, 'error': 'Sudut putar harus berupa angka (90, 180, atau 270).'}
    angle = int(angle_str) % 360
    if angle not in (90, 180, 270):
        return {'ok': False, 'error': 'Sudut putar yang didukung: 90, 180, atau 270.'}

    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            return {'ok': False, 'error': 'PDF terkunci password. Buka dulu dengan .unlockpdf.'}
        indices = _parse_page_spec(page_spec, len(doc))
        for idx in indices:
            page = doc[idx]
            page.set_rotation((page.rotation + angle) % 360)
        doc.save(output_pdf, garbage=3, deflate=True)
        return {'ok': True, 'path': output_pdf, 'pages': len(indices)}


def cmd_lock(input_pdf: str, output_pdf: str, password: str):
    if not password:
        return {'ok': False, 'error': 'Password tidak boleh kosong.'}
    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            return {'ok': False, 'error': 'PDF ini sudah terkunci password.'}
        perm = int(
            fitz.PDF_PERM_ACCESSIBILITY
            | fitz.PDF_PERM_PRINT
            | fitz.PDF_PERM_COPY
            | fitz.PDF_PERM_ANNOTATE
        )
        doc.save(
            output_pdf,
            encryption=fitz.PDF_ENCRYPT_AES_256,
            user_pw=password,
            owner_pw=password,
            permissions=perm,
        )
        return {'ok': True, 'path': output_pdf, 'pages': len(doc)}


def cmd_unlock(input_pdf: str, output_pdf: str, password: str):
    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            if not password or not doc.authenticate(password):
                return {'ok': False, 'error': 'Password PDF salah.'}
        doc.save(output_pdf, garbage=3, deflate=True)
        return {'ok': True, 'path': output_pdf, 'pages': len(doc)}


def cmd_pdf2text(input_pdf: str, page_spec: str = 'all'):
    with fitz.open(input_pdf) as doc:
        if doc.needs_pass:
            return {'ok': False, 'error': 'PDF terkunci password. Buka dulu dengan .unlockpdf.'}
        indices = _parse_page_spec(page_spec, len(doc))
        chunks = []
        for idx in indices:
            txt = doc[idx].get_text('text').strip()
            if txt:
                chunks.append(f'--- Halaman {idx + 1} ---\n{txt}')
        full_text = '\n\n'.join(chunks).strip()
        if not full_text:
            return {'ok': False, 'error': 'Tidak ada teks yang dapat diekstrak (PDF mungkin berisi scan gambar).'}
        return {'ok': True, 'text': full_text, 'pages': len(indices)}


def main():
    if len(sys.argv) < 2:
        print(json.dumps({'ok': False, 'error': 'Subcommand diperlukan.'}))
        sys.exit(1)

    action = sys.argv[1]
    try:
        if action == 'merge' and len(sys.argv) >= 5:
            res = cmd_merge(sys.argv[2], sys.argv[3:])
        elif action == 'split' and len(sys.argv) >= 5:
            res = cmd_split(sys.argv[2], sys.argv[3], sys.argv[4])
        elif action == 'compress' and len(sys.argv) >= 4:
            level = sys.argv[4] if len(sys.argv) >= 5 else 'sedang'
            res = cmd_compress(sys.argv[2], sys.argv[3], level)
        elif action == 'pdf2img' and len(sys.argv) >= 4:
            spec = sys.argv[4] if len(sys.argv) >= 5 else 'all'
            res = cmd_pdf2img(sys.argv[2], sys.argv[3], spec)
        elif action == 'rotate' and len(sys.argv) >= 5:
            spec = sys.argv[5] if len(sys.argv) >= 6 else 'all'
            res = cmd_rotate(sys.argv[2], sys.argv[3], sys.argv[4], spec)
        elif action == 'lock' and len(sys.argv) >= 5:
            res = cmd_lock(sys.argv[2], sys.argv[3], sys.argv[4])
        elif action == 'unlock' and len(sys.argv) >= 5:
            res = cmd_unlock(sys.argv[2], sys.argv[3], sys.argv[4])
        elif action == 'pdf2text' and len(sys.argv) >= 3:
            spec = sys.argv[3] if len(sys.argv) >= 4 else 'all'
            res = cmd_pdf2text(sys.argv[2], spec)
        else:
            res = {'ok': False, 'error': 'Argumen tidak valid.'}
    except Exception as exc:
        res = {'ok': False, 'error': str(exc)}

    print(json.dumps(res, ensure_ascii=False))
    if not res.get('ok'):
        sys.exit(1)


if __name__ == '__main__':
    main()
