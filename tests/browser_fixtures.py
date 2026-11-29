import sys
from pathlib import Path

from .fixtures import demo_pack


def main():
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    for name, data in demo_pack().items():
        (output / name).write_bytes(data)
    (output / "ignored.txt").write_text("Synthetic non-JAR fixture", encoding="utf-8")


if __name__ == "__main__":
    main()
