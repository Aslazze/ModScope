import pytest
from fastapi.testclient import TestClient

from backend.main import create_app

from .fixtures import demo_pack, fabric_jar


@pytest.fixture
def client():
    with TestClient(create_app(), base_url="http://127.0.0.1:8765", headers={"X-Modscope": "local"}) as test_client:
        yield test_client


def start(client, profile=None):
    response = client.post("/api/imports", json=profile or {})
    assert response.status_code == 201
    return response.json()["id"]


def upload(client, import_id, filename, data):
    return client.put(
        f"/api/imports/{import_id}/files", params={"name": filename}, content=data,
        headers={"Content-Type": "application/octet-stream"},
    )


def test_import_simulation_json_and_markdown(client):
    health = client.get("/api/health")
    assert health.json()["version"] == "0.1.0"
    assert health.headers["cache-control"] == "no-store"
    batch = start(client, {"side": "client", "minecraft": "1.21.1"})
    files = {**demo_pack(), "broken.jar": b"bad"}
    for index, (name, data) in enumerate(files.items(), 1):
        assert upload(client, batch, name, data).json() == {"files": index}
    response = client.post(f"/api/imports/{batch}/finish")
    assert response.status_code == 200
    analysis = response.json()
    assert analysis["files"] == 8 and len(analysis["mods"]) == 8
    assert any(item["code"] == "corrupt" for item in analysis["issues"])
    assert "dependencies" not in analysis["mods"][0]
    selected = analysis["mods"][0]["key"]
    result = client.post(f"/api/analyses/{batch}/simulate/{selected}").json()
    assert result["direct"] and result["indirect"]
    report = client.get(f"/api/analyses/{batch}/report/json", params={"mod": selected})
    assert report.headers["content-disposition"].endswith('"modscope-rapport.json"')
    assert report.json() == {"schema_version": 1, "analysis": analysis, "impact": result}
    report = client.get(f"/api/analyses/{batch}/report/md", params={"mod": selected})
    assert report.headers["content-type"].startswith("text/markdown")
    assert "Dépendants directs" in report.text and r"fabric\.mod\.json" in report.text
    assert client.get(f"/api/analyses/{batch}/report/json").json()["impact"] is None
    assert client.post(f"/api/analyses/{batch}/simulate/unknown").status_code == 404


def test_host_and_browser_origin_restrictions(client):
    assert client.get("/api/health", headers={"Origin": "https://example.org"}).status_code == 403
    assert client.get("/api/health", headers={"Host": "example.org"}).status_code == 400
    assert client.get("/api/health", headers={"X-Modscope": ""}).status_code == 403
    assert client.get("/api/health", headers={"Origin": str(client.base_url)}).status_code == 200
    assert client.get("/api/health").headers["x-frame-options"] == "DENY"


def test_invalid_payload_and_stale_ids(client, monkeypatch):
    assert client.post("/api/imports", json={"side": "neither"}).status_code == 422
    batch = start(client)
    assert client.post(f"/api/imports/{batch}/finish").status_code == 422
    assert upload(client, batch, "../private.jar", b"file").status_code == 422
    assert client.put(f"/api/imports/{batch}/files", params={"name": "form.jar"}).status_code == 415
    monkeypatch.setattr("backend.main.MAX_FILE", 64)
    oversized = client.put(f"/api/imports/{batch}/files", params={"name": "large.jar", "omitted_size": 65},
                           headers={"Content-Type": "application/octet-stream"})
    assert oversized.json()["files"] == 1
    assert upload(client, batch, "large2.jar", b"x" * 100).json()["files"] == 2
    analysis = client.post(f"/api/imports/{batch}/finish").json()
    assert [item["code"] for item in analysis["issues"]] == ["limit", "limit"]
    assert upload(client, batch, "stale.jar", b"file").status_code == 404


def test_stream_limit_without_content_length(client, monkeypatch):
    monkeypatch.setattr("backend.main.MAX_FILE", 8)
    batch = start(client)
    response = upload(client, batch, "stream.jar", iter([b"1234", b"5678", b"9"]))
    assert response.json()["files"] == 1
    assert client.post(f"/api/imports/{batch}/finish").json()["issues"][0]["code"] == "limit"


def test_report_escapes_untrusted_markup(client):
    batch = start(client)
    upload(client, batch, "marked.jar", fabric_jar("marked", name="<script>alert(1)</script> ![img](https://example.org)"))
    client.post(f"/api/imports/{batch}/finish")
    report = client.get(f"/api/analyses/{batch}/report/md").text
    assert "<script>" not in report
    assert r"\!\[img\]\(" in report


@pytest.mark.parametrize(("locale", "expected"), [
    ("fr-CA", "Archive ZIP illisible."),
    ("en-US", "Unreadable ZIP archive."),
    ("nl-NL", "Unreadable ZIP archive."),
])
def test_import_diagnostics_follow_the_requested_locale(client, locale, expected):
    client.headers["X-Modscope-Language"] = locale
    batch = start(client)
    upload(client, batch, "broken.jar", b"bad")
    result = client.post(f"/api/imports/{batch}/finish").json()
    assert result["issues"][0]["message"] == expected
