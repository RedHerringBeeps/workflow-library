"""Validate the template data before docs or the site are built.

Usage:
    python -I -X utf8 scripts/validate.py

Checks
  1. catalog.json matches the templates/ folders.
  2. Schema: required keys, node kinds, branch/path structure, label length.
  3. Privacy: no internal or vendor-identifying names, emails, "@", ID-like tokens,
     phone numbers, web links inside zap trees, history words ("v2", "as built")
     or business figures in the copy. Markdown, the site template and the demo pages are scanned too.
Exits 1 and lists every problem when anything fails.
"""
import os
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _common import CATALOG, ROOT, SHARED, TEMPLATES, load_json, template_path, trees, walk  # noqa: E402

LABEL_MAX_WORDS = 8
SUMMARY_MAX_WORDS = 45
SAFETY_MAX_WORDS = 14
NODE_KINDS = {'step', 'branch', 'path', 'filter', 'stub'}
SLUG = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
DEMO = re.compile(r'^demo/[a-z0-9]+(?:-[a-z0-9]+)*\.html$')
REQUIRED = {'slug': str, 'name': str, 'dept': str, 'tagline': str, 'lede': str, 'case': dict, 'stations': list,
            'decisions': list, 'highlights': list, 'zaps': list, 'addons': dict}

# Names that must never be published are kept out of this public file entirely. They come from
# the BANNED_TERMS environment variable (a GitHub Actions secret in CI) and from the git-ignored
# file banned-terms.local.txt on the maintainer's machine. Both accept commas or new lines, and
# lines starting with "#" are comments. A hit is reported by location only, with the term masked,
# so CI logs never reveal the list.
LOCAL_TERMS = ROOT / 'banned-terms.local.txt'


def _terms(raw):
    lines = [ln for ln in raw.splitlines() if not ln.strip().startswith('#')]
    return {t.strip().lower() for ln in lines for t in ln.split(',') if t.strip()}


TERMS = sorted(_terms(os.environ.get('BANNED_TERMS', ''))
               | (_terms(LOCAL_TERMS.read_text(encoding='utf-8')) if LOCAL_TERMS.exists() else set()))
TERM_RES = [re.compile(r'(?<![a-z])' + re.escape(t) + r'(?![a-z])', re.I) for t in TERMS]
PATTERNS = [
    ('email address', re.compile(r'[\w.+-]+@[\w-]+\.[\w.-]+')),
    ('"@" character', re.compile(r'@')),
    ('long number (ID?)', re.compile(r'(?<![\d,.])\d{6,}(?![\d,.])')),
    ('hex token (ID?)', re.compile(r'\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{12,}\b', re.I)),
    ('phone number', re.compile(r'(?<!\d)\+?\d{2,4}[ -]\d{3}[ -]\d{3,4}(?!\d)')),
]
COPY_PATTERNS = [
    ('history word', re.compile(r'\bv[123]\b(?!\.\d)|\bas built\b|\bproduction build\b|\boriginally\b|\bretired\b', re.I)),
    ('business figure', re.compile(r'[$€£]\s?\d|\b\d[\d,.]*\s?(k|m)?\+?\s(hours?|hrs|affiliates|partners|customers|employees|'
                                   r'zaps|workflows|tickets|invoices|product lines|departments)\b', re.I)),
]
LINK = re.compile(r'https?://|www\.', re.I)
errors = []


def err(where, msg):
    errors.append(f'{where}: {msg}')


def banned_hits(text):
    """Return the text with every private term masked, or None when there is no hit."""
    masked = text
    for rx in TERM_RES:
        masked = rx.sub(lambda m: '#' * len(m.group(0)), masked)
    return masked if masked != text else None


def scan_text(text, where, in_tree=False, copy=True, ids=True, at_sign=True):
    masked = banned_hits(text)
    if masked is not None:
        err(where, f'private banned term (masked) in {masked[:80]!r}')
        text = masked  # never echo the term through the other checks either
    base = PATTERNS if ids else PATTERNS[:2] if at_sign else PATTERNS[:1]
    for name, pat in base + (COPY_PATTERNS if copy else []):
        m = pat.search(text)
        if m:
            err(where, f'{name} {m.group(0)!r} in {text[:80]!r}')
    if in_tree and LINK.search(text):
        err(where, f'web link inside a zap tree: {text[:80]!r}')


def scan(obj, where, in_tree=False):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == 'sources':  # cited articles: names and emails only
                for i, src in enumerate(v):
                    for s in src:
                        scan_text(str(s), f'{where}.sources[{i}]', copy=False, ids=False)
                continue
            scan(v, f'{where}.{k}', in_tree or k == 'tree')
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            scan(v, f'{where}[{i}]', in_tree)
    elif isinstance(obj, str):
        scan_text(obj, where, in_tree)


def check_tree(tree, where):
    for node, _, parent in walk(tree):
        at = f"{where} > {node.get('label', '?')!r}"
        kind = node.get('kind', 'step')
        if kind not in NODE_KINDS and not (node.get('app') == 'Paths' or node.get('action') == 'branch'):
            err(at, f'unknown kind {kind!r}')
        if not node.get('label') and not node.get('action'):
            err(at, 'needs a label or an action')
        if len(str(node.get('label', '')).split()) > LABEL_MAX_WORDS:
            err(at, f'label longer than {LABEL_MAX_WORDS} words')
        if kind == 'path' and parent is not None and parent.get('kind') != 'branch' and parent.get('action') != 'branch':
            err(at, 'path must sit directly under a branch')


def check_template(t, slug):
    at = f'templates/{slug}'
    for k, typ in REQUIRED.items():
        if not isinstance(t.get(k), typ):
            err(at, f'{k!r} missing or not {typ.__name__}')
    if t.get('slug') != slug:
        err(at, f"slug {t.get('slug')!r} does not match the folder")
    if not t.get('zaps'):
        err(at, 'needs at least one core zap')
    for sec, z in trees(t):
        if not isinstance(z.get('tree'), dict):
            err(f"{at}.{sec}", f"zap {z.get('name')!r} has no tree")
            continue
        check_tree(z['tree'], f"{at}.{sec}[{z.get('name')}]")
        if sec == 'core' and any(n.get('new') or n.get('changed') for n, _, _ in walk(z['tree'])):
            err(f"{at}.core[{z.get('name')}]", 'core workflow steps must not carry new/changed flags')
    demo = t.get('demo')
    if demo is not None:
        if not isinstance(demo, str) or not DEMO.match(demo):
            err(at, "'demo' must be a relative link like demo/<slug>.html")
        elif not (ROOT / 'site' / demo).is_file():
            err(at, f'demo page site/{demo} does not exist')
    embed = t.get('embed')
    if embed is not None:
        if demo is None:
            err(at, "'embed' needs a 'demo' page too")
        if not isinstance(embed, str) or not DEMO.match(embed):
            err(at, "'embed' must be a relative link like demo/<slug>-embed.html")
        elif not (ROOT / 'site' / embed).is_file():
            err(at, f'embed page site/{embed} does not exist')
    # The simple page layout: a plain one- or two-sentence summary and three one-line safety points.
    summary, safety = t.get('summary'), t.get('safety')
    if (summary is None) != (safety is None):
        err(at, "'summary' and 'safety' go together")
    if summary is not None and (not isinstance(summary, str) or len(summary.split()) > SUMMARY_MAX_WORDS):
        err(at, f"'summary' must be text of at most {SUMMARY_MAX_WORDS} words")
    if safety is not None:
        if not (isinstance(safety, list) and len(safety) == 3 and all(
                isinstance(x, list) and len(x) == 2 and all(isinstance(y, str) and y for y in x) for x in safety)):
            err(at, "'safety' must be three [label, line] pairs")
        else:
            for label, line in safety:
                if len(line.split()) > SAFETY_MAX_WORDS:
                    err(at, f'safety line {label!r} is over {SAFETY_MAX_WORDS} words')
    for i, idea in enumerate((t.get('addons') or {}).get('ideas') or []):
        if idea.get('effort') not in ('S', 'M', 'L'):
            err(f'{at}.addons.ideas[{i}]', 'effort must be S, M or L')


EXAMPLE_EMAIL = re.compile(r'[\w.+-]+@(?:[\w-]+\.)*example(?:\.(?:com|org|net))?')


def scan_docs():
    files = ([p for p in ROOT.rglob('*.md') if '.git' not in p.parts] + [ROOT / 'site' / 'template.html']
             + sorted(p for p in (ROOT / 'site' / 'demo').glob('*') if p.suffix in ('.html', '.js', '.css')))
    for p in files:
        if p.exists():
            demo = p.parent.name == 'demo'
            for n, line in enumerate(p.read_text(encoding='utf-8').splitlines(), 1):
                if demo:  # demo sample data may use addresses on the reserved example domains
                    line = EXAMPLE_EMAIL.sub('', line)
                scan_text(line, f'{p.relative_to(ROOT).as_posix()}:{n}', copy=False, ids=False, at_sign=False)
                m = COPY_PATTERNS[0][1].search(line)
                if m:
                    err(f'{p.relative_to(ROOT).as_posix()}:{n}', f'history word {m.group(0)!r}')


# Demo pages run in visitors' browsers, so their code is held to fixed rules (docs/demo-style-guide.md).
DEMO_CSP = ("default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; "
            "font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'none'; base-uri 'none'; "
            "form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'")
DEMO_BANNED = re.compile(r'innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function|'
                         r'set(?:Timeout|Interval)\s*\(\s*[\'"`]|\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|'
                         r'sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|\bimport\s*\(|'
                         r'location\.(?:search|hash)|<input|<textarea|<select|<form|<iframe|<script(?![^>]*\bsrc=)')


def strip_js_comments(src):
    src = re.sub(r'/\*.*?\*/', lambda m: '\n' * m.group(0).count('\n'), src, flags=re.S)
    return re.sub(r'(^|[^:])//[^\n]*', r'\1', src)


def check_demos():
    demo = ROOT / 'site' / 'demo'
    for p in sorted(demo.glob('*.js')):
        for n, line in enumerate(strip_js_comments(p.read_text(encoding='utf-8')).splitlines(), 1):
            m = DEMO_BANNED.search(line)
            if m:
                err(f'site/demo/{p.name}:{n}', f'not allowed in demo code: {m.group(0)!r}')
    for p in sorted(demo.glob('*.html')):
        src = p.read_text(encoding='utf-8')
        at = f'site/demo/{p.name}'
        if f'content="{DEMO_CSP}"' not in src:
            err(at, 'demo page must carry the standard Content-Security-Policy meta tag')
        if not re.search(r'<script src="canvas\.js\?v=\d+" defer></script>', src):
            err(at, 'demo page must load the shared canvas.js')
        if '<main id="demo"></main>' not in src:
            err(at, 'demo page must have an empty <main id="demo"></main> for the engine')
        m = DEMO_BANNED.search(re.sub(r'<!--.*?-->', '', src, flags=re.S))
        if m:
            err(at, f'not allowed in a demo page: {m.group(0)!r}')


def main():
    slugs = load_json(CATALOG).get('templates') or []
    if len(set(slugs)) != len(slugs):
        err('catalog.json', 'duplicate slugs')
    for s in sorted(p.name for p in TEMPLATES.iterdir() if p.is_dir()):
        if s not in slugs:
            err('catalog.json', f'templates/{s} is not listed')
    for s in slugs:
        if not SLUG.match(s):
            err('catalog.json', f'slug {s!r} should be lowercase-kebab-case')
        if not template_path(s).exists():
            err('catalog.json', f'{s} has no templates/{s}/template.json')
            continue
        t = load_json(template_path(s))
        check_template(t, s)
        scan(t, f'templates/{s}')
    shared = load_json(SHARED)
    for z in shared.get('zaps') or []:
        check_tree(z['tree'], f"shared[{z.get('name')}]")
    scan(shared, 'shared')
    scan_docs()
    check_demos()
    if errors:
        print(f'validate: {len(errors)} problem(s)')
        print('\n'.join('  ' + e for e in errors))
        sys.exit(1)
    print(f'validate: OK ({len(slugs)} templates, shared blocks, privacy scan clean, {len(TERMS)} private terms)')


if __name__ == '__main__':
    main()
