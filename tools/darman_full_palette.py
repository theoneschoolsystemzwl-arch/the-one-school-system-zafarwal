import re
import tinycss2
# Only neutral chrome colors (not red/green/amber/blue status colors), maintaining light/dark contrast.
MAPPING={
'#071018':'#082b25','#03070a':'#06231d','#060b0f':'#092b24','#0a1014':'#10352c','#10171c':'#143d33','#151d22':'#19473b','#070c10':'#0b3027','#0d1418':'#10362d',
'#05090d':'#06251e','#0b1118':'#10352c','#111a23':'#164238','#0c1720':'#103c32','#081119':'#0b332a','#07111a':'#082b25','#0d1720':'#103c32','#0b151d':'#10382e','#101b23':'#164238','#101d26':'#19473b','#0b0f14':'#10352c','#0b1730':'#073c31','#08162e':'#073c31','#10274a':'#16483d','#071329':'#082b25','#0c1d3a':'#103c32','#102443':'#164238','#12294c':'#19473b','#0b1b35':'#0b332a','#050e1f':'#06251e','#0f2345':'#103c32','#10213a':'#103c32','#102d52':'#16483d','#172033':'#19473b',
'#f4f7fb':'#f6f9f5','#f8fbff':'#f7fbf6','#f8fafc':'#f6f9f5','#f7f9fc':'#f6f9f5','#f5f7fa':'#f6f9f5','#f4f6f8':'#f3f8f4','#f4f7fa':'#f3f8f4','#dce4ef':'#e3eae2','#d9e1ec':'#d9e5da','#d9e1ed':'#d9e5da','#d9dde7':'#d9e5da','#cbd5e1':'#cbded0','#66758d':'#536e63','#66758b':'#536e63','#64748b':'#536e63','#68748a':'#536e63','#aeb8c3':'#bed1c6','#aab4bd':'#bed1c6','#b8c2ce':'#c0d5c8','#9aa8b8':'#a8c3b4','#14213d':'#18322e','#334155':'#34544a','#475569':'#48665b','#111827':'#18322e','#d8ad35':'#dfb84e','#f6c94c':'#dfb84e','#f2bd32':'#dfb84e','#f5c542':'#dfb84e','#f6c53a':'#dfb84e'
}
PROPS=re.compile(r'^(?:--[\w-]+|color|background(?:-color|-image)?|border(?:-[\w-]+)?|box-shadow|text-shadow|outline(?:-color)?|fill|stroke|caret-color)$')
SKIP=re.compile(r'(?:\b(?:status|danger|error|warning|success|absent|present|paid|unpaid|overdue|failed|passed|qaza|badge|chip|indicator|chart|legend|print|receipt|invoice|certificate|signature|qr-code)\b)',re.I)
def change_tokens(tokens):
    changed=False
    for t in tokens:
        if t.type=='hash' and ('#'+t.value.lower()) in MAPPING:
            t.value=MAPPING['#'+t.value.lower()][1:]; changed=True
        elif t.type=='function' and t.lower_name!='url':
            changed=change_tokens(t.arguments) or changed
    return changed
def rules(items):
    output=[]; count=0
    for rule in items:
        if rule.type=='at-rule' and rule.content is not None and rule.lower_at_keyword in ('media','supports','container','layer'):
            pre=tinycss2.serialize(rule.prelude)
            if rule.lower_at_keyword=='media' and re.search(r'\bprint\b',pre,re.I):continue
            nested,n=rules(tinycss2.parse_rule_list(rule.content,skip_comments=True,skip_whitespace=True))
            if nested:output.append('@'+rule.at_keyword+pre+'{'+nested+'}');count+=n
        elif rule.type=='qualified-rule':
            sel=tinycss2.serialize(rule.prelude).strip()
            if not sel or SKIP.search(sel):continue
            out=[]
            for d in tinycss2.parse_declaration_list(rule.content,skip_comments=True,skip_whitespace=True):
                if d.type=='declaration' and PROPS.match(d.lower_name) and change_tokens(d.value):
                    out.append(tinycss2.serialize([d]));count+=1
            if out:output.append(sel+'{'+''.join(out)+'}')
    return '\n'.join(output),count
def generate(raw):
    css,count=rules(tinycss2.parse_stylesheet(raw.decode('utf-8'),skip_comments=True,skip_whitespace=True))
    assert count>100, count
    print('Rethemed neutral visual declarations:',count,flush=True)
    return css.encode()
