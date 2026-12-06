"""Build the single-page site from the template data.

Usage:
    python -I -X utf8 scripts/build_site.py

Reads catalog.json, templates/<slug>/template.json, shared/shared.json, site/site.json
and site/template.html; writes site/index.html and site/library.json.
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _common import SITE, load_json, load_shared, load_templates, write_text  # noqa: E402


def main():
    data = {'templates': load_templates(), 'shared': load_shared(), 'site': load_json(SITE / 'site.json')}
    blob = json.dumps(data, ensure_ascii=False).replace('</', r'<\/')
    html = (SITE / 'template.html').read_text(encoding='utf-8')
    if '/*__DATA__*/null' not in html:
        sys.exit('build_site: site/template.html has no /*__DATA__*/null placeholder')
    write_text(SITE / 'index.html', html.replace('/*__DATA__*/null', blob))
    write_text(SITE / 'library.json', json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    print(f"build_site: site/index.html with {len(data['templates'])} templates")


if __name__ == '__main__':
    main()
