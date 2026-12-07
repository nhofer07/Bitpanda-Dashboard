import importlib.util
from pathlib import Path
import tempfile
import unittest
import subprocess
import sys
import time
from zipfile import ZipFile

spec = importlib.util.spec_from_file_location('package_release', Path(__file__).with_name('package-release.py'))
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class PackageReleaseTest(unittest.TestCase):
    def test_prepared_release_reused_only_while_runtime_sources_match(self):
        original = package.root, package.files, package.out
        with tempfile.TemporaryDirectory() as directory:
            try:
                package.root = Path(directory)
                source = package.root / 'backend/server.js'
                source.parent.mkdir()
                source.write_text('export default 1;')
                package.files = [source]
                package.out = package.root / 'release.zip'
                with ZipFile(package.out, 'w') as archive:
                    archive.write(source, 'Bitpanda-Dashboard/backend/server.js')
                    archive.writestr('Bitpanda-Dashboard/synology-frontend/index.html', '<html>app</html>')
                self.assertTrue(package.prepared_release_is_current())
                source.write_text('export default 12345;')
                self.assertFalse(package.prepared_release_is_current())
            finally:
                package.root, package.files, package.out = original

    def test_timeout_stops_test_server_in_same_process_group(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / 'server-survived'
            server = 'import pathlib,time; time.sleep(1); pathlib.Path(%r).touch()' % str(marker)
            parent = 'import subprocess,sys,time; subprocess.Popen([sys.executable,"-c",%r]); time.sleep(10)' % server
            with self.assertRaisesRegex(RuntimeError, 'Zeitlimit'):
                package.run_release_step([sys.executable, '-c', parent], package.root, timeout=.2)
            time.sleep(1.1)
            self.assertFalse(marker.exists())

    def test_failed_build_is_not_accepted(self):
        with self.assertRaises(subprocess.CalledProcessError):
            package.run_release_step([sys.executable, '-c', 'raise SystemExit(7)'], package.root)

    def test_current_release_contains_all_backend_dependencies(self):
        package.validate_backend_imports(package.files)

    def test_omitted_tax_modules_fail_before_archive_creation(self):
        files = [file for file in package.files if file.name not in {'paid-tax.js', 'trade-amounts.js'}]
        with self.assertRaisesRegex(ValueError, 'paid-tax.js'):
            package.validate_backend_imports(files)

    def test_transitive_and_dynamic_relative_imports_are_checked(self):
        original_root = package.root
        with tempfile.TemporaryDirectory() as directory:
            try:
                package.root = Path(directory)
                backend = package.root / 'backend'
                backend.mkdir()
                server = backend / 'server.js'
                helper = backend / 'helper.js'
                server.write_text("import { helper } from './helper.js'; import fs from 'node:fs';")
                helper.write_text("const module = await import('./missing.js');")
                with self.assertRaisesRegex(ValueError, 'missing.js'):
                    package.validate_backend_imports([server, helper])
                missing = backend / 'missing.js'
                missing.write_text('export default 0;')
                package.validate_backend_imports([server, helper, missing])
            finally:
                package.root = original_root


if __name__ == '__main__':
    unittest.main()
