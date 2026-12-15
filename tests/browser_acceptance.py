"""Browser acceptance checks for the static, subpath-hosted costing page."""
import argparse
import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import tempfile
from threading import Thread
import time
from urllib.request import urlopen

from websocket import create_connection


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class Browser:
    def __init__(self, server_port, chrome, profile):
        self.process = subprocess.Popen(
            [chrome, "--headless=new", "--no-first-run", "--disable-extensions",
             "--disable-gpu", "--no-sandbox", "--remote-debugging-port=0", "--user-data-dir=" + str(profile),
             "about:blank"], stdout=subprocess.DEVNULL, stderr=None,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self.base = f"http://127.0.0.1:{server_port}/procurement-decision-dashboard/"
        self.sequence = 0
        self.errors = []
        try:
            config = profile / "DevToolsActivePort"
            wait_for(config.exists)
            port = int(config.read_text().splitlines()[0])
            with urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5) as response:
                page = next(target for target in json.load(response) if target["type"] == "page")
            self.socket = create_connection(page["webSocketDebuggerUrl"], timeout=15, suppress_origin=True)
            self.call("Page.enable")
            self.call("Runtime.enable")
        except BaseException:
            self.process.terminate()
            self.process.wait(timeout=10)
            raise

    def call(self, method, **params):
        self.sequence += 1
        self.socket.send(json.dumps({"id": self.sequence, "method": method, "params": params}))
        while True:
            reply = json.loads(self.socket.recv())
            if reply.get("method") == "Runtime.exceptionThrown":
                self.errors.append(reply["params"]["exceptionDetails"])
            if reply.get("id") == self.sequence:
                if "error" in reply:
                    raise RuntimeError(reply["error"])
                return reply.get("result", {})

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", expression=expression, returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"])
        return result["result"].get("value")

    def navigate(self, path, ready):
        self.call("Page.navigate", url=self.base + path)
        wait_for(lambda: self.evaluate("Boolean(document.querySelector(" + json.dumps(ready) + "))"))

    def viewport(self, width, height, mobile=False):
        self.call("Emulation.setDeviceMetricsOverride", width=width, height=height,
                  deviceScaleFactor=1, mobile=mobile)

    def fill(self, field, value):
        script = """([key, value]) => {
          const input = document.querySelector('[data-field="' + key + '"]');
          input.value = value;
          input.dispatchEvent(new Event('input', {bubbles: true}));
        }"""
        self.evaluate("(" + script + ")(" + json.dumps([field, value]) + ")")

    def click(self, selector):
        self.evaluate("document.querySelector(" + json.dumps(selector) + ").click()")

    def content(self, selector):
        return self.evaluate("document.querySelector(" + json.dumps(selector) + ").textContent")

    def capture(self, file):
        self.evaluate("document.fonts.ready.then(() => true)")
        data = self.call("Page.captureScreenshot", format="png", captureBeyondViewport=False)["data"]
        file.write_bytes(base64.b64decode(data))

    def load_file(self, path):
        doc = self.call("DOM.getDocument")["root"]["nodeId"]
        node = self.call("DOM.querySelector", nodeId=doc, selector="#import-file")["nodeId"]
        self.call("DOM.setFileInputFiles", nodeId=node, files=[str(path)])

    def close(self):
        self.socket.close()
        self.process.terminate()
        self.process.wait(timeout=10)


def wait_for(check, attempts=100):
    for _ in range(attempts):
        if check():
            return
        time.sleep(0.15)
    raise AssertionError("Browser condition did not complete")


def check_workbench(browser, artifacts, temporary):
    browser.viewport(1440, 1000)
    browser.navigate("costing/", "#metrics .metric")
    old_metrics = browser.content("#metrics")
    old_waterfall = browser.content("#waterfall")
    old_bill = browser.content("#bom-inputs [data-value='bom-lead']")
    browser.fill("bom.lead.price", "18500")
    assert browser.content("#metrics") != old_metrics
    assert browser.content("#waterfall") != old_waterfall
    assert browser.content("#bom-inputs [data-value='bom-lead']") != old_bill
    assert "最近一次有效" not in browser.content("#error")
    browser.fill("bom.lead.yieldRate", "0")
    assert browser.evaluate("!document.querySelector('#error').hidden")
    browser.click("#reset")
    assert browser.content("#metrics") == old_metrics

    browser.evaluate("document.querySelector('#donut [data-drill]').dispatchEvent(new "
                     "MouseEvent('click',{bubbles:true}))")
    assert "铅当量" in browser.content("#cost-table")
    browser.click("[data-select='-1']")
    browser.click("[data-step='6']")
    assert "注酸化成" in browser.content("#step-info") and "未分配" in browser.content("#step-info")
    previous = browser.content("#opt-metrics")
    browser.click("[data-field='optimization.volume']")
    assert browser.content("#opt-metrics") != previous
    browser.click("[data-field='optimization.energy']")
    assert "7.20" in browser.content("#opt-metrics")
    browser.click("#reset")

    test_json = temporary / "case.json"
    test_json.write_text(json.dumps({"schema": 1, "batch": 1234}), encoding="utf-8")
    browser.load_file(test_json)
    wait_for(lambda: "本地导入" in browser.content("#edition"))
    assert "1,234" in browser.content("#metrics")
    test_csv = temporary / "case.csv"
    test_csv.write_text("path,value\nbatch,2345\n", encoding="utf-8")
    browser.load_file(test_csv)
    wait_for(lambda: "2,345" in browser.content("#metrics"))
    browser.evaluate("""window.exported = [];
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) window.exported.push(this.download);
      };""")
    for selector in ["#json","#params-csv","#results-csv"]:
        browser.click(selector)
    assert browser.evaluate("window.exported") == [
        "costing-parameters.json","costing-parameters.csv","costing-results.csv"
    ]
    browser.click("#reset")
    browser.evaluate("window.scrollTo(0,0)")
    browser.capture(artifacts / "costing-desktop.png")
    browser.evaluate("document.querySelector('#pricing').scrollIntoView()")
    browser.capture(artifacts / "costing-pricing.png")
    browser.evaluate("document.querySelector('#process').scrollIntoView()")
    browser.capture(artifacts / "costing-process.png")

    browser.viewport(390, 844, mobile=True)
    browser.evaluate("window.scrollTo(0,0)")
    browser.navigate("costing/", "#metrics .metric")
    info = browser.evaluate("""({viewport: innerWidth, layout: document.documentElement.clientWidth,
      full: document.documentElement.scrollWidth, containers: [...document.querySelectorAll('body,.shell,main,section,#view-nav,.sidebar,.wc-split,#report')].map(e => [e.tagName,e.id,e.clientWidth,e.scrollWidth,getComputedStyle(e).overflowX])})""")
    assert info["full"] <= 390 and info["layout"] == 390, info
    browser.capture(artifacts / "costing-mobile.png")

    browser.viewport(1440, 1000)
    browser.call("Emulation.setEmulatedMedia", media="print")
    assert browser.evaluate("getComputedStyle(document.querySelector('#report')).display === 'block'")
    data = browser.call("Page.printToPDF", printBackground=True, preferCSSPageSize=True)["data"]
    (artifacts / "SPG12-630W-A4-report.pdf").write_bytes(base64.b64decode(data))
    browser.call("Emulation.setEmulatedMedia", media="screen")

    browser.navigate("index.html", "#overview-metrics .metric")
    assert browser.evaluate("Boolean(document.querySelector('nav a[href=\"costing/\"]'))")
    for fragment in ["base", "units", "technical", "lead", "sim", "supplier", "rough", "sources"]:
        browser.evaluate("location.hash = " + json.dumps(fragment))
        wait_for(lambda: browser.evaluate("!document.getElementById(" + json.dumps(fragment) + ").hidden"))
    assert not browser.errors, browser.errors


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chrome", default=os.environ.get("COSTING_CHROME",
                        r"C:\Program Files\Google\Chrome\Application\chrome.exe"))
    parser.add_argument("--artifacts", type=Path, required=True)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    artifacts = args.artifacts.resolve()
    artifacts.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1",0), partial(QuietHandler, directory=repo.parent)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with tempfile.TemporaryDirectory(dir=repo.parent, prefix="costing-browser-", ignore_cleanup_errors=True) as directory:
                temp = Path(directory)
                browser = Browser(server.server_port,args.chrome,temp / "chrome")
                try:
                    browser.base = f"http://127.0.0.1:{server.server_port}/{repo.name}/"
                    check_workbench(browser,artifacts,temp)
                finally:
                    browser.close()
        finally:
            server.shutdown()
    print("PASS: live calculations, charts, contract isolation, drill-down, local files, mobile width, print, and legacy navigation.")


if __name__ == "__main__":
    main()
