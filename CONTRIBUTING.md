# Contributing

Use Python 3.11+ and Node.js 22+ with npm. In a fresh checkout, create a virtual environment and install the test requirements.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r tests/requirements.txt
python -m pytest -q
cd frontend
npm ci
npm run build
```

On Windows, use `py -3 -m venv .venv`, then invoke commands through `.venv\Scripts\python.exe` or activate the environment.

For frontend development, run `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8765 --no-proxy-headers` in the project root and `npm run dev` in `frontend`. Use [the Vite development URL](http://127.0.0.1:5173). It proxies the API through the same browser origin.

To run browser tests, use `npm run test:e2e` from `frontend` after building and starting the server. Playwright uses its bundled Chromium after `npx playwright install chromium`. Set `MODSCOPE_BROWSER_CHANNEL=msedge` to use an existing Microsoft Edge installation. The tests synthesize fixtures and make local requests only.

Use generated fixtures for metadata and ZIP tests. Keep real mods, user paths, pack names and exported reports out of changes and issue reports. Include the exact metadata source when adding a parser rule and use `unverified` when its meaning cannot be established from the data.
