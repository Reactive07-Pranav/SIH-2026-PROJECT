import io
import json

import pytest
from PIL import Image

from app.reference.colorimetry import delta_e_2000, lab_to_linear, linear_to_lab, srgb8_to_lab
from app.reference.identify import identify
from app.reference.store import DATA_FILE
from conftest import login

DATA = json.loads(DATA_FILE.read_text(encoding="utf-8"))
SUBS = {s["id"]: s for s in DATA["substances"]}


def ref(kit: str, substance: str, step: int = 1) -> dict:
    return next(r for r in DATA["reactions"] if r["kit"] == kit and r["substance"] == substance and r["step"] == step)


# Sharma, Wu & Dalal (2005), "The CIEDE2000 color-difference formula: implementation notes...", Table 1.
SHARMA_PAIRS = [
    ((50, 2.6772, -79.7751), (50, 0, -82.7485), 2.0425),
    ((50, 3.1571, -77.2803), (50, 0, -82.7485), 2.8615),
    ((50, 0, 0), (50, -1, 2), 2.3669),
    ((50, 2.5, 0), (73, 25, -18), 27.1492),
    ((50, 2.5, 0), (61, -5, 29), 22.8977),
    ((60.2574, -34.0099, 36.2677), (60.4626, -34.1751, 39.4387), 1.2644),
    ((63.0109, -31.0961, -5.8663), (62.8187, -29.7946, -4.0864), 1.2630),
    ((2.0776, 0.0795, -1.1350), (0.9033, -0.0636, -0.5514), 0.9082),
]


@pytest.mark.parametrize("lab1,lab2,expected", SHARMA_PAIRS)
def test_ciede2000_matches_published_pairs(lab1, lab2, expected):
    assert delta_e_2000(lab1, lab2) == pytest.approx(expected, abs=1e-4)
    assert delta_e_2000(lab2, lab1) == pytest.approx(expected, abs=1e-4)


def test_srgb_white_is_lab_100():
    L, a, b = srgb8_to_lab([255, 255, 255])
    assert L == pytest.approx(100, abs=0.01) and abs(a) < 0.01 and abs(b) < 0.01


def test_dataset_is_complete_and_sourced():
    assert len(DATA["chart"]["patches"]) == 24
    assert len(DATA["iscc"]) == 267
    source_ids = {s["id"] for s in DATA["sources"]}
    assert all(r["source"] in source_ids for r in DATA["reactions"])
    nij = [r for r in DATA["reactions"] if r["evidence"] == "munsell"]
    assert len(nij) >= 150 and all(r.get("munsell") for r in nij)
    assert {k["id"] for k in DATA["kits"]} >= {"marquis", "simons", "duquenois_levine", "cobalt_thiocyanate", "saliva_alcohol"}


def test_reference_colours_never_flip_verdict():
    """A sample that IS a reference colour may come out inconclusive (colours shared across substances),
    but must never read as the opposite group: a drug colour never 'negative', a benign colour never 'positive'."""
    flips = []
    for r in DATA["reactions"]:
        expected = "positive" if SUBS[r["substance"]]["group"] == "drug" else "negative"
        # Both the source colour and what an 8-bit photo of it can hold.
        for sample in (r["lab"], srgb8_to_lab(r["srgb"])):
            out = identify(sample, r["kit"], DATA["reactions"], SUBS)
            if out["verdict"] not in ("inconclusive", expected):
                flips.append((r["id"], out["verdict"]))
    assert flips == []


def test_lab_round_trips_through_linear():
    for lin in ([0.2, 0.5, 0.8], [-0.1, 0.3, 0.6], [1.2, 0.4, 0.05]):
        assert lab_to_linear(linear_to_lab(lin)) == pytest.approx(lin, abs=1e-6)


def test_out_of_gamut_reference_matches_what_a_camera_records():
    r = ref("cobalt_thiocyanate", "cocaine")              # Munsell 5B 5/10 lies outside sRGB
    photo = srgb8_to_lab(r["srgb"])                       # the most an 8-bit photo can hold of it
    assert delta_e_2000(r["lab"], photo) > 5
    out = identify(photo, "cobalt_thiocyanate", DATA["reactions"], SUBS)
    assert out["deltaE"] < 1 and "cocaine" in {c["substance"] for c in out["candidates"]}


def test_specific_reactions_identify_their_drug():
    meth = identify(ref("simons", "methamphetamine")["lab"], "simons", DATA["reactions"], SUBS)
    assert meth["verdict"] == "positive" and meth["best"]["substance"] in ("methamphetamine", "mdma")
    thc = identify(ref("duquenois_levine", "thc", 3)["lab"], "duquenois_levine", DATA["reactions"], SUBS)
    assert thc["verdict"] == "positive" and thc["best"]["substance"] == "thc"


def test_colour_far_from_everything_is_inconclusive():
    out = identify(srgb8_to_lab([20, 200, 20]), "simons", DATA["reactions"], SUBS)
    assert out["verdict"] == "inconclusive" and out["reason"] == "no-match"


def test_poor_calibration_only_makes_verdicts_more_cautious():
    lab = ref("marquis", "heroin")["lab"]
    sharp = identify(lab, "marquis", DATA["reactions"], SUBS, calibration_error=1)
    blurry = identify(lab, "marquis", DATA["reactions"], SUBS, calibration_error=12)
    assert len(blurry["candidates"]) >= len(sharp["candidates"])


def test_alcohol_strip_levels():
    zero = identify(ref("saliva_alcohol", "bac_000")["lab"], "saliva_alcohol", DATA["reactions"], SUBS)
    high = identify(ref("saliva_alcohol", "bac_030")["lab"], "saliva_alcohol", DATA["reactions"], SUBS)
    assert zero["verdict"] == "negative"
    assert high["verdict"] == "positive" and high["best"]["bac"] == pytest.approx(0.3)


def test_reference_api_reads_from_database(client):
    res = client.get("/api/reference")
    assert res.status_code == 200
    body = res.json()
    assert body["version"] == DATA["version"]
    assert len(body["reactions"]) == len(DATA["reactions"]) and len(body["chart"]["patches"]) == 24
    assert client.get("/api/reference", headers={"If-None-Match": res.headers["etag"]}).status_code == 304


def test_identify_endpoint(client):
    res = client.post("/api/reference/identify", json={"kit": "simons", "rgb": ref("simons", "methamphetamine")["srgb"]})
    assert res.status_code == 200 and res.json()["verdict"] == "positive"
    assert client.post("/api/reference/identify", json={"kit": "nope", "rgb": [1, 2, 3]}).status_code == 404


def test_health_reports_database_and_reference(client):
    body = client.get("/api/health").json()
    assert body["database"]["dialect"] == "sqlite" and body["database"]["connected"] is True
    assert body["reference"]["version"] == DATA["version"] and body["reference"]["colours"] == len(DATA["reactions"])


def test_quick_scan_uses_chosen_kit(client):
    headers = login(client, "OP001", "test123")
    buf = io.BytesIO()
    Image.new("RGB", (300, 300), tuple(ref("simons", "methamphetamine")["srgb"])).save(buf, "PNG")
    res = client.post("/api/scan", data={"kit": "simons"},
                      files={"file": ("pad.png", buf.getvalue(), "image/png")}, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["kit"] == "simons" and body["classification"] == "positive" and body["candidates"]
    bad = client.post("/api/scan", data={"kit": "nope"}, files={"file": ("pad.png", buf.getvalue(), "image/png")}, headers=headers)
    assert bad.status_code == 400
