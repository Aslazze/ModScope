"""Conservative, loader-specific version checks. None means unverified."""

import re
from operator import eq, ge, gt, le, lt

from .models import Loader

NUMBER = r"[0-9]{1,9}(?:\.[0-9]{1,9}){0,15}"
NUMERIC = re.compile(NUMBER)
SEMANTIC = re.compile(rf"({NUMBER})(?:-([a-zA-Z0-9.-]*))?(?:\+([a-zA-Z0-9.-]+))?")
WILDCARD = re.compile(r"([0-9]{1,9}(?:\.[0-9]{1,9})?)\.[xX*]")
INTERVAL = re.compile(r"(\[|\()([^][(),]*)(?:,([^][(),]*))?(\]|\))")
OPS = {"": eq, "=": eq, ">": gt, ">=": ge, "<": lt, "<=": le}


def numbers(text: str) -> tuple[int, ...]:
    values = tuple(int(part) for part in text.split("."))
    return values + (0,) * (16 - len(values))


def semantic(text: str):
    match = SEMANTIC.fullmatch(text)
    if not match:
        return None
    core, pre, _ = match.groups()
    if pre is not None and pre and any(not part for part in pre.split(".")):
        return None
    identifiers = tuple(
        (0, int(part)) if part.isdecimal() else (1, part)
        for part in pre.split(".")
    ) if pre else ()
    return numbers(core), pre is None, identifiers


def alternatives(values: list[bool | None]) -> bool | None:
    if True in values:
        return True
    return None if None in values else False


def fabric_term(version: str, term: str) -> bool | None:
    if term == "*":
        return True
    match = re.fullmatch(r"(>=|<=|>|<|=|\^|~)?(.+)", term)
    operator, bound = match.groups()
    actual = semantic(version)
    wildcard = WILDCARD.fullmatch(bound)
    if wildcard and not operator:
        if actual is None or len(version.split("+")[0].split("-")[0].split(".")) > 3:
            return None
        prefix = tuple(map(int, wildcard[1].split(".")))
        return actual[0][:len(prefix)] == prefix
    expected = semantic(bound)
    if actual is None or expected is None:
        if operator in (None, "=") and re.fullmatch(r"[A-Za-z0-9_.+-]+", bound):
            return version == bound
        return None
    if operator in ("^", "~"):
        prefix_length = 1 if operator == "^" else 2
        return actual >= expected and actual[0][:prefix_length] == expected[0][:prefix_length]
    return OPS[operator or ""](actual, expected)


def fabric(version: str, constraint: str) -> bool | None:
    terms = constraint.split()
    if not terms or len(terms) > 16:
        return None
    results = [fabric_term(version, term) for term in terms]
    if None in results:
        return None
    return all(results)


def maven(version: str, constraint: str) -> bool | None:
    if not constraint or constraint == "*":
        return True
    if not constraint.startswith(("[", "(")):
        # A bare Maven version is a recommendation. Loader-specific handling varies.
        return None
    remainder = constraint
    matched = False
    while remainder:
        match = INTERVAL.match(remainder)
        if not match:
            return None
        left, lower, upper, right = match.groups()
        lower = lower.strip()
        if upper is None:
            if (left, right) != ("[", "]") or not lower:
                return None
            upper = lower
        upper = upper.strip()
        if (not lower and left == "[") or (not upper and right == "]") or not (lower or upper):
            return None
        if any(not NUMERIC.fullmatch(part) for part in (version, lower, upper) if part):
            return None
        actual = numbers(version)
        low = numbers(lower) if lower else None
        high = numbers(upper) if upper else None
        if low is not None and high is not None:
            if low > high or (low == high and (left, right) != ("[", "]")):
                return None
        lower_ok = low is None or (actual >= low if left == "[" else actual > low)
        upper_ok = high is None or (actual <= high if right == "]" else actual < high)
        matched |= lower_ok and upper_ok
        remainder = remainder[match.end():].strip()
        if remainder:
            if not remainder.startswith(",") or not remainder[1:].strip():
                return None
            remainder = remainder[1:].strip()
    return matched


def matches(loader: Loader, version: str, ranges: list[str]) -> bool | None:
    if not ranges:
        return None
    if ranges == ["*"] or (loader == "Forge" and ranges == [""]):
        return True
    if not version or "${" in version:
        return None
    check = fabric if loader == "Fabric" else maven
    return alternatives([check(version, expression.strip()) for expression in ranges])
