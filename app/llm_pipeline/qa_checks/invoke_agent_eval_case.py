"""Run one already-verified Phase F case through an injected chat model."""

import json
import time

from prepare_agent_model_eval import canonical, sha256


def invoke_case(case_id, case, model):
    bundle = case['bundle']
    digest = sha256(canonical(bundle).encode())
    if digest != case['bundle_sha256']:
        raise ValueError(f'Input bundle fingerprint mismatch: {case_id}')

    started = time.monotonic()
    try:
        response = model.invoke([
            ('system', bundle['system']),
            ('human', canonical(bundle['input'])),
        ])
    except Exception as error:
        # Provider messages can contain request headers or credentials.
        return {'id': case_id, 'bundle_sha256': digest,
                'latency_ms': round((time.monotonic() - started) * 1000),
                'error': type(error).__name__}

    content = response.content
    if isinstance(content, list):
        content = ''.join(part if isinstance(part, str) else part.get('text', '')
                          for part in content if isinstance(part, (str, dict)))
    try:
        parsed = json.loads(content)
    except (TypeError, ValueError):
        parsed = None
    usage = getattr(response, 'usage_metadata', None)
    return {'id': case_id, 'bundle_sha256': digest,
            'latency_ms': round((time.monotonic() - started) * 1000),
            'response': parsed, 'raw_response': content,
            'usage': dict(usage) if isinstance(usage, dict) else None,
            'cost': None}
