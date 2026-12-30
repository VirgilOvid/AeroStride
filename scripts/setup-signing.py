"""Create or reuse AeroStride's signing key on the owner's machine (Python 3.9+, JDK 21)."""
import argparse
import base64
import getpass
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import warnings

REPO = "VirgilOvid/AeroStride"
PIN = "STRIDE_SIGNER_SHA256"
KEY = "STRIDE_KEYSTORE_BASE64"
PASSWORD = "STRIDE_STORE_PASSWORD"
ROOT = Path.home() / ".aerostride" / "signing"
ALIAS = "aerostride"


def stop(message):
    raise SystemExit(message)


def executable(name):
    path = shutil.which(name)
    if not path and name == "keytool" and os.getenv("JAVA_HOME"):
        path = shutil.which(str(Path(os.environ["JAVA_HOME"]) / "bin" / name))
    return path or stop("Install " + name + " and put it on PATH before proceeding.")


def keytool(password, *args):
    # No passphrase in command arguments, files or console output.
    result = subprocess.run([executable("keytool"), *args, "-alias", ALIAS, "-storetype",
                             "PKCS12", "-storepass:env", PASSWORD],
                            env={**os.environ, PASSWORD: password}, capture_output=True)
    if result.returncode:
        stop("keytool failed. Check JDK 21, the password and the existing keystore. No key was replaced.")
    return result.stdout


def prepare(root, password):
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    if root.is_symlink() or (os.name == "posix" and
            (root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o077)):
        stop("Use a private signing directory owned by your user, with mode 700 on Unix.")
    store = root / "aerostride.p12"
    cert = root / "aerostride.der"
    if store.is_symlink() or cert.is_symlink():
        stop("Unexpected symlink in signing directory.")
    if not store.exists():
        if cert.exists():
            stop("The private key is missing. Restore the original keystore from backup.")
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            path = str(Path(tmp) / "new.p12")
            keytool(password, "-genkeypair", "-keystore", path, "-keypass:env", PASSWORD,
                    "-keyalg", "RSA", "-keysize", "4096", "-sigalg", "SHA256withRSA",
                    "-dname", "CN=AeroStride Android", "-validity", "36500")
            # Atomic, exclusive creation. A concurrent setup must never replace a signer.
            os.link(path, store)
    if os.name == "posix" and store.stat().st_mode & 0o077:
        stop("Restrict access to the keystore with chmod 600 before proceeding.")
    public = keytool(password, "-exportcert", "-keystore", str(store))
    if not cert.exists():
        with cert.open("xb") as f:
            f.write(public)
    if cert.read_bytes() != public:
        stop("Signer differs from your public certificate. Restore the correct files.")
    return store, public


def gh(*args, data=None):
    # Always select GitHub.com. Do not send credentials to a configured enterprise host.
    env = {**os.environ, "GH_HOST": "github.com", "GH_PROMPT_DISABLED": "1"}
    env.pop("GH_DEBUG", None)
    p = subprocess.run([executable("gh"), *args], env=env, input=data, capture_output=True)
    if p.returncode:
        stop("GitHub command failed. Check gh auth login, repo access and Actions permissions. "
             "Keep the existing key and retry after checking the repo settings.")
    return p.stdout


def publish(store, password, pin):
    if json.loads(gh("repo", "view", REPO, "--json", "isPrivate")).get("isPrivate") is not True:
        stop("This helper only configures the private AeroStride repository.")
    def settings(kind):
        pages = gh("api", "--paginate", f"repos/{REPO}/actions/{kind}?per_page=100",
                   "--jq", f".{kind}[] | @json")
        return [json.loads(line) for line in pages.splitlines() if line.strip()]

    variables = settings("variables")
    current = next((v["value"] for v in variables if v["name"] == PIN), None)
    secrets = {v["name"] for v in settings("secrets")}
    if current == pin and {KEY, PASSWORD} <= secrets:
        print("Repository already has a matching pin and both secret names. No changes.")
        return
    if current is not None or secrets.intersection({KEY, PASSWORD}):
        stop("Signing settings already exist or setup was interrupted. No overwrites. "
             "Check repository settings and restore any missing values from your backup.")
    gh("secret", "set", KEY, "-R", REPO, data=base64.b64encode(store.read_bytes()))
    gh("secret", "set", PASSWORD, "-R", REPO, data=password.encode("ascii"))
    gh("variable", "set", PIN, "-R", REPO, "--body", pin)
    print("Configured private GitHub Actions signing. Run AeroStride checks again on alpha-6.")


def sign(apk, store, password, pin):
    tools = Path(executable("apksigner")).parent
    aapt = tools / ("aapt.exe" if os.name == "nt" else "aapt")
    if not aapt.is_file() or b"package: name='app.aero.stride'" not in subprocess.check_output(
            [str(aapt), "dump", "badging", str(apk)]):
        stop("Expected an unsigned app.aero.stride APK and Android SDK Build Tools on PATH.")
    out = apk.with_name("AeroStride.apk")
    if out.exists():
        stop("AeroStride.apk already exists. Move it first.")
    signer = executable("apksigner")
    if subprocess.run([signer, "verify", str(apk)], capture_output=True).returncode == 0:
        stop("Already signed. Select the unsigned artifact.")
    with tempfile.TemporaryDirectory(dir=apk.parent) as tmp:
        staged = str(Path(tmp) / "signed.apk")
        subprocess.run([signer, "sign", "--ks", str(store), "--ks-type", "PKCS12",
                        "--ks-key-alias", ALIAS, "--ks-pass", "env:" + PASSWORD,
                        "--key-pass", "env:" + PASSWORD, "--out", staged, str(apk)],
                       env={**os.environ, PASSWORD: password}, check=True)
        info = subprocess.check_output([signer, "verify", "--print-certs", staged]).decode()
        if [line.split()[-1] for line in info.splitlines() if "certificate SHA-256 digest:" in line] != [pin]:
            stop("APK signer mismatch. No APK published.")
        os.link(staged, out)
    print("Verified signed APK", out)


def google_fingerprint(public):
    return hashlib.sha1(public).digest().hex(":").upper()


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--github", action="store_true", help="Install signing secrets in " + REPO)
    parser.add_argument("--sign", type=Path, help="Sign a trusted unsigned APK using local Android SDK tools")
    args = parser.parse_args()
    if not sys.stdin.isatty():
        stop("Run in an interactive terminal. Do not pipe passwords.")
    warnings.simplefilter("error", getpass.GetPassWarning)
    creating = not (ROOT / "aerostride.p12").exists()
    if creating:
        print("Creating a new AeroStride key. If you have a signer already, cancel and restore it first.")
        if args.sign:
            stop("Restore your key or run initial setup before signing.")
    if args.github:
        print("GitHub mode will store the encrypted keystore and password as separate Actions secrets in " + REPO)
    password = getpass.getpass("New signing password (20+ printable ASCII characters): " if creating else "Signing password: ")
    if creating and (not 20 <= len(password) <= 128 or not all(33 <= ord(c) <= 126 for c in password)
                     or getpass.getpass("Repeat password: ") != password):
        stop("Use 20–128 printable ASCII characters without spaces and confirm the same password.")
    store, public = prepare(ROOT, password)
    pin = hashlib.sha256(public).hexdigest()
    print("Android package  app.aero.stride")
    print("Google SHA-1    ", google_fingerprint(public))
    print("Signer SHA-256  ", pin)
    print("Back up", store, "in an encrypted vault. Keep the password separately.")
    if args.github:
        publish(store, password, pin)
    if args.sign:
        sign(args.sign.resolve(), store, password, pin)


if __name__ == "__main__":
    main()
