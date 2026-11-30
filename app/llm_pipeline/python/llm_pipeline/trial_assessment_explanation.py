"""Generate a short, cited explanation from a local liability attribution."""
import base64
import json
from pathlib import Path
import sys
from urllib.request import Request, urlopen

from .paths import PROMPT_TEMPLATES_DIR

MAX_OUTPUT_TOKENS = 500
_PROMPT_FILE = "liability_attribution_prompt.txt"


def _load_prompt(filename: str = _PROMPT_FILE) -> str:
    path = PROMPT_TEMPLATES_DIR / filename
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError as exc:
        raise RuntimeError(f"Could not load liability attribution prompt: {path}") from exc


PROMPT = _load_prompt()


def explain(request, *, prompt=PROMPT, max_output_tokens=MAX_OUTPUT_TOKENS, images=()):
    model = request["model"]
    data = json.dumps(request["evidence"], ensure_ascii=False, separators=(",", ":"))
    if len(data.encode("utf-8")) > (250000 if images else 12000):
        raise ValueError("Explanation evidence exceeds the input limit")
    frames = []
    for image in images:
        path = Path(image)
        mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
        frames.append((path.name, mime, base64.b64encode(path.read_bytes()).decode("ascii")))
    if model == "gpt-6-luna":
        from openai import OpenAI

        client = OpenAI(api_key=request["api_key"], max_retries=0, timeout=22)
        prompt_input = "Use this JSON evidence and return JSON only.\n" + data
        if frames:
            content = [{"type": "input_text", "text": prompt_input}]
            for name, mime, encoded in frames:
                content.extend([{"type": "input_text", "text": name},
                                {"type": "input_image", "image_url": f"data:{mime};base64,{encoded}", "detail": "auto"}])
            prompt_input = [{"role": "user", "content": content}]
        response = client.responses.create(
            model=model, instructions=prompt, input=prompt_input, store=False,
            reasoning={"effort": "none"}, max_output_tokens=max_output_tokens,
            text={"format": {"type": "json_object"}},
        )
        usage = response.usage
        return {"text": response.output_text, "input_tokens": usage.input_tokens if usage else None,
                "output_tokens": usage.output_tokens if usage else None}
    if model == "gemini-3.1-flash-lite":
        parts = [{"text": data}]
        for name, mime, encoded in frames:
            parts.extend([{"text": name}, {"inlineData": {"mimeType": mime, "data": encoded}}])
        body = {
            "systemInstruction": {"parts": [{"text": prompt}]},
            "contents": [{"parts": parts}],
            "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": max_output_tokens,
                                 "thinkingConfig": {"thinkingLevel": "minimal"}},
        }
        query = Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                        data=json.dumps(body).encode(), headers={"Content-Type": "application/json",
                                                                 "x-goog-api-key": request["api_key"]})
        with urlopen(query, timeout=22) as incoming:
            response = json.load(incoming)
        parts = response.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        usage = response.get("usageMetadata", {})
        output = usage.get("candidatesTokenCount")
        return {"text": "".join(part.get("text", "") for part in parts if not part.get("thought")),
                "input_tokens": usage.get("promptTokenCount"),
                "output_tokens": None if output is None else output + usage.get("thoughtsTokenCount", 0)}
    raise ValueError("Unsupported collision explanation model")


if __name__ == "__main__":
    try:
        print(json.dumps(explain(json.load(sys.stdin))))
    except Exception as error:
        # Provider exceptions can include request data. Return only a safe classification.
        print(json.dumps({"error": type(error).__name__,
                          "http_status": getattr(error, "status_code", getattr(error, "code", None))}))
