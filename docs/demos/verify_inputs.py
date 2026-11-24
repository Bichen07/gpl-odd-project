"""Check the frozen source identities for the three Phase F demonstrations."""

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEMOS = ('single_case_collision', 'guided_analysis', 'cross_scenario')


def main():
    for name in DEMOS:
        manifest = json.loads((ROOT / 'docs/demos' / name / 'manifest.json').read_text())
        if manifest.get('schema_version') != 'phase-f-demo/v1' or not manifest.get('sources'):
            raise ValueError(f'Invalid demo manifest: {name}')
        for source in manifest['sources']:
            path = (ROOT / source['path']).resolve()
            if not path.is_relative_to(ROOT):
                raise ValueError(f'Source escapes repository: {source["path"]}')
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest != source['sha256']:
                raise ValueError(f'Source fingerprint mismatch: {source["path"]}')
        if name == 'cross_scenario':
            directory = ROOT / 'results/scenario_comparisons/case2-case3-v2'
            index = json.loads((directory / 'comparison_index.json').read_text())
            if index.get('schema_version') != 'scenario-comparison-index/v1' or not index.get('artifacts'):
                raise ValueError('Invalid comparison index')
            for relative, expected in index['artifacts'].items():
                path = (directory / relative).resolve()
                if not path.is_relative_to(directory.resolve()):
                    raise ValueError(f'Indexed artifact escapes comparison directory: {relative}')
                if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
                    raise ValueError(f'Indexed artifact fingerprint mismatch: {relative}')
        print(f'{name}: verified {len(manifest["sources"])} sources')


if __name__ == '__main__':
    main()
