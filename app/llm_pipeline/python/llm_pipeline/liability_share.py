"""Select a reviewed simulation rule branch from server-supplied evidence."""

import json
import sys

from .trial_assessment_explanation import _load_prompt, explain


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        # One verified reference per predicate needs more room than movement prose.
        result = explain(request, prompt=_load_prompt("liability_share_prompt.txt"), max_output_tokens=1000)
        print(json.dumps(result))
    except Exception as error:
        print(json.dumps({"error": type(error).__name__}))
