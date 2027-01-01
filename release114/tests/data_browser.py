"""FlightTrace 114 browser regressions for VAL, REF and LOG.

Run with Python 3 and Playwright. Example from a checkout:
    python release114/tests/data_browser.py /path/to/built-site
Set CHROMIUM_PATH if Playwright's Chromium is not installed in its usual location.
The local server serves only the requested build tree on an ephemeral loopback port.
"""
import argparse
from zipfile import ZipFile
import csv
import hashlib
import io
import json
import os
import threading
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


@contextmanager
def local_server(root):
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(root))) as srv:
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        try:
            yield "http://127.0.0.1:%s/" % srv.server_port
        finally:
            srv.shutdown()
            thread.join()


def run(root, browser, url):
    failures = []
    passed = []
    context = browser.new_context(viewport={"width": 1400, "height": 980})
    page = context.new_page()
    page.set_default_timeout(6500)
    page.on("pageerror", lambda err: failures.append(str(err)))
    page.route("**/*", lambda route: route.continue_()
               if route.request.url.startswith((url, "blob:", "data:")) else route.abort())
    locate = page.locator

    def passed_test(identifier):
        assert not failures, failures
        print("PASS", identifier, flush=True)
        passed.append(identifier)

    def goto(tool):
        response = page.goto(url + tool + ".html")
        assert response.ok, response.status
        expect(locate(f'script[src*="{tool}.js?v="]')).to_have_count(1)
        # A navigation can finish before guest initialization. The ordinary file
        # picker is blocked by <main inert> until initialLog() renders the demo.
        # set_input_files bypasses that UI check, so wait for the actual ready state.
        if tool == "analyzer":
            expect(locate('main:not([inert]):not([aria-busy="true"])')).to_be_visible(timeout=18000)
            expect(locate("#analysisBusy")).to_be_hidden()
            expect(locate("#name")).to_have_text("Kitty Hawk survey")
        elif tool == "validate":
            expect(locate("#simName")).to_have_text("Synthetic · bus model", timeout=18000)

    def download(selector):
        with page.expect_download(timeout=6500) as event:
            locate(selector).click()
        output = event.value
        return output.suggested_filename, output.path().read_text(encoding="utf-8")

    def report(selector="#json"):
        return json.loads(download(selector)[1])

    def input_csv(selector, name, text):
        locate(selector).set_input_files(
            {"name": name, "mimeType": "text/csv", "buffer": text.encode("utf-8")})

    def pair(sim, obs):
        input_csv("#simFile", "model.csv", sim)
        input_csv("#obsFile", "meter.csv", obs)
        expect(locate("#obsName")).to_have_text("meter.csv")
        expect(locate("#simName")).to_have_text("model.csv")

    def series(values, channel="current_a"):
        return "time_s," + channel + "\n" + "".join(f"{j},{x}\n" for j, x in enumerate(values))

    def constant(value, unit="current_a"):
        return series([value] * 3, unit)

    goto("validate")
    expect(locate("#review")).to_contain_text("68 samples outside")
    locate("#obsKey").select_option("Current · A")
    expect(locate("#message")).to_contain_text("Cannot compare V with A")
    expect(locate("#json")).to_be_disabled()
    expect(locate("#csv")).to_be_disabled()
    expect(locate("#confirmed")).to_be_hidden()
    # Directly toggling the checkbox cannot bypass the dimensional check.
    locate("#confirmed").evaluate("(node) => {node.checked=true;node.dispatchEvent(new Event('change'))}")
    expect(locate("#json")).to_be_disabled()
    locate("#example").click()
    expect(locate("#simKey")).to_have_value("Bus · V")
    expect(locate("#obsKey")).to_have_value("Bus · V")
    initial = report()
    assert initial["outsideBand"] == 68 and initial["matched"] == 401
    assert initial["measurementStd"] == 0.025 and initial["simulationStd"] == 0.035
    locate("#px4").click()
    px4 = report()
    assert px4["matched"] == 308 and px4["expandedUncertainty"] is None
    assert px4["sourceDeclaration"] == "same-source"
    passed_test("VAL-05")
    pair(constant(1), constant(1000, "current_ma"))
    expect(locate("#unitText")).to_contain_text("from mA to A")
    expect(locate("#json")).to_be_disabled()
    locate("#confirmed").check()
    converted = report()
    assert converted["rmse"] == 0 and converted["unitMapping"]["multiplier"] == 0.001
    pair(constant(1), constant(1, "sensor_reading"))
    expect(locate("#unitText")).to_contain_text("matching units")
    expect(locate("#csv")).to_be_disabled()
    locate("#confirmed").check()
    assert report()["unitMapping"]["known"] is False
    pair(constant(1), constant(1, "sensor_mv"))
    expect(locate("#message")).to_contain_text("Cannot compare A with mV")
    expect(locate("#json")).to_be_disabled()
    passed_test("VAL-02")

    pair(constant(1), constant(1))
    expect(locate("#lineage")).to_be_disabled()
    expect(locate("#sourceNote")).to_contain_text("Self-comparison")
    expect(locate("#simU")).to_be_disabled()
    expect(locate("#obsU")).to_be_disabled()
    same = report()
    assert same["sameRecording"] and same["selfComparison"]
    assert same["outsideBand"] is None and same["expandedUncertainty"] is None
    assert same["measurement"]["sha256"] == hashlib.sha256(constant(1).encode()).hexdigest()
    pair(constant(1), constant(2))
    expect(locate("#lineage")).to_have_value("unconfirmed")
    expect(locate("#simU")).to_be_disabled()
    expect(locate("#lineage")).to_be_enabled()
    locate("#lineage").select_option("same-source")
    assert report()["expandedUncertainty"] is None
    # The project handoff must keep the original paired evidence and source selector working.
    page.evaluate("""async () => {
      const trace=[0,1,2].map(t=>({t,online:true,bus_v:12,current:1}));
      const ref=await ReviewEvidence.reference({name:"Electrical fixture"},trace);
      ReviewEvidence.packet(ref,trace);
    }""")
    page.goto(url+"validate.html#project")
    page.reload()
    expect(locate("#paired")).to_be_visible()
    input_csv("#obsFile","paired.csv","time_s,current_a,bus_v\n0,1,12\n1,1,12\n2,1,12\n")
    expect(locate("#pairResult")).to_contain_text("3 simultaneous samples")
    expect(locate("#sourceDeclaration")).to_be_visible()
    locate("#lineage").select_option("independent")
    locate("#sameNode").check()
    paired=report()
    assert paired["pairedEvidence"]["mode"]=="independent"
    assert paired["pairedEvidence"]["power"]["paired"]==3
    goto("validate")
    passed_test("VAL-03")

    for sim, obs, outside in [(12.0, 12.1, 0), (12.1, 12.2, 0), (12.2, 12.3, 0),
                              (12.3, 12.2, 0), (12.2, 12.30000001, 3), (12.2, 12.29999999, 0)]:
        pair(constant(sim), constant(obs))
        locate("#lineage").select_option("independent")
        locate("#simU").fill("0.05")
        locate("#obsU").fill("0")
        result = report()
        assert result["outsideBand"] == outside and result["expandedUncertainty"] == 0.1, result
        assert result["sourceDeclaration"] == "independent"
        _, text = download("#csv")
        records = list(csv.DictReader(io.StringIO(text)))
        assert sum(int(r["outside_band"]) for r in records) == outside
        assert all(r["simulation_sample"] == "direct" for r in records)
    passed_test("VAL-01")

    pair(series([0, 1, "", 3, 4, 5]), series(range(6)))
    missing = report()
    assert (missing["matched"], missing["direct"], missing["interpolated"],
            missing["skippedInGaps"], missing["excluded"]) == (5, 5, 0, 1, 1), missing
    locate("#gap").fill("8")
    assert report()["matched"] == 5
    _, text = download("#csv")
    assert [int(r["time_s"]) for r in csv.DictReader(io.StringIO(text))] == [0, 1, 3, 4, 5]
    pair("time_s,current_a\n0,0\n2,2\n4,4\n", series(range(6)))
    interpolated = report()
    assert (interpolated["direct"], interpolated["interpolated"], interpolated["excluded"]) == (3, 2, 1)
    _, text = download("#csv")
    assert [r["simulation_sample"] for r in csv.DictReader(io.StringIO(text))] == [
        "direct", "interpolated", "direct", "interpolated", "direct"]
    passed_test("VAL-04")

    goto("validation")
    locate('[data-case="AERO-01"]').click()
    locate("#filter").select_option("pass")
    assert page.url.endswith("#EE-01"), page.url
    assert report("#download")["caseId"] == "EE-01"
    page.reload()
    expect(locate("#details")).to_contain_text("RC step response")
    locate("#query").fill("nonexistent item 556")
    expect(locate("#download")).to_be_disabled()
    page.wait_for_url(lambda u: "#" not in u)
    assert "#" not in page.url
    expect(locate("#download")).to_be_disabled()
    locate("#query").fill("AVL")
    page.wait_for_url("**/#AERO-01" if page.url.endswith("/") else "**#AERO-01")
    assert page.url.endswith("#AERO-01")
    passed_test("REF-01")
    locate("#query").fill("")
    for case in ["EE-01", "AERO-01", "PCB-01", "FEA-01", "CFD-01"]:
        locate(f'[data-case="{case}"]').click()
        locate("#details summary").click()
        expect(locate("#details")).to_contain_text("Download reference cases")
        assert "drivers77.cjs" in locate("#details").inner_text()
        ref = report("#download")
        assert ref["caseId"] == case and not ref["archiveOnly"]
        assert ref["rerun"]["driver"]==ref["driver"]
        assert ref["rerun"]["status"]==("fail" if case=="AERO-01" else "pass")
        if case=="EE-01":
            with page.expect_download(timeout=20000) as dl:
                locate('#details details a[download]').click()
            archive=dl.value.path()
            assert hashlib.sha256(archive.read_bytes()).hexdigest()==ref["bundleSha256"]
            with ZipFile(archive) as z:
                assert z.testzip() is None
                replay={r["caseId"]:r for r in json.loads(z.read("results/replay.json"))}
                assert {"tools/drivers77.cjs","drivers77.js","LICENSE","verify.cjs"}.issubset(z.namelist())
        assert replay[case]["fixtureSha256"]==ref["record"]["fixtureSha256"]
        assert replay[case]["outputSha256"]==ref["record"]["outputSha256"]
        assert len(ref["record"]["fixtureSha256"]) == 64
    passed_test("REF-02")

    goto("analyzer")
    expect(locate("#name")).to_have_text("Kitty Hawk survey")
    locate("#inspect").click()
    locate("#scanDlg summary").click()
    expect(locate("#scanDlg a")).to_have_attribute(
        "href", "https://github.com/andrefp-co/flighttrace/blob/main/docs/METHODS.md")
    assert (root / "docs/METHODS.md").stat().st_size > 0
    page.keyboard.press("Escape")
    passed_test("LOG-04")

    def open_log(name, text):
        input_csv("#file", name, text)
        expect(locate("#name")).to_have_text(name)
        expect(locate("#analysisBusy")).to_be_hidden()

    def export_log():
        locate("#export").click()
        name, raw = download("#report")
        page.keyboard.press("Escape")
        return name, json.loads(raw)

    def chart():
        locate("#export").click()
        name, raw = download("#save")
        page.keyboard.press("Escape")
        rows = list(csv.DictReader(io.StringIO(raw)))
        times = [float(row["time_s"]) for row in rows]
        assert all(a <= b for a, b in zip(times, times[1:]))
        return name, raw, rows

    def round_trip(original_name):
        before = export_log()[1]["statistics"]
        _, raw, rows = chart()
        open_log(original_name + "-plots.csv", raw)
        after = export_log()[1]["statistics"]
        assert len(after) >= 2
        for key, stats in after.items():
            assert stats == before[key], (key, stats, before.get(key))
        return rows

    assert len(round_trip("kitty")) == 3181
    example = (root / "example.csv").read_text()
    open_log("example.csv", example)
    assert len(round_trip("example")) == 11
    uneven = "time_s,bus_v,current_a,height_m\n0,10,1,0\n1,11,,1\n2,12,3,\n3,13,,3\n4,14,5,4\n5,15,,5\n6,16,7,6\n"
    open_log("mixed.csv", uneven)
    rows = round_trip("mixed")
    assert len(rows) == 7 and rows[1]["current_a"] == "" and rows[2]["height_m"] == ""
    passed_test("LOG-05")

    track = "time_s,east_m,north_m,current_a\n0,0,0,0\n1,1,0,1\n2,,,\n3,300,0,3\n4,301,0,4\n5,302,0,5\n"
    open_log("jump.csv", track)
    expect(locate("#distance")).to_contain_text("3.0 m track")
    expect(locate("#distance")).to_contain_text("299.0 m across gaps excluded")
    first_name, result = export_log()
    assert result["summary"]["position_gaps"] == 1
    assert result["summary"]["track_m"] == 3
    assert result["summary"]["excluded_gap_chords_m"] == 299
    geo="time_s,lat,lon,current_a\n0,38,-77,0\n1,38.00001,-77,1\n2,,,\n3,38.01001,-77,3\n4,38.01002,-77,4\n5,38.01003,-77,5\n"
    open_log("latlon.csv",geo)
    geo_result=export_log()[1]["summary"]
    assert 3.3 < geo_result["track_m"] < 3.4, geo_result
    assert 1111 < geo_result["excluded_gap_chords_m"] < 1113, geo_result
    open_log("jump.csv",track)
    passed_test("LOG-01")
    expected_digest = hashlib.sha256(track.encode()).hexdigest()
    assert expected_digest[:12] in first_name
    assert result["recording"]["sha256"] == expected_digest
    assert "jump.csv" not in json.dumps(result)
    locate("#export").click()
    locate("#sourceName114").check()
    locate("#sourceLabel114").fill("Trial A")
    explicit = report("#report")
    assert explicit["recording"]["filename"] == "jump.csv"
    assert explicit["recording"]["label"] == "Trial A"
    page.keyboard.press("Escape")
    open_log("another.csv", track.replace("302", "303"))
    next_name, other = export_log()
    assert first_name != next_name and "filename" not in other["recording"] and "label" not in other["recording"]
    passed_test("LOG-03")

    slow = "time_s,current_a,event\n0,0,start\n5,1,\n10,2,\n15,3,\n20,4,\n25,5,end\n"
    open_log("regular.csv", slow)
    regular = export_log()[1]
    assert regular["summary"]["channel_gaps"] == 0
    assert [e["label"] for e in regular["events"]] == ["start", "end"]
    open_log("irregular.csv", slow.replace("25,5,end", "50,5,end"))
    interrupted = export_log()[1]
    assert interrupted["summary"]["channel_gaps"] == 1
    assert len([e for e in interrupted["events"] if e["label"].startswith("Row gap")]) == 1
    passed_test("LOG-02")
    # The same parser embedded in the browser must also work without workers.
    page.add_init_script("Object.defineProperty(window,'Worker',{value:undefined})")
    goto("analyzer")
    open_log("direct.csv", slow)
    assert len(export_log()[1]["events"]) == 2
    open_log("direct-mixed.csv", uneven)
    assert len(round_trip("direct-mixed")) == 7
    page.set_viewport_size({"width":390,"height":844})
    for tool in ["analyzer","validate","validation"]:
        goto(tool)
        if tool=="analyzer":
            locate("#export").click()
            expect(locate("#sourceLabel114")).to_be_visible()
            assert locate("#exports").evaluate("(el)=>el.scrollWidth<=el.clientWidth+1")
            page.keyboard.press("Escape")
        if tool=="validate":
            pair(constant(1),constant(1000,"current_ma"))
            expect(locate("#sourceDeclaration")).to_be_visible()
            locate("#confirmed").check()
            assert report()["rmse"]==0
        if tool=="validation":
            locate("#details summary").click()
            expect(locate("#details")).to_contain_text("Download reference cases")
        assert locate("body").evaluate("(el)=>el.scrollWidth<=el.clientWidth+1")
    assert not failures, failures
    print("PASS embedded parser and 390 px layouts",flush=True)
    assert len(set(passed)) == 12
    print(f"{len(passed)} audit IDs passed in {browser.version}. No uncaught page errors.")
    context.close()


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("site", type=Path, help="Built site directory containing analyzer.html")
    args.add_argument("--browser",default=os.getenv("CHROMIUM_PATH"))
    options=args.parse_args()
    root=options.site.resolve(strict=True)
    with local_server(root) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=options.browser)
        try:
            run(root, browser, url)
        finally:
            browser.close()
