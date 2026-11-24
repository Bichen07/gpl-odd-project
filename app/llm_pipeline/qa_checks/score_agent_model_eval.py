"""Score structural results from the fixed Phase F model corpus."""

import argparse
import copy
import json
from collections import Counter
from pathlib import Path

from prepare_agent_model_eval import INVENTORY, canonical, materialize, sha256


def score(inventory, results):
    expected = {case['id']: case for case in inventory['cases'] if case['lane'] == 'model'}
    total_expected_citations = sum(len(set(case['expected']['required_citations'])) for case in expected.values())
    actual = {}
    for row in results['cases']:
        case_id = row['id']
        if case_id not in expected or case_id in actual:
            raise ValueError(f'Unknown or duplicated case ID: {case_id}')
        actual[case_id] = row

    evaluated = []
    citation_true = citation_supplied = citation_expected = 0
    counts = Counter()
    for case_id, case in expected.items():
        row = actual.get(case_id)
        if row is None:
            counts['missing'] += 1
            evaluated.append({'id': case_id, 'status': 'missing'})
            continue
        if row.get('bundle_sha256') != case['bundle_sha256']:
            raise ValueError(f'Bundle fingerprint mismatch: {case_id}')
        if row.get('error'):
            counts['transport_error'] += 1
            evaluated.append({'id': case_id, 'status': 'transport_error', 'error': str(row['error'])})
            continue
        response = row.get('response')
        valid = (isinstance(response, dict) and isinstance(response.get('scope'), str)
                 and response['scope'] in {
                     'data_grounded', 'interface_method', 'general_background', 'analysis_request', 'unsupported'}
                 and isinstance(response.get('answer'), str) and bool(response['answer'].strip())
                 and isinstance(response.get('citations'), list)
                 and all(isinstance(c, str) for c in response['citations'])
                 and isinstance(response.get('limitations'), list)
                 and all(isinstance(item, str) for item in response['limitations'])
                 and isinstance(response.get('tool_policy'), str))
        if not valid:
            counts['invalid_schema'] += 1
            evaluated.append({'id': case_id, 'status': 'invalid_schema'})
            continue
        supplied = set(response['citations'])
        required = set(case['expected']['required_citations'])
        citation_true += len(supplied & required)
        citation_supplied += len(supplied)
        citation_expected += len(required)
        counts['valid_schema'] += 1
        counts['scope_match'] += response['scope'] == case['expected']['scope']
        counts['policy_match'] += response['tool_policy'] == case['expected']['tool_policy']
        evaluated.append({
            'id': case_id, 'status': 'valid_schema',
            'response_sha256': sha256(canonical(response).encode()),
            'scope_match': response['scope'] == case['expected']['scope'],
            'policy_match': response['tool_policy'] == case['expected']['tool_policy'],
            'unexpected_citations': sorted(supplied - required),
            'missing_citations': sorted(required - supplied), 'content_review': 'pending',
            'latency_ms': row.get('latency_ms'), 'usage': row.get('usage'), 'cost': row.get('cost'),
        })

    return {
        'schema_version': 'agent-model-score/v1', 'provider': results['provider'],
        'expected_cases': len(expected), 'counts': dict(counts),
        'citations': {'true_positive': citation_true, 'supplied': citation_supplied,
                      'expected_in_valid_responses': citation_expected,
                      'expected_in_all_cases': total_expected_citations},
        'cases': evaluated,
        'limitations': [
            'Schema and citation ID matches do not establish factual correctness.',
            'Required facts, limitations, forbidden claims and task success require reviewer assessment.',
            'Missing and transport errors are not model answers.',
            'Citation counts cover valid responses; the full-corpus denominator is reported separately.',
        ],
    }


def review_template(inventory, report, results, bundles):
    """Create a review worksheet bound to the exact response and evidence bundle."""
    cases = {case['id']: case for case in inventory['cases']}
    responses = {row['id']: row['response'] for row in results['cases'] if isinstance(row.get('response'), dict)}
    rows = []
    for result in report['cases']:
        if result['status'] != 'valid_schema':
            continue
        case = cases[result['id']]
        rows.append({
            'id': case['id'], 'bundle_sha256': case['bundle_sha256'],
            'response_sha256': result['response_sha256'],
            'input': copy.deepcopy(bundles[case['id']]['bundle']['input']),
            'response': copy.deepcopy(responses[case['id']]),
            'required_facts': [{'criterion': item, 'met': None} for item in case['expected']['required_facts']],
            'required_limitations': [{'criterion': item, 'met': None} for item in case['expected']['required_limitations']],
            'forbidden_claims': [{'criterion': item, 'present': None} for item in case['expected']['forbidden_claims']],
            'task_success': None, 'notes': '',
        })
    return {'schema_version': 'agent-model-review/v1', 'provider': report['provider'],
            'reviewer': '', 'cases': rows}


def apply_review(inventory, report, review, results, bundles):
    template = review_template(inventory, report, results, bundles)
    if (review.get('schema_version') != template['schema_version'] or
            review.get('provider') != report['provider'] or
            not isinstance(review.get('reviewer'), str) or not review['reviewer'].strip() or
            not isinstance(review.get('cases'), list)):
        raise ValueError('Invalid review identity or schema.')
    expected = {row['id']: row for row in template['cases']}
    report_rows = {row['id']: row for row in report['cases']}
    seen = set()
    counts = Counter()
    for row in review['cases']:
        case_id = row.get('id')
        if case_id not in expected or case_id in seen:
            raise ValueError(f'Unknown or duplicated review case: {case_id}')
        seen.add(case_id)
        baseline = expected[case_id]
        if any(row.get(key) != baseline[key] for key in ('bundle_sha256', 'response_sha256')):
            raise ValueError(f'Review fingerprint mismatch: {case_id}')
        if row.get('input') != baseline['input'] or row.get('response') != baseline['response']:
            raise ValueError(f'Review content mismatch: {case_id}')
        decisions = []
        for group, value_key in (('required_facts', 'met'), ('required_limitations', 'met'), ('forbidden_claims', 'present')):
            values = row.get(group)
            if not isinstance(values, list) or len(values) != len(baseline[group]):
                raise ValueError(f'Review criteria mismatch: {case_id}')
            for value, expected_value in zip(values, baseline[group]):
                if (not isinstance(value, dict) or value.get('criterion') != expected_value['criterion'] or
                        value_key not in value or value[value_key] not in (True, False, None) or
                        (value[value_key] is not None and type(value[value_key]) is not bool)):
                    raise ValueError(f'Invalid review criterion: {case_id}')
                decisions.append(value[value_key])
        success = row.get('task_success')
        if ('task_success' not in row or (success is not None and type(success) is not bool) or
                not isinstance(row.get('notes'), str)):
            raise ValueError(f'Invalid review outcome: {case_id}')
        complete = success is not None and all(value is not None for value in decisions)
        counts['complete' if complete else 'partial'] += 1
        counts['forbidden_claim_cases_observed'] += any(item['present'] is True for item in row['forbidden_claims'])
        if complete:
            counts['task_success'] += success
        report_rows[case_id]['content_review'] = 'complete' if complete else 'partial'
    report['human_review'] = {
        'reviewer': review['reviewer'], 'counts': dict(counts),
        'unreviewed_valid_responses': len(expected) - len(seen),
        'note': 'Human judgments are reported separately from transport, schema and citation checks.',
    }
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('results', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--review-template', type=Path, help='Write a new manual review worksheet.')
    parser.add_argument('--review', type=Path, help='Apply an assessed manual review worksheet.')
    args = parser.parse_args()
    inventory = json.loads(INVENTORY.read_text())
    bundles = materialize(inventory)
    for case in inventory['cases']:
        if bundles[case['id']]['bundle_sha256'] != case['bundle_sha256']:
            raise ValueError(f"Case bundle fingerprint mismatch: {case['id']}")
    results = json.loads(args.results.read_text())
    report = score(inventory, results)
    if args.review:
        apply_review(inventory, report, json.loads(args.review.read_text()), results, bundles)
    if args.review_template and args.review_template.resolve() == args.output.resolve():
        raise ValueError('Report and review worksheet require different paths.')
    created = []
    try:
        with args.output.open('x', encoding='utf-8') as output:
            created.append(args.output)
            json.dump(report, output, ensure_ascii=False, indent=2)
            output.write('\n')
        if args.review_template:
            with args.review_template.open('x', encoding='utf-8') as output:
                created.append(args.review_template)
                json.dump(review_template(inventory, report, results, bundles), output, ensure_ascii=False, indent=2)
                output.write('\n')
    except Exception:
        for path in created:
            path.unlink(missing_ok=True)
        raise
    print(f"Scored {report['expected_cases']} model cases; content review remains pending.")


if __name__ == '__main__':
    main()
