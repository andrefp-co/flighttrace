"""Survey 114 regression tests for SV-01..08 and SN-03..05.
Run python release114/tests/survey_browser.py /path/to/site
Install Playwright and Chromium, or set CHROMIUM_PATH to a Chromium executable.
The tests use only local site assets and in-memory test geometry.
"""
import argparse
import csv
import io
import json
import math
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def tetrahedron():
    a, b, c, d = "0 0 0", "40 0 0", "0 12 0", "0 0 5"
    rows = ["solid tetra"]
    for face in ((a,c,b), (a,b,d), (a,d,c), (b,c,d)):
        rows.extend(["facet normal 0 0 0", "outer loop"])
        rows.extend("vertex " + v for v in face)
        rows.extend(["endloop", "endfacet"])
    return ("\n".join(rows) + "\nendsolid tetra\n").encode()


def exercise(browser, url):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 900}, service_workers="block")
    page.set_default_timeout(20000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    sheet = "**/survey.css?v=*"
    page.route(sheet, lambda r: r.abort())
    page.goto(url + "survey.html")
    ui = page.locator("#surveyDesk")

    def q(item):
        return ui.locator("#" + item)

    def download(item):
        with page.expect_download() as result:
            q(item).click()
        return result.value.path().read_bytes()

    def run():
        q("run").click()
        expect(q("run")).to_be_enabled(timeout=90000)
        assert q("report").is_enabled(), q("status").inner_text()
        return json.loads(download("report"))

    expect(q("wait114")).to_contain_text("failed to load")
    expect(q("builtIn")).to_be_hidden()
    # Two consecutive failures must keep the panel hidden. Each retry needs a new link.
    failed = ui.locator('link[rel=stylesheet]').first.element_handle()
    q("wait114").get_by_text("Retry").click()
    expect(q("wait114")).to_contain_text("failed to load")
    expect(q("builtIn")).to_be_hidden()
    assert not failed.evaluate('el => el.isConnected')
    page.unroute(sheet)
    q("wait114").get_by_text("Retry").click()
    expect(q("builtIn")).to_be_visible()
    q("height").fill("60")
    expect(q("rangeWarn")).to_contain_text("40 m LiDAR")
    expect(q("rangeWarn")).to_be_visible()
    q("sensor").select_option("SF45/B")
    expect(q("rangeWarn")).to_contain_text("50 m LiDAR")
    q("height").fill("25")
    expect(q("rangeWarn")).to_be_hidden()
    q("sensor").select_option("Mid-360")
    q("studyPack").locator("summary").click()
    q("packName").fill("Test pack")
    q("packWh").fill("70")
    expect(q("packText")).to_contain_text("Test pack")
    expect(q("packText")).to_contain_text("70 Wh")
    print("SV-03..05 range, pack controls and stylesheet failure recovery passed")

    q("builtIn").click()
    expect(q("run")).to_be_enabled(timeout=45000)
    expect(q("packText")).to_contain_text("79.92 Wh")
    q("fault").select_option("blackout")
    base = run()
    reference = base["variant"]["pack"]
    assert reference["source"] == "reference" and reference["massG"] == 496
    assert reference["wh"] == 79.92 and reference["amps"] == 45
    assert reference["mohm"] == 30 and reference["verified"] is False
    q("xrPack").locator("summary").click()
    q("xrSource").select_option("screen")
    expect(q("report")).to_be_disabled()
    expect(q("packText")).to_contain_text("What-if study")
    q("xrSource").select_option("measured")
    expect(q("packText")).to_contain_text("unverified")
    q("xrPackId").fill("QA-6S")
    q("xrNote").fill("Fictional measurements for automated test")
    q("xrWh").fill("80")
    q("run").click()
    expect(q("status")).to_contain_text("Check Energy")
    q("xrWh").fill("74")
    q("xrR").fill("28")
    q("xrMass").fill("505")
    q("xrAmps").fill("44")
    measured = run()
    mv = measured["variant"]
    pack = mv["pack"]
    assert pack["id"] == "QA-6S" and pack["source"] == "measured" and pack["verified"] is False
    assert pack["note"] == "Fictional measurements for automated test"
    assert pack["stationMm"] == [176,0,16.35] and pack["thermalCoreG"] == 438
    assert measured["stats"]["electrical"]["pack"] == pack
    solver = measured["stats"]["electrical"]["solverInputs"]
    for key, expected in {"wh":74,"mohm":28,"volts":22.2,"amps":44}.items():
        assert solver[key] == expected == pack[key] == measured["configuration"]["pack"][key]
    assert math.isclose(mv["massKg"] - base["variant"]["massKg"],.009)
    assert mv["id"] != base["variant"]["id"] and mv["cgMm"] != base["variant"]["cgMm"]
    assert measured["trace"] != base["trace"] and measured["flightRelease"] == "HOLD"
    q("xrSource").select_option("reference")
    expect(q("packText")).to_contain_text("79.92 Wh")
    q("xrPack").locator("summary").click()
    print("SV-04 XR113 reference, measured inputs, capacity bounds, solver propagation and JSON passed")
    q("mount114").locator("summary").click()
    q("addition").select_option("box")
    expect(q("report")).to_be_disabled()
    box = run()
    v, b = box["variant"], base["variant"]
    assert v["pack"] == reference
    assert v["assemblySolids"] == 303 and b["assemblySolids"] == 302
    assert v["baseSHA256"] == b["baseSHA256"] and v["id"] != b["id"]
    assert math.isclose(v["massKg"] - b["massKg"], 0.05)
    assert v["inertia"] != b["inertia"] and v["cgMm"] != b["cgMm"]
    assert box["trace"] != base["trace"]
    s = box["stats"]
    assert s["geometryBlocked"] > base["stats"]["geometryBlocked"]
    assert s["blockedBy"]["ADD1"] == s["geometryBlocked"] == 53700
    assert s["raysTested"] == 197741
    c = s["channels"]
    assert c["lidar"]["valid"] == 1475 and c["lidar"]["longestGapMs"] == 250
    assert s["radarRecorded"] == 1500 and s["radarLost"] == 0
    assert c["camera"]["valid"] == 1500 and c["radar"]["valid"] == 1500
    assert c["lidarRadar"]["compared"] == 1475 and c["lidarRadar"]["missing"] == 25
    assert box["absoluteVerified"] is False and box["flightRelease"] == "HOLD"
    rows = list(csv.DictReader(io.StringIO(download("sensorCsv").decode())))
    assert len(rows) == 1500 and sum(not row["lidarM"] for row in rows) == 25
    assert all(row["radarM"] and row["cameraM"] for row in rows)
    print("SV-01..02, SN-03..05 assembly +50 g, 53,700 blocked rays, isolated 250 ms dropout passed")

    q("addition").select_option("stl")
    q("partMesh").set_input_files({"name":"fixture.stl","mimeType":"model/stl","buffer":tetrahedron()})
    q("dragChange").fill("-0.001")
    q("channelSetup").locator("summary").click()
    q("fault").select_option("nominal")
    q("radarBias").fill("0.5")
    q("sharedDrop").fill("250")
    solid = run()
    w = solid["variant"]
    assert w["addon"]["triangles"] == 4 and w["id"] != v["id"]
    assert w["deltaCdA"] == -.001 and w["cd0"] < v["cd0"]
    s = solid["stats"]
    assert 0 < s["geometryBlocked"] < 53700
    print("STL", s["durationS"],s["radarRecorded"],s["radarLost"],s["geometryBlocked"],s["sharedMs"])
    assert s["radarRecorded"] == 1475 and s["radarLost"] == 25
    assert all(s["channels"][k]["missing"] == 25 for k in ("camera","radar","lidar"))
    assert s["channels"]["radarCamera"]["overGate"] > c["radarCamera"]["overGate"]
    print("Closed STL, signed drag, shared outage and biased radar passed")

    q("demo").click()
    q("field").select_option("5")
    expect(q("grid")).to_contain_text("9,800")
    grid = download("csv")
    rows = list(csv.DictReader(io.StringIO(grid.decode())))
    assert len(rows) == 9755 and sum(int(row["count"]) for row in rows) == 38987
    q("cell").select_option("0")
    expect(q("field")).to_have_value("2")
    q("data").set_input_files({"name":"grid.csv","mimeType":"text/csv","buffer":grid})
    expect(q("grid")).to_contain_text("38,987")
    assert download("csv") == grid
    for width in (320,390,430):
        page.set_viewport_size({"width":width,"height":844})
        page.wait_for_timeout(150)
        canvas = ui.locator("canvas").bounding_box()
        status = q("status").bounding_box()
        assert status["y"] >= canvas["y"] + canvas["height"] - 0.1
    print("SV-06..08 raw display, weighted grid round trip and small screen layout passed")
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("site",type=Path)
    args = parser.parse_args()
    assert (args.site / "survey.html").is_file()
    handler = partial(QuietHandler, directory=str(args.site.resolve()))
    with ThreadingHTTPServer(("127.0.0.1",0),handler) as server, sync_playwright() as pw:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                     args=["--enable-unsafe-swiftshader"])
        try:
            exercise(browser, f"http://127.0.0.1:{server.server_port}/")
        finally:
            browser.close()
            server.shutdown()
            thread.join()
