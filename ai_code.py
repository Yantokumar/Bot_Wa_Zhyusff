import os
import re
import sys
from pathlib import Path
import requests

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"


def load_dotenv_if_exists(env_path: Path) -> None:
    """Membaca file .env sederhana jika ada tanpa menimpa env yang sudah diset."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def strip_code_fences(text: str) -> str:
    """Menghapus pembungkus ```bahasa dan ``` di awal/akhir jika ada."""
    cleaned = text.strip()
    cleaned = re.sub(r"^```[a-zA-Z0-9_-]*\s*\n", "", cleaned)
    cleaned = re.sub(r"\n```\s*$", "", cleaned)
    return cleaned.strip() + "\n"


def parse_args(argv: list[str]) -> tuple[Path, str, bool]:
    apply = "--apply" in argv
    args = [a for a in argv[1:] if a != "--apply"]
    if len(args) < 2:
        print("Pakai:")
        print('  Preview saja : python ai_code.py <file_target> "<instruksi>"')
        print('  Edit & backup: python ai_code.py <file_target> "<instruksi>" --apply')
        sys.exit(1)
    return Path(args[0]), args[1], apply


def main() -> None:
    project_dir = Path(__file__).resolve().parent
    load_dotenv_if_exists(project_dir / ".env")

    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError(
            "OPENROUTER_API_KEY belum ditemukan. Set di environment variable atau tambahkan ke file .env."
        )

    target_path, instruction, apply = parse_args(sys.argv)
    full_path = target_path if target_path.is_absolute() else (project_dir / target_path)

    if not full_path.exists() or not full_path.is_file():
        raise FileNotFoundError(f"File tidak ditemukan: {full_path}")

    original_code = full_path.read_text(encoding="utf-8")

    project_md = project_dir / "project.md"
    context_note = ""
    if project_md.exists():
        md_excerpt = project_md.read_text(encoding="utf-8")[:2500]
        context_note = f"\n\nKonteks ringkas proyek (project.md):\n{md_excerpt}"

    if apply:
        system_prompt = (
            "Kamu adalah asisten programmer yang teliti. "
            "Tugasmu adalah mengubah kode sesuai instruksi. "
            "Kembalikan HANYA isi kode lengkap hasil edit tanpa penjelasan tambahan dan tanpa komentar pembuka/penutup."
        )
        user_prompt = (
            f"Instruksi edit:\n{instruction}\n\n"
            f"File target: {target_path.as_posix()}\n"
            f"Kode saat ini:\n{original_code}"
            f"{context_note}"
        )
    else:
        system_prompt = (
            "Kamu adalah asisten programmer yang teliti. "
            "Berikan review, penjelasan singkat, dan contoh kode yang jelas serta siap pakai."
        )
        user_prompt = (
            f"Instruksi:\n{instruction}\n\n"
            f"Kode ({target_path.as_posix()}):\n```\n{original_code}\n```"
            f"{context_note}"
        )

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    payload = {
        "model": DEFAULT_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "reasoning": {"enabled": True},
    }

    res = requests.post(
        OPENROUTER_URL,
        headers=headers,
        json=payload,
        timeout=180,
    )
    res.raise_for_status()

    content = res.json()["choices"][0]["message"].get("content") or ""
    if not content.strip():
        raise RuntimeError("Model mengembalikan respons kosong.")

    if not apply:
        print(content)
        return

    backup_path = full_path.with_name(full_path.name + ".bak")
    backup_path.write_text(original_code, encoding="utf-8")

    updated_code = strip_code_fences(content)
    full_path.write_text(updated_code, encoding="utf-8")

    print(f"Backup tersimpan di : {backup_path}")
    print(f"File diperbarui     : {full_path}")


if __name__ == "__main__":
    main()