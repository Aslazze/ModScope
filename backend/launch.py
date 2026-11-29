import os
import threading
import webbrowser

import uvicorn

from .main import FRONTEND

HOST = "127.0.0.1"
PORT = 8765
URL = f"http://{HOST}:{PORT}"


class LocalServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started:
            print(f"MODSCOPE 0.1 · {URL} · Ctrl+C pour arrêter.", flush=True)
            if os.environ.get("MODSCOPE_NO_BROWSER") != "1":
                threading.Thread(target=webbrowser.open, args=(URL,), daemon=True).start()


def main():
    if not (FRONTEND / "index.html").is_file():
        raise SystemExit("Interface non compilée. Lancez le script de démarrage ou consultez README.fr.md.")
    LocalServer(uvicorn.Config(
        "backend.main:app",
        host=HOST,
        port=PORT,
        access_log=False,
        proxy_headers=False,
        timeout_keep_alive=5,
    )).run()


if __name__ == "__main__":
    main()
