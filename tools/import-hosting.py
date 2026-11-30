"""Restore the current Firebase Hosting release. Never reads school database records."""
import concurrent.futures
import gzip
import hashlib
import json
import os
from pathlib import Path
import tempfile
import subprocess
import shutil
import zlib
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

SITE = "the-one-school-system-zafarwal"
API = "https://firebasehosting.googleapis.com/v1beta1/"
ORIGIN = f"https://{SITE}.web.app"
TOKEN = os.environ["HOSTING_TOKEN"]


def api(path, **params):
    request = Request(API + path + "?" + urlencode(params), headers={"Authorization": "Bearer " + TOKEN})
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def current():
    release = api(f"sites/{SITE}/releases", pageSize=1)["releases"][0]
    return release["version"]["name"]


def verify(content, expected):
    # Different Firebase CLI / zlib versions can produce different gzip bytes
    # for identical source bytes. Accept only exact SHA-256 matches, including
    # standard compression levels and memory settings.
    for level in (9, 6, 1, 0, 2, 3, 4, 5, 7, 8):
        for memory in (8, 9, 7, 6, 5, 4, 3, 2, 1):
            compressor = zlib.compressobj(level, zlib.DEFLATED, 31, memory)
            encoded = compressor.compress(content) + compressor.flush()
            # Confirmed against the deployed modules/types.js hash: a valid
            # gzip member uses XFL=2 and OS=10. These metadata bytes do not
            # change its uncompressed contents.
            for xfl in dict.fromkeys((encoded[8], 2, 0, 4)):
                for platform in (10, 3, 0, 255, 7, 19):
                    candidate = encoded[:8] + bytes([xfl, platform]) + encoded[10:]
                    if hashlib.sha256(candidate).hexdigest() == expected:
                        return True
    # The Firebase CLI uses Node's zlib, which can differ from Python's
    # linked zlib implementation. Try the CLI-compatible gzip encoder.
    if shutil.which("node"):
        try:
            result = subprocess.run(
                ["node", "-e", "const z=require('node:zlib'),fs=require('node:fs');process.stdout.write(z.gzipSync(fs.readFileSync(0),{level:9}));"],
                input=content, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=20)
            if hashlib.sha256(result.stdout).hexdigest() == expected:
                return True
        except (OSError, subprocess.SubprocessError):
            pass
    # Older upload tooling may use GNU gzip rather than Node.
    if shutil.which("gzip"):
        for level in (9, 6, 1):
            try:
                result = subprocess.run(["gzip", "-n", f"-{level}", "-c"], input=content,
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=20)
                if hashlib.sha256(result.stdout).hexdigest() == expected:
                    return True
            except (OSError, subprocess.SubprocessError):
                pass
    return False


def restore(root, entry):
    path = entry["path"].lstrip("/")
    if not path or any(s in ("", ".", "..") for s in path.split("/")):
        raise ValueError("Unexpected Hosting path")
    urls = [quote(path, safe="/")]
    if path.endswith("index.html"):
        urls.append(quote(path[:-10], safe="/"))
    if path.endswith(".html"):
        urls.append(quote(path[:-5], safe="/"))
    local = Path("public") / path
    if local.is_file():
        data = local.read_bytes()
        if verify(data, entry["hash"]):
            dest = root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            return
    attempts = []
    # Try both official Hosting domains and the raw gzip representation;
    # the manifest contains SHA256 hashes of compressed deployment bytes.
    for origin in (ORIGIN, f"https://{SITE}.firebaseapp.com"):
        for url in dict.fromkeys(urls):
            for encoding in ("gzip", "identity"):
                target = origin + "/" + url
                try:
                    request = Request(target, headers={"Accept-Encoding": encoding, "Cache-Control": "no-cache"})
                    with urlopen(request, timeout=25) as response:
                        raw = response.read()
                        status = response.status
                        final_url = response.geturl()
                        content_encoding = response.headers.get("Content-Encoding", "")
                except HTTPError as error:
                    status = error.code
                    final_url = error.geturl()
                    content_encoding = error.headers.get("Content-Encoding", "")
                    raw = error.read()
                    if status != 404:
                        attempts.append((target, status))
                        continue
                except OSError as error:
                    attempts.append((target, type(error).__name__))
                    continue
                raw_match = hashlib.sha256(raw).hexdigest() == entry["hash"]
                try:
                    content = gzip.decompress(raw) if content_encoding.lower() == "gzip" or raw.startswith(b"\x1f\x8b") else raw
                except (OSError, EOFError):
                    continue
                if raw_match or verify(content, entry["hash"]):
                    dest = root / path
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(content)
                    return
                attempts.append((target, status, final_url, content_encoding, len(content), hashlib.sha256(content).hexdigest()))
    raise ValueError("Cannot verify hosted file: " + path + "; expected compressed hash: " + entry["hash"] + "; attempts: " + repr(attempts))


def convert(config):
    result = {"site": SITE, "public": "public", "ignore": []}
    allowed = {"headers", "redirects", "rewrites", "cleanUrls", "trailingSlashBehavior", "i18n", "appAssociation"}
    if set(config) - allowed:
        raise ValueError("Unrecognized Hosting config fields")
    for name, value in config.items():
        if name == "trailingSlashBehavior":
            if value in ("ADD", "REMOVE"):
                result["trailingSlash"] = value == "ADD"
            elif value not in ("TRAILING_SLASH_BEHAVIOR_UNSPECIFIED", "NOT_APPLICABLE"):
                raise ValueError(value)
        elif name in ("headers", "redirects", "rewrites"):
            rows = []
            for item in value:
                row = dict(item)
                for src, dst in (("glob","source"), ("path","destination"), ("location","destination"), ("statusCode","type")):
                    if src in row:
                        row[dst] = row.pop(src)
                if "functionRegion" in row:
                    row["function"] = {"functionId": row["function"], "region": row.pop("functionRegion")}
                if name == "headers":
                    row["headers"] = [{"key": k, "value": v} for k,v in row["headers"].items()]
                rows.append(row)
            result[name] = rows
        else:
            result[name] = value
    return {"hosting": result}


def main():
    version = current()
    details = api(version)
    files, token = [], ""
    while True:
        page = api(version + "/files", pageSize=1000, pageToken=token)
        files.extend(page.get("files", []))
        token = page.get("nextPageToken")
        if not token:
            break
    if not files or int(details["fileCount"]) != len(files):
        raise ValueError("Incomplete Hosting manifest")
    config = convert(details.get("config", {}))
    # Hosting serves this reserved initialization URL dynamically, ahead of
    # uploaded files. Verify the active site's generated config independently.
    generated_paths = {"__/firebase/init.js", "__/firebase/init.json"}
    generated = [f for f in files if f["path"].lstrip("/") in generated_paths]
    if generated:
        with urlopen(ORIGIN + "/__/firebase/init.json", timeout=40) as response:
            init = json.load(response)
        if init.get("projectId") != SITE:
            raise ValueError("Generated Firebase configuration points to the wrong project")
    recoverable = [f for f in files if f["path"].lstrip("/") not in generated_paths]
    if not recoverable:
        raise ValueError("No application files in Hosting manifest")
    with tempfile.TemporaryDirectory(dir=".") as temp:
        root = Path(temp)
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            tasks = {pool.submit(restore, root, entry): entry["path"] for entry in recoverable}
            failures = []
            for task in concurrent.futures.as_completed(tasks):
                try:
                    task.result()
                except Exception as error:
                    failures.append(str(error))
            if failures:
                for failure in failures:
                    print(failure, flush=True)
                if current() != version:
                    raise ValueError("Live release changed during import")
                # Preserve a source-only checkpoint without modifying the main
                # deployment directory or claiming a complete Hosting baseline.
                checkpoint = Path("recovery-source")
                if checkpoint.exists():
                    raise ValueError("Recovery checkpoint already exists")
                checkpoint.mkdir()
                verified = []
                saved = []
                for entry in recoverable:
                    path = entry["path"].lstrip("/")
                    source = root / path
                    if not source.is_file():
                        continue
                    verified.append(path)
                    if source.suffix.lower() in {".js", ".mjs", ".css", ".html", ".json", ".webmanifest", ".txt"} and not path.startswith("assets/"):
                        dest = checkpoint / "public" / path
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        dest.write_bytes(source.read_bytes())
                        saved.append(path)
                (checkpoint / "inventory.json").write_text(json.dumps({
                    "status": "PARTIAL_SOURCE_ONLY_NOT_DEPLOYABLE",
                    "version": version,
                    "verified_paths": sorted(verified),
                    "saved_source_paths": sorted(saved),
                    "unverified_paths": sorted(set(e["path"].lstrip("/") for e in recoverable) - set(verified)),
                    "generated_reserved_urls": sorted(e["path"] for e in generated)
                }, indent=2) + "\n")
                (checkpoint / "original-hosting-config.json").write_text(json.dumps(config, indent=2) + "\n")
                print(f"Preserved {len(saved)} verified source files; no images or database records copied to checkpoint", flush=True)
                raise ValueError(f"{len(failures)} of {len(recoverable)} application files could not be verified; live site unchanged.")
        if current() != version:
            raise ValueError("Live release changed during import")
        import shutil
        shutil.rmtree("public", ignore_errors=True)
        root.rename("public")
    Path("firebase.json").write_text(json.dumps(config, indent=2) + "\n")
    paths = sorted(f["path"].lstrip("/") for f in recoverable)
    Path("hosting-baseline.json").write_text(json.dumps({"version":version,"files":paths,"generated_reserved_urls":[{"path":f["path"],"original_hash":f["hash"]} for f in generated]}, indent=2) + "\n")
    print(f"Verified {len(recoverable)} application files from {version}; {len(generated)} generated reserved URL(s) recorded separately")


if __name__ == "__main__":
    main()
