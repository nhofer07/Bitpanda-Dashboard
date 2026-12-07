from pathlib import Path
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class SynologyUpdaterTest(unittest.TestCase):
    def run_updater(self, actions='', fail_build=False, network='H', remembered=None, host=None, saved_password=None, entered_password='test-password', keychain_failure=False, fail_login=False):
        with tempfile.TemporaryDirectory(prefix='bitpanda-updater-test-') as directory:
            root = Path(directory)
            (root / 'scripts').mkdir()
            (root / 'scripts/package-release.py').touch()
            (root / 'docker-compose.yml').touch()
            launcher = root / 'Synology aktualisieren.command'
            launcher.write_text((ROOT / launcher.name).read_text())
            commands = root / 'bin'
            commands.mkdir()
            trace = root / 'calls.jsonl'
            def command(name, body):
                target = commands / name
                target.write_text(f'#!{sys.executable}\n' + body)
                target.chmod(0o700)
            command('python3', 'import os,sys\nsys.exit(0)\n')
            command('ditto', "from pathlib import Path\nimport sys\np=Path(sys.argv[-1])/'Bitpanda-Dashboard'\n(p/'synology-frontend').mkdir(parents=True)\n(p/'docker-compose.yml').touch()\n(p/'synology-frontend/index.html').touch()\n")
            command('tar', 'pass\n')
            command('test-shell', "print('TEST_TERMINAL_READY')\n")
            command('expect', "import os,sys,json\nwith open(os.environ['UPDATE_TEST_TRACE'],'a') as f:f.write(json.dumps(sys.argv[1:])+chr(10))\nif os.environ.get('UPDATE_TEST_AUTH_FAIL') == '1':\n    print('ssh: connect to host test-nas port 22: Connection refused')\n    print(os.environ.get('SYNOLOGY_PASSWORD', ''))\n    sys.exit(255)\nsys.exit(77 if os.environ.get('SYNOLOGY_PASSWORD') == 'outdated-password' else 1 if os.environ.get('UPDATE_TEST_FAIL')=='1' and any('up -d' in arg for arg in sys.argv) else 0)\n")
            keychain = root / 'test-keychain.json'
            if saved_password is not None:
                keychain.write_text(json.dumps({'password': saved_password}))
            command('security', """import os,sys,json,shlex
from pathlib import Path
store=Path(os.environ['UPDATE_TEST_KEYCHAIN'])
if os.environ.get('UPDATE_TEST_KEYCHAIN_FAIL') == '1': sys.exit(1)
if sys.argv[1] == 'find-generic-password':
    if not store.exists(): sys.exit(44)
    print(json.loads(store.read_text())['password'])
elif sys.argv[1] == '-i':
    args=shlex.split(sys.stdin.read())
    assert args[0] == 'add-generic-password'
    store.write_text(json.dumps({'password': args[args.index('-w')+1], 'service': args[args.index('-s')+1]}))
else: sys.exit(1)
""")
            state_file = root / 'preferences' / 'update-network'
            if remembered is not None:
                state_file.parent.mkdir()
                state_file.write_text(remembered + '\n')
            env = dict(os.environ, PATH=str(commands) + ':' + os.environ['PATH'], TERM_PROGRAM='', UPDATE_TEST_TRACE=str(trace), UPDATE_TEST_FAIL='1' if fail_build else '0')
            env['UPDATE_TEST_AUTH_FAIL'] = '1' if fail_login else '0'
            env['UPDATE_TEST_KEYCHAIN'] = str(keychain)
            env['UPDATE_TEST_KEYCHAIN_FAIL'] = '1' if keychain_failure else '0'
            env.pop('SYNOLOGY_PASSWORD_RESET', None)
            env['SHELL'] = str(commands / 'test-shell')
            env.pop('SYNOLOGY_HOST', None)
            env['SYNOLOGY_NETWORK_STATE_FILE'] = str(state_file)
            if host:
                env['SYNOLOGY_HOST'] = host
            prefix = '' if host else network + '\n'
            result = subprocess.run(['/bin/bash', str(launcher)], input=prefix + (entered_password + '\n' if saved_password is None or saved_password == 'outdated-password' or keychain_failure else '') + actions + '\n', text=True, capture_output=True, env=env, timeout=30)
            self.assertEqual(result.returncode, 1 if fail_login else 0, result.stdout + result.stderr)
            calls = [json.loads(line) for line in trace.read_text().splitlines()]
            self.assertNotIn(entered_password, result.stdout + result.stderr)
            if saved_password is not None:
                self.assertNotIn(saved_password, result.stdout + result.stderr)
            if not keychain_failure and not fail_login:
                self.assertEqual(json.loads(keychain.read_text())['password'], saved_password if saved_password and saved_password != 'outdated-password' else entered_password)
            return result.stdout, calls

    def test_error_exit_waits_for_enter_in_terminal(self):
        import pty
        import select
        source = (ROOT / 'Synology aktualisieren.command').read_text()
        finish = source.split('finish() {', 1)[1].split('\ntrap finish EXIT', 1)[0]
        script = 'TEMP_DIR=""\nfinish() {' + finish + '\ntrap finish EXIT\nexit 9\n'
        master, slave = pty.openpty()
        try:
            with subprocess.Popen(['/bin/bash', '-c', script], stdin=slave, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, env=dict(os.environ, TERM_PROGRAM='Apple_Terminal', RETURN_TO_TERMINAL='0')) as process:
                output = b''
                while b'Enter dr' not in output:
                    ready, _, _ = select.select([process.stdout], [], [], 5)
                    self.assertTrue(ready, 'Fehlerhinweis fehlt')
                    chunk = os.read(process.stdout.fileno(), 4096)
                    self.assertTrue(chunk, 'Updater beendet sich vor Bestätigung')
                    output += chunk
                self.assertIsNone(process.poll(), 'Fehlerfenster wurde automatisch geschlossen')
                os.write(master, b'\n')
                tail, errors = process.communicate(timeout=5)
                self.assertEqual(process.returncode, 9, errors.decode())
                self.assertIn('Fehlercode 9', (output + tail).decode())
        finally:
            os.close(master)
            os.close(slave)

    def test_login_connection_failure_shows_details_without_exposing_password(self):
        output, calls = self.run_updater(fail_login=True)
        self.assertIn('Connection refused', output)
        self.assertIn('Fehlercode 255', output)
        self.assertIn('Synology-Update abgebrochen', output)
        self.assertIn('[ausgeblendet]', output)
        self.assertNotIn('erfolgreich abgeschlossen', output)
        self.assertFalse(any('up -d --build' in arg for call in calls for arg in call))

    def test_saved_password_skips_prompt_and_works_in_both_networks(self):
        for network in ['H', 'A']:
            output, calls = self.run_updater(network=network, saved_password='stored-password')
            self.assertIn('aus dem macOS-Schlüsselbund geladen', output)
            self.assertNotIn('Eingabe bleibt unsichtbar', output)
            self.assertTrue(any('sudo -k; sudo -v' in call for call in calls))

    def test_expired_saved_password_is_replaced_after_successful_login(self):
        output, _ = self.run_updater(saved_password='outdated-password')
        self.assertIn('Passwort wurde abgelehnt', output)
        self.assertIn('Passwort im macOS-Schlüsselbund gespeichert', output)

    def test_password_special_characters_are_preserved_and_not_logged(self):
        output, calls = self.run_updater(entered_password='quotes" backslash\\ dollar$ backtick` space')
        self.assertIn('Passwort im macOS-Schlüsselbund gespeichert', output)
        self.assertNotIn('backtick', json.dumps(calls))

    def test_unavailable_keychain_still_allows_update(self):
        output, _ = self.run_updater(keychain_failure=True)
        self.assertIn('Schlüsselbund nicht verfügbar', output)
        self.assertIn('erfolgreich abgeschlossen', output)

    def test_b_returns_to_terminal_after_update(self):
        output, calls = self.run_updater('b')
        self.assertIn('TEST_TERMINAL_READY', output)
        self.assertIn('Updater beendet.', output)
        self.assertEqual(sum(any('up -d --build' in arg for arg in call) for call in calls), 1)

    def test_default_only_backs_up_and_restarts_nico(self):
        output, calls = self.run_updater()
        remote = '\n'.join(' '.join(call) for call in calls)
        self.assertIn('bitpanda-dashboard-nico', remote)
        self.assertIn('data-nico.tar.gz', remote)
        self.assertNotIn('data-josi', remote)
        self.assertNotIn('bitpanda-dashboard-josi', remote)
        self.assertEqual(remote.count('up -d --build'), 1)
        self.assertIn('-f docker-compose.synology.yml', remote)
        self.assertIn('100%', output)
        for call in calls:
            if 'ssh' in call:
                subprocess.run(['/bin/sh', '-n', '-c', call[-1]], check=True)

    def test_home_repeat_and_switch_use_the_selected_host(self):
        output, calls = self.run_updater('R\nW\nR\n')
        builds = [call for call in calls if any('up -d --build' in arg for arg in call)]
        self.assertEqual([call[-2] for call in builds], ['192.168.0.147', '192.168.0.147', '100.75.14.0', '100.75.14.0'])
        self.assertIn('Tailscale muss', output)

    def test_remembered_away_can_repeat_or_switch_at_start(self):
        for key, expected in [('R', '100.75.14.0'), ('W', '192.168.0.147')]:
            _, calls = self.run_updater(network=key, remembered='away')
            builds = [call for call in calls if any('up -d --build' in arg for arg in call)]
            self.assertEqual(builds[0][-2], expected)

    def test_tailscale_reuses_trusted_nas_identity_and_limits_connection_wait(self):
        _, calls = self.run_updater(network='A')
        for call in calls:
            self.assertIn('HostKeyAlias=192.168.0.147', call)
            self.assertIn('ConnectTimeout=15', call)
            self.assertIn('ConnectionAttempts=1', call)

    def test_explicit_host_still_skips_network_selection(self):
        output, calls = self.run_updater(host='custom-nas')
        builds = [call for call in calls if any('up -d --build' in arg for arg in call)]
        self.assertEqual(builds[0][-2], 'custom-nas')
        self.assertNotIn('Wo bist du?', output)

    def test_compose_is_validated_before_stopping_or_backing_up(self):
        _, calls = self.run_updater()
        remote = '\n'.join(' '.join(call) for call in calls)
        self.assertLess(remote.index('config --quiet'), remote.index('stop --time'))
        self.assertLess(remote.index('config --quiet'), remote.index('tar -czf'))

    def test_callback_avoids_nested_interpolation_rejected_by_legacy_compose(self):
        import re
        source = (ROOT / 'docker-compose.yml').read_text()
        self.assertNotRegex(source, r'\$\{[^}]*\$\{')
        for port in ['8085', '8086']:
            expanded = re.sub(r'\$\{DASHBOARD_PORT:-8085\}', port, source)
            self.assertIn(f'"127.0.0.1:1{port}:1{port}"', expanded)
            self.assertIn(f'CHATGPT_CALLBACK_PORT: "1{port}"', expanded)

    def test_j_selects_only_josi_then_r_returns_to_nico(self):
        _, calls = self.run_updater('J\nR\n')
        builds = [' '.join(call) for call in calls if any('up -d --build' in arg for arg in call)]
        self.assertEqual(len(builds), 3)
        self.assertIn("--env-file '.env'", builds[0])
        self.assertIn("--env-file '.env.josi'", builds[1])
        self.assertIn("-p 'bitpanda-josi'", builds[1])
        self.assertIn("--env-file '.env'", builds[2])

    def test_failed_build_does_not_report_success_or_continue_to_health_check(self):
        output, calls = self.run_updater(fail_build=True)
        self.assertIn('mit einem Fehler beendet', output)
        self.assertNotIn('erfolgreich abgeschlossen', output)
        self.assertIn('Fehler bei Schritt 14/15:', output)
        log_path = output.split('Vollständiges Protokoll: ', 1)[1].splitlines()[0]
        self.assertTrue(Path(log_path).is_file())
        Path(log_path).unlink()
        self.assertNotIn('{{.State.Status}}', '\n'.join(' '.join(call) for call in calls))


if __name__ == '__main__':
    unittest.main()
