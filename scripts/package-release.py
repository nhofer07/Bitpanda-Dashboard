#!/usr/bin/env python3
"""Allowlisted source distribution: never includes user data or dependencies."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import re
import argparse
import subprocess
import os
import signal
import sys
import hashlib
import shutil
import time
from datetime import datetime
root = Path(__file__).resolve().parents[1]
out = root / 'release' / 'Bitpanda-Dashboard.zip'
out.parent.mkdir(exist_ok=True)
files = [root / name for name in ['README.md', 'SYNOLOGY.md', 'Bitpanda Dashboard.command', 'Synology aktualisieren.command', 'Synology SSH vorbereiten.command', 'Dockerfile', 'Dockerfile.synology', 'docker-compose.yml', 'docker-compose.synology.yml', '.dockerignore', '.env.synology.example', '.gitignore', 'backend/server.js', 'backend/auth-sessions.js', 'backend/test/auth-sessions.test.js', 'backend/portfolio-history.js', 'backend/test/portfolio-history.test.js', 'backend/widget-data.js', 'backend/test/widget-data.test.js', 'backend/local-preview.js', 'backend/test/local-preview.test.js', 'backend/asset-search.js', 'backend/id-validation.js', 'backend/test/asset-search.test.js', 'backend/test/id-validation.test.js', 'backend/market-history.js', 'backend/test/market-history.test.js', 'backend/package.json', 'backend/package-lock.json', 'frontend/package.json', 'frontend/package-lock.json', 'frontend/index.html', 'frontend/vite.config.js', 'scripts/package-release.py']]
files += [p for p in (root / 'frontend/src').rglob('*') if p.suffix in {'.js', '.jsx', '.css', '.svg', '.png'}]
files += [root / 'frontend/playwright.config.js']
files += [p for p in (root / 'frontend/e2e').rglob('*.js')]
files += [p for p in (root / 'frontend/public').rglob('*') if p.is_file()]
files += [p for p in (root / 'frontend/test').rglob('*.test.js')]
files += [root / name for name in [
    'backend/historical-portfolio-audit.js', 'backend/test/historical-portfolio-audit.test.js',
    'backend/chart-drawing-store.js', 'backend/test/chart-drawing-store.test.js',
    'backend/notifications.js', 'backend/test/notifications.test.js',
    'backend/watchlist-store.js', 'backend/test/watchlist-store.test.js',
    'backend/portfolio-analysis.js', 'backend/test/portfolio-analysis.test.js',
    'backend/analysis-horizons.js', 'backend/chatgpt.js', 'backend/test/chatgpt.test.js', 'docs/chatgpt.md',
    'backend/test/dashboard-loading.test.js',
    'backend/history-read-cache.js', 'backend/test/history-read-cache.test.js',
    'backend/compressed-json.js', 'backend/test/compressed-json.test.js',
    'backend/account-asset-catalog.js', 'backend/test/account-asset-catalog.test.js',
    'backend/read-deduplication.js', 'backend/test/read-deduplication.test.js',
    'backend/dashboard-events.js', 'backend/test/dashboard-events.test.js',
    'backend/performance-calendar.js', 'backend/daily-portfolio.js', 'backend/test/daily-portfolio.test.js',
    'backend/daily-opening-store.js', 'backend/test/daily-opening-store.test.js',
    'backend/cashflow-classification.js', 'backend/chart-cashflows.js', 'backend/portfolio-history-cashflows.js',
    'backend/reconcile-portfolio-history.js', 'backend/portfolio-chart-points.js',
    'backend/portfolio-calendar-comparison.js', 'backend/test/portfolio-calendar-comparison.test.js',
    'backend/portfolio-history-archive.js', 'backend/test/portfolio-history-archive.test.js',
    'backend/portfolio-api-history.js', 'backend/test/portfolio-api-history.test.js',
    'backend/portfolio-chart-guard.js', 'backend/test/portfolio-chart-guard.test.js',
    'backend/leverage-fees.js', 'backend/test/leverage-fees.test.js',
    'backend/bitpanda-chart.js', 'backend/test/bitpanda-chart.test.js',
    'backend/asset-identity.js', 'backend/test/asset-identity.test.js',
    'backend/reported-portfolio.js', 'backend/test/reported-portfolio.test.js',
    'backend/json-storage.js', 'backend/test/json-storage.test.js',
    'backend/credential-store.js', 'backend/test/credential-store.test.js', 'backend/test/credential-settings.test.js',
    'backend/cashflow-store.js', 'backend/test/cashflow-store.test.js',
    'backend/savings-cashflows.js', 'backend/test/savings-cashflows.test.js',
    'backend/fusion-orders.js', 'backend/test/fusion-orders.test.js',
    'backend/public-pagination.js', 'backend/test/public-pagination.test.js',
    'backend/paid-tax.js', 'backend/trade-amounts.js', 'backend/account-insights.js',
    'backend/test/account-insights.test.js',
    'backend/test/paid-tax.test.js', 'backend/test/trade-amounts.test.js',
    'scripts/test_package_release.py', 'scripts/test_synology_updater.py',
]]
files += [p for p in (root / 'desktop-widget').rglob('*') if p.is_file() and 'build' not in p.relative_to(root / 'desktop-widget').parts and p.suffix in {'.py', '.jsx', '.md', '.command', '.swift', '.plist', '.pbxproj', '.xcscheme'}]

def validate_backend_imports(source_files):
    """Fail before upload when an allowlisted JS file needs an omitted module."""
    included = {file.resolve() for file in source_files if file.is_file()}
    missing = []
    for file in source_files:
        if file.suffix != '.js' or root / 'backend' not in file.parents or not file.is_file():
            continue
        for relative in re.findall(r'''(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'](\.[^"']+)["']''', file.read_text()):
            dependency = (file.parent / relative).resolve()
            if dependency not in included:
                missing.append(f'{file.relative_to(root)} → {relative}')
    if missing:
        raise ValueError('Benötigte Backend-Dateien fehlen im Release-Paket:\n' + '\n'.join(missing))

def prepared_release_is_current():
    if not out.is_file():
        return False
    try:
        with ZipFile(out) as archive:
            index = archive.getinfo('Bitpanda-Dashboard/synology-frontend/index.html')
            if not index.file_size or archive.testzip() is not None:
                return False
            for file in files:
                relative = file.relative_to(root)
                parts = relative.parts
                runtime = (parts[0] == 'backend' and 'test' not in parts
                           or parts[0] == 'frontend' and parts[1] not in {'test', 'e2e'}
                           or relative.name.startswith(('Dockerfile', 'docker-compose'))
                           or relative.name in {'.dockerignore', '.env.synology.example'})
                if not runtime or not file.is_file():
                    continue
                saved = archive.getinfo(str(Path('Bitpanda-Dashboard') / relative))
                stat = file.stat()
                date = list(datetime.fromtimestamp(stat.st_mtime).timetuple()[:6])
                date[5] -= date[5] % 2  # ZIP timestamps have two-second resolution.
                if stat.st_size != saved.file_size or tuple(date) != saved.date_time or stat.st_mtime > out.stat().st_mtime:
                    return False
        return True
    except (OSError, KeyError, ValueError):
        return False

def run_release_step(command, cwd, timeout=180):
    # Bound the whole process group, including test servers spawned by Node.
    child = subprocess.Popen(command, cwd=cwd, start_new_session=True)
    try:
        status = child.wait(timeout=timeout)
    except (subprocess.TimeoutExpired, KeyboardInterrupt):
        os.killpg(child.pid, signal.SIGKILL)
        child.wait()
        raise RuntimeError('Lokale Release-Prüfung hat das Zeitlimit überschritten. '
                           'Projektdateien und node_modules gegebenenfalls aus iCloud vollständig laden.') from None
    if status:
        raise subprocess.CalledProcessError(status, command)

def local_build_dependencies(project):
    # Desktop projects can be evicted by iCloud while a Node import is pending.
    # Keep installed packages on this Mac, preserving the old directory intact.
    if sys.platform != 'darwin' or not root.is_relative_to(Path.home() / 'Desktop'):
        return
    directory = root / project
    cache = Path.home() / 'Library/Caches/Bitpanda-Dashboard-build' / project
    cache.mkdir(parents=True, exist_ok=True)
    fingerprint = hashlib.sha256(b''.join((directory / name).read_bytes() for name in ('package.json', 'package-lock.json'))).hexdigest()
    stamp = cache / '.installed-lock'
    if not (cache / 'node_modules').is_dir() or not stamp.is_file() or stamp.read_text() != fingerprint:
        print(f'{project}: lokale Build-Abhängigkeiten außerhalb von iCloud installieren …', flush=True)
        for name in ('package.json', 'package-lock.json'):
            shutil.copyfile(directory / name, cache / name)
        run_release_step(['npm', 'ci', '--no-audit', '--no-fund'], cache, timeout=600)
        stamp.write_text(fingerprint)
    link = directory / 'node_modules'
    target = cache / 'node_modules'
    if link.is_symlink() and link.resolve() == target:
        return
    if link.exists() or link.is_symlink():
        backup = directory / f'.node_modules-icloud-backup-{time.time_ns()}'
        link.rename(backup)
    link.symlink_to(target, target_is_directory=True)

def prepare_synology_frontend():
    # Browser assets are architecture-independent. Build them on the Mac; keep
    # native Node dependencies inside the target NAS image.
    local_build_dependencies('frontend')
    local_build_dependencies('backend')
    if not (root / 'frontend/node_modules/.bin/vite').is_file():
        run_release_step(['npm', 'ci', '--no-audit', '--no-fund'], root / 'frontend', timeout=600)
    print('Frontend bauen …', flush=True)
    run_release_step(['npm', 'run', 'build'], root / 'frontend')
    if not (root / 'backend/node_modules/express/package.json').is_file():
        run_release_step(['npm', 'ci', '--no-audit', '--no-fund'], root / 'backend', timeout=600)
    tests = sorted((root / 'backend/test').glob('*.test.js')) + sorted((root / 'frontend/test').glob('*.test.js'))
    print(f'{len(tests)} Testdateien prüfen …', flush=True)
    run_release_step(['node', '--test', *map(str, tests)], root)
    output = root / 'frontend/dist'
    if not (output / 'index.html').is_file():
        raise ValueError('Frontend-Build enthält keine index.html.')
    return [(file, Path('Bitpanda-Dashboard/synology-frontend') / file.relative_to(output)) for file in output.rglob('*') if file.is_file()]


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--synology', action='store_true', help='Frontend und Tests lokal ausführen; fertige Browser-Dateien mitliefern.')
    parser.add_argument('--rebuild', action='store_true', help='Auch ein unverändertes vorbereitetes Release neu bauen und testen.')
    args = parser.parse_args()
    if args.synology and not args.rebuild and prepared_release_is_current():
        print('Unverändertes vorbereitetes Release geprüft; erneuter lokaler Build entfällt.', flush=True)
        print(out)
        sys.exit(0)
    validate_backend_imports(files)
    prebuilt = prepare_synology_frontend() if args.synology else []
    with ZipFile(out, 'w', ZIP_DEFLATED) as archive:
        for file in files:
            if file.is_file(): archive.write(file, Path('Bitpanda-Dashboard') / file.relative_to(root))
        for file, target in prebuilt:
            archive.write(file, target)
    print(out)
