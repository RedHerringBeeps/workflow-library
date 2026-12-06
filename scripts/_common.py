"""Shared helpers for the repository scripts: paths, JSON I/O, tree walking and display fields.

Scripts run as `python -I -X utf8 scripts/<name>.py`; -I keeps the script folder off
sys.path, so each script inserts it before importing this module.
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / 'templates'
SHARED = ROOT / 'shared' / 'shared.json'
CATALOG = ROOT / 'catalog.json'
SITE = ROOT / 'site'

ACTION = {
    'search': 'Find email', 'find_record': 'Find record', 'create_record': 'Create record', 'update_record': 'Update record',
    'filter': 'Only continue if…', 'branch': 'Split into paths', 'get_completion': 'AI prompt', 'draft_v2_reply': 'Create draft reply',
    'draft_v2': 'Create draft', 'add_label': 'Add label', 'remove_label': 'Remove label', 'message': 'Send / find email',
    'channel_message': 'Channel message', 'private_channel_message': 'Private channel message', 'direct_message': 'Direct message',
    'request_approval': 'Request approval', 'user_by_email': 'Find user by email', 'loop_values_line_items': 'Loop',
    'custom': 'API request', 'everyDay': 'Every day', 'everyWeek': 'Every week', 'everyMonth': 'Every month', 'everyHour': 'Every hour',
    'run': 'Run code', 'pageSearch': 'Find page', 'pageCreate': 'Create page', 'issue_updated': 'Issue updated',
    'update_issue': 'Update issue', 'request': 'Create request', 'button_click': 'Button clicked', 'new_invoice_v2': 'New invoice',
    'upsert_record_v2': 'Create or update record', 'record_v2': 'Create record', 'delay_queue': 'Delay queue', 'delay_for': 'Delay for',
    'call_subzap': 'Call sub-Zap', 'start_subzap': 'Start sub-Zap', 'return_subzap': 'Return from sub-Zap', 'new_row': 'New row',
    'update_row': 'Update row', 'add_row': 'Add row', 'employee_joined': 'Employee joined', 'append': 'Append text',
    'new_lead': 'New lead', 'agent': 'Agent step', 'update': 'Update record', 'new_zap_error': 'New Zap error',
    'new_or_updated_row': 'New or updated row', 'find_records': 'Find records', 'send_email': 'Send email',
    'text_truncate': 'Truncate text', 'util_line_item': 'Utilities', 'datetime_line_item': 'Format date',
    'text_line_item': 'Format text', 'lookup_table': 'Lookup table', 'user': 'Find user', 'pageUpdate': 'Update page',
    'api_request': 'API request', 'find_charge': 'Find charge', 'conversation_responses_api': 'Conversation',
    'file': 'New file', 'text_from_file_new': 'Extract text from file', 'append_entry': 'Append to digest',
    'release_existing': 'Release digest', 'collect_data': 'Collect data', 'delay_until': 'Delay until',
}
DESC = {
    'Filter': 'Stops the run here unless its conditions match.', 'Formatter': 'Reshapes data for the next step.',
    'Zapier Tables': "Reads or writes the workflow's own table, which keeps state between runs.",
    'Looping': 'Repeats the steps below once for each item.', 'Delay': 'Waits or queues before continuing.',
    'Code': "A short code step for logic the built-in apps can't do.", 'Schedule': 'Starts the zap on a timer.',
    'Sub-Zap': 'Reusable logic shared between zaps.', 'Paths': 'Splits the run by condition.',
}
INTERNAL = {'Filter', 'Paths', 'Formatter', 'Looping', 'Storage', 'Delay', 'Code', 'Sub-Zap', 'Schedule', 'Webhooks', 'Files', 'Digest'}
AI_APPS = {'AI by Zapier', 'ChatGPT', 'Gemini', 'Zapier Agents'}


def load_json(path):
    return json.loads(pathlib.Path(path).read_text(encoding='utf-8'))


def write_text(path, text):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')


def catalog():
    """Slugs in display order."""
    return load_json(CATALOG)['templates']


def template_path(slug):
    return TEMPLATES / slug / 'template.json'


def walk(node, depth=0, parent=None):
    """Yield (node, depth, parent) for every node of a zap tree, depth first."""
    yield node, depth, parent
    for child in node.get('children') or []:
        yield from walk(child, depth + 1, node)


def trees(t):
    """Yield (section, zap) for every zap tree in a template."""
    for z in t.get('zaps') or []:
        yield 'core', z
    for z in (t.get('addons') or {}).get('zaps') or []:
        yield 'addons', z


def normalize(n):
    """Fill the display fields the site and docs need."""
    n.setdefault('kind', 'branch' if n.get('action') == 'branch' else 'path' if n.get('app') == 'Paths'
                 else 'filter' if n.get('app') == 'Filter' else 'step')
    n.setdefault('app', '')
    n.setdefault('label', ACTION.get(n.get('action'), n.get('action') or ''))
    n['act'] = ACTION.get(n.get('action'), n.get('action') or '')
    n.setdefault('note', DESC.get(n['app'], ''))
    n['ai'] = bool(n.get('ai')) or n['app'] in AI_APPS
    n['human'] = bool(n.get('human')) or n.get('action') in ('request_approval', 'draft_v2_reply', 'draft_v2')
    for c in n.get('children') or []:
        normalize(c)
    return n


def stats(t):
    """Counts for the core workflow; add-on steps are counted separately."""
    steps = ai = human = 0
    apps = set()
    for z in t.get('zaps') or []:
        for n, _, _ in walk(z['tree']):
            if n.get('kind') in ('path', 'stub'):
                continue
            if n.get('kind') != 'branch':
                steps += 1
            ai += bool(n.get('ai'))
            human += bool(n.get('human'))
            if n.get('app') and n['app'] not in INTERNAL:
                apps.add(n['app'])
    addon_steps = sum(1 for z in (t.get('addons') or {}).get('zaps') or [] for n, _, _ in walk(z['tree'])
                      if n.get('new') and n.get('kind') not in ('path', 'stub', 'branch'))
    return {'zaps': len(t.get('zaps') or []), 'steps': steps, 'ai': ai, 'human': human, 'apps': sorted(apps),
            'addons': len((t.get('addons') or {}).get('ideas') or []), 'addon_steps': addon_steps}


def load_templates():
    """All templates in catalog order, normalized and with stats."""
    out = []
    for slug in catalog():
        t = load_json(template_path(slug))
        for _, z in trees(t):
            normalize(z['tree'])
        t['stats'] = stats(t)
        out.append(t)
    return out


def load_shared():
    s = load_json(SHARED)
    for z in s['zaps']:
        normalize(z['tree'])
    return s
