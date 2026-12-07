"""Builds the ODK tablet form (XLSForm) and the NIIS answer-to-indicator map from fieldform/data.js.

Run:  python fieldform/xlsform/build_xlsform.py
Writes (next to this file):
  NIIS-Field-Interview-Form.xlsx           the XLSForm to upload to ODK Central
  NIIS-Field-Interview-Indicator-Map.xlsx  which answers feed which of the 168 indicators, and how

The question wording, choices and indicator tags come from data.js, the same file the clickable prototype uses,
so the prototype and the tablet form cannot drift apart. What data.js cannot hold (ODK field names, choice
names, show-if rules and limits as XPath) is set below, and the script stops if the two disagree.
"""
import json
import os
import re
import subprocess
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
VERSION = '2026120601'  # yyyymmddnn: raise it every time the form changes, or ODK Central refuses the upload

# ---------------------------------------------------------------- read data.js and the catalogue
dump = subprocess.run(
    ['node', '-e', """
const F = require(process.argv[1]);
const qs = F.questions.map((q) => Object.assign({}, q, {
  showIf: q.showIf ? q.showIf.toString() : null, max: q.max ? q.max.toString() : null }));
process.stdout.write(JSON.stringify({ visits: F.visits, questions: qs, rules: F.rules, computed: F.computed }));
""", os.path.join(ROOT, 'data.js')], capture_output=True, text=True, encoding='utf-8', check=True)
F = json.loads(dump.stdout)
CAT = json.load(open(os.path.join(ROOT, 'catalogue.json'), encoding='utf-8'))
assert len(CAT) == 168, 'expected 168 indicators'
BY = {r['code']: r for r in CAT}
Q = {q['id']: q for q in F['questions']}
VISIT = {v['id']: v for v in F['visits']}

# ---------------------------------------------------------------- what data.js cannot hold
# Choice names, in the same order as the answers in data.js.
NAMES = {
    'N1': ('network', ['no_signal', 'g2', 'g3', 'g4', 'g5']),
    'H5': ('yn', ['yes', 'no']),
    'H6': ('ynd', ['yes', 'no', 'dont_know']), 'H7': ('ynd', None), 'H8': ('ynd', None), 'H9': ('ynd', None),
    'H10': ('farm_paid', ['cash', 'mobile_money', 'bank_transfer', 'not_sold']),
    'P2': ('sex', ['female', 'male']),
    'P5': ('phone', ['smartphone', 'basic_phone', 'no_phone']),
    'P6': ('last_use', ['last_3_months', 'months_3_to_12', 'over_12_months', 'never']),
    'P7': ('skills', ['sent_file', 'copy_paste', 'moved_file', 'installed_app', 'spreadsheet_formula', 'slides', 'wrote_code',
                      'used_computer', 'none']),
    'P8': ('safety', ['phone_lock', 'pin_private', 'ignores_strangers', 'none']),
    'P9': ('scam', ['give_pin', 'refuse', 'send_small', 'dont_know']),
    'P10': ('money_account', ['mobile_money', 'bank_app', 'both', 'neither']),
    'P11': ('yn', None),
    'P12': ('national_id', ['yes', 'applied', 'no']),
    'P13': ('yn', None),
    'P14': ('main_work', ['ict_employee', 'ict_own_business', 'other_work', 'seeking_ict_work', 'not_working']),
    'P15': ('online_work', ['freelance', 'remote', 'both', 'no']),
    'S5': ('school_internet', ['fixed', 'mobile_only', 'no']),
    'F2': ('yn', None), 'F3': ('yn', None),
    'F4': ('records', ['digital', 'mixed', 'paper']),
    'B2': ('business_kind', ['shop', 'services', 'workshop', 'farm', 'other']),
    'B4': ('business_online', ['internet', 'website', 'social_media', 'online_ads', 'none']),
    'B5': ('business_pay', ['online_orders', 'mobile_money', 'card', 'cash_only']),
    'B6': ('business_tools', ['cloud', 'ai', 'analytics', 'connected_devices', 'none']),
    'B7': ('business_security', ['written_rules', 'two_step_login', 'none']),
    'M1': ('seller', ['orange', 'lonestar', 'home_internet', 'phone_shop']),
}
NA = {"Don't know": ('na_dont_know', 'dont_know'), 'Prefer not to say': ('na_prefer_not', 'prefer_not'),
      'Not sold here': ('na_not_sold', 'not_sold')}

# Show-if rules and limits, as XPath. Each must match a showIf or max in data.js (checked below).
RELEVANT = {
    'N2': "${N1} != '' and ${N1} != 'no_signal'", 'N3': "${N1} != '' and ${N1} != 'no_signal'",
    'H6': "${H5} = 'yes'", 'H7': "${H5} = 'yes'", 'H8': "${H5} = 'yes'", 'H9': "${H5} = 'yes'", 'H10': "${H5} = 'yes'",
    'S8': '${S4} > 0',
    'M2': "${M1} = 'orange' or ${M1} = 'lonestar'", 'M3': "${M1} = 'orange' or ${M1} = 'lonestar'",
    'M4': "${M1} = 'home_internet'",
    'M5': "${M1} = 'phone_shop' or ${M1} = 'orange' or ${M1} = 'lonestar'",
}
MAXOF = {'H2': 'H1', 'S6': 'S3', 'S7': 'S3'}
# Lower limits for counts, with the reason shown to the enumerator. Upper guards stop typing slips.
COUNT_LIMITS = {
    'H1': ('. >= 1 and . <= 50', 'A home has at least 1 person. More than 50 is probably a typing slip: check with them.'),
    'H2': ('. >= 1 and . <= ${H1}', 'The person answering is 15 or older, so this is at least 1. It cannot be more than the number of people in the home.'),
    'S3': ('. >= 1', 'A school has at least 1 teacher.'),
    'S6': ('. >= 0 and . <= ${S3}', 'This cannot be more than the number of teachers.'),
    'S7': ('. >= 0 and . <= ${S3}', 'This cannot be more than the number of teachers.'),
    'B3': ('. >= 1', 'Count the owner too, so this is at least 1.'),
}
# Camera only for proof-of-visit photos; the speed test screenshot is picked from the tablet's pictures.
CAMERA_ONLY = {'S1', 'S8', 'F1', 'B1', 'M6'}
# The six Washington Group questions replace the single summary question P4 of the prototype.
WG = [('P4a', 'Seeing, even if wearing glasses'), ('P4b', 'Hearing, even if using a hearing aid'),
      ('P4c', 'Walking or climbing steps'), ('P4d', 'Remembering or concentrating'),
      ('P4e', 'Washing all over or dressing'),
      ('P4f', 'Communicating in their usual language, for example understanding or being understood')]
WG_CHOICES = ('wg', ['no_difficulty', 'some_difficulty', 'a_lot_of_difficulty', 'cannot_do'])
COUNTIES = ['Bomi', 'Bong', 'Gbarpolu', 'Grand Bassa', 'Grand Cape Mount', 'Grand Gedeh', 'Grand Kru', 'Lofa', 'Margibi',
            'Maryland', 'Montserrado', 'Nimba', 'River Cess', 'River Gee', 'Sinoe']

# data.js and this file must agree on every show-if and limit.
for qid, q in Q.items():
    assert bool(q.get('showIf')) == (qid in RELEVANT), f'{qid}: show-if differs between data.js and this script'
    assert bool(q.get('max')) == (qid in MAXOF), f'{qid}: limit differs between data.js and this script'
    if q.get('max'):
        assert f'a.{MAXOF[qid]}' in q['max'], f'{qid}: limit points at another question in data.js'
for qid, (lst, names) in NAMES.items():
    opts = Q[qid]['opts']
    first = next(n for k, (l, n) in NAMES.items() if l == lst and n)
    assert len(first) == len(opts), f'{qid}: {len(opts)} answers in data.js, {len(first)} choice names here'
for qid, q in Q.items():
    if q['type'] in ('choice', 'multi'):
        assert qid in NAMES or qid == 'P4', f'{qid}: no choice names set'


def ask(text):
    """Prototype wording -> ODK label: {name} becomes the person's first name."""
    return text.replace('{name}', '${P1}')


def ab(i):
    return 'ABCDEFGHIJ'[i]


# ---------------------------------------------------------------- the XLSForm
COLS = ['type', 'name', 'label', 'hint', 'required', 'required_message', 'relevant', 'constraint', 'constraint_message',
        'calculation', 'appearance', 'parameters', 'repeat_count', 'bind::niis:feeds', 'bind::niis:checks']
survey, choices, lists_done = [], [], set()
REQ_MSG = 'Answer this question to go on.'


def add_list(name, items):
    """items: list of (choice_name, label)."""
    if name in lists_done:
        return
    lists_done.add(name)
    for n, lab in items:
        choices.append({'list_name': name, 'name': n, 'label': lab})


def tags(q):
    return {'bind::niis:feeds': ' '.join(q.get('feeds') or []) or None,
            'bind::niis:checks': ' '.join(q.get('checks') or []) or None}


def question(qid, relevant=None):
    q = Q[qid]
    rel = RELEVANT.get(qid)
    if relevant and rel:
        rel = f'({rel}) and ({relevant})'
    elif relevant:
        rel = relevant
    base = {'name': qid, 'label': ask(q['q']), 'hint': q.get('help'), 'relevant': rel}
    t = q['type']
    if t in ('choice', 'multi'):
        lst, names = NAMES[qid]
        if names is None:
            names = next(n for k, (l, n) in NAMES.items() if l == lst and n)
        add_list(lst, list(zip(names, q['opts'])))
        r = dict(base, type=('select_one ' if t == 'choice' else 'select_multiple ') + lst, required='yes',
                 required_message=REQ_MSG, **tags(q))
        if t == 'multi':
            excl = names[q['none']]
            r['constraint'] = f"not(selected(., '{excl}') and count-selected(.) > 1)"
            r['constraint_message'] = f'“{q["opts"][q["none"]]}” cannot be picked together with another answer.'
        survey.append(r)
    elif t == 'count':
        r = dict(base, type='integer', required='yes', required_message=REQ_MSG, appearance='thousands-sep', **tags(q))
        c, m = COUNT_LIMITS.get(qid, ('. >= 0', 'Type a number of zero or more.'))
        r['constraint'], r['constraint_message'] = c, m
        survey.append(r)
    elif t == 'photo':
        r = dict(base, type='image', required='yes', required_message='Take the photo to go on.',
                 parameters='max-pixels=1600', **tags(q))
        if qid in CAMERA_ONLY:
            r['appearance'] = 'new'
        survey.append(r)
    elif t == 'text':
        survey.append(dict(base, type='text', required='yes', required_message=REQ_MSG, **tags(q)))
    elif t == 'numbers':  # the three speed test results on one screen
        # ODK does not show a hint on a group, so the instruction goes on the first box
        survey.append(dict(base, type='begin_group', name=qid, appearance='field-list', hint=None))
        kinds = {'Mbit/s': 'decimal', 'ms': 'integer'}
        for i, ((lab, unit), suffix, code) in enumerate(zip(q['fields'], ['down', 'up', 'ping'], q['feeds'])):
            survey.append({'type': kinds[unit], 'name': f'{qid}_{suffix}', 'label': f'{lab} ({unit})', 'required': 'yes',
                           'hint': base['hint'] if i == 0 else None,
                           'required_message': REQ_MSG, 'constraint': '. >= 0',
                           'constraint_message': 'Type the result as a number of zero or more.',
                           'bind::niis:feeds': code})
        survey.append({'type': 'end_group', 'name': qid})
    elif t == 'number':  # a figure, its currency if it is money, and a tick box for "no figure", on one screen
        na_list, na_name = NA[q['na']]
        add_list(na_list, [(na_name, q['na'])])
        off = f"not(selected(${{{qid}_na}}, '{na_name}'))"
        survey.append(dict(base, type='begin_group', name=f'{qid}_group', appearance='field-list', hint=None))
        r = {'type': 'decimal' if q.get('cur') else 'integer', 'name': qid, 'hint': base['hint'],
             'label': 'Amount' if q.get('cur') else ('Age in years' if q.get('unit') == 'years' else 'Number'),
             'required': 'yes', 'required_message': 'Type the figure, or tick the box below.', 'relevant': off,
             'appearance': 'thousands-sep' if q.get('cur') else None, **tags(q)}
        if q.get('range'):
            lo, hi = q['range']
            r['constraint'] = f'. >= {lo} and . <= {hi}'
            r['constraint_message'] = f'These questions are for people aged {lo} or older. Check the age.'
        else:
            r['constraint'], r['constraint_message'] = '. >= 0', 'Type a number of zero or more.'
        survey.append(r)
        if q.get('cur'):
            add_list('currency', [('lrd', 'L$'), ('usd', 'US$')])
            survey.append({'type': 'select_one currency', 'name': f'{qid}_currency', 'label': 'Currency', 'required': 'yes',
                           'required_message': 'Pick the currency.', 'relevant': off, 'appearance': 'columns'})
        na_label = 'Age not known?' if q.get('unit') == 'years' else ('No price?' if q['v'] == 'prices' else 'No amount?')
        survey.append({'type': f'select_multiple {na_list}', 'name': f'{qid}_na', 'label': na_label})
        survey.append({'type': 'end_group', 'name': f'{qid}_group'})
    else:
        raise ValueError(f'{qid}: unknown type {t}')


def group(name, label, relevant=None, appearance=None):
    survey.append({'type': 'begin_group', 'name': name, 'label': label, 'relevant': relevant, 'appearance': appearance})


def end(name):
    survey.append({'type': 'end_group', 'name': name})


# Hidden details ODK records by itself
for t in ['start', 'end', 'today', 'deviceid', 'username', 'audit']:
    survey.append({'type': t, 'name': t})

# Start: where the visit is, and consent
add_list('visit', [(v['id'], v['name']) for v in F['visits']])
add_list('county', [(re.sub(r'\W+', '_', c.lower()), c) for c in COUNTIES])
add_list('area', [('rural', 'Rural'), ('urban', 'Urban')])
add_list('agree', [('yes', 'Yes, they agreed'), ('no', 'No')])
group('start_visit', 'Start')
survey.append({'type': 'select_one visit', 'name': 'visit', 'label': 'Where are you?',
               'hint': 'Pick the place on your assignment sheet.', 'required': 'yes', 'required_message': REQ_MSG})
survey.append({'type': 'select_one county', 'name': 'county', 'label': 'Which county?', 'required': 'yes',
               'required_message': REQ_MSG, 'appearance': 'minimal'})
survey.append({'type': 'select_one area', 'name': 'area', 'label': 'Is this place rural or urban?',
               'hint': 'As written on your assignment sheet.', 'required': 'yes', 'required_message': REQ_MSG})
survey.append({'type': 'text', 'name': 'ea', 'label': 'Enumeration area code',
               'hint': 'Copy it from your assignment sheet.', 'required': 'yes', 'required_message': REQ_MSG})
survey.append({'type': 'integer', 'name': 'home_no', 'label': 'Home number on your assignment sheet',
               'relevant': "${visit} = 'home'", 'required': 'yes', 'required_message': REQ_MSG,
               'constraint': '. >= 1', 'constraint_message': 'Home numbers start at 1.'})
survey.append({'type': 'calculate', 'name': 'place_word',
               'calculation': "if(${visit} = 'school', 'school', if(${visit} = 'health', 'health facility', "
                              "if(${visit} = 'business', 'business', 'shop or agent')))"})
survey.append({'type': 'text', 'name': 'place_name', 'label': 'What is the name of the ${place_word}?',
               'relevant': "${visit} != 'home'", 'required': 'yes', 'required_message': REQ_MSG})
survey.append({'type': 'geopoint', 'name': 'location', 'label': 'Record the location.',
               'hint': 'Stand at the entrance and wait for the tablet to find the location.', 'required': 'yes',
               'required_message': 'Record the location to go on.'})
survey.append({'type': 'calculate', 'name': 'who',
               'calculation': 'if(' + ', if('.join(f"${{visit}} = '{v['id']}', '{v['who']}'" for v in F['visits'][:-1])
                              + f", '{F['visits'][-1]['who']}'" + ')' * (len(F['visits']) - 1)})
survey.append({'type': 'select_one agree', 'name': 'consent',
               'label': 'Read this aloud: “Hello. I work for the National ICT Intelligence Program (NIIP). We are asking '
                        'people across Liberia how they use phones and the internet. The answers are used only to make '
                        'statistics, and no name is ever published. You can stop at any time. May we begin?”',
               'hint': 'Who to ask: ${who}.', 'relevant': "${visit} != 'prices'", 'required': 'yes',
               'required_message': REQ_MSG})
survey.append({'type': 'select_one agree', 'name': 'consent_seller',
               'label': 'Read this aloud to the seller: “Hello. I work for the National ICT Intelligence Program (NIIP). '
                        'May I write down the prices on display and take a photo of them?”',
               'relevant': "${visit} = 'prices'", 'required': 'yes', 'required_message': REQ_MSG})
survey.append({'type': 'calculate', 'name': 'agreed',
               'calculation': "if(${consent} = 'yes' or ${consent_seller} = 'yes', 1, 0)"})
survey.append({'type': 'note', 'name': 'refused',
               'label': 'They did not agree. Thank them and end the visit. Save this form as finalized.',
               'relevant': "${consent} = 'no' or ${consent_seller} = 'no'"})
end('start_visit')
OK = '${agreed} = 1'

# Signal check: the first questions at every visit
group('signal', 'Signal check', OK)
for qid in ['N1', 'N2', 'N3']:
    question(qid)
end('signal')

# Home
group('home', 'Home', f"{OK} and ${{visit}} = 'home'")
group('home_household', 'The home')
for qid in ['H1', 'H2', 'H3', 'H4']:
    question(qid)
end('home_household')
group('home_farming', 'Farming')
for qid in ['H5', 'H6', 'H7', 'H8', 'H9', 'H10']:
    question(qid)
end('home_farming')
survey.append({'type': 'begin_repeat', 'name': 'person', 'label': 'Each person aged 15 or older',
               'repeat_count': '${H2}'})
survey.append({'type': 'calculate', 'name': 'person_no', 'calculation': 'position(..)'})
# If H2 is lowered after a typing slip, the extra people are switched off rather than left empty
# (ODK never deletes repeats when a count goes down, so their answers would otherwise block saving).
survey.append({'type': 'begin_group', 'name': 'answers', 'relevant': '${person_no} <= ${H2}'})
question('P1')
survey[-1]['label'] = 'Person ${person_no} of ${H2}. ' + survey[-1]['label']
for qid in ['P2', 'P3']:
    question(qid)
# P4: the six Washington Group questions, one table on one screen
p4 = Q['P4']
add_list(WG_CHOICES[0], list(zip(WG_CHOICES[1], p4['opts'])))
survey.append({'type': 'begin_group', 'name': 'P4', 'label': 'Does ${P1} have difficulty with any of these? Read each one aloud.',
               'hint': 'The six Washington Group questions. Ask about each one in turn.', 'appearance': 'table-list'})
for code, lab in WG:
    survey.append({'type': 'select_one wg', 'name': code, 'label': lab, 'required': 'yes', 'required_message': REQ_MSG,
                   'bind::niis:feeds': ' '.join(p4['feeds'])})
survey.append({'type': 'end_group', 'name': 'P4'})
survey.append({'type': 'calculate', 'name': 'P4_disability',
               'calculation': 'if(' + ' or '.join(f"${{{c}}} = 'a_lot_of_difficulty' or ${{{c}}} = 'cannot_do'" for c, _ in WG)
                              + ', 1, 0)'})
for qid in ['P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14', 'P15']:
    question(qid)
survey.append({'type': 'end_group', 'name': 'answers'})
survey.append({'type': 'end_repeat', 'name': 'person'})
end('home')

# School, health facility, business, shop or agent
for vid, label, ids in [
    ('school', 'School', ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']),
    ('health', 'Health facility', ['F1', 'F2', 'F3', 'F4']),
    ('business', 'Business', ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7']),
    ('prices', 'Shop or agent', ['M1', 'M2', 'M3', 'M4', 'M5', 'M6']),
]:
    assert VISIT[vid]['name'] == label
    group(vid, label, f"{OK} and ${{visit}} = '{vid}'")
    for qid in ids:
        question(qid)
    end(vid)

survey.append({'type': 'note', 'name': 'done', 'relevant': OK,
               'label': 'That is the end of this visit. Thank them. Check the answers, then save the form as finalized. '
                        'It goes to ODK Central when the tablet has a signal.'})

# Every question in data.js is on the form, once.
names = [r['name'] for r in survey if r.get('name')]
for qid in Q:
    if qid == 'P4':
        continue
    assert qid in names or f'{qid}_group' in names, f'{qid} is missing from the form'
fieldnames = [r['name'] for r in survey if r['type'] not in ('end_group', 'end_repeat')]
dupes = {n for n in fieldnames if fieldnames.count(n) > 1}
assert not dupes, f'duplicate names: {dupes}'

# ---------------------------------------------------------------- write the XLSForm
NAVY, ROYAL, PALE = '0B2C63', '1F4FA8', 'EAF0FA'
HEAD = Font(name='Arial', bold=True, color='FFFFFF', size=10)
BODY = Font(name='Arial', size=10)
BOLD = Font(name='Arial', size=10, bold=True)
THIN = Border(bottom=Side(style='thin', color='D5DCE8'))


def sheet(ws, cols, rows, widths, group_fill=False):
    ws.append(cols)
    for c in ws[1]:
        c.font, c.fill = HEAD, PatternFill('solid', fgColor=NAVY)
        c.alignment = Alignment(vertical='center', wrap_text=True)
    for r in rows:
        ws.append([r.get(c) for c in cols])
        row_cells = ws[ws.max_row]
        is_group = group_fill and str(r.get('type', '')).split(' ')[0] in ('begin_group', 'end_group', 'begin_repeat',
                                                                             'end_repeat')
        for c in row_cells:
            c.font = BOLD if is_group else BODY
            c.alignment = Alignment(vertical='top', wrap_text=True)
            c.border = THIN
            if is_group:
                c.fill = PatternFill('solid', fgColor=PALE)
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = 'C2' if group_fill else 'A2'
    ws.row_dimensions[1].height = 28


wb = Workbook()
ws = wb.active
ws.title = 'survey'
sheet(ws, COLS, survey, [20, 16, 60, 40, 9, 22, 30, 30, 34, 34, 13, 16, 12, 34, 26], group_fill=True)
sheet(wb.create_sheet('choices'), ['list_name', 'name', 'label'], choices, [18, 22, 60])
settings = [{'form_title': 'NIIS Field Interview Form', 'form_id': 'niis_field_interview', 'version': VERSION,
             'instance_name': "concat(${visit}, ' ', ${county}, ' ', ${ea}, ' ', ${today})",
             'namespaces': 'niis="https://www.niiplr.org/xforms/niis"'}]
sheet(wb.create_sheet('settings'), list(settings[0]), settings, [28, 22, 14, 50, 40])
form_path = os.path.join(HERE, 'NIIS-Field-Interview-Form.xlsx')
wb.save(form_path)

# ---------------------------------------------------------------- the indicator map
FEEDS, CALC = {}, {}
for q in F['questions']:
    for c in q.get('feeds') or []:
        FEEDS.setdefault(c, []).append(q['id'])
    for c in q.get('calc') or []:
        CALC.setdefault(c, []).append(q['id'])
COMPUTED = set(F['computed'])
assert not (set(FEEDS) & COMPUTED)


def lead(a):
    for pat, name in [('Telecommunications Authority', 'Liberia Telecommunications Authority (LTA)'),
                      ('^Central Bank', 'Central Bank of Liberia (CBL)'), ('^Ministry of Education', 'Ministry of Education'),
                      ('^Ministry of Health', 'Ministry of Health'), ('^Ministry of Agriculture', 'Ministry of Agriculture'),
                      ('^Environmental Protection', 'Environmental Protection Agency (EPA)'), ('^LISGIS', 'LISGIS')]:
        if re.search(pat, a or ''):
            return name
    return 'Ministry of Posts and Telecommunications (MoPT)'


def field_names(qid):
    q = Q[qid]
    if qid == 'P4':
        return ', '.join(c for c, _ in WG) + ' (and P4_disability)'
    if q['type'] == 'numbers':
        return 'N2_down, N2_up, N2_ping'
    if q['type'] == 'number':
        return f'{qid}' + (f', {qid}_currency' if q.get('cur') else '') + f', {qid}_na'
    return qid


TYPE_WORDS = {'choice': 'Pick one', 'multi': 'Tick all that apply', 'count': 'Count', 'number': 'Number',
              'numbers': 'Three numbers', 'photo': 'Photo', 'text': 'Short text'}
qrows = []
for q in F['questions']:
    v = VISIT.get(q['v'], {'name': 'Every visit'})['name'] if q['v'] != 'sig' else 'Every visit (signal check)'
    opts = q.get('opts') or []
    if q['id'] == 'P4':
        opts_txt = 'Asked for each of six activities: ' + '; '.join(l for _, l in WG) + '. Answers: ' + \
                   '; '.join(f'{ab(i)}. {o}' for i, o in enumerate(opts))
    elif opts:
        opts_txt = '\n'.join(f'{ab(i)}. {o}' for i, o in enumerate(opts))
    elif q['type'] == 'number':
        opts_txt = ('Amount in L$ or US$' if q.get('cur') else (q.get('unit') or 'number')) + f', or “{q["na"]}”'
    elif q['type'] == 'numbers':
        opts_txt = ', '.join(f'{a} ({u})' for a, u in q['fields'])
    else:
        opts_txt = ''
    qrows.append({
        'Code': q['id'], 'Visit': v + (' · each person 15+' if q.get('loop') else ''), 'Part': q.get('part', ''),
        'Question as asked': q['q'].replace('{name}', '[first name]'), 'Answer': TYPE_WORDS[q['type']],
        'Choices': opts_txt, 'Form field(s)': field_names(q['id']),
        'Counts toward': '\n'.join(f'{BY[c]["name"]} ({c})' for c in q.get('feeds') or []),
        'NIIS then works out': '\n'.join(f'{BY[c]["name"]} ({c})' for c in q.get('calc') or []),
        'Checks against portal figures': '\n'.join(f'{BY[c]["name"]} ({c})' for c in q.get('checks') or []),
        'What NIIS does with it': q.get('role', ''),
    })

irows = []
order = {'Field form': 0, 'Portal': 1, 'Worked out by NIIS': 2}
for r in CAT:
    c = r['code']
    if c in FEEDS:
        src, qs, how = 'Field form', ', '.join(FEEDS[c]), F['rules'][c]
    elif c in COMPUTED:
        src, qs, how = 'Worked out by NIIS', ', '.join(CALC.get(c, [])), F['rules'][c]
    else:
        src, qs = 'Portal', ''
        how = 'Submitted by the focal point of ' + lead(r['agency']) + ' through the portal (Submit data).'
        cross = [q['id'] for q in F['questions'] if c in (q.get('checks') or [])]
        if cross:
            how += ' The field signal check (' + ', '.join(cross) + ') is compared with it.'
    irows.append({'Indicator': r['name'], 'Code': c, 'Domain': r['domain'], 'Unit': r['unit'], 'Comes from': src,
                  'Questions': qs, 'Provider named in the catalogue': r['agency'] if src == 'Portal' else '',
                  'How NIIS gets the figure': how, '_o': order[src]})
irows.sort(key=lambda x: (x['_o'], x['Domain'], x['Indicator']))
counts = {s: sum(1 for x in irows if x['Comes from'] == s) for s in order}
assert counts == {'Field form': 64, 'Portal': 93, 'Worked out by NIIS': 11}, counts

prows = {}
for x in irows:
    if x['Comes from'] == 'Portal':
        prows.setdefault(lead(BY[x['Code']]['agency']), []).append(x)

mb = Workbook()
ws = mb.active
ws.title = 'Read me'
ws.column_dimensions['A'].width = 120
lines = [
    ('NIIS Field Interview Form: answer-to-indicator map', Font(name='Arial', bold=True, size=14, color=NAVY)),
    (f'Form version {VERSION}. Draft for the statistician to confirm: wording, routing and every rule.', BODY),
    ('', BODY),
    ('Enumerators never pick an indicator. They ask plain questions; every question is tagged with the indicators it feeds,', BODY),
    ('and NIIS turns the answers into figures with the sample weights. Institutions send their own figures through the portal.', BODY),
    ('', BODY),
    (f'All 168 indicators: {counts["Field form"]} from the field form, {counts["Portal"]} through the portal, '
     f'{counts["Worked out by NIIS"]} worked out by NIIS.', BOLD),
    ('', BODY),
    ('Sheets', BOLD),
    ('Questions: every question on the tablet, its choices (A, B, C…), its field name in ODK and the indicators it counts toward.', BODY),
    ('All 168 indicators: where each indicator comes from and how NIIS gets the figure.', BODY),
    ('Portal by provider: the 93 portal indicators grouped by the provider the catalogue names.', BODY),
    ('', BODY),
    ('Rules refer to answers by letter: “P6 = A” means the first answer to P6 (“In the last 3 months”).', BODY),
    ('The same tags are inside the form itself (the bind::niis:feeds column), so the NIIS import can read them from the form.', BODY),
    ('Five indexes have no method yet (marked “Method to set”).', BODY),
]
for text, font in lines:
    ws.append([text])
    ws.cell(ws.max_row, 1).font = font
qcols = ['Code', 'Visit', 'Part', 'Question as asked', 'Answer', 'Choices', 'Form field(s)', 'Counts toward',
         'NIIS then works out', 'Checks against portal figures', 'What NIIS does with it']
sheet(mb.create_sheet('Questions'), qcols, qrows, [7, 22, 11, 50, 14, 42, 20, 40, 34, 30, 44])
icols = ['Indicator', 'Code', 'Domain', 'Unit', 'Comes from', 'Questions', 'How NIIS gets the figure',
         'Provider named in the catalogue']
sheet(mb.create_sheet('All 168 indicators'), icols, irows, [40, 34, 14, 14, 18, 14, 70, 40])
pr = []
for prov in sorted(prows, key=lambda p: -len(prows[p])):
    pr.append({'Provider': f'{prov} ({len(prows[prov])})'})
    pr.extend({'Provider': '', 'Indicator': x['Indicator'], 'Code': x['Code'], 'Unit': x['Unit'],
               'Named in the catalogue': x['Provider named in the catalogue']} for x in prows[prov])
sheet(mb.create_sheet('Portal by provider'), ['Provider', 'Indicator', 'Code', 'Unit', 'Named in the catalogue'], pr,
      [40, 40, 34, 14, 50])
for wsx in mb.worksheets[1:]:
    wsx.auto_filter.ref = wsx.dimensions
map_path = os.path.join(HERE, 'NIIS-Field-Interview-Indicator-Map.xlsx')
mb.save(map_path)

n_q = sum(1 for r in survey if r['type'].split(' ')[0] in (
    'select_one', 'select_multiple', 'integer', 'decimal', 'text', 'image', 'geopoint'))
print(f'{form_path}\n  {len(survey)} rows, {n_q} answer fields, {len(choices)} choices, version {VERSION}')
print(f'{map_path}\n  {len(qrows)} questions; indicators {counts}')
