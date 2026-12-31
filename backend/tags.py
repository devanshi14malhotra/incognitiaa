"""Reads <secret type="amount">...</secret> tags. Anything malformed withholds the whole document."""
import re
from typing import Literal, get_args

SecretType = Literal["api_key", "password", "payment", "national_id", "client", "project", "email", "phone", "amount"]
STARS = "*****"  # fixed length, so it does not hint at the value
TAG = re.compile(r'<secret type="(%s)">(.+?)</secret>' % "|".join(get_args(SecretType)), re.S)
LEFTOVER = re.compile(r"<\s*/?\s*secret|</?\s*$", re.I)


class BrokenTags(ValueError):
    pass


def parse(tagged):
    """Returns a list of {"text"} and {"type", "value"} parts, or raises BrokenTags."""
    parts, at = [], 0
    for m in TAG.finditer(tagged):
        parts += [{"text": tagged[at:m.start()]}, {"type": m[1], "value": m[2]}]
        at = m.end()
    parts.append({"text": tagged[at:]})
    if any(LEFTOVER.search(p.get("text", p.get("value"))) for p in parts):
        raise BrokenTags("A secret tag is broken or nested")
    return [p for p in parts if p.get("text") != ""]


def masked(tagged):
    """The version that is safe to send to a viewer: numbered fields, no values."""
    out, field = [], 0
    for p in parse(tagged):
        if "text" in p:
            out.append(p)
        else:
            field += 1
            out.append({"field": field, "type": p["type"]})
    return out


def value(tagged, field):
    secrets = [p["value"] for p in parse(tagged) if "value" in p]
    return secrets[field - 1] if 1 <= field <= len(secrets) else None
