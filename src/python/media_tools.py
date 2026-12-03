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
        else:
            res = {'ok': False, 'error': 'Argumen tidak valid.'}
    except Exception as exc:
        res = {'ok': False, 'error': str(exc)}

    print(json.dumps(res, ensure_ascii=False))
    if not res.get('ok'):
        sys.exit(1)


if __name__ == '__main__':
    main()
