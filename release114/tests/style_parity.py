"""Compare guest-screen typography and colors to a separate pre-change build.

Run python style_parity.py /path/to/113 /path/to/candidate --browser /path/to/chromium
Add --artifacts /out to capture equivalent PNG views for human comparison.
"""
import argparse
import contextlib
from pathlib import Path
import threading
from collections import defaultdict
from ui114 import Site, ThreadingHTTPServer, sync_playwright

ROUTES = {
    "home": "", "projects": "studio?projects=1", "diagnosis": "diagnosis",
    "survey": "survey", "analyzer": "analyzer", "validate": "validate",
    "validation": "validation", "learn": "learn", "cad": "studio?projects=1",
    "xr": "studio?projects=1&xr=23"
}

# Keep the cascading result for each recurring caption. Text that differs
# (e.g. release number, computed results) is intentionally outside this check.
STYLES = """() => {
 const root = getComputedStyle(document.documentElement);
 // Some browser engines omit custom properties from CSSStyleDeclaration iteration.
 // Read the original design tokens explicitly, and check any additional enumerated ones.
 const tokens = new Set([...root].filter(k=>k.startsWith('--suite-')));
 for (const key of ['--suite-accent', '--suite-base', '--suite-bg', '--suite-dim', '--suite-edge', '--suite-fail', '--suite-heading', '--suite-hold', '--suite-hover', '--suite-ink', '--suite-label', '--suite-line', '--suite-mono', '--suite-muted', '--suite-outline', '--suite-panel', '--suite-pass', '--suite-radius', '--suite-sans', '--suite-small', '--suite-sub', '--suite-target', '--suite-title', '--suite-well']) if (root.getPropertyValue(key).trim()) tokens.add(key);
 const keys = ['fontFamily','fontSize','fontWeight','lineHeight','letterSpacing',
               'color','backgroundColor','textTransform'];
 const style = el => el ? keys.map(k=>getComputedStyle(el)[k]) : null;
 const elements = [...document.querySelectorAll('*')];
 for(const node of elements) if(node.shadowRoot) elements.push(...node.shadowRoot.querySelectorAll('*'));
 const text = elements.flatMap(node=>{
   if(!node.getClientRects().length) return [];
   const label = [...node.childNodes].filter(i=>i.nodeType===3).map(i=>i.textContent.trim()).join('');
   return label ? [[node.nodeName,node.id,label,style(node)]] : [];
 });
 return {
   text, fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>[f.family,f.weight]),
   suite:Object.fromEntries([...tokens].map(k=>[k,root.getPropertyValue(k).trim()])),
   selectors:Object.fromEntries(['body','h1','h2','#pCreate button span','#pCreate button small',
     '#mason114 span','#mason114 small','#review114 .params input'].map(s=>[s,style(document.querySelector(s))]))
 };
}"""


@contextlib.contextmanager
def server(folder):
    with ThreadingHTTPServer(("127.0.0.1", 0), Site) as site:
        site.base, site.delay = folder.resolve(), False
        threading.Thread(target=site.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{site.server_port}/"
        finally:
            site.shutdown()


def capture(browser, url, name, width, label, artifacts):
    page = browser.new_page(service_workers="block", reduced_motion="reduce",
                            has_touch=width < 800, is_mobile=width < 800,
                            viewport={"width": width, "height": 850})
    page.set_default_timeout(60000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    path = ROUTES.get(name, {"review": "diagnosis"}.get(name, name))
    response = page.goto(url + path)
    assert response.ok, (name, response.status)
    if name == "cad":
        page.locator("#pCreate [data-kind=aircraft]").click()
        page.locator("#pName").fill("Trainer")
        page.locator("#pStart").click()
        page.locator(".cad79Mass button").first.wait_for(state="attached")
    if name == "xr":
        page.locator("#xr75").wait_for()
        page.wait_for_function("() => document.querySelector('#xrNumber75')?.textContent.trim()==='302'")
    if name in ("review","diagnosis"):
        page.locator("#study").wait_for()
    if name == "projects":
        page.locator("#pCreate").wait_for()
    if name == "survey":
        page.locator("#start p").first.wait_for()
    if name == "review":
        page.locator("[data-check114=height]").first.click()
        page.locator("#review114 .params input").first.wait_for()
    page.mouse.move(0, 0)
    page.wait_for_timeout(500)
    page.evaluate("document.fonts.ready")
    snapshot = page.evaluate(STYLES)
    if name == "survey":
        # The current intro includes updated import guidance, so compare
        # its computed type and ink separately from equal-text captions.
        snapshot["intro"] = page.locator("#start p").first.evaluate("""el => {
            const s = getComputedStyle(el);
            return [s.fontFamily, s.fontSize, s.color, s.letterSpacing, s.fontWeight, s.lineHeight];
        }""")
    if artifacts:
        artifacts.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=artifacts / f"{name}-{width}-{label}.png", animations="disabled")
    page.close()
    assert not errors, (name, errors)
    assert any("Plex Sans" in font for font, _ in snapshot["fonts"]), (name, snapshot["fonts"])
    return snapshot


def index(snapshot):
    styles = defaultdict(set)
    for tag, element_id, label, style in snapshot["text"]:
        styles[(tag, element_id, label)].add(tuple(style))
    return styles


def audit(browser, base, candidate, width, artifacts):
    problems = []
    count = 0
    for route in ROUTES:
        before = capture(browser, base, route, width, "reference", artifacts)
        after = capture(browser, candidate, route, width, "candidate", artifacts)
        if before.get("intro") != after.get("intro"):
            problems.append((route, "intro", before["intro"], after["intro"]))
        if before["suite"] != after["suite"]:
            problems.append((route, "suite tokens", before["suite"], after["suite"]))
        if before["selectors"]["body"] != after["selectors"]["body"]:
            problems.append((route, "body", before["selectors"]["body"], after["selectors"]["body"]))
        expected, actual = index(before), index(after)
        common = expected.keys() & actual.keys()
        # A missing stylesheet or an unrendered shell must not yield a false pass.
        if len(common) < max(5, len(expected) // 2):
            problems.append((route, "insufficient comparable captions", len(common), len(expected)))
        for key in sorted(common):
            if not actual[key].issubset(expected[key]):
                problems.append((route, key, expected[key], actual[key]))
        print(width, route, len(common), "shared captions", flush=True)
        count += len(common)
        if route == "projects":
            for part in ["span", "small"]:
                new = after["selectors"]["#mason114 " + part]
                old = before["selectors"]["#pCreate button " + part]
                if not old or new != old:
                    problems.append((route, part, old, new))
        if route == "diagnosis":
            mason = capture(browser, candidate, "mason", width, "candidate", artifacts)
            if not before["suite"] or before["suite"] != mason["suite"]:
                problems.append(("mason", "suite tokens", before["suite"], mason["suite"]))
            for key in ("body", "h1", "h2"):
                old, new = before["selectors"][key], mason["selectors"][key]
                if not old or old != new:
                    problems.append(("mason", key, old, new))
            if sorted(mason["fonts"]) != sorted(before["fonts"]):
                problems.append(("mason", "loaded typefaces", before["fonts"], mason["fonts"]))
            review = capture(browser, candidate, "review", width, "candidate", artifacts)
            field = review["selectors"]["#review114 .params input"]
            if field[0] != before["selectors"]["body"][0] or field[5:7] != ["rgb(247, 247, 242)", "rgb(25, 25, 27)"]:
                problems.append(("review", "field", field))
    print(width, "total", count, "differences", len(problems), flush=True)
    for difference in problems[:12]:
        print(difference, flush=True)
    return problems


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--artifacts", type=Path)
    parser.add_argument("--browser")
    args = parser.parse_args()
    with sync_playwright() as pw, server(args.reference) as ref, server(args.candidate) as new:
        chromium = pw.chromium.launch(executable_path=args.browser, args=["--enable-unsafe-swiftshader"])
        failures = [audit(chromium, ref, new, w, args.artifacts) for w in (1350, 390)]
        chromium.close()
    if any(failures):
        raise SystemExit("Style parity failed")
