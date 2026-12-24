# Lager heftet til dem som prøvehekler: python3 tools/provehekling/lag.py [mappe], og så node tools/provehekling/pdf.cjs [mappe]
# Oppskriftene leses fra 09_ark.sql. Er de rettet i Verkstedet etterpå, må de hentes derfra.
import re, html, os, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')) + '/'
UT = sys.argv[1] if len(sys.argv) > 1 else '.'
s=open(R+'supabase/migrations/09_ark.sql').read()
rec=dict((i,t) for t,i in re.findall(r"set recipe = \$opp\$(.*?)\$opp\$ where id = '(\w+)' and recipe = ''",s,re.S))
navn=dict(skjev='Skjevehamsteren',polse='Pølsehamsteren',glis='Glishamsteren',stripe='Stripehamsteren',lang='Langhamsteren',tann='Tannhamsteren',banan='Bananhamsteren',bust='Bustehamsteren',klump='Klumphamsteren',rest='Resthamsteren',feit='Tjukkhamsteren',trott='Trøtthamsteren')
assert set(rec)==set(navn)
def masker(t):
    n=0
    for d in t.split('\n\n'):
        x2=2 if '(hekle 2)' in d.split('\n')[0] else 1
        if d.startswith(('Kropp','Ører','Armer')):
            for a,b,m in re.findall(r'^(\d+)(?:-(\d+))?\. omg:.*\((\d+)\)$',d,re.M): n+=x2*int(m)*(int(b or a)-int(a)+1)
    return n
e=html.escape
def opp(t):
    u=''
    for d in t.strip().split('\n\n'):
        for k,l in enumerate(d.split('\n')):
            m=re.match(r'(\d+(?:-\d+)?\. omg): (.*)',l)
            if k==0:u+=f'<h4>{e(l)}</h4>'
            elif l.startswith('- '):u+=f'<p class=pk>{e(l[2:])}</p>'
            elif m:u+=f'<p class=om><b>{e(m[1].replace("-","–"))}</b> {e(m[2])}</p>'
            else:u+=f'<p>{e(l)}</p>'
    return u
css='''@font-face{font-family:YS;src:url(%(a)syoung-serif.woff2)}@font-face{font-family:YS;src:url(%(a)syoung-serif-utvidet.woff2);unicode-range:U+100-2FF}
@font-face{font-family:Fig;src:url(%(a)sfigtree.woff2);font-weight:300 900}
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:11pt/1.42 Fig,sans-serif;color:#22302a}
.s{width:210mm;height:297mm;padding:15mm 16mm;break-after:page;overflow:hidden;position:relative}.s:last-child{break-after:auto}
h1,h2,h4{font-family:YS,serif;font-weight:400;line-height:1.1;margin:0}h1{font-size:40pt}h2{font-size:25pt}h3{font-size:12.5pt;margin:7mm 0 1.5mm}p{margin:0}
.topp{display:flex;gap:9mm;align-items:center}.topp img{width:62mm;height:62mm;object-fit:cover}.sm{font-size:9pt;color:#50605a}
table{width:100%%;border-collapse:collapse}td,th{border:.25mm solid #7d8b80;height:8.6mm;padding:0 2.5mm;text-align:left;font-weight:400}th{font-size:9.5pt;height:7mm;background:#e2e8da}
.l{border-bottom:.25mm solid #7d8b80;height:8.6mm}.sp{columns:2;column-gap:8mm;margin-top:4mm;font-size:var(--f);line-height:1.3;height:250mm;column-fill:auto}
h4{font-size:1.32em;padding:.6em 0 .15em;break-after:avoid}.pk{padding-left:1em;text-indent:-1em}.pk:before{content:"– "}.om{padding-left:1.5em;position:relative}.om:before{content:"";position:absolute;left:0;top:.28em;width:.8em;height:.8em;border:.25mm solid #22302a}.sp p{break-inside:avoid}
li{margin-bottom:2.2mm}ol{padding-left:6mm;margin:3mm 0}'''%{'a':'file://'+R+'assets/skrifter/'}
rad=lambda a:f'<tr><td>{a}</td><td></td><td></td><td></td></tr>'
sider=['''<section class=s><h1>Prøvehekling</h1><p style="font-size:14pt;margin:5mm 0 4mm;max-width:150mm">Takk for at du vil prøve. Ingen har heklet etter disse oppskriftene ennå, så du er den første.</p>
<h3>Slik gjør du</h3><ol><li><b>Hekle hamsteren</b> etter oppskriften. Den trenger ikke bli helt lik bildet, og det gjør ikke noe om den står litt skjevt.</li><li><b>Skriv opp tiden</b> på skjemaet foran oppskriften. Ta med alt: hekling, fylling, montering og ansikt. Ikke ta med pauser.</li><li><b>Skriv ned det som ikke stemmer,</b> og hvilken omgang det gjelder. Er noe vanskelig å forstå, er det oppskriften som er feil, ikke du.</li><li><b>Ta et bilde</b> når den er ferdig, helst i dagslys foran noe ensfarget.</li><li><b>Lever hamsteren og skjemaet</b> til den som ga deg heftet.</li></ol>
<h3>Godt å vite</h3><p>Ikke skynd deg. Vi trenger den ekte tiden, for den bestemmer hva en hamster skal koste, og hva den som hekler skal få.</p><p style="margin-top:2.5mm">La magen være bar. Ordene på magen prøver vi en annen gang.</p><p style="margin-top:2.5mm">Går det ikke, så stopp. Skriv hvor du stoppet og hvorfor. Det er like nyttig som en ferdig hamster.</p>
<h3>Til den som deler ut heftet</h3><p>Skriv ut denne siden og de to sidene til hamsteren som skal hekles. %s</p><p class=sm style="margin-top:6mm">Bildene i heftet er illustrasjoner til de første hamsterne er heklet.</p></section>''']
for i in navn:
    sider.append(f'''<section class=s><div class=topp><img src="file://{R}assets/{i}.webp"><div><p class=sm>Prøvehekling</p><h2>{navn[i]}</h2><p style="margin-top:3mm">Initialer: ____________</p><p style="margin-top:3mm">Startet dato: ____________</p><p class=sm style="margin-top:3mm">Oppskriften står på neste side. Bildet er en illustrasjon.</p></div></div>
<h3>Tiden</h3><table><tr><th style="width:44%">Del</th><th>Fra kl.</th><th>Til kl.</th><th>Minutter</th></tr>{''.join(map(rad,['Kropp og hode','Ører, armer og føtter','Ansikt','Montering','Annet','','']))}<tr><td><b>Til sammen</b></td><td colspan=3></td></tr></table>
<h3>Hva stemte ikke?</h3><table><tr><th style="width:26%">Del og omgang</th><th>Hva var galt, og hva gjorde du i stedet?</th></tr>{'<tr><td></td><td></td></tr>'*4}</table>
<h3>Til slutt</h3><p>Høyde: ______ cm &nbsp;&nbsp; Garn brukt: ______ g &nbsp;&nbsp; Står den selv? &nbsp;☐ ja &nbsp;☐ nei &nbsp;&nbsp; Vil du hekle en til? &nbsp;☐ ja &nbsp;☐ nei</p></section>''')
    sider.append(f'<section class=s style="padding-top:11mm"><h2>{navn[i]}</h2><div class=sp style="--f:9.4pt">{opp(rec[i])}</div></section>')
f=sorted(rec,key=lambda i:masker(rec[i])); vel=[f[0],f[len(f)//2],f[-1]]
txt='Sidene står i denne rekkefølgen: '+', '.join(f'{navn[i]} {2+2*k}–{3+2*k}' for k,i in enumerate(navn))+f'. Begynn gjerne med {navn[vel[0]]}, {navn[vel[1]]} og {navn[vel[2]]}: de har færrest, middels og flest masker, og viser hvor mye tiden varierer.'
sider[0]=sider[0]%txt
open(os.path.join(UT, 'hefte.html'), 'w').write(f'<!doctype html><html lang=nb><meta charset=utf-8><title>Prøvehekling – Heklahamster</title><style>{css}</style>'+''.join(sider))
