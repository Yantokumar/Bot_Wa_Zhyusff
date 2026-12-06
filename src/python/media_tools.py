import base64
import json
import os
import struct
import sys

import barcode
from barcode.writer import ImageWriter
import cv2
import numpy as np
from PIL import Image

MAGIC = b'ZHY1'


def cmd_readqr(input_path: str):
    img = cv2.imread(input_path)
    if img is None:
        return {'ok': False, 'error': 'Gagal membaca gambar.'}

    detector = cv2.QRCodeDetector()
    data, _, _ = detector.detectAndDecode(img)
    if data:
        return {'ok': True, 'texts': [data]}

    # Fallback: grayscale + upscale 2x untuk QR kecil/kurang tajam
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    scaled = cv2.resize(gray, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
    data, _, _ = detector.detectAndDecode(scaled)
    if data:
        return {'ok': True, 'texts': [data]}

    ok, decoded_info, _, _ = detector.detectAndDecodeMulti(img)
    if ok and decoded_info:
        texts = [t for t in decoded_info if t]
        if texts:
            return {'ok': True, 'texts': texts}

    return {'ok': False, 'error': 'QR Code tidak ditemukan pada gambar tersebut.'}


def cmd_barcode(text: str, output_png: str):
    cleaned = text.strip()
    if not cleaned:
        return {'ok': False, 'error': 'Teks barcode tidak boleh kosong.'}

    code128 = barcode.get_barcode_class('code128')
    writer = ImageWriter()
    base_path = output_png[:-4] if output_png.lower().endswith('.png') else output_png
    saved_path = code128(cleaned, writer=writer).save(base_path, options={'write_text': True})
    return {'ok': True, 'path': saved_path}


def cmd_sisip(input_path: str, secret_b64: str, output_png: str):
    secret_bytes = base64.b64decode(secret_b64)
    header_plus_payload = MAGIC + struct.pack('>I', len(secret_bytes)) + secret_bytes

    img = Image.open(input_path).convert('RGB')
    arr = np.array(img, dtype=np.uint8)
    flat = arr.reshape(-1)

    bits = np.unpackbits(np.frombuffer(header_plus_payload, dtype=np.uint8))
    if len(bits) > len(flat):
        return {
            'ok': False,
            'error': 'Pesan terlalu panjang untuk ukuran gambar ini. Gunakan gambar yang lebih besar atau teks lebih singkat.',
        }

    flat[:len(bits)] = (flat[:len(bits)] & 0xFE) | bits
    out_arr = flat.reshape(arr.shape)
    Image.fromarray(out_arr, mode='RGB').save(output_png, format='PNG')
    return {'ok': True, 'path': output_png}


def cmd_bacasisip(input_path: str):
    img = Image.open(input_path).convert('RGB')
    flat = np.array(img, dtype=np.uint8).reshape(-1)

    if len(flat) < 64:
        return {'ok': False, 'error': 'Gambar terlalu kecil.'}

    header_bits = flat[:64] & 1
    header_bytes = np.packbits(header_bits).tobytes()
    if header_bytes[:4] != MAGIC:
        return {'ok': False, 'error': 'Tidak ditemukan pesan tersembunyi di gambar ini.'}

    payload_len = struct.unpack('>I', header_bytes[4:8])[0]
    total_bits = (8 + payload_len) * 8
    if payload_len == 0 or total_bits > len(flat):
        return {'ok': False, 'error': 'Data pesan tersembunyi rusak atau tidak lengkap.'}

    payload_bits = flat[64:total_bits] & 1
    payload_bytes = np.packbits(payload_bits).tobytes()
    text = payload_bytes.decode('utf-8', errors='replace')
    return {'ok': True, 'text': text}


def _order_points(pts):
    rect = np.zeros((4, 2), dtype='float32')
    s = pts.sum(axis=1)
    rect[0] = pts[np.argmin(s)]
    rect[2] = pts[np.argmax(s)]
    diff = np.diff(pts, axis=1)
    rect[1] = pts[np.argmin(diff)]
    rect[3] = pts[np.argmax(diff)]
    return rect


def _four_point_transform(image, pts):
    rect = _order_points(pts)
    (tl, tr, br, bl) = rect
    width_a = np.hypot(br[0] - bl[0], br[1] - bl[1])
    width_b = np.hypot(tr[0] - tl[0], tr[1] - tl[1])
    max_w = max(int(width_a), int(width_b), 1)
    height_a = np.hypot(tr[0] - br[0], tr[1] - br[1])
    height_b = np.hypot(tl[0] - bl[0], tl[1] - bl[1])
    max_h = max(int(height_a), int(height_b), 1)

    dst = np.array(
        [[0, 0], [max_w - 1, 0], [max_w - 1, max_h - 1], [0, max_h - 1]],
        dtype='float32',
    )
    matrix = cv2.getPerspectiveTransform(rect, dst)
    return cv2.warpPerspective(image, matrix, (max_w, max_h))


def cmd_docscan(input_path: str, output_path: str, mode: str = 'bw'):
    img = cv2.imread(input_path)
    if img is None:
        return {'ok': False, 'error': 'Gagal membaca gambar.'}

    h, w = img.shape[:2]
    ratio = h / 800.0 if h > 800 else 1.0
    small = cv2.resize(img, (max(1, int(w / ratio)), max(1, int(h / ratio))))
    gray_small = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray_small, (5, 5), 0)
    edged = cv2.Canny(blurred, 50, 150)
    edged = cv2.dilate(edged, np.ones((3, 3), np.uint8), iterations=1)

    contours, _ = cv2.findContours(edged, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    contours = sorted(contours, key=cv2.contourArea, reverse=True)[:5]

    doc_contour = None
    min_area = small.shape[0] * small.shape[1] * 0.20
    for c in contours:
        if cv2.contourArea(c) < min_area:
            break
        peri = cv2.arcLength(c, True)
        approx = cv2.approxPolyDP(c, 0.02 * peri, True)
        if len(approx) == 4:
            doc_contour = approx.reshape(4, 2) * ratio
            break

    warped = _four_point_transform(img, doc_contour) if doc_contour is not None else img

    if mode == 'color':
        lab = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
        l_enh = clahe.apply(l_ch)
        merged = cv2.merge((l_enh, a_ch, b_ch))
        result = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)
    else:
        gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
        k = max(31, (min(gray.shape[:2]) // 15) | 1)
        bg = cv2.GaussianBlur(gray, (k, k), 0)
        bg = np.where(bg == 0, 1, bg)
        normalized = cv2.divide(gray, bg, scale=255)
        result = cv2.convertScaleAbs(normalized, alpha=1.25, beta=-25)

    cv2.imwrite(output_path, result, [cv2.IMWRITE_JPEG_QUALITY, 92])
    return {'ok': True, 'path': output_path, 'cropped': doc_contour is not None}


def cmd_topdf(output_pdf: str, image_paths: list[str]):
    if not image_paths:
        return {'ok': False, 'error': 'Minimal 1 gambar diperlukan.'}

    pil_images = []
    for p in image_paths:
        im = Image.open(p).convert('RGB')
        pil_images.append(im)

    first, rest = pil_images[0], pil_images[1:]
    first.save(output_pdf, 'PDF', resolution=150.0, save_all=True, append_images=rest)
    for im in pil_images:
        im.close()
    return {'ok': True, 'path': output_pdf, 'pages': len(image_paths)}


def main():
    if len(sys.argv) < 2:
        print(json.dumps({'ok': False, 'error': 'Subcommand diperlukan.'}))
        sys.exit(1)

    action = sys.argv[1]
    try:
        if action == 'readqr' and len(sys.argv) >= 3:
            res = cmd_readqr(sys.argv[2])
        elif action == 'barcode' and len(sys.argv) >= 4:
            res = cmd_barcode(sys.argv[2], sys.argv[3])
        elif action == 'sisip' and len(sys.argv) >= 5:
            res = cmd_sisip(sys.argv[2], sys.argv[3], sys.argv[4])
        elif action == 'bacasisip' and len(sys.argv) >= 3:
            res = cmd_bacasisip(sys.argv[2])
        elif action == 'docscan' and len(sys.argv) >= 4:
            mode = sys.argv[4] if len(sys.argv) >= 5 else 'bw'
            res = cmd_docscan(sys.argv[2], sys.argv[3], mode)
        elif action == 'topdf' and len(sys.argv) >= 4:
            res = cmd_topdf(sys.argv[2], sys.argv[3:])
        else:
            res = {'ok': False, 'error': 'Argumen tidak valid.'}
    except Exception as exc:
        res = {'ok': False, 'error': str(exc)}

    print(json.dumps(res, ensure_ascii=False))
    if not res.get('ok'):
        sys.exit(1)


if __name__ == '__main__':
    main()
