#!/usr/bin/env python3
"""Inspect NAS backup streams without extracting paths or modifying originals."""
import argparse
import shutil
import tempfile
import json
from pathlib import Path
import tarfile


def inspect_json(data, origin, results):
    if not isinstance(data, dict):
        return
    for kind, history in [('observations', data), ('api', data.get('portfolioApiHistory'))]:
        if not isinstance(history, dict):
            continue
        points = [p for p in history.get('snapshots', []) if isinstance(p, dict) and isinstance(p.get('createdAt'), str)]
        if not points:
            continue
        dates = sorted(p['createdAt'] for p in points)
        api = history.get('timeframe') is not None
        results.append(dict(file=origin, kind='api' if api else kind, timeframe=history.get('timeframe'), points=len(points), first=dates[0], last=dates[-1], **({'history': history} if api else {})))


def inspect_tar(stream, origin, results, errors, depth=0):
    if depth > 2:
        raise ValueError('Too many nested archives')
    with tarfile.open(fileobj=stream, mode='r:*') as archive:
        for member in archive:
            if not member.isfile():
                continue
            name = member.name
            is_json = ('dashboard-data.json' in name or 'portfolio-history-archive.json' in name) and name.endswith('.json')
            is_backup = name.endswith(('.tar.gz', '.tgz')) and 'data-nico' in name
            if not (is_json or is_backup):
                continue
            try:
                with archive.extractfile(member) as entry:
                    if is_json:
                        inspect_json(json.load(entry), f'{origin}:{name}', results)
                    else:
                        with tempfile.TemporaryFile() as nested:
                            shutil.copyfileobj(entry, nested)
                            nested.seek(0)
                            inspect_tar(nested, f'{origin}:{name}', results, errors, depth+1)
            except (ValueError, KeyError, TypeError, tarfile.TarError, OSError) as error:
                errors.append({'file': f'{origin}:{name}', 'error': str(error)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('export', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    results, errors = [], []
    with args.export.open('rb') as stream:
        inspect_tar(stream, args.export.name, results, errors)
    args.output.mkdir(parents=True, exist_ok=True, mode=0o700)
    histories = [r['history'] for r in results if r.get('timeframe') == 'YEAR']
    for index, history in enumerate(histories):
        file = args.output / f'recovered-year-{index}.json'
        file.touch(mode=0o600, exist_ok=True)
        file.write_text(json.dumps(history))
    summary = [{k: v for k, v in r.items() if k != 'history'} for r in results]
    report = args.output / 'inspection.json'
    report.touch(mode=0o600, exist_ok=True)
    report.write_text(json.dumps({'files': summary, 'errors': errors, 'recoveredYearResponses': len(histories)}, indent=2))
    print(json.dumps({'files': len(summary), 'errors': len(errors), 'recoveredYearResponses': len(histories), 'oldestObservation': min((r['first'] for r in summary if r['kind'] == 'observations'), default=None), 'oldestApiPoint': min((r['first'] for r in summary if r['kind'] == 'api'), default=None), 'report': str(report)}))


if __name__ == '__main__':
    main()
