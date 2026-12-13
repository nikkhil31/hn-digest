import json,sys
def lum(h):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def cr(a,b):
    x,y=sorted([lum(a),lum(b)],reverse=True); return (x+0.05)/(y+0.05)
P={
 'A · Slate Indigo':{
  'light':dict(bg='#F8FAFC',surface='#FFFFFF',surface2='#F1F5F9',ink='#0F172A',muted='#475569',line='#E2E8F0',border='#8391A7',ai='#4338CA',aiFill='#4F46E5',onAi='#FFFFFF',aiSoft='#EEF2FF',fresh='#047857',spark='#7B8AA0',camps=['#1A377C','#0E645D','#C339A0','#C37C10'],onCamp=['#FFFFFF','#FFFFFF','#FFFFFF','#0F172A']),
  'dark':dict(bg='#0B1120',surface='#111827',surface2='#1E293B',ink='#E2E8F0',muted='#94A3B8',line='#1E293B',border='#64748B',ai='#A5B4FC',aiFill='#818CF8',onAi='#0B1120',aiSoft='#1A1F3D',fresh='#34D399',spark='#64748B',camps=['#6B93EF','#2CCEB8','#D848A8','#FAD281'],onCamp=['#0B1120']*4)},
 'B · Mint Paper':{
  'light':dict(bg='#F5F8F7',surface='#FFFFFF',surface2='#EDF2F0',ink='#111A1E',muted='#4A5960',line='#DCE4E1',border='#7D8C92',ai='#4338CA',aiFill='#4F46E5',onAi='#FFFFFF',aiSoft='#EFF0FC',fresh='#0B7A6C',spark='#7A8A90',camps=['#1A377C','#0E645D','#C339A0','#C37C10'],onCamp=['#FFFFFF','#FFFFFF','#FFFFFF','#111A1E']),
  'dark':dict(bg='#0B1013',surface='#11181C',surface2='#19232A',ink='#E6EDEA',muted='#9DABB1',line='#243038',border='#687980',ai='#A8B2FF',aiFill='#8B93FA',onAi='#0B1013',aiSoft='#181C36',fresh='#4FD1B5',spark='#62737B',camps=['#6B93EF','#2CCEB8','#D848A8','#FAD281'],onCamp=['#0B1013']*4)},
 'B · Mint Paper + Digest Green':{
  'light':dict(bg='#F5F8F7',surface='#FFFFFF',surface2='#EDF2F0',ink='#111A1E',muted='#4A5960',line='#DCE4E1',border='#7D8C92',ai='#08684D',aiFill='#0B7A5B',onAi='#FFFFFF',aiSoft='#EAF5EF',aiBar='#1F9A72',fresh='#0B7A6C',spark='#7A8A90',camps=['#1A377C','#6A3FC2','#C339A0','#C37C10'],onCamp=['#FFFFFF','#FFFFFF','#FFFFFF','#111A1E']),
  'dark':dict(bg='#0B1013',surface='#11181C',surface2='#19232A',ink='#E6EDEA',muted='#9DABB1',line='#243038',border='#687980',ai='#7DD6B2',aiFill='#5CC9A0',onAi='#0B1013',aiSoft='#13201C',aiBar='#5CC9A0',fresh='#4FD1B5',spark='#62737B',camps=['#6B93EF','#C8B5F2','#D848A8','#FAD281'],onCamp=['#0B1013']*4)},
 'C · Iris Fog':{
  'light':dict(bg='#F7F6FB',surface='#FFFFFF',surface2='#EFEDF7',ink='#16141F',muted='#56526A',line='#E3E0EE',border='#8A85A0',ai='#5B21B6',aiFill='#6D28D9',onAi='#FFFFFF',aiSoft='#F3EEFE',fresh='#0369A1',spark='#8A85A0',camps=['#1A377C','#0E645D','#C339A0','#C37C10'],onCamp=['#FFFFFF','#FFFFFF','#FFFFFF','#16141F']),
  'dark':dict(bg='#100E17',surface='#17141F',surface2='#211D2C',ink='#ECEAF3',muted='#A49FB8',line='#2C2739',border='#6F6987',ai='#C4B5FD',aiFill='#A78BFA',onAi='#100E17',aiSoft='#221A38',fresh='#7DD3FC',spark='#6F6987',camps=['#6B93EF','#2CCEB8','#D848A8','#FAD281'],onCamp=['#100E17']*4)},
}
out={}; ok=True
for pn,modes in P.items():
    out[pn]={}
    for m,t in modes.items():
        checks=[]
        def chk(label,fg,bg,need):
            global ok
            r=cr(fg,bg); checks.append((label,round(r,2),need,r>=need))
        for bgk in ('bg','surface','surface2'):
            chk(f'ink/{bgk}',t['ink'],t[bgk],4.5); chk(f'muted/{bgk}',t['muted'],t[bgk],4.5); chk(f'ai/{bgk}',t['ai'],t[bgk],4.5)
        chk('ai/aiSoft',t['ai'],t['aiSoft'],4.5); chk('ink/aiSoft',t['ink'],t['aiSoft'],4.5); chk('muted/aiSoft',t['muted'],t['aiSoft'],4.5)
        chk('onAi/aiFill',t['onAi'],t['aiFill'],4.5)
        chk('fresh/bg',t['fresh'],t['bg'],4.5); chk('fresh/surface',t['fresh'],t['surface'],4.5)
        chk('border/surface (UI)',t['border'],t['surface'],3); chk('spark/surface',t['spark'],t['surface'],3); chk('ai bar/surface',t.get('aiBar',t['ai']),t['surface'],3); chk('ai bar/aiSoft',t.get('aiBar',t['ai']),t['aiSoft'],3)
        for i,c in enumerate(t['camps']):
            chk(f'camp{"ABCD"[i]} bar/surface',c,t['surface'],3); chk(f'camp{"ABCD"[i]} label/chip',t['onCamp'][i],c,4.5)
        Ls=sorted(lum(c) for c in t['camps']); steps=[round((Ls[i+1]+.05)/(Ls[i]+.05),2) for i in range(3)]
        checks.append(('camp lightness steps (adjacent ratio)',min(steps),1.25,min(steps)>=1.25))
        out[pn][m]=checks
        fails=[c for c in checks if not c[3]]
        print(pn,m,'FAILS:' if fails else 'all pass',fails if fails else '', '| min text', min(c[1] for c in checks if c[2]==4.5))
json.dump(out,open('contrast.json','w'),indent=1)
