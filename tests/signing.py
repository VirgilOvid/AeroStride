"""Exercise the owner setup against a temporary keystore and an optional unsigned CI APK."""
from pathlib import Path
import base64
import hashlib
import json
import os
import runpy
import secrets
import shutil
import sys
from tempfile import TemporaryDirectory
import unittest

kit = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/setup-signing.py'))
os.umask(0o077)
apk = Path(sys.argv[1]) if len(sys.argv) == 2 else None


class SigningTest(unittest.TestCase):
    def test_disposable_key(self):
        with TemporaryDirectory() as d:
            root = Path(d) / 'signing'
            password = secrets.token_urlsafe(32)
            store, public = kit['prepare'](root, password)
            original = store.read_bytes()
            pin = hashlib.sha256(public).hexdigest()
            self.assertEqual(kit['google_fingerprint'](public).replace(':', '').lower(),
                             hashlib.sha1(public).hexdigest())
            self.assertEqual(kit['prepare'](root, password), (store, public))
            with self.assertRaises(SystemExit):
                kit['prepare'](root, secrets.token_urlsafe(32))
            self.assertTrue(store.read_bytes() == original)
            if apk:
                copy = Path(d) / 'app-release-unsigned.apk'
                shutil.copyfile(apk, copy)
                kit['sign'](copy, store, password, pin)
                self.assertTrue((Path(d) / 'AeroStride.apk').exists())

            # No actual network calls and no credentials read or printed.
            stored = {}

            def fake(*args, data=None):
                if args[0] == 'repo':
                    return b'{"isPrivate":true}'
                if args[0] == 'api':
                    listing = 'variables' in args[2]
                    return '\n'.join(json.dumps(dict(name=k, value=v if listing else ''))
                                     for k, v in stored.items() if (k == kit['PIN']) == listing)
                self.assertNotIn(args[2], stored)
                stored[args[2]] = data or args[-1]

            publish = kit['publish']
            publish.__globals__['gh'] = fake
            publish(store, password, pin)
            publish(store, password, pin)
            self.assertTrue(base64.b64decode(stored[kit['KEY']]) == original)
            self.assertTrue(stored[kit['PASSWORD']] == password.encode('ascii'))
            with self.assertRaises(SystemExit):
                publish(store, password, '00' * 32)
            store.unlink()
            with self.assertRaises(SystemExit):
                kit['prepare'](root, password)


if __name__ == '__main__':
    unittest.main(argv=[sys.argv[0]])
