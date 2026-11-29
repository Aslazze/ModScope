import json
import re
from contextvars import ContextVar
from pathlib import Path

with (Path(__file__).resolve().parents[1] / "frontend" / "src" / "locales.json").open(encoding="utf-8") as stream:
    catalogs = json.load(stream)

locale = ContextVar("modscope_locale", default="fr")


def select_language(value: str) -> str:
    base = re.split(r"[-_]", value.strip().lower(), maxsplit=1)[0]
    return base if base == "fr" or base in catalogs else "en"


def tr(message: str, *values: object) -> str:
    translated = catalogs.get(locale.get(), {}).get(message, message)
    return re.sub(r"\{(\d+)\}", lambda match: str(values[int(match[1])]), translated) if values else translated
