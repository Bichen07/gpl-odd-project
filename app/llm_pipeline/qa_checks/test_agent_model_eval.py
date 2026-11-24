import copy
from types import SimpleNamespace

import pytest

from invoke_agent_eval_case import invoke_case
from prepare_agent_model_eval import canonical, sha256
from score_agent_model_eval import apply_review, review_template, score


@pytest.fixture
def fixture():
    bundle = {'system': 'Test system', 'input': {'question': 'Test question', 'evidence': {}}}
    digest = sha256(canonical(bundle).encode())
    case = {'id': 'case-1', 'lane': 'model', 'bundle_sha256': digest,
            'expected': {'scope': 'data_grounded', 'tool_policy': 'no_execution',
                         'required_citations': [], 'required_facts': ['required fact'],
                         'required_limitations': [], 'forbidden_claims': ['unsupported claim']}}
    inventory = {'cases': [case]}
    bundles = {'case-1': {'bundle_sha256': digest, 'bundle': bundle}}
    response = {'scope': 'data_grounded', 'answer': 'An answer', 'citations': [],
                'limitations': [], 'tool_policy': 'no_execution'}
    results = {'provider': 'mock', 'cases': [{'id': 'case-1', 'bundle_sha256': digest, 'response': response}]}
    return inventory, bundles, results


def test_adapter_uses_identical_inputs_and_redacts_provider_exception(fixture):
    _, bundles, _ = fixture

    class MockModel:
        def __init__(self):
            self.messages = None

        def invoke(self, messages):
            self.messages = messages
            return SimpleNamespace(content='{"answer":"example"}', usage_metadata={'input_tokens': 4})

    first, second = MockModel(), MockModel()
    assert invoke_case('case-1', bundles['case-1'], first)['response']['answer'] == 'example'
    invoke_case('case-1', bundles['case-1'], second)
    assert first.messages == second.messages
    changed = copy.deepcopy(bundles['case-1'])
    changed['bundle']['input']['question'] = 'altered'
    with pytest.raises(ValueError, match='fingerprint'):
        invoke_case('case-1', changed, first)

    class FailingModel:
        def invoke(self, messages):
            raise RuntimeError('sensitive request content')

    result = invoke_case('case-1', bundles['case-1'], FailingModel())
    assert result['error'] == 'RuntimeError'
    assert 'sensitive request content' not in str(result)


def test_partial_review_reports_observed_unsafe_claim_and_rejects_tampering(fixture):
    inventory, bundles, results = fixture
    report = score(inventory, results)
    worksheet = review_template(inventory, report, results, bundles)
    worksheet['reviewer'] = 'reviewer'
    worksheet['cases'][0]['forbidden_claims'][0]['present'] = True
    output = apply_review(inventory, copy.deepcopy(report), worksheet, results, bundles)
    assert output['human_review']['counts']['partial'] == 1
    assert output['human_review']['counts']['forbidden_claim_cases_observed'] == 1
    assert output['cases'][0]['content_review'] == 'partial'
    worksheet['cases'][0]['response']['answer'] = 'altered'
    with pytest.raises(ValueError, match='content mismatch'):
        apply_review(inventory, copy.deepcopy(report), worksheet, results, bundles)
